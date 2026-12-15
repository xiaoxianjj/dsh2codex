import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { save } from './registration.mjs'

const text=parts=>parts?.filter(p=>p.type==='text').map(p=>p.text).join('\n')||''
const busy='会话正在使用，请等待当前一轮结束'
const denied='仅可访问本插件创建且未归档的会话'

export function messages(events) {
  const output=[]
  for(const {type,data} of events) {
    if(type==='user/message'&&data.source?.kind==='user')
      output.push({role:'user',text:text(data.content)})
    if(type==='assistant/message'&&!data.interrupted)
      output.push({role:'assistant',text:text(data.message?.content)})
  }
  return output.filter(m=>m.text).slice(-16).map(m=>({...m,text:m.text.slice(0,12000)}))
}

// Only accept the final answer to our own RPC, never a simultaneous desktop turn.
export function turnState(events,id) {
  let turn,owned=false,reply=''
  for(const {type,data} of events) {
    if(type==='turn/start') {
      if(owned) throw Error(busy)
      turn=data.turn
    }
    if(type==='user/message'&&data.source?.kind==='user') {
      if(data.source.rpcId!==id) throw Error(busy)
      owned=true
    }
    if(!owned||data.turn!==turn) continue
    if(type==='assistant/message'&&!data.interrupted) reply=text(data.message?.content)
    if(type==='turn/end') {
      if(data.reason?.kind!=='completed'||!reply.trim()) throw Error('本轮没有完成，请在 DSH 检查模型、登录状态和会话')
      return {reply,owned:false}
    }
  }
  return {owned}
}

export function sessions(ctx,dir) {
  const controller=ctx.sessionController, registry=ctx.workspaceRegistry
  const folder=join(dir,'discussions'), file=join(dir,'sessions.json')
  let rows=[]
  try { rows=JSON.parse(readFileSync(file,'utf8')) }
  catch(e) { if(e.code!=='ENOENT') throw e }
  const active=new Map(),jobs=new Map()
  const valid=row=>registry.get(row.workspaceId)?.sessionIds.includes(row.sessionId)
    && !registry.archivedSessionIds.includes(row.sessionId)
  const list=()=>rows.filter(valid).slice(0,100).map(({sessionId,title,updated})=>
    ({sessionId,title,updated,running:active.has(sessionId)}))
  function lookup(sessionId) {
    const row=rows.find(r=>r.sessionId===sessionId)
    if (!row||!valid(row)) throw Error(denied)
    return row
  }
  function touch(row) {
    row.updated=new Date().toISOString()
    rows=[row,...rows.filter(r=>r.sessionId!==row.sessionId)]
    save(file,JSON.stringify(rows))
  }
  async function create(title) {
    mkdirSync(folder,{recursive:true,mode:0o700})
    const w=await registry.resolveByPath(folder) || await registry.create(folder,'Codex')
    const {sessionId}=await controller.create({workspaceId:w.id})
    const row={workspaceId:w.id,sessionId,title}
    touch(row)
    await controller.rename({sessionId,title})
    return row
  }
  async function history(sessionId) {
    const row=lookup(sessionId)
    const {agent}=await controller.resolveAgent(sessionId)
    if(!agent||!valid(row)) throw Error(denied)
    return {sessionId,messages:messages(agent.session.snapshotEvents(0))}
  }
  async function prompt(job,row,message) {
    const {sessionId,requestId}=job
    const signal=AbortSignal.any([job.cancel.signal,AbortSignal.timeout(300000)])
    const {agent}=await controller.resolveAgent(sessionId)
    if(!agent||!valid(row)) throw Error(denied)
    if(agent.status==='running'||agent.inbox?.nextTurn?.length) throw Error(busy)
    const start=agent.session.seq
    const state=()=>turnState(agent.session.snapshotEvents(start),requestId)
    const tools=agent.ctx?.tools
    if(!tools?.guard||!tools.restrict) throw Error('当前 DSH 版本不支持会话工具隔离')
    const release=tools.guard(()=> 'Codex 讨论期间禁用工具')
    let restore
    try {
      signal.throwIfAborted()
      restore=tools.restrict({allow:[]})
      // Keep incoming text from triggering DSH slash skills.
      const input=message.replace(/(^|\s)\/(?=[a-z0-9-]+(?:\s|$))/gi,'$1／')
      await controller.prompt({sessionId,requestId,mode:'queue',content:[{type:'text',text:input}]},signal)
      while(true) {
        signal.throwIfAborted()
        if(!valid(row)) throw Error(denied)
        const {reply}=state()
        if(reply) return {status:'done',sessionId,requestId,reply}
        await sleep(180,undefined,{signal})
      }
    } finally {
      if(signal.aborted&&agent.status==='running') {
        try { if(state().owned) agent.cancel({kind:'user'},{keepInbox:true}) } catch {}
      }
      restore?.()
      release()
    }
  }
  let creating=false,closed=false
  async function send({message,sessionId,title}) {
    if(closed||active.size>=4||(!sessionId&&creating)) throw Error(busy)
    let row
    if(sessionId) {
      row=lookup(sessionId)
      if(active.has(sessionId)) throw Error(busy)
    } else {
      creating=true
      try { row=await create((title||message).trim().replace(/\s+/g,' ').slice(0,52)) }
      finally { creating=false }
    }
    if(closed) throw Error('插件已关闭')
    touch(row)
    const requestId=randomUUID()
    const job={sessionId:row.sessionId,requestId,cancel:new AbortController()}
    active.set(row.sessionId,job)
    jobs.set(requestId,job)
    job.promise=prompt(job,row,message).catch(e=>({
      status:job.cancel.signal.aborted?'cancelled':'error',requestId,sessionId:row.sessionId,
      error:job.cancel.signal.aborted?'请求已取消':e.name==='AbortError'?'DSH 回复超时':/^([\u4e00-\u9fa5]|DSH )/.test(e.message)?e.message.slice(0,160):'消息未完成，请在 DSH 查看会话'
    })).finally(()=>{
      active.delete(row.sessionId)
      setTimeout(()=>jobs.delete(requestId),1800000).unref()
    })
    return read(requestId,3500)
  }
  async function read(requestId,ms=18000,cancel=false) {
    const job=jobs.get(requestId)
    if(!job) throw Error('请求不存在或已过期，请用 sessionId 查看会话')
    lookup(job.sessionId)
    if(cancel) job.cancel.abort()
    let timer
    try {
      return await Promise.race([job.promise,new Promise(resolve=>{
        timer=setTimeout(()=>resolve({status:'running',sessionId:job.sessionId,requestId}),ms)
      })])
    } finally {clearTimeout(timer)}
  }
  function stop(){for(const j of active.values()) j.cancel.abort()}
  return {list,history,send,read,stop,dispose(){closed=true;stop()}}
}
