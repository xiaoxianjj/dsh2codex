import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

test('Windows installer logic with a simulated platform and CRLF, including uninstall',t=>{
  const base=mkdtempSync(join(tmpdir(),'DSH 中文 & MCP-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const app=join(base,'DeepSeek Harness')
  const runtime=join(app,'resources','runtime','primary-runtime')
  const profile=join(base,'profiles','desktop')
  const name='dsh-codex-mcp',manifest=join(profile,'package.json'),lock=join(profile,'pnpm-lock.yaml')
  const original={dependencies:{existing:'1'},dsh:{profile:{bundles:['existing']}}}
  const yaml="lockfileVersion: '9.0'\r\nimporters:\r\n  .:\r\n    dependencies:\r\n      existing:\r\n        specifier: '1'\r\n        version: '1'\r\n"
  mkdirSync(runtime,{recursive:true})
  mkdirSync(profile,{recursive:true})
  writeFileSync(join(runtime,'runtime.json'),JSON.stringify({desktopVersion:'0.3.0-rc.2'}))
  writeFileSync(manifest,JSON.stringify(original))
  writeFileSync(lock,yaml)
  const installer=join(base,'setup.mjs')
  const files=['package.json','client.js','index.mjs','icon.svg','cordis.patch.yml','src']
  for(const key of files)cpSync(resolve(key),join(base,name,key),{recursive:true})
  const hashes=Object.fromEntries(['package.json','index.mjs','client.js'].map(k=>[k,hash(k)]))
  function hash(k){return createHash('sha256').update(readFileSync(k)).digest('hex')}
  writeFileSync(installer,readFileSync('scripts/setup.mjs','utf8').replace('/*@MANIFEST@*/{}',JSON.stringify(hashes)))
  function run(...args) {
    const r=spawnSync(process.execPath,['--input-type=module','-e',
      'Object.defineProperty(process,"platform",{value:"win32"});await import('+JSON.stringify(pathToFileURL(installer).href)+')',installer,...args],
      {env:{...process.env,DSH_HOME:base,DSH_APP:app},encoding:'utf8'})
    assert.equal(r.status,0,r.stderr)
  }
  run()
  run()
  const link=join(profile,'node_modules',name)
  assert.ok(existsSync(join(link,'client.js')))
  assert.deepEqual(JSON.parse(readFileSync(manifest)).dsh.profile.bundles,['existing',name])
  run('--remove')
  assert.ok(!existsSync(link))
  assert.deepEqual(JSON.parse(readFileSync(manifest)),original)
  assert.equal(readFileSync(lock,'utf8'),yaml)
})
import { createHash } from 'node:crypto'
