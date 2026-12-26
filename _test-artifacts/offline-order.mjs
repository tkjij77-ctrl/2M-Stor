import { chromium } from 'playwright';
import fs from 'node:fs';
const seed=JSON.parse(fs.readFileSync('lib/db/seed.json','utf8').replace(/^\uFEFF/,''));
const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1440,height:1100},locale:'ar-EG'}); const p=await ctx.newPage();
console.log('--- cloudCfg المضمّن في الصفحة ---');
p.on('console',m=>{ if(m.type()==='error') console.log('ERR:',m.text().slice(0,120)); });
await p.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200);
console.log(await p.evaluate(()=>JSON.stringify({cloud: localStorage.getItem('al_sayed_cloud')?.slice(0,220), ready: typeof cloudReady==='function' && cloudReady()})));
// قطع السحابة = محاكاة انقطاع الإنترنت
await ctx.route('**://*.supabase.co/**', r=>r.abort());
await p.evaluate((seed)=>{
  db.length=0; seed.slice(0,2).forEach((c,ci)=>db.push({cid:ci+1,lid:'C'+(ci+1),name:c.name,items:c.items.slice(0,3).map((it,ii)=>({cid:1000+ci*100+ii,lid:'I'+ci+'_'+ii,n:it.n,p:it.p,pn:25,q:45,qs:30,min:5}))}));
  Object.assign(settings,{store:'متجر آل السيد',phone:'01012345678',address:'المنصورة',open:'1',couponCode:'2M10',couponPct:10,shipping:20,freeShip:200});
  saveSettings(); renderAll();},seed);
await p.waitForTimeout(800);
await p.locator('.cart-add').nth(0).click({force:true}); await p.waitForTimeout(300);
await p.locator('.cart-add').nth(3).click({force:true}); await p.waitForTimeout(500);
await p.evaluate(()=>{try{proOpenCheckout()}catch(e){}}); await p.waitForTimeout(1200);
await p.locator('input:visible[placeholder*="أحمد السيد"]').first().fill('أحمد محمد');
await p.locator('input:visible[placeholder="01012345678"]').first().fill('01098765432');
await p.locator('select:visible').first().selectOption({index:2}).catch(()=>{});
const ar=p.locator('input:visible[placeholder*="المشاية"]'); if(await ar.count()) await ar.fill('المشاية');
await p.locator('textarea:visible').first().fill('شارع الجمهورية عمارة 12');
await p.evaluate(()=>{try{proCheckoutPick('fulfillment','delivery');proCheckoutPick('payment','cod')}catch(e){}});
await p.waitForTimeout(500);
await p.locator('[data-act="proSubmitOrder"]:visible').first().click({force:true});
await p.waitForTimeout(3500);
const res = await p.evaluate(()=>({
  invoices: (window.invoices||[]).map(i=>({no:i.no,total:i.total,token:i.token,status:i.status,items:i.items.length})).slice(-2),
  bodyHasTrack: document.body.innerHTML.includes('?order='),
  waLink: [...document.querySelectorAll('a[href*="wa.me"]')].map(a=>a.href.slice(0,120)).slice(-2),
  toast: [...document.querySelectorAll('.toast,#toast')].map(e=>e.innerText).join(' | ').slice(0,200),
}));
console.log('OFFLINE RESULT:', JSON.stringify(res,null,1));
const tok = res.invoices.at(-1)?.token;
await p.screenshot({path:'_test-artifacts/22-offline-order.png'});
// صفحة التتبّع بالتوكن الحقيقي
if(tok){
  const p2=await ctx.newPage(); await p2.goto('http://localhost:8080/?order='+tok,{waitUntil:'domcontentloaded'}); await p2.waitForTimeout(2500);
  console.log('TRACK TEXT:', (await p2.evaluate(()=>document.body.innerText)).replace(/\s+/g,' ').slice(0,400));
  await p2.screenshot({path:'_test-artifacts/23-tracking-real.png'});
}
await b.close();
