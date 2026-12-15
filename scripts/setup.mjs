// Add one local DSH bundle. Do not re-resolve any of the user's other plugins.
import { join,dirname,resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash,randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, mkdtempSync, renameSync, symlinkSync, realpathSync, lstatSync, unlinkSync } from 'node:fs'
const name='dsh-codex-mcp'
const version='1.0.0'
const hashes=/*@MANIFEST@*/{}
const folder=dirname(fileURLToPath(import.meta.url))
const win=process.platform==='win32'
const app=process.env.DSH_APP||(win?join(process.env.LOCALAPPDATA,'Programs','DeepSeek Harness'):'/Applications/DeepSeek Harness.app/Contents')
const home=resolve(process.env.DSH_HOME||join(homedir(),'.dsh'))
const profile=join(home,'profiles','desktop')
const file=join(profile,'package.json')
const link=join(profile,'node_modules',name)
const source=join(folder,name)
const dest=join(home,'local-plugins',name,version)
const ref='link:../../local-plugins/'+name+'/'+version
const read=path=>readFileSync(path,'utf8')
const json=path=>JSON.parse(read(path).replace(/^\uFEFF/,''))
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
function check(ok,why){if(!ok)throw Error(why)}
function verify(dir) {
  check(hashes['package.json'],'请使用 ZIP 内的安装器。')
  for(const [key,expected] of Object.entries(hashes)) {
    const path=join(dir,key)
    check(lstatSync(path).isFile()&&hash(path)===expected,'插件校验失败，请重新解压。')
  }
}
function prepare() {
  verify(source)
  if(!existsSync(dest)) {
    mkdirSync(dirname(dest),{recursive:true,mode:0o700})
    const tmp=mkdtempSync(join(dirname(dest),'install-'))
    for(const key of Object.keys(hashes)) {
      mkdirSync(dirname(join(tmp,key)),{recursive:true})
      copyFileSync(join(source,key),join(tmp,key))
    }
    verify(tmp)
    renameSync(tmp,dest)
  }
  verify(dest)
}
function patchLock(data,remove) {
  const eol=data.includes('\r\n')?'\r\n':'\n'
  const entry=['      '+name+':','        specifier: '+ref,'        version: '+ref,''].join(eol)
  if(remove) {
    check(data.includes(entry),'依赖记录已改变，请在 DSH 插件管理中核对。')
    return data.replace(entry,'')
  }
  check(!data.includes(name+':')&&/^lockfileVersion: ['"]?9\.0/m.test(data),'已有同名记录或不支持的依赖格式，未修改。')
  const deps=/^  \.:(?:\r?\n)    dependencies:\r?\n/m
  if(deps.test(data))return data.replace(deps,match=>match+entry)
  const empty=/^  \.: \{\}\r?\n/m
  check(empty.test(data),'无法识别桌面插件记录，未修改。')
  return data.replace(empty,'  .:'+eol+'    dependencies:'+eol+entry)
}
function atomic(path,data) {
  const tmp=path+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,data,{mode:0o600,flag:'wx'})
  renameSync(tmp,path)
}
function setup(remove) {
  check(existsSync(file),'请先安装并启动一次 DSH 桌面版。')
  const runtime=json(join(app,win?'resources':'Resources','runtime','primary-runtime','runtime.json'))
  check(['0.3.0-rc.1','0.3.0-rc.2'].includes(runtime.desktopVersion),'请使用 DSH 0.3.0-rc.1 或 rc.2。')
  const raw=read(file)
  const meta=json(file)
  const bundles=meta.dsh?.profile?.bundles
  check(Array.isArray(bundles),'DSH 桌面配置不完整。')
  meta.dependencies??={}
  if(meta.dependencies[name]||existsSync(link)||bundles.includes(name)) {
    check(meta.dependencies[name]===ref&&lstatSync(link).isSymbolicLink()&&realpathSync(link)===realpathSync(dest),'存在其他来源的同名插件，请在 DSH 核对。')
    verify(dest)
    if(!remove) {
      check(bundles.includes(name),'插件已安装，请在 DSH 中启用。')
      console.log('插件已安装。')
      return
    }
    delete meta.dependencies[name]
    meta.dsh.profile.bundles=bundles.filter(n=>n!==name)
  } else {
    if(remove){console.log('未安装。');return}
    prepare()
    meta.dependencies[name]=ref
    bundles.push(name)
  }
  const changes=[]
  for(const rel of ['pnpm-lock.yaml','node_modules/.pnpm/lock.yaml']) {
    const path=join(profile,rel)
    if(!existsSync(path))continue
    const old=read(path)
    if(remove&&!old.includes(name+':')) continue
    changes.push({path,rel,old,next:patchLock(old,remove)})
  }
  changes.push({path:file,rel:'package.json',old:raw,next:JSON.stringify(meta,null,2)+'\n'})
  const backups=join(home,'backups')
  mkdirSync(backups,{recursive:true,mode:0o700})
  const backup=mkdtempSync(join(backups,'before-dsh-codex-mcp-'))
  for(const {path,rel} of changes) {
    check(lstatSync(path).isFile(),'配置路径异常，未修改。')
    mkdirSync(dirname(join(backup,rel)),{recursive:true})
    copyFileSync(path,join(backup,rel))
  }
  console.log('DSH 配置备份',backup)
  const applied=[]
  mkdirSync(dirname(link),{recursive:true})
  if(!remove)symlinkSync(dest,link,win?'junction':'dir')
  try {
    for(const item of changes) {
      check(read(item.path)===item.old,'DSH 正在更新插件，请稍后重试。')
      atomic(item.path,item.next)
      applied.unshift(item)
    }
    if(remove)unlinkSync(link)
    else verify(link)
  }catch(e){
    for(const {path,old,next} of applied)if(read(path)===next)atomic(path,old)
    if(!remove)unlinkSync(link)
    throw e
  }
  console.log(remove?'已移除 DSH 插件，请重新打开 DSH。':'安装成功。重新打开 DSH，选择侧栏中的 Codex MCP。')
}
try {setup(process.argv[2]==='--remove')}catch(e){console.error('操作未完成。',e.message);process.exitCode=1}
