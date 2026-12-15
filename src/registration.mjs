import { randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

function read(path) {
  try { return readFileSync(path,'utf8') }
  catch (e) { if (e.code==='ENOENT') return null; throw e }
}

export function save(path,content,check) {
  const temp=path+'.'+randomUUID()+'.tmp'
  writeFileSync(temp,content,{mode:0o600,flag:'wx'})
  try {
    check?.()
    renameSync(temp,path)
  } catch (e) {
    unlinkSync(temp)
    throw e
  }
}

const header='[mcp_servers.dsh]'
const makeKey=()=>randomBytes(32).toString('hex')
const conflict=/^\s*\[\s*["']?mcp_servers["']?\s*\.\s*["']?dsh["']?\s*[.\]]/m

export function registration(dir,codexHome) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  const state=join(dir,'endpoint.json')
  const snippet=join(dir,'codex.toml')
  const target=join(codexHome,'config.toml')
  const stored=read(state)
  let {port,key}=stored===null?{port:0,key:makeKey()}:JSON.parse(stored)
  if (!Number.isInteger(port)||port<0||port>65535||!/^[a-f0-9]{64}$/.test(key)) throw Error('MCP 本地配置异常')
  const url=()=>'http://127.0.0.1:'+port+'/mcp'
  const block=()=>[header,'url = "'+url()+'"','http_headers = { "X-DSH-Key" = "'+key+'" }',''].join('\n')
  function publish(actualPort,newKey=key) {
    save(state,JSON.stringify({port:actualPort,key:newKey}))
    port=actualPort
    key=newKey
    save(snippet,block())
  }
  function inspect(text) {
    const normalized=text.replaceAll('\r\n','\n')
    const padded='\n'+normalized+'\n'
    const at=padded.indexOf('\n'+block())
    if(at!==-1) {
      const rest=padded.slice(at+1+block().length)
      // Preserve hand-edited fields. Never strand them in the preceding TOML table.
      const next=rest.split('\n').find(line=>line.trim()&&!line.trim().startsWith('#'))
      if((!next||next.trimStart().startsWith('['))&&!conflict.test(rest))return 'registered'
      return 'conflict'
    }
    if(/^\s*["']?mcp_servers["']?\s*(?:=|\.\s*["']?dsh["']?\s*[.=])/m.test(text))return 'conflict'
    const table=normalized.match(/^\s*\[\s*["']?mcp_servers["']?\s*\][^\n]*\n([^[]*)/m)
    if(table&&/^\s*["']?dsh["']?\s*[.=]/m.test(table[1]))return 'conflict'
    return conflict.test(text)?'conflict':'absent'
  }
  function edit(add) {
    const raw=read(target)
    const old=raw??''
    const status=inspect(old)
    if (status==='conflict') throw Error('Codex 已有不同的 dsh 配置，未覆盖')
    if ((status==='registered')===add) return
    if (raw!==null && !lstatSync(target).isFile()) throw Error('请手动配置 Codex')
    const eol=old.includes('\r\n')?'\r\n':'\n'
    const entry=block().replaceAll('\n',eol)
    const next=add ? old+(old&&!old.endsWith('\n')?eol:'')+entry
      : old.endsWith(entry.trimEnd()) ? old.slice(0,-entry.trimEnd().length) : old.replace(entry,'').replace(block(),'')
    mkdirSync(codexHome,{recursive:true,mode:0o700})
    if (raw!==null) save(target+'.before-dsh.bak',old)
    save(target,next,()=>{
      if (read(target)!==raw) throw Error('Codex 配置已变化，请重试')
    })
  }
  return {
    get port(){return port}, get key(){return key}, get url(){return url()},
    publish, status:()=>inspect(read(target)??''),
    register:()=>edit(true),
    revoke(){edit(false); publish(port,makeKey())},
    handoff:'请将本机文件「'+snippet+'」中的 [mcp_servers.dsh] 注册到本机 Codex。请保留其他配置，不要在对话中显示密钥。注册后检查 DSH 的 MCP 工具是否可用。'
  }
}
