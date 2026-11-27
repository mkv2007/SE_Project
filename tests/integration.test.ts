import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import JSZip from 'jszip';
import { fixture } from './fixture';
import { LmStudioClient } from '../src/mastra/lm-studio';
import { generateProject } from '../src/mastra/generation';
import { ProjectStore } from '../src/platform/store';
import { createApplication } from '../src/platform/server';

const listen = async(server: ReturnType<typeof createServer>) => { await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve)); return `http://127.0.0.1:${(server.address() as {port:number}).port}`; };
const close = (server: ReturnType<typeof createServer>) => new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
test('LM Studio protocol runs five streamed stages and repairs missing story coverage automatically', async () => {
  const d=fixture(), calls: Record<string,unknown>[]=[];
  const server=createServer(async(req,res)=>{
    if(req.url==='/v1/models'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'test-chat'},{id:'text-embedding-model'}]}));return;}
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());calls.push(body);
    const name=body.response_format.json_schema.name;
    const values:Record<string,unknown>={project_overview:d.overview,functional_requirements:{requirements:d.functionalRequirements},nonfunctional_requirements:{requirements:d.nonfunctionalRequirements},user_scenarios:{userStories:d.details.userStories.map(s=>({...s,requirementIds:s.requirementIds.filter(id=>id!=='FR-012')})),useCases:d.details.useCases.map(u=>({...u,requirementIds:u.requirementIds.filter(id=>id!=='FR-012')}))},user_story_coverage:{userStories:[{...d.details.userStories[5],id:'US-007',requirementIds:['FR-012']}]},system_specification:{...d.details,userStories:undefined,useCases:undefined}};
    res.writeHead(200,{'Content-Type':'text/event-stream'});const output=JSON.stringify(values[name]);
    // Split UTF-8/SSE data into small arbitrary network chunks, including CRLF framing.
    const payload=`data: ${JSON.stringify({choices:[{delta:{content:output.slice(0,75)}}]})}\r\n\r\ndata: ${JSON.stringify({choices:[{delta:{content:output.slice(75)},finish_reason:'stop'}]})}\r\n\r\ndata: [DONE]\r\n\r\n`;
    for(let i=0;i<payload.length;i+=29)res.write(payload.slice(i,i+29));res.end();
  });
  const url=await listen(server);
  try {
    const client=new LmStudioClient({baseURL:url+'/v1',apiKey:'test-key',model:'',timeoutMs:10000,maxTokens:7000});
    const stages:number[]=[];const result=await generateProject('An online ceramics store',{client,onProgress:p=>{stages.push(p.stage);}});
    assert.equal(result.overview.domain,'ecommerce');assert.equal(result.provenance.model,'test-chat');assert.equal(calls.length,6);assert.equal(result.details.userStories.length,7);assert.equal(result.uml?.length,5);assert.deepEqual(stages,[0,1,2,3,4,4,5,6,7]);
    for(const call of calls){assert.equal(call.stream,true);assert.equal(call.reasoning,'off');assert.equal(call.reasoning_effort,'none');assert.equal(call.enable_thinking,false);assert.deepEqual(call.chat_template_kwargs,{enable_thinking:false});assert.equal((call.messages as unknown[]).length,2);}
    const schemaRequests=calls.map(call=>(call.response_format as {json_schema:{name:string;schema:any}}).json_schema);
    const scenarioRequest=schemaRequests.find(request=>request.name==='user_scenarios')!.schema;
    assert.deepEqual(scenarioRequest.properties.userStories.items.properties.role.enum,d.overview.roles.map(role=>role.name));
    assert.ok(scenarioRequest.properties.useCases.items.properties.requirementIds.items.enum.includes('FR-012'));
  }finally{await close(server);}
});
test('invalid model JSON is repaired once and output-limit failures stay explicit', async () => {
  let count=0, truncate=false;
  const server=createServer(async(req,res)=>{for await(const _ of req){} count++;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:count===1?'not json':'{"value":"valid"}'},finish_reason:truncate?'length':'stop'}]}));});
  const url=await listen(server),client=new LmStudioClient({baseURL:url,apiKey:'test',model:'chat',timeoutMs:10000,maxTokens:7000});
  try {assert.deepEqual(await client.generate(z.object({value:z.string()}),'repair','system','idea','chat'),{value:'valid'});assert.equal(count,2);truncate=true;await assert.rejects(client.generate(z.object({value:z.string()}),'limit','system','idea','chat'),/output limit/);}finally{await close(server);}
});
test('finance-only input is rejected without calling the local model', async()=>{await assert.rejects(generateProject('A banking investment and stock trading system'),/e-commerce projects only/);});
test('a truncated answer is regenerated concisely once without substituting a fixture',async()=>{
  let calls=0,repairPrompt='';
  const server=createServer(async(req,res)=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks).toString());repairPrompt=body.messages[1].content;calls++;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'{"value":"real model protocol response"}'},finish_reason:calls===1?'length':'stop'}]}));});
  const url=await listen(server),client=new LmStudioClient({baseURL:url,apiKey:'test',model:'chat',timeoutMs:1000,maxTokens:2000});
  try{const result=await client.generate(z.object({value:z.string()}),'concise_retry','system','idea','chat');assert.equal(result.value,'real model protocol response');assert.equal(calls,2);assert.match(repairPrompt,/minimum allowed array lengths/);}finally{await close(server);}
});
test('disconnects, timeouts and cancellation do not produce partial model documents', async()=>{
  const server=createServer(async(req,res)=>{
    for await(const _ of req){}
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    res.write('data: {"choices":[{"delta":{"content":"{"}}]}\n\n');
    if(req.url==='/broken/chat/completions')res.end();
  });
  const url=await listen(server),schema=z.object({value:z.string()});
  try{
    const broken=new LmStudioClient({baseURL:url+'/broken',apiKey:'test',model:'chat',timeoutMs:500,maxTokens:2000});
    await assert.rejects(broken.generate(schema,'broken','system','idea','chat'),/incomplete stream/);
    const timed=new LmStudioClient({baseURL:url,apiKey:'test',model:'chat',timeoutMs:80,maxTokens:2000});
    await assert.rejects(timed.generate(schema,'timeout','system','idea','chat'),/timed out|aborted|disconnected/i);
    const controller=new AbortController();const operation=timed.generate(schema,'cancel','system','idea','chat',controller.signal);controller.abort();await assert.rejects(operation,/cancel|abort/i);
  }finally{server.closeAllConnections();await close(server);}
});
test('local API generates, persists and exports a project, rejects the old API and cross-origin requests',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'SE_PROJECT-ecommerce-')),store=new ProjectStore(directory);
  const app=await createApplication({store,generate:async(idea,opts)=>{await opts.onProgress({stage:3,total:7,label:'Quality requirements',detail:'Controlled integration test'});return {...fixture(),idea};}});
  const url=await listen(app.server);
  try{
    const request=(path:string,body?:unknown)=>fetch(url+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
    assert.equal((await request('/api/demo',{})).status,404);assert.equal((await request('/api/generate',{idea:'x'})).status,422);
    assert.equal((await request('/api/generate',{idea:'A ceramics store',extraInput:'not needed'})).status,422);
    assert.equal((await fetch(url+'/api/generate',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://foreign.example'},body:JSON.stringify({idea:'A ceramics store'})})).status,403);
    const response=await request('/api/generate',{idea:'A simple online ceramics store'});assert.equal(response.status,202);let job=await response.json();
    for(let i=0;i<80;i++){job=await(await request('/api/jobs/'+job.id)).json();if(job.status==='completed')break;await new Promise(r=>setTimeout(r,20));}
    assert.equal(job.status,'completed',job.error);const result=await(await request('/api/projects/'+job.resultId)).json();assert.equal(result.idea,'A simple online ceramics store');
    const projects=await(await request('/api/projects')).json();assert.equal(projects.length,1);
    for(const format of ['md','html','json','csv','pdf']){const output=await request(`/api/projects/${job.resultId}/export/${format}`);assert.equal(output.status,200);assert.ok((await output.arrayBuffer()).byteLength>100);}
    assert.equal(result.uml.length,5);
    for(const diagram of result.uml){const image=await request(`/api/projects/${job.resultId}/uml/${diagram.id}.svg`);assert.equal(image.status,200);assert.ok((await image.text()).startsWith('<svg'));}
    const srsView=await(await request(`/api/projects/${job.resultId}/srs`)).json();assert.equal((srsView.html.match(/class="uml-figure"/g)||[]).length,5);
    const zip=await JSZip.loadAsync(await(await request(`/api/projects/${job.resultId}/export/zip`)).arrayBuffer());for(const filename of ['srs.html','srs.json','srs.md','srs.pdf','traceability.csv','uml/diagrams.json','uml/use-case.svg','uml/classes.puml','uml/sequence.png'])assert.ok(zip.file(filename),filename);
    const umlZip=await JSZip.loadAsync(await(await request(`/api/projects/${job.resultId}/export/uml`)).arrayBuffer());assert.equal(Object.keys(umlZip.files).filter(name=>name.endsWith('.puml')).length,5);
    const source=await request(`/api/projects/${job.resultId}/uml/use-case.puml?download=1`);assert.equal(source.status,200);assert.ok(source.headers.get('content-disposition')?.includes('attachment'));assert.ok((await source.text()).startsWith('@startuml'));
    assert.equal((await request(`/api/projects/${job.resultId}/uml/not-a-diagram.svg`)).status,404);
    assert.equal((await request('/api/projects/00000000-0000-0000-0000-000000000000')).status,404);
  }finally{await close(app.server);await rm(directory,{recursive:true,force:true});}
});
test('interrupted jobs become explicit retryable failures after restart',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'SE_PROJECT-restart-'));const store=new ProjectStore(directory);await store.init();const id=fixture().id;
  try{await store.saveJob({id,idea:'An online store',status:'running',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),progress:{stage:1,total:7,label:'Analyzing',detail:'Generating'}});await store.recoverJobs();assert.equal((await store.getJob(id))!.status,'failed');assert.match((await store.getJob(id))!.error!,/restarted/);}finally{await rm(directory,{recursive:true,force:true});}
});
test('active and queued jobs can be cancelled without saving a project',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'SE_PROJECT-cancel-'));
  const app=await createApplication({store:new ProjectStore(directory),generate:async(_,{signal})=>{
    await new Promise((_,reject)=>{if(signal.aborted)reject(new Error('cancelled'));else signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true});});return fixture();
  }});
  const url=await listen(app.server),post=async(path:string,value:unknown={})=>(await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})).json();
  try{
    const first=await post('/api/generate',{idea:'A ceramics online store'}),second=await post('/api/generate',{idea:'A local produce marketplace'});
    assert.equal((await post('/api/jobs/'+second.id+'/cancel')).status,'cancelled');
    assert.equal((await post('/api/jobs/'+first.id+'/cancel')).status,'cancelled');
    for(let i=0;i<30;i++){const job=await(await fetch(url+'/api/jobs/'+first.id)).json();if(job.status==='cancelled')break;await new Promise(r=>setTimeout(r,10));}
    assert.deepEqual(await(await fetch(url+'/api/projects')).json(),[]);
  }finally{await app.close();await rm(directory,{recursive:true,force:true});}
});
