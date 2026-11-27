import 'dotenv/config';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import { z } from 'zod';
import { config } from '../mastra/config';
import { LmStudioClient } from '../mastra/lm-studio';
import { generateProject } from '../mastra/generation';
import { ideaSchema, type ProjectDocument, type Progress } from '../domain/schemas';
import { renderSrsMarkdown, renderTraceabilityCsv } from '../domain/srs';
import { renderSrsHtml, markdownToHtml } from '../domain/html';
import { createSrsPdf } from '../mastra/pdf-tool';
import { renderDiagramPng } from '../domain/uml-render';
import { addUmlToZip, createUmlZip } from '../domain/uml-artifacts';
import { ProjectStore, type Job } from './store';

type Generate = (idea: string, options: { signal: AbortSignal; onProgress: (p: Progress) => Promise<void> }) => Promise<ProjectDocument>;
export async function createApplication(options: { store?: ProjectStore; generate?: Generate; client?: LmStudioClient } = {}) {
  const store = options.store ?? new ProjectStore(config.dataDir);
  await store.init(); await store.recoverJobs();
  const client = options.client ?? new LmStudioClient();
  const generate = options.generate ?? ((idea, opts) => generateProject(idea, { ...opts, client }));
  const queue: Job[] = [], controllers = new Map<string, AbortController>();
  let active = false, shuttingDown = false;
  let drainPromise: Promise<void> = Promise.resolve();
  const drain = async () => {
    if (active) return;
    active = true;
    try {
      while (queue.length && !shuttingDown) {
        const job = queue.shift()!;
        if (job.status === 'cancelled') continue;
        const controller = new AbortController(); controllers.set(job.id, controller);
        job.status = 'running'; job.updatedAt = new Date().toISOString(); await store.saveJob(job);
        try {
          const document = await generate(job.idea, { signal: controller.signal, onProgress: async progress => {
            job.progress = progress; job.updatedAt = new Date().toISOString(); await store.saveJob(job);
          } });
          controller.signal.throwIfAborted(); await store.saveDocument(document);
          job.status = 'completed'; job.resultId = document.id;
        } catch (error) {
          job.status = controller.signal.aborted ? 'cancelled' : 'failed';
          // Never expose API credentials even if an upstream error echoes them.
          const message = error instanceof Error ? error.message : 'Generation failed.';
          job.error = message.split(config.apiKey).join('[redacted]').slice(0, 2400);
        } finally { controllers.delete(job.id); job.updatedAt = new Date().toISOString(); await store.saveJob(job); }
      }
    } finally { active = false; }
  };
  const json = (res: ServerResponse, data: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  const readBody = async (req: IncomingMessage) => {
    if (!req.headers['content-type']?.startsWith('application/json')) throw Object.assign(new Error('Send application/json.'), { status: 415 });
    let size = 0; const chunks: Buffer[] = [];
    for await (const chunk of req) { size += Buffer.byteLength(chunk); if (size > 32_000) throw Object.assign(new Error('Idea is too large.'), { status: 413 }); chunks.push(Buffer.from(chunk)); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }); }
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const host = req.headers.host || '';
      const allowedHost = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
      if (!allowedHost) { json(res, { error: 'Use the local application address.' }, 403); return; }
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) { json(res, { error: 'Cross-origin requests are not allowed.' }, 403); return; }
      if (req.headers['sec-fetch-site'] === 'cross-site') { json(res, { error: 'Cross-site requests are not allowed.' }, 403); return; }
      const url = new URL(req.url || '/', `http://${host}`), path = url.pathname, method = req.method || 'GET';
      const staticFiles: Record<string, [string, string]> = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
      if (method === 'GET' && staticFiles[path]) {
        const [filename, type] = staticFiles[path]!;
        const bytes = await readFile(resolve(dirname(fileURLToPath(import.meta.url)), 'public', filename));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }); res.end(bytes); return;
      }
      if (path === '/api/health' && method === 'GET') {
        try { const model = await client.resolveModel(); json(res, { connected: true, model, endpoint: config.baseURL }); }
        catch (error) { json(res, { connected: false, model: config.model, error: (error as Error).message }); }
        return;
      }
      if (path === '/api/projects' && method === 'GET') { json(res, await store.listDocuments()); return; }
      if (path === '/api/generate' && method === 'POST') {
        if (shuttingDown) { json(res, { error: 'The app is stopping. Restart it before generating a project.' }, 503); return; }
        const { idea } = z.object({ idea: ideaSchema }).strict().parse(await readBody(req));
        if (queue.filter(j => j.status !== 'cancelled').length >= 5) { json(res, { error: 'The local model queue is full. Try again after a project finishes.' }, 429); return; }
        const job: Job = { id: randomUUID(), idea, status: 'queued', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), progress: { stage: 0, total: 7, label: 'Waiting for the local model', detail: 'Your specification will be generated automatically.' } };
        await store.saveJob(job); queue.push(job); json(res, job, 202);
        if (!active) { drainPromise = drain(); void drainPromise.catch(error => console.error('Generation queue failed:', error)); } return;
      }
      const jobMatch = path.match(/^\/api\/jobs\/([a-f0-9-]{36})(\/cancel)?$/i);
      if (jobMatch) {
        const job = await store.getJob(jobMatch[1]!);
        if (!job) { json(res, { error: 'Generation job not found.' }, 404); return; }
        if (method === 'POST' && jobMatch[2]) {
          const controller = controllers.get(job.id);
          if (controller) controller.abort();
          const queued = queue.find(j => j.id === job.id);
          if (queued) queued.status = 'cancelled';
          if (['running', 'queued'].includes(job.status)) { job.status = 'cancelled'; job.updatedAt = new Date().toISOString(); await store.saveJob(job); }
          json(res, job); return;
        }
        if (method === 'GET' && !jobMatch[2]) { json(res, job); return; }
      }
      const diagramMatch=path.match(/^\/api\/projects\/([a-f0-9-]{36})\/uml\/([a-z-]+)\.(svg|png|puml)$/i);
      if(diagramMatch&&method==='GET'){
        const document=await store.getDocument(diagramMatch[1]!);
        const diagram=document?.uml?.find(item=>item.id===diagramMatch[2]);
        if(!diagram){json(res,{error:'UML diagram not found.'},404);return;}
        const format=diagramMatch[3]!,output=format==='png'?renderDiagramPng(diagram):format==='svg'?diagram.svg:diagram.source;
        res.writeHead(200,{'Content-Type':format==='svg'?'image/svg+xml; charset=utf-8':format==='png'?'image/png':'text/plain; charset=utf-8',...(format==='puml'||url.searchParams.get('download')==='1'?{'Content-Disposition':`attachment; filename="${diagram.id}.${format}"`}:{})});res.end(output);return;
      }
      const srsMatch=path.match(/^\/api\/projects\/([a-f0-9-]{36})\/srs$/i);
      if(srsMatch&&method==='GET'){const document=await store.getDocument(srsMatch[1]!);if(!document){json(res,{error:'Project not found.'},404);return;}json(res,{html:markdownToHtml(renderSrsMarkdown(document),document.uml)});return;}
      const match = path.match(/^\/api\/projects\/([a-f0-9-]{36})(?:\/export\/(md|html|json|csv|pdf|zip|uml))?$/i);
      if (match && method === 'GET') {
        const document = await store.getDocument(match[1]!);
        if (!document) { json(res, { error: 'Project not found.' }, 404); return; }
        const format = match[2]; if (!format) { json(res, document); return; }
        const markdown = renderSrsMarkdown(document);
        const formats: Record<string, () => Promise<string | Uint8Array>> = {
          md: async () => markdown, html: async () => renderSrsHtml(document),
          json: async () => JSON.stringify(document, null, 2), csv: async () => renderTraceabilityCsv(document),
          pdf: async () => createSrsPdf(document),
        };
        let output: string | Uint8Array;
        if (format === 'zip') {
          const zip = new JSZip();
          for (const [ext, make] of Object.entries(formats)) zip.file(ext === 'csv' ? 'traceability.csv' : `srs.${ext}`, await make());
          addUmlToZip(zip,document.uml!);
          output = await zip.generateAsync({ type: 'uint8array' });
        } else if(format==='uml') output=await createUmlZip(document.uml!);
        else output = await formats[format]!();
        const contentType: Record<string, string> = { md: 'text/markdown; charset=utf-8', html: 'text/html; charset=utf-8', json: 'application/json', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf', zip: 'application/zip' };
        res.writeHead(200, { 'Content-Type': format==='uml'?'application/zip':contentType[format]!, 'Content-Disposition': `attachment; filename="${format==='uml'?'ecommerce-uml.zip':`ecommerce-srs.${format}`}"` }); res.end(output); return;
      }
      json(res, { error: 'Page or endpoint not found.' }, 404);
    } catch (error) {
      const status = error instanceof z.ZodError ? 422 : (error as { status?: number }).status || 500;
      json(res, { error: error instanceof z.ZodError ? error.issues.map(i => i.message).join('; ') : status < 500 ? (error as Error).message : 'The request could not be completed. Check the app terminal.' }, status);
      if (status === 500) console.error(error);
    }
  });
  return { server, store, close: async () => {
    shuttingDown = true;
    for (const controller of controllers.values()) controller.abort();
    for (const job of queue.splice(0)) { job.status = 'cancelled'; job.updatedAt = new Date().toISOString(); await store.saveJob(job); }
    await drainPromise.catch(() => {});
    await new Promise<void>(resolve => server.close(() => resolve()));
  } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const application = await createApplication();
  application.server.on('error', error => { console.error(`Cannot start SE_PROJECT: ${error.message}`); process.exitCode = 1; });
  application.server.listen(config.port, '127.0.0.1', () => console.log(`SE_PROJECT E-commerce Requirements Generator: http://localhost:${config.port}`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void application.close().catch(error => { console.error(error); process.exitCode = 1; }); });
}
