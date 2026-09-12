import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('C:/Users/Scott Koon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({headless:true});
const page = await browser.newPage({viewport:{width:1920,height:1080}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
await page.goto('http://127.0.0.1:5173/?stress');
await page.waitForTimeout(3000);
const samples=[];for(let i=0;i<12;i++){samples.push(await page.locator('#perf').innerText());await page.waitForTimeout(250);}
mkdirSync('work',{recursive:true});await page.screenshot({path:'work/m1.png'});writeFileSync('work/m1-results.json',JSON.stringify({samples,errors},null,2));console.log(JSON.stringify({samples,errors},null,2));await browser.close();
