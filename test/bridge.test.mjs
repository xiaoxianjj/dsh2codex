import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { desktop } from '../index.mjs'
import { registration } from '../src/registration.mjs'
import { listen } from '../src/mcp.mjs'
import { turnState, messages, sessions } from '../src/sessions.mjs'

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'测试 空格 & Codex-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const codex=join(dir,'codex')
  mkdirSync(codex)
  return {dir,codex,target:join(codex,'config.toml'),reg:registration(dir,codex)}
}
test('Only DSH desktop hosts activate the server on Windows and macOS',()=>{
  const suffix='app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js'
  assert.ok(desktop('C:\\用户 目录\\'+suffix.replaceAll('/','\\'),'win32'))
  assert.ok(desktop('/Applications/DeepSeek Harness.app/Contents/Resources/'+suffix,'darwin'))
  assert.equal(desktop('/path/cli.js','darwin'),false)
})
for(const eol of ['\n','\r\n'])test('Register, preserve other MCP entries, revoke '+JSON.stringify(eol),t=>{
  const {reg,dir,codex,target}=fixture(t)
  const before=['[mcp_servers.dshtest]','command="example"',''].join(eol)
  writeFileSync(target,before)
  reg.publish(23111)
  reg.register()
  reg.register()
  const next=registration(dir,codex)
  assert.equal(next.status(),'registered')
  assert.equal(next.port,23111)
  assert.ok(!next.handoff.includes(next.key))
  assert.equal(readFileSync(target+'.before-dsh.bak','utf8'),before)
  next.revoke()
  assert.notEqual(reg.key,next.key)
  assert.equal(readFileSync(target,'utf8'),before)
})
test('Refuse to overwrite conflicting or user-edited configuration',t=>{
  const {reg,target}=fixture(t)
  reg.publish(23222)
  reg.register()
  const current=readFileSync(target,'utf8')
  for(const raw of ['[mcp_servers."dsh"]\nurl="example"','[mcp_servers]\ndsh={ url="example" }',current+'enabled=false\n']){
    writeFileSync(target,raw)
    assert.throws(()=>reg.register())
    assert.throws(()=>reg.revoke())
    assert.equal(readFileSync(target,'utf8'),raw)
  }
})
test('Loopback authentication, validation, notifications and key rotation',async t=>{
  const {reg}=fixture(t)
  const server=await listen(reg,{})
  t.after(()=>server.close())
  const key=reg.key
  const request=(d,headers={})=>fetch(reg.url,{method:'POST',headers:{'x-dsh-key':key,'content-type':'application/json',...headers},body:JSON.stringify({jsonrpc:'2.0',...d})})
  const data={id:1,method:'tools/list'}
  assert.equal((await request(data,{'x-dsh-key':'bad'})).status,401)
  assert.equal((await request(data,{origin:'https://example.org'})).status,403)
  assert.equal((await request({method:'notifications/initialized'})).status,202)
  assert.equal((await (await request(data)).json()).result.tools.length,5)
  const resp=await request({id:2,method:'tools/call',params:{name:'dsh_send',arguments:{message:'',path:'/'}}})
  assert.equal((await resp.json()).result.isError,true)
  reg.revoke()
  assert.equal((await request(data)).status,401)
})
const start={type:'turn/start',data:{turn:1}}
const user={type:'user/message',data:{source:{kind:'user',rpcId:'one'},content:[{type:'text',text:'question'}]}}
const answer={type:'assistant/message',data:{turn:1,message:{content:[{type:'thinking',text:'hidden'},{type:'text',text:'answer'}]}}}
const end={type:'turn/end',data:{turn:1,reason:{kind:'completed'}}}
test('Only the requested turn and visible messages are returned',()=>{
  const events=[start,user,answer,end]
  assert.equal(turnState(events,'one').reply,'answer')
  assert.throws(()=>turnState(events,'another'))
  assert.throws(()=>turnState([start,user,start,answer,end],'one'))
  assert.deepEqual(messages(events).map(m=>m.text),['question','answer'])
})
test('Stop only the active request, release guards and refuse archived sessions',async t=>{
  const {dir}=fixture(t)
  let stopped=0,released=0
  const w={id:'w',sessionIds:['s']}
  const registry={resolveByPath:()=>w,get:()=>w,archivedSessionIds:[]}
  const events=[]
  const scope=()=>()=>{released++}
  const agent={ctx:{tools:{guard:scope,restrict:scope}},session:{seq:0,snapshotEvents:()=>events},cancel:()=>{stopped++}}
  const controller={create:()=>({sessionId:'s'}),rename(){},resolveAgent:()=>({agent}),prompt(req){
    events.push(start,{...user,data:{source:{kind:'user',rpcId:req.requestId}}})
    agent.status='running'
  }}
  const s=sessions({sessionController:controller,workspaceRegistry:registry},dir)
  const pending=s.send({message:'test'})
  await new Promise(r=>setTimeout(r,30))
  await assert.rejects(s.send({sessionId:'s',message:'again'}))
  await assert.rejects(s.history('private'))
  s.stop()
  assert.equal((await pending).status,'cancelled')
  assert.equal(stopped,1)
  assert.equal(released,2)
  registry.archivedSessionIds.push('s')
  await assert.rejects(s.history('s'))
  assert.equal(s.list().length,0)
})
