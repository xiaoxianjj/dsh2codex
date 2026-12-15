import { createServer } from 'node:http'
import { randomUUID, randomBytes } from 'node:crypto'
import { spawn,execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import assert from 'node:assert/strict'
import { checkCodex } from './check-codex.mjs'
const lab=mkdtempSync(join(realpathSync(tmpdir()),'dsh-codex 测试-'))
const home=join(lab,'dsh'),profile=join(home,'profiles','desktop'),codex=join(lab,'.codex')
const win=process.platform==='win32'
const app=process.env.DSH_APP||(win?join(process.env.LOCALAPPDATA,'Programs','DeepSeek Harness'):'/Applications/DeepSeek Harness.app/Contents')
const exe=win?join(app,'DeepSeek Harness.exe'):join(app,'MacOS','DeepSeek Harness')
const resources=join(app,win?'resources':'Resources')
const runtime=join(resources,'app.asar','dsh'),primary=join(resources,'runtime','primary-runtime')
const lib=join(runtime,'node_modules','@deepseek-ai','dsh-desktop-host','lib')
const env={HOME:lab,DSH_HOME:home,CODEX_HOME:codex,PATH:process.env.PATH,LANG:'en_US.UTF-8',ELECTRON_RUN_AS_NODE:'1',QA_KEY:randomUUID()}
for(const k of ['SystemRoot','SystemDrive','windir','ComSpec','PATHEXT','ProgramFiles','ProgramFiles(x86)','ProgramData','TMP','TEMP','TMPDIR','SHELL']) if(process.env[k])env[k]=process.env[k]
if(win) Object.assign(env,{USERPROFILE:lab,APPDATA:join(lab,'Roaming'),LOCALAPPDATA:join(lab,'Local')})
const model=createServer(async(req,res)=>{
  const chunks=[]
  for await(const c of req) chunks.push(c)
  if(req.headers.authorization!=='Bearer '+env.QA_KEY)return res.writeHead(401).end()
  const body=JSON.parse(Buffer.concat(chunks))
  const messages=JSON.stringify(body.messages)
  const packet=(delta,finish_reason)=>'data: '+JSON.stringify({id:'test',object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model:body.model,choices:[{index:0,delta,finish_reason}]})+'\n\n'
  const content=body.tools?.length?'TOOLS_ENABLED':messages.includes('QA_TEST_2')&&messages.includes('QA_TEST_1')?'TWO':messages.includes('QA_TEST_1')?'ONE':'NO_MESSAGE'
  res.writeHead(200,{'content-type':'text/event-stream'})
  res.end(packet({role:'assistant',content},null)+packet({},'stop')+'data: [DONE]\n\n')
})
model.listen(0,'127.0.0.1')
await once(model,'listening')
mkdirSync(profile,{recursive:true})
const pkg=join(profile,'package.json')
writeFileSync(pkg,JSON.stringify({name:'dsh-profile-desktop',private:true,dependencies:{},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@deepseek-ai/dsh-desktop-host']}}}))
writeFileSync(join(profile,'pnpm-workspace.yaml'),'packages:\n  - .\nnodeLinker: hoisted\nautoInstallPeers: false\n')
writeFileSync(join(profile,'cordis.yml'),'[]\n')
writeFileSync(join(profile,'cordis.patch.yml'),`- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: openai
    model: deepseek-flash
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      openai:
        apiKeyEnv: QA_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:${model.address().port}/v1
        models:
          - id: deepseek-flash
            name: Test
            input: [text]
            contextWindow: 120000
            maxTokens: 3700
        compat:
          supportsDeveloperRole: false
`)
const cli=(...args)=>execFileSync(exe,['--expose-internals',join(lib,'cli.js'),'plugin','--profile','desktop',...args],{env,cwd:lab,timeout:90000,stdio:'inherit'})
const setup=(...args)=>execFileSync(join(primary,'dependencies','node','bin',win?'node.exe':'node'),[resolve('dist/setup.mjs'),...args],{env:{...env,DSH_APP:app},cwd:lab,stdio:'inherit'})
const bundles=()=>JSON.parse(readFileSync(pkg)).dsh.profile.bundles
let child
async function launch(fn){
  child=spawn(exe,['--expose-internals',join(lib,'index.js'),runtime,profile,primary],{cwd:profile,env,stdio:['ignore','ignore','inherit','ipc']})
  const secret=randomBytes(32).toString('base64url')
  const exit=once(child,'exit')
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Desktop Host timeout')),30000).unref()
    child.on('message',m=>{
      if(m.type==='starting')child.send({type:'desktop-auth',secret})
      if(m.type==='ready'){clearTimeout(timer);resolve(new URL(m.url))}
      if(m.type==='fatal')reject(Error('Host error'))
    })
    exit.then(()=>reject(Error('Host exited early')))
  })
  const control=async op=>{
    const method='codex-mcp/control'
    const res=await fetch(new URL('/api/'+method,url),{method:'POST',headers:{origin:url.origin,cookie:'dsh-desktop-session='+secret,'content-type':'application/json'},body:JSON.stringify({type:'client-request',method,rpcId:randomUUID(),payload:{op}})})
    assert.equal(res.status,200)
    const {result}=await res.json()
    assert.ok(result.ok&&!result.value.error,result.value.error)
    return result.value
  }
  await fn(control,url,secret)
  child.send({type:'shutdown'})
  assert.equal((await Promise.race([exit,new Promise((_,reject)=>setTimeout(()=>reject(Error('shutdown timeout')),12000).unref())]))[0],0)
}
try {
  if(process.env.DSH_NATIVE)cli('add','--offline','--ignore-scripts',resolve('dist/dsh-codex-mcp-1.0.0.tgz'))
  else setup()
  assert.ok(bundles().includes('dsh-codex-mcp'))
  let sessionId,address
  await launch(async(control,url,secret)=>{
    const state=await control('status')
    address=state.url
    assert.equal(state.registration,'absent')
    assert.equal((await fetch(address)).status,401)
    assert.equal((await control('register')).registration,'registered')
    console.log('DSH ready, registered, unauthorized requests rejected')
    await checkCodex(codex,lab,async call=>{
      assert.equal((await call('dsh_status')).status,'ready')
      let r=await call('dsh_send',{message:'QA_TEST_1',title:'跨端会话测试'})
      while(r.status==='running')r=await call('dsh_read',{requestId:r.requestId})
      console.log('DSH reply',r)
      assert.equal(r.reply,'ONE')
      sessionId=r.sessionId
      assert.equal((await call('dsh_sessions')).sessions[0].sessionId,sessionId)
      assert.equal((await call('dsh_read',{sessionId:'unknown'})).status,'error')
    })
    if(process.env.DSH_VISUAL)await (await import('./visual.mjs')).checkUI(url,secret)
  })
  await launch(async control=>{
    assert.equal((await control('status')).url,address)
    await checkCodex(codex,lab,async call=>{
      let r=await call('dsh_send',{sessionId,message:'QA_TEST_2'})
      while(r.status==='running')r=await call('dsh_read',{requestId:r.requestId})
      assert.equal(r.reply,'TWO',JSON.stringify(r))
      assert.deepEqual((await call('dsh_read',{sessionId})).messages.map(m=>m.text),['QA_TEST_1','ONE','QA_TEST_2','TWO'])
    })
    assert.equal((await control('revoke')).registration,'absent')
  })
  if(process.env.DSH_NATIVE)cli('remove','dsh-codex-mcp')
  else setup('--remove')
  assert.ok(!bundles().includes('dsh-codex-mcp'))
  console.log('OK: install, native turns, Codex, persistence, revoke, uninstall')
}finally{
  if(child?.exitCode===null)child.kill()
  model.close()
  rmSync(lab,{recursive:true,force:true,maxRetries:3})
}
