import { createApplication } from '../src/platform/server';
import { ProjectStore } from '../src/platform/store';
import { fixture } from '../tests/fixture';
import { LmStudioClient } from '../src/mastra/lm-studio';

class TestClient extends LmStudioClient {
  override async resolveModel() { return 'controlled-browser-test'; }
}
const app=await createApplication({store:new ProjectStore(process.env.SE_PROJECT_BROWSER_DATA_DIR!),client:new TestClient(),generate:async(idea,{onProgress,signal})=>{
  await onProgress({stage:2,total:7,label:'Writing functional requirements',detail:'Controlled browser-test generation'});
  await new Promise(resolve=>setTimeout(resolve,400));signal.throwIfAborted();return {...fixture(),idea};
}});
app.server.listen(4129,'127.0.0.1',()=>console.log('BROWSER_TEST_READY'));
