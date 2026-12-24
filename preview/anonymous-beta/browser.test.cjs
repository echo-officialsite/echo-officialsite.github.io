"use strict";
// Optional development-only browser test. No server, no deployment, all requests intercepted.
// Run with installed Playwright and trusted Chromium: node browser.test.cjs
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const sources=Object.fromEntries(["index.html","style.css","mock.js","ui.js"].map(p=>["/"+p,fs.readFileSync(path.join(__dirname,p),"utf8")]));

(async()=>{let b=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--disable-dev-shm-usage']});try{
 for(const viewport of [{width:375,height:812},{width:1440,height:900}]){
 const page=await b.newPage({viewport,serviceWorkers:'block'}), errors=[],unexpected=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',async r=>{let u=new URL(r.request().url());if(u.origin!=='https://echo-beta.invalid'||!sources[u.pathname]){unexpected.push(u.pathname);return r.abort()}let ext=u.pathname.split('.').pop();return r.fulfill({status:200,body:sources[u.pathname],contentType:{html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css'}[ext]})});
 await page.goto('https://echo-beta.invalid/index.html');
 await page.click('#create');await page.locator('#credentials').waitFor({state:'visible'});
 const id=await page.inputValue('#created-id'), secret=await page.inputValue('#created-secret');
 assert.match(id,/^[a-f0-9]{32}$/);assert.match(secret,/^[a-f0-9]{64}$/);
 await page.click('#hide-credentials');assert.equal(await page.inputValue('#created-secret'),'');
 await page.click('#admin-refresh');await page.getByText('Одобрить',{exact:true}).click();
 await page.locator('#id').fill(id);await page.locator('#secret').fill(secret);await page.locator('#lookup button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('Одобрена'));
 await page.waitForFunction(()=>!document.querySelector('#secret').value);
 await page.locator('#secret').fill(secret);await page.click('#issue');await page.locator('#invite-result').waitFor({state:'visible'});
 const iv=await page.inputValue('#new-invite');assert.match(iv,/^[a-f0-9]{64}$/);
 await page.locator('#secret').fill(secret);await page.locator('#invite').fill(iv);await page.locator('#redeem button').click();
 await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('код погашен'));
 assert.equal(await page.inputValue('#invite'),'');assert.equal(await page.inputValue('#secret'),'');
 assert.equal(await page.inputValue('#new-invite'),'');
 await page.locator('#secret').fill(secret);await page.locator('#invite').fill(iv);await page.locator('#redeem button').click();
 await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('недоступна'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 assert.equal(await page.evaluate(()=>document.cookie),'');assert.equal(await page.evaluate(()=>location.search+location.hash),'');
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 console.log('UI PASS: '+viewport.width+'px layout + synthetic full flow + replay rejection + no storage/network/URL secrets');
 await page.close();
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1;});