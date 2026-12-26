import { chromium } from 'playwright';
import fs from 'node:fs';
const seed=JSON.parse(fs.readFileSync('lib/db/seed.json','utf8').replace(/^\uFEFF/,''));
const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage();
await p.goto('http://localhost:8080/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500);
await p.evaluate((seed)=>{ db.length=0; seed.forEach((c,ci)=>db.push({cid:ci+1,lid:'C'+(ci+1),name:c.name,items:c.items.map((it,ii)=>({cid:1000+ci*100+ii,lid:'I'+ci+ii,n:it.n,p:it.p,pn:25,q:40,qs:20}))})); Object.assign(settings,{store:'متجر آل السيد',phone:'01012345678',open:'1'}); renderAll(); },seed);
await p.waitForTimeout(800);
const collect = async (label) => p.evaluate((label)=>{
  const vis = e => e.offsetParent !== null || e.getClientRects().length;
  return [...document.querySelectorAll('button,a[data-act],[data-act]')].filter(vis).map(e=>({
    act: e.getAttribute('data-act')||'', label: (e.innerText||e.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim().slice(0,28),
    where: (e.closest('#proAdmin')?'admin':e.closest('#cartOverlay')?'cart-overlay':e.closest('#proCheckout')?'checkout':e.closest('header')?'header':e.closest('footer')?'footer':e.closest('#cartFab')?'fab':'body'), view: label
  }));
},label);
const all=[]; 
all.push(...await collect('home'));
for (const v of ['shop','stock']) { await p.evaluate(v=>{try{setView(v)}catch(e){}},v); await p.waitForTimeout(600); all.push(...await collect(v)); }
await p.evaluate(()=>{try{openCart()}catch(e){}}); await p.waitForTimeout(600); all.push(...await collect('cart'));
await p.evaluate(()=>{try{closeCart(); proOpenAdmin('overview')}catch(e){}}); await p.waitForTimeout(900);
for (const v of ['overview','orders','products','categories','banners','customers','settings']) { await p.evaluate(v=>{try{proAdminGo(v)}catch(e){}},v); await p.waitForTimeout(500); all.push(...await collect('admin:'+v)); }
// grouping
const byAct={}, byLabel={};
for (const x of all){ if(!x.act) continue; (byAct[x.act] ||= new Set()).add(x.where); (byLabel[x.label] ||= new Set()).add(x.act); }
const dupActs = Object.entries(byAct).filter(([a,s])=>s.size>1).map(([a,s])=>[a,[...s]]).sort((x,y)=>y[1].length-x[1].length);
const dupLabels = Object.entries(byLabel).filter(([l,s])=>s.size>1).map(([l,s])=>[l,[...s]]);
console.log('TOTAL visible actions:', all.length);
console.log('\n=== نفس الفعل في أكثر من مكان ===');
dupActs.slice(0,22).forEach(([a,s])=>console.log(`${a}  →  ${s.join(' + ')}`));
console.log('\n=== نفس النص لفعلين مختلفين ===');
dupLabels.slice(0,12).forEach(([l,s])=>console.log(`${l}  →  ${s.join(' | ')}`));
await b.close();
