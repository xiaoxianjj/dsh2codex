import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'

export async function checkCodex(home,work,exercise){
  const p=spawn('codex',['app-server'],{cwd:work,env:{...process.env,CODEX_HOME:home},stdio:['pipe','pipe','pipe']})
  const lines=createInterface({input:p.stdout})[Symbol.asyncIterator]()
  let seq=0
  p.stderr.resume()
  const timeout=setTimeout(()=>p.kill(),55000)
  async function rpc(method,params) {
    const id=++seq
    p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
    while(true) {
      const line=await lines.next()
      if(line.done)throw Error('Codex closed at '+method)
      const d=JSON.parse(line.value)
      if(d.id!==id)continue
      if(d.error)throw Error(method+': '+d.error.message.slice(0,200))
      return d.result
    }
  }
  try{
    await rpc('initialize',{clientInfo:{name:'dsh_mcp_test',version:'1.0'},capabilities:{experimentalApi:true}})
    p.stdin.write('{"jsonrpc":"2.0","method":"initialized"}\n')
    const {thread}=await rpc('thread/start',{cwd:work,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'})
    const threadId=thread.id
    const {data}=await rpc('mcpServerStatus/list',{threadId})
    const tools=Object.keys(data.find(s=>s.name==='dsh')?.tools??{})
    console.log('Codex MCP tools',tools)
    assert.equal(tools.length,5)
    await exercise(async(tool,args={})=>{
      const result=await rpc('mcpServer/tool/call',{threadId,server:'dsh',tool,arguments:args})
      const body=result.content??result.result?.content
      if(!body)throw Error('Tool call failed '+Object.keys(result))
      return JSON.parse(body[0].text)
    })
  }finally{clearTimeout(timeout);p.kill()}
}
