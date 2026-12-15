import { join } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
export async function checkUI(url,secret) {
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE||join(homedir(),'.dsh/profiles/desktop/node_modules/playwright-core/index.mjs')))
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try {
    const ctx=await browser.newContext({viewport:{width:1100,height:760},permissions:['clipboard-read','clipboard-write']})
    await ctx.addCookies([{name:'dsh-desktop-session',value:secret,url:url.origin}])
    const page=await ctx.newPage()
    page.setDefaultTimeout(5500)
    page.on('pageerror',e=>console.warn('UI error',e.message.slice(0,120)))
    await page.goto(url.href)
    await page.waitForTimeout(1600)
    mkdirSync('output/playwright',{recursive:true})
    const snap=name=>page.screenshot({path:'output/playwright/'+name+'.png'})
    if(await page.getByText('继续',{exact:true}).isVisible())await page.getByText('继续',{exact:true}).click()
    await page.waitForTimeout(500)
    await snap('home')
    console.log('UI', (await page.locator('body').innerText()).slice(0,280))
    await page.getByText('Codex MCP',{exact:true}).first().click()
    await page.getByText('已注册',{exact:true}).waitFor()
    await snap('connected')
    await page.getByText('复制接入指令',{exact:true}).click()
    assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).includes('codex.toml'))
    await page.getByText('断开连接',{exact:true}).click()
    await page.getByText('确认断开',{exact:true}).click()
    await page.getByText('未注册',{exact:true}).waitFor()
    await page.setViewportSize({width:800,height:640})
    await snap('setup')
    await page.getByText('注册到 Codex',{exact:true}).click()
    await page.getByText('已注册',{exact:true}).waitFor()
    await page.locator('.dc-item').first().click()
    await page.getByText('QA_TEST_1',{exact:true}).first().waitFor()
    await snap('session')
  } finally {await browser.close()}
}
