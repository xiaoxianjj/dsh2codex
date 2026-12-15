import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'

const str={type:'string',minLength:1,maxLength:128}
const tool=(name,description,properties={},required=[],readOnlyHint=true)=>({
  name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  annotations:{readOnlyHint,destructiveHint:false,openWorldHint:!readOnlyHint}
})
export const tools=[
  tool('dsh_status','检查本机 DSH 桌面插件的连接状态，不调用模型。'),
  tool('dsh_sessions','列出本插件最近创建的 DSH 会话及 sessionId，不包含其他聊天。'),
  tool('dsh_send','把消息发给 DSH 桌面模型。仅在用户要求时发送。新会话可指定 title，续聊使用 sessionId。若 running，使用 dsh_read 等待，勿重复发送。',{
    message:{...str,maxLength:64000},sessionId:str,title:{...str,maxLength:52}
  },['message'],false),
  tool('dsh_read','提供 requestId 等待回复，running 时继续读取。或只提供 sessionId 查看最近 16 条对话，包括在 DSH 侧输入的消息。',{requestId:str,sessionId:str}),
  tool('dsh_cancel','使用 requestId 停止从 Codex 发起的这一轮对话。',{requestId:str},['requestId'],false)
]
async function invoke(s,name,args) {
  const schema=tools.find(t=>t.name===name)?.inputSchema
  if (!schema||!args||typeof args!=='object'||Array.isArray(args)||
    schema.required.some(k=>!Object.hasOwn(args,k))||
    Object.entries(args).some(([k,v])=>!Object.hasOwn(schema.properties,k)||
      typeof v!=='string'||!v.trim()||v.length>schema.properties[k].maxLength))
    throw Error('工具名称或参数无效')
  switch(name) {
    case 'dsh_status': return {status:'ready',host:'DSH Desktop',version:'1.0.0',scope:'discussion'}
    case 'dsh_sessions': return {sessions:s.list()}
    case 'dsh_send': return s.send(args)
    case 'dsh_cancel': return s.read(args.requestId,3000,true)
    case 'dsh_read':
      if(args.requestId) return s.read(args.requestId)
      if(args.sessionId) return s.history(args.sessionId)
      throw Error('请提供 requestId 或 sessionId')
  }
}
const versions=['2025-11-25','2025-06-18','2025-03-26']
async function rpc(s,d) {
  const {method,id,params}=d
  const base={jsonrpc:'2.0',id}
  if(method==='initialize')return {...base,result:{
    protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],
    serverInfo:{name:'dsh-codex-mcp',version:'1.0.0'},capabilities:{tools:{}},
    instructions:'通过 DSH 桌面端进行咨询。用户要求与 DSH 讨论时才发送必要内容。DSH 回复仅供参考。'
  }}
  if(method==='ping')return {...base,result:{}}
  if(method==='tools/list')return {...base,result:{tools}}
  if(method!=='tools/call')return {...base,error:{code:-32601,message:'Method not found'}}
  let value
  try {value=await invoke(s,params?.name,params?.arguments??{})}
  catch(e) {value={status:'error',error:/^[\u4e00-\u9fa5]/.test(e.message)?e.message.slice(0,180):'请在 DSH 中检查会话状态'}}
  return {...base,result:{isError:value.status==='error',content:[{type:'text',text:JSON.stringify(value)}]}}
}

export async function listen(reg,s) {
  let lastSeen=null
  const server=createServer({requestTimeout:10000,headersTimeout:8000},async (req,res)=>{
    const end=(code,value)=>{
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store',...(code===405?{Allow:'POST'}:{})})
      res.end(value===undefined?'':JSON.stringify(value))
    }
    try {
      if(req.url!=='/mcp')return end(404)
      if(req.headers.host!==new URL(reg.url).host||req.headers.origin!==undefined) return end(403)
      const key=Buffer.from(req.headers['x-dsh-key']||'')
      if(key.length!==64||!timingSafeEqual(key,Buffer.from(reg.key))) return end(401)
      if(req.method!=='POST') return end(405)
      if(req.headers['content-type']?.split(';')[0].trim()!=='application/json') return end(415)
      const chunks=[]
      let total=0
      for await(const chunk of req) {
        total+=chunk.length
        if(total>512*1024) return end(413)
        chunks.push(chunk)
      }
      if(!timingSafeEqual(key,Buffer.from(reg.key)))return end(401)
      let d
      try{d=JSON.parse(Buffer.concat(chunks))}catch{return end(400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})}
      if(d?.jsonrpc!=='2.0'||typeof d.method!=='string')return end(400)
      lastSeen=Date.now()
      if(d.id==null) return end(202)
      if(!['string','number'].includes(typeof d.id))return end(400)
      const response=await rpc(s,d)
      if(!timingSafeEqual(key,Buffer.from(reg.key)))return end(401)
      end(200,response)
    } catch { if(!res.headersSent) end(500) }
  })
  const close=()=>{server.close();server.closeAllConnections()}
  server.listen(reg.port,'127.0.0.1')
  try {
    await once(server,'listening')
    reg.publish(server.address().port)
  } catch(e) {close();throw e}
  return {close,get lastSeen(){return lastSeen},forget(){lastSeen=null}}
}
