import { chromium } from 'playwright';
import fs from 'node:fs';
const seed=JSON.parse(fs.readFileSync('lib/db/seed.json','utf8').replace(/^\uFEFF/,''));
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'});
const p=await ctx.newPage();
p.on('console',m=>console.log('CONSOLE',m.type(),m.text().slice(0,200)));
p.on('pageerror',e=>console.log('PAGEERROR', String(e).slice(0,300)));
await ctx.route('**://*.supabase.co/**', r=>r.abort());
await p.goto('http://127.0.0.1:8080/index.html',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
await p.evaluate((seed)=>{db.length=0;seed.slice(0,2).forEach((c,ci)=>db.push({cid:ci+1,lid:'C'+(ci+1),name:c.name,items:c.items.slice(0,3).map((it,ii)=>({cid:1000+ci*100+ii,lid:'I'+ci+'_'+ii,n:it.n,p:it.p,pn:25,q:45,qs:30,min:5}))}));
 Object.assign(settings,{store:'متجر آل السيد',phone:'01012345678',address:'المنصورة',open:'1',couponCode:'2M10',couponPct:10,shipping:20,freeShip:200});saveSettings();renderAll();},seed);
await p.waitForTimeout(600);
await p.evaluate(()=>{invoiceCart.push({ci:0,ii:0,qty:1});afterCartChange();openCart();});
await p.waitForTimeout(1200);
console.log('VISIBLE:', await p.evaluate(()=>{const c=document.getElementById('proCheckout');return {disp:c.style.display, rect:JSON.stringify(c.getBoundingClientRect()), cs:getComputedStyle(c).position, z:getComputedStyle(c).zIndex};}));
console.log('TEXT:', (await p.evaluate(()=>document.getElementById('proCheckout').innerText)).replace(/\s+/g,' ').slice(0,500));
await p.locator('#proCheckout input[placeholder*="أحمد السيد"]').fill('أحمد محمد');
await p.locator('#proCheckout input[placeholder="01012345678"]').fill('01098765432');
await p.waitForTimeout(300);
const cta = p.locator('[data-act="proSubmitOrder"]:visible').first();
console.log('CTA count', await p.locator('[data-act="proSubmitOrder"]').count());
await cta.click({force:true});
await p.waitForTimeout(3500);
console.log('AFTER:', await p.evaluate(()=>({
  invoices:(window.invoices||[]).length, last:(window.invoices||[]).slice(-1)[0],
  toasts:[...document.querySelectorAll('.toast,#toast,.pro-toast')].map(e=>e.innerText),
  body:(document.getElementById('proCheckout')||document.body).innerText.replace(/\s+/g,' ').slice(0,400),
  form: JSON.stringify(proCheckoutForm)
})));
await b.close();
