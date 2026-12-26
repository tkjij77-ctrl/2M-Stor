import { chromium } from 'playwright';
import fs from 'node:fs';
const seed=JSON.parse(fs.readFileSync('lib/db/seed.json','utf8').replace(/^\uFEFF/,''));
const b=await chromium.launch();
async function run(w,h,tag){
  const ctx=await b.newContext({viewport:{width:w,height:h},locale:'ar-EG',deviceScaleFactor:2});
  const p=await ctx.newPage(); await ctx.route('**://*.supabase.co/**',r=>r.abort());
  await p.goto('http://127.0.0.1:8080/index.html',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2400);
  await p.evaluate((seed)=>{db.length=0;seed.slice(0,1).forEach((c,ci)=>db.push({cid:1,lid:'C1',name:c.name,items:c.items.slice(0,2).map((it,ii)=>({cid:ci*10+ii,lid:'I'+ii,n:it.n,p:it.p,pn:25,q:40,qs:25,min:5}))}));
    Object.assign(settings,{store:'متجر آل السيد',phone:'01012345678',address:'المنصورة — شارع الجيش',open:'1',couponCode:'2M10',couponPct:10});saveSettings();renderAll();
    invoiceCart.push({ci:0,ii:0,qty:2}); invoiceCart.push({ci:0,ii:1,qty:1}); afterCartChange(); openCart();},seed);
  await p.waitForTimeout(1400);
  await p.screenshot({path:`_test-artifacts/40-${tag}-top.png`});
  await p.evaluate(()=>{const el=document.getElementById('proCheckout'); el.scrollTop = el.scrollHeight;});
  await p.waitForTimeout(500);
  await p.screenshot({path:`_test-artifacts/41-${tag}-bottom.png`});
  await ctx.close();
}
await run(390,844,'mob'); await run(1440,1000,'desk');
await b.close();
