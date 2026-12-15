import { homedir } from 'node:os'
import { join } from 'node:path'
import { registration } from './src/registration.mjs'
import { sessions } from './src/sessions.mjs'
import { listen } from './src/mcp.mjs'

export const name='dsh-codex-mcp'
export const inject=['sessionController','workspaceRegistry','connection']
export function desktop(entry,platform) {
  return ['win32','darwin'].includes(platform)&&
    entry?.replaceAll('\\','/').toLowerCase().endsWith('/@deepseek-ai/dsh-desktop-host/lib/index.js')
}

export async function apply(ctx) {
  if(!desktop(process.argv[1],process.platform))return
  const dir=join(process.env.DSH_HOME||join(homedir(),'.dsh'),name)
  let reg,s,mcp,failure,disposed=false
  ctx.effect(()=>()=>{disposed=true;mcp?.close();s?.dispose()},'DSH Codex MCP')
  try {
    reg=registration(dir,process.env.CODEX_HOME||join(homedir(),'.codex'))
    s=sessions(ctx,dir)
    mcp=await listen(reg,s)
    if(disposed){mcp.close();return}
  } catch(e) {
    failure=e.code==='EADDRINUSE'?'MCP 端口被占用，请关闭重复的 DSH 实例后重启':'MCP 未启动，请检查 DSH 配置目录权限'
    ctx.logger.warn(failure)
  }
  const method='codex-mcp/control'
  ctx.connection.fetch.register({
    path:'/api/'+method,methods:['POST'],requestBody:'buffered',
    async fetch(request) {
      if(request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return new Response(null,{status:415})
      const body=await request.text()
      if(body.length>2048)return new Response(null,{status:413})
      let d
      try{d=JSON.parse(body)}catch{}
      if(d?.type!=='client-request'||d.method!==method||typeof d.rpcId!=='string')return new Response(null,{status:400})
      let value
      try {
        if(failure)throw Error(failure)
        const op=d.payload?.op
        if(op==='register')reg.register()
        else if(op==='revoke'){reg.revoke();s.stop();mcp.forget()}
        else if(op!=='status')throw Error('未知操作')
        value={url:reg.url,registration:reg.status(),handoff:reg.handoff,lastSeen:mcp.lastSeen,sessions:s.list()}
      } catch(e) {
        value={error:/^(Codex |MCP |[\u4e00-\u9fa5])/.test(e.message)?e.message:'操作失败，请检查本机配置目录权限'}
      }
      return Response.json({type:'server-response',rpcId:d.rpcId,result:{ok:true,value}},{headers:{'Cache-Control':'no-store'}})
    }
  })
}
