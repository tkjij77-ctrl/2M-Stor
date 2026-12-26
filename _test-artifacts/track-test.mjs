import { chromium } from 'playwright';
const b=await chromium.launch(); const p=await (await b.newContext({viewport:{width:900,height:1000},locale:'ar-EG'})).newPage();
await p.goto('http://localhost:8080/?order=FAKE123TOKEN',{waitUntil:'domcontentloaded'});
await p.waitForTimeout(4000);
const t=(await p.evaluate(()=>document.body.innerText)).replace(/\s+/g,' ');
console.log('HAS_TRACK_UI:', /طلب|تتبّع/.test(t) ? 'yes' : 'no');
console.log('SNIP:', t.slice(0,260));
await p.screenshot({path:'_test-artifacts/25-tracking-fake.png'});
await b.close();
