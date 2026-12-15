import { readFileSync,writeFileSync,copyFileSync,existsSync,unlinkSync,mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const name='dsh-codex-mcp'
const manifest={}
mkdirSync('dist',{recursive:true})
execFileSync('npm',['pack','--pack-destination','dist','--silent'])
const payload=['package.json','cordis.patch.yml','index.mjs','client.js','icon.svg','src/registration.mjs','src/sessions.mjs','src/mcp.mjs']
const files=payload.map(path=>{
  const rel=name+'/'+path
  mkdirSync(dirname('dist/'+rel),{recursive:true})
  copyFileSync(path,'dist/'+rel)
  manifest[path]=createHash('sha256').update(readFileSync(path)).digest('hex')
  return rel
})
writeFileSync('dist/setup.mjs',readFileSync('scripts/setup.mjs','utf8').replace('/*@MANIFEST@*/{}',JSON.stringify(manifest)))
for(const action of ['Install','Uninstall']){
  const arg=action==='Install'?'':' --remove'
  writeFileSync('dist/'+action+'-Windows.cmd',readFileSync('scripts/Install-Windows.cmd','utf8').replace('"%~dp0setup.mjs"','"%~dp0setup.mjs"'+arg).replace(/\r?\n/g,'\r\n'))
  writeFileSync('dist/'+action+'-Mac.command',readFileSync('scripts/Install-Mac.command','utf8').replace('setup.mjs','setup.mjs'+arg),{mode:0o755})
  files.push(action+'-Windows.cmd',action+'-Mac.command')
}
copyFileSync('README.md','dist/README.md')
const zip='DSH-Codex-MCP-1.0.0.zip'
if(existsSync('dist/'+zip))unlinkSync('dist/'+zip)
execFileSync('zip',['-q',zip,'setup.mjs','README.md',...files],{cwd:'dist'})
