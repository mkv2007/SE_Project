import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { z } from 'zod';
import { config } from './config';
import { assertEcommerceContent } from '../domain/schemas';

export type StudioOptions = { baseURL: string; apiKey: string; model: string; timeoutMs: number; maxTokens: number; onInvalidOutput?: (stage: string, raw: string, reason: string) => Promise<void> };
export class LmStudioClient {
  constructor(readonly options: StudioOptions = config) {}

  async models(signal?: AbortSignal): Promise<string[]> {
    try {
      const response = await fetch(`${this.options.baseURL}/models`, {
        headers: { Authorization: `Bearer ${this.options.apiKey}` },
        signal: AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]),
      });
      if (!response.ok) throw new Error(`LM Studio returned HTTP ${response.status}.`);
      const result = z.object({ data: z.array(z.object({ id: z.string() })) }).parse(await response.json());
      return result.data.map(x => x.id);
    } catch (error) {
      throw new Error(`Cannot connect to LM Studio at ${this.options.baseURL}. Start its local server and load a chat model. ${error instanceof Error ? error.message : ''}`);
    }
  }

  async resolveModel(signal?: AbortSignal): Promise<string> {
    const available = (await this.models(signal)).filter(id => !/embed|rerank/i.test(id));
    if (this.options.model) {
      if (!available.includes(this.options.model)) throw new Error(`Configured model "${this.options.model}" is unavailable. LM Studio reports: ${available.join(', ') || 'no chat models'}. Set LM_STUDIO_MODEL to the exact loaded model ID.`);
      return this.options.model;
    }
    if (available.length !== 1) throw new Error('Load one chat model in LM Studio, or set LM_STUDIO_MODEL to its exact ID in .env.');
    return available[0]!;
  }

  async generate<T extends z.ZodType>(schema: T, name: string, system: string, input: string, model: string,
    signal?: AbortSignal, validate?: (value: z.infer<T>) => void): Promise<z.infer<T>> {
    const deadline = AbortSignal.timeout(this.options.timeoutMs);
    const combined = AbortSignal.any([deadline, ...(signal ? [signal] : [])]);
    let correction = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      combined.throwIfAborted();
      let raw: string;
      try {
        raw = await this.completion({ model, stream: true, temperature: 0.15,
          max_tokens: this.options.maxTokens,
          // LM Studio versions/templates differ: reasoning alone can be ignored
          // by the OpenAI-compatible route. Verify all compatible controls.
          reasoning: 'off', reasoning_effort: 'none', enable_thinking: false,
          chat_template_kwargs: { enable_thinking: false },
          messages: [{ role: 'system', content: system }, { role: 'user', content: input + correction }],
          response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: z.toJSONSchema(schema, { target: 'draft-7' }) } },
        }, combined);
      } catch (error) {
        if (!attempt && error instanceof Error && error.message.includes('output limit')) {
          correction = '\nThe previous answer exceeded the output token limit. Regenerate a complete, much more concise object. Use the minimum allowed array lengths, one short sentence per description and 1-2 short acceptance criteria per requirement. Keep all required fields and traceability links. Never ask questions.';
          continue;
        }
        throw error;
      }
      try {
        const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        const result = schema.parse(JSON.parse(cleaned));
        assertEcommerceContent(result);
        if (/\b(?:TBD|TBC|to be determined|ask the user|clarification question)\b/i.test(JSON.stringify(result))) throw new Error('Replace all unresolved placeholders with explicit reasonable assumptions.');
        validate?.(result);
        return result;
      } catch (error) {
        const reason = error instanceof z.ZodError ? error.issues.map(x => `${x.path.join('.')}: ${x.message}`).join('; ') : error instanceof Error ? error.message : String(error);
        await this.options.onInvalidOutput?.(name, raw, reason);
        if (attempt) throw new Error(`LM Studio could not produce a valid ${name} after automatic repair: ${reason.slice(0, 1500)}`);
        correction = `\nAutomatic validation rejected the previous attempt: ${reason.slice(0, 1800)}. Generate a complete corrected object. Make reasonable assumptions; never ask the user questions.`;
      }
    }
    throw new Error('Generation failed.');
  }

  private completion(body: unknown, signal: AbortSignal): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = new URL(`${this.options.baseURL}/chat/completions`);
      const payload = JSON.stringify(body);
      const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.options.apiKey}`, 'Content-Length': Buffer.byteLength(payload) },
      }, response => {
        let buffer = '', content = '', total = 0, finish = '', done = false;
        const isStream = response.headers['content-type']?.includes('text/event-stream');
        const fail = (error: Error) => { reject(error); response.destroy(); };
        const consume = (event: string) => {
          const data = event.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n').trim();
          if (!data) return;
          if (data === '[DONE]') { done = true; return; }
          const result = JSON.parse(data);
          if (result.error) throw new Error(`LM Studio: ${String(result.error.message || result.error).slice(0, 600)}`);
          const choice = result.choices?.[0];
          if (typeof choice?.delta?.content === 'string') content += choice.delta.content;
          if (choice?.finish_reason) finish = choice.finish_reason;
        };
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          total += Buffer.byteLength(chunk);
          if (total > 4_000_000) return fail(new Error('Model response exceeded the 4 MB safety limit.'));
          buffer += chunk;
          if (response.statusCode !== 200 || !isStream) return;
          buffer = buffer.replace(/\r\n/g, '\n');
          let boundary;
          try { while ((boundary = buffer.indexOf('\n\n')) >= 0) { consume(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2); } }
          catch (error) { fail(new Error(`Invalid LM Studio stream: ${error instanceof Error ? error.message : error}`)); }
        });
        response.on('error', reject);
        response.on('aborted', () => reject(new Error('LM Studio disconnected before completing the response.')));
        response.on('end', () => {
          try {
            if (response.statusCode !== 200) {
              let message = buffer.slice(0, 600);
              try { message = JSON.parse(buffer).error?.message || message; } catch { /* retain HTTP body */ }
              throw new Error(`LM Studio HTTP ${response.statusCode}: ${message}`);
            }
            if (isStream) { if (buffer.trim()) consume(buffer); if (!done && !finish) throw new Error('LM Studio returned an incomplete stream.'); }
            else { const parsed = JSON.parse(buffer); content = parsed.choices?.[0]?.message?.content ?? ''; finish = parsed.choices?.[0]?.finish_reason ?? ''; }
            if (finish === 'length') throw new Error('LM Studio reached the output limit. Increase LM_STUDIO_MAX_TOKENS and the loaded model context length, then retry.');
            if (!content.trim()) throw new Error('LM Studio returned no answer. Use a chat model with structured-output support.');
            resolve(content);
          } catch (error) { reject(error); }
        });
      });
      request.on('error', error => reject(signal.aborted
        ? new Error(signal.reason?.name === 'TimeoutError' ? 'LM Studio generation timed out. Keep the model loaded and retry, or increase LM_STUDIO_TIMEOUT_MS.' : 'Generation cancelled.')
        : new Error(`LM Studio connection failed: ${error.message}`)));
      request.end(payload);
    });
  }
}
