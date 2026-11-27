import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { LmStudioClient } from '../src/mastra/lm-studio';
import { generateProject } from '../src/mastra/generation';
import { renderSrsMarkdown } from '../src/domain/srs';
import { renderSrsHtml } from '../src/domain/html';
import { createSrsPdf } from '../src/mastra/pdf-tool';
import { writeUmlFiles } from '../src/domain/uml-artifacts';
import { ProjectStore } from '../src/platform/store';
import { config } from '../src/mastra/config';
import { assertEcommerceContent, functionalSchema, nonfunctionalSchema, detailsSchema } from '../src/domain/schemas';

const started = Date.now();
// Preserve successful real-model stages so a later verification failure does
// not require regenerating identical validated output. No fixtures are used.
class RecordingClient extends LmStudioClient {
  constructor() { super({...config,onInvalidOutput:async(stage,raw,reason)=>{
    await mkdir('.runtime/ecommerce-verification',{recursive:true});
    await writeFile(`.runtime/ecommerce-verification/invalid-${stage}.json`,JSON.stringify({reason,raw},null,2));
    console.log(`Automatically repairing ${stage}: ${reason.slice(0,400)}`);
  }}); }
  override async generate<T extends z.ZodType>(schema:T,name:string,system:string,input:string,model:string,signal?:AbortSignal,validate?:(value:z.infer<T>)=>void):Promise<z.infer<T>> {
    const digest=(format:z.ZodType)=>createHash('sha256').update(JSON.stringify({schema:z.toJSONSchema(format),system,input,model,revision:process.env.SE_PROJECT_MODEL_REVISION})).digest('hex');
    const key=digest(schema);
    // Revalidate earlier real responses when only schema constraints tightened.
    // Both the original prompt/input/model hash and the new schema must match.
    const predecessors:Record<string,z.ZodType>={functional_requirements:functionalSchema,nonfunctional_requirements:nonfunctionalSchema};
    const acceptedKeys=[key,...(predecessors[name]?[digest(predecessors[name]!)]:[])];
    const directory='.runtime/ecommerce-verification/stages'; await mkdir(directory,{recursive:true}); const file=`${directory}/${name}.json`;
    try { const saved=JSON.parse(await readFile(file,'utf8')); if(acceptedKeys.includes(saved.key)){const value=schema.parse(saved.value);assertEcommerceContent(value);validate?.(value);console.log(`Reused validated LM Studio stage: ${name}`);return value;} } catch { /* Generate if there is no matching valid real-model result. */ }
    const value=await super.generate(schema,name,system,input,model,signal,validate);
    await writeFile(file,JSON.stringify({key,value},null,2)); return value;
  }
}
try {
  const idea = process.argv.slice(2).join(' ') || 'A simple online store for handmade ceramics';
  const document = await generateProject(idea, { client:new RecordingClient(), onProgress: progress => { console.log(`${new Date().toISOString()} [${progress.stage}/${progress.total}] ${progress.label}`); } });
  const store = new ProjectStore(config.dataDir); await store.init(); await store.saveDocument(document);
  await mkdir('.runtime/ecommerce-verification', { recursive: true });
  const markdown = renderSrsMarkdown(document);
  await writeFile('.runtime/ecommerce-verification/live.json', JSON.stringify(document, null, 2));
  await writeFile('.runtime/ecommerce-verification/live.md', markdown);
  await writeFile('.runtime/ecommerce-verification/live.html', renderSrsHtml(document));
  await writeFile('.runtime/ecommerce-verification/live.pdf', await createSrsPdf(document));
  await writeUmlFiles('.runtime/ecommerce-verification',document.uml!);
  console.log(JSON.stringify({ success: true, id: document.id, title: document.overview.title, model: document.provenance.model,
    functional: document.functionalRequirements.length, nonfunctional: document.nonfunctionalRequirements.length,
    selectedSDLC: document.lifecycle.selectedModel, seconds: Math.round((Date.now() - started) / 1000), output: '.runtime/ecommerce-verification/live.pdf' }));
} catch (error) { console.error(error); process.exitCode = 1; }
