import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

await mkdir('.runtime/ecommerce-verification',{recursive:true});
const profile=await mkdtemp(resolve('.runtime/ecommerce-browser-'));
const server=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','scripts/browser-server.ts'],{windowsHide:true,env:{...process.env,SE_PROJECT_BROWSER_DATA_DIR:profile+'/data'},stdio:['ignore','pipe','pipe']});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws;const pending=new Map();let id=0;
const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));});
const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
const until=async(expression,message)=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await delay(100);}throw Error(message);};
try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Browser test server did not start')),15000);server.stdout.on('data',data=>{if(data.toString().includes('BROWSER_TEST_READY')){clearTimeout(timer);resolve();}});server.stderr.on('data',data=>process.stderr.write(data));server.on('error',reject);});
  browser=spawn(process.env.SE_PROJECT_BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=9346','--user-data-dir='+profile+'/edge','about:blank'],{windowsHide:true,stdio:'ignore'});
  browser.on('error',error=>console.error(error.message));
  let tabs;
  for(let i=0;i<80;i++){try{tabs=await(await fetch('http://127.0.0.1:9346/json')).json();if(tabs.length)break;}catch{}await delay(100);}
  assert.ok(tabs?.length,'Headless browser unavailable. Set SE_PROJECT_BROWSER_PATH to Chromium/Edge.');
  ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  ws.addEventListener('message',event=>{const result=JSON.parse(event.data);const task=pending.get(result.id);if(task){pending.delete(result.id);result.error?task.reject(Error(result.error.message)):task.resolve(result.result);}});
  await send('Page.enable');await send('Page.navigate',{url:'http://localhost:4129'});
  await until('!!document.querySelector("#idea")','Idea form did not appear');
  assert.equal(await evaluate('document.querySelectorAll("textarea").length'),1);
  assert.equal(await evaluate('document.querySelectorAll("input").length'),0);
  assert.equal(await evaluate('document.querySelectorAll(".sidebar .main-nav button").length'),2);
  assert.ok(!await evaluate('document.body.innerText.includes("Source library")'));
  await evaluate('document.querySelector("#show-saved").click()');
  await until('!document.querySelector("#saved-projects").hidden && !!document.querySelector(".empty-history")','Empty saved-project view did not appear');
  assert.ok(await evaluate('document.querySelector("#brief-panel").hidden'));
  await evaluate('document.querySelector("#show-brief").click()');
  assert.ok(!await evaluate('/Interview|Financial demo|New financial project/.test(document.body.innerText)'));
  const viewports=[];
  for(const width of [375,430,768,1024,1440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
    const size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert.ok(size.scroll<=size.width,JSON.stringify(size));viewports.push(size);
    if(width===1440)await writeFile('.runtime/ecommerce-verification/home-desktop.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    if(width===375)await writeFile('.runtime/ecommerce-verification/home-mobile.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  await evaluate('document.querySelector("#idea").value="An online store for handmade ceramics";document.querySelector("#idea").dispatchEvent(new Event("input"));document.querySelector("#idea-form").requestSubmit()');
  await until('!document.querySelector("#results").hidden','Generated results did not appear');
  assert.ok(await evaluate('document.querySelector("#brief-panel").hidden'));
  assert.ok(await evaluate('document.querySelector(".saved-status").textContent.includes("Saved automatically")'));
  assert.equal(await evaluate('[...document.querySelectorAll("[data-tab]")].filter(button=>getComputedStyle(button).display!=="none").length'),7);
  for(const heading of ['Original idea','Project overview','Objectives','Product perspective','In scope','Out of scope','Core modules','User roles & responsibilities','Assumptions','Constraints','Dependencies']) assert.ok(await evaluate(`document.querySelector('#result-content').innerText.includes(${JSON.stringify(heading)})`),`Missing overview field: ${heading}`);
  await evaluate('document.querySelector("#show-saved").click()');
  await until('!document.querySelector("#saved-projects").hidden && document.querySelectorAll(".history-item").length===1','Completed analysis was not automatically saved');
  assert.equal(await evaluate('document.querySelectorAll(".history-item").length'),1);
  assert.ok(await evaluate('document.querySelector("#results").hidden'));
  await evaluate('document.querySelector(".history-item").click()');await until('!document.querySelector("#results").hidden','Completed project did not reopen');
  assert.equal(await evaluate('document.querySelectorAll(".stats>div").length'),4);
  await evaluate('document.querySelector("[data-tab=requirements]").click()');
  assert.equal(await evaluate('document.querySelectorAll(".requirement").length'),22);
  const filtered=await evaluate('(()=>{const input=document.querySelector("#requirement-search");input.value="stock";input.dispatchEvent(new Event("input"));return document.querySelectorAll(".requirement").length})()');assert.ok(filtered>0&&filtered<22);
  await evaluate('document.querySelector("[data-tab=journeys]").click()');assert.ok(await evaluate('document.querySelector("#result-content").innerText.includes("Exceptions")'));
  for(const heading of ['User stories','Use cases','Preconditions','Main flow','Exceptions','Postconditions']) assert.ok(await evaluate(`document.querySelector('#result-content').innerText.includes(${JSON.stringify(heading)})`),`Missing scenario field: ${heading}`);
  await evaluate('document.querySelector("[data-tab=system]").click()');assert.ok(await evaluate('document.querySelector("#result-content").innerText.includes("Operational requirements")'));
  for(const heading of ['Technical requirements','Operational requirements','Data entities','Retention','System interfaces','Inputs','Outputs','Failure handling','Risks & mitigations','Proposed releases','Exit criteria','Plain-English glossary']) assert.ok(await evaluate(`document.querySelector('#result-content').innerText.includes(${JSON.stringify(heading)})`),`Missing system field: ${heading}`);
  await evaluate('document.querySelector("[data-tab=sdlc]").click()');assert.equal(await evaluate('document.querySelectorAll(".ranking").length'),5);
  assert.ok(await evaluate('document.querySelector("#result-content").innerText.includes("Project complexity")'));
  await writeFile('.runtime/ecommerce-verification/results-desktop.png',Buffer.from((await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));
  await evaluate('document.querySelector("[data-tab=uml]").click()');assert.equal(await evaluate('document.querySelectorAll(".uml-card").length'),5);
  for(let i=0;i<5;i++){await evaluate(`document.querySelectorAll('.uml-preview')[${i}].scrollIntoView()`);await until(`(()=>{const img=document.querySelectorAll('.uml-preview')[${i}];return img.complete&&img.naturalWidth>0})()`,'A UML preview failed to render');}
  await evaluate('document.querySelector("[data-diagram-zoom]").click()');assert.equal(await evaluate('document.querySelectorAll(".diagram-enlarged").length'),1);await evaluate('document.querySelector("[data-diagram-zoom]").click()');
  await evaluate('document.querySelector(".uml-card").scrollIntoView()');await delay(200);await writeFile('.runtime/ecommerce-verification/uml-desktop.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  for(const width of [375,430,768,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'UML page overflow');}
  await send('Emulation.setDeviceMetricsOverride',{width:375,height:1000,deviceScaleFactor:1,mobile:false});await evaluate('document.querySelector(".uml-card").scrollIntoView()');await delay(200);await writeFile('.runtime/ecommerce-verification/uml-mobile.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate('document.querySelector("[data-tab=srs]").click()');await until('!!document.querySelector(".srs-document")','SRS did not load');assert.ok(await evaluate('document.querySelector(".srs-document").innerText.includes("7. Verification and traceability")'));
  assert.equal(await evaluate('document.querySelectorAll(".srs-document .uml-figure img").length'),5);
  for(const width of [375,430,768,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});const size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert.ok(size.scroll<=size.width,`Results overflow: ${JSON.stringify(size)}`);}
  await send('Emulation.setDeviceMetricsOverride',{width:375,height:1000,deviceScaleFactor:1,mobile:false});await evaluate('document.querySelector("[data-tab=overview]").click();document.querySelector("#results").scrollIntoView()');
  await delay(300);await writeFile('.runtime/ecommerce-verification/results-mobile.png',Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const downloads=await evaluate('(async()=>{const projects=await(await fetch("/api/projects")).json();return Promise.all(["pdf","md","html","json","csv","zip","uml"].map(async format=>{const r=await fetch(`/api/projects/${projects[0].id}/export/${format}`);return {format,status:r.status,size:(await r.arrayBuffer()).byteLength}}))})()');assert.ok(downloads.every(d=>d.status===200&&d.size>100));
  await send('Page.reload');await until('document.querySelectorAll(".history-item").length===1','Saved history missing after reload');
  assert.ok(await evaluate('document.querySelector("#saved-projects").hidden && !document.querySelector("#brief-panel").hidden'));
  await evaluate('document.querySelector("#show-saved").click()');await until('!document.querySelector("#saved-projects").hidden','Saved projects navigation failed after reload');
  for(const width of [375,430,768,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Saved projects page overflow');if(width===375||width===1440)await writeFile(`.runtime/ecommerce-verification/saved-${width}.png`,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
  await evaluate('document.querySelector(".history-item").click()');await until('!document.querySelector("#results").hidden','Saved project did not reopen');
  await evaluate('document.querySelector("#new-project").click()');assert.equal(await evaluate('document.querySelector("#idea").value'),'');assert.ok(await evaluate('!document.querySelector("#brief-panel").hidden && document.querySelector("#results").hidden'));
  await evaluate('document.querySelector("#show-saved").click()');assert.equal(await evaluate('document.querySelectorAll(".history-item").length'),1);
  console.log(JSON.stringify({passed:true,viewports,requirements:22,searchResults:filtered,downloads,screenshots:'.runtime/ecommerce-verification'},null,2));
  await send('Browser.close');
}finally{ws?.close();browser?.kill();server.kill();}
