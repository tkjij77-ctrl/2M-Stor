import { chromium } from 'playwright';
const b=await chromium.launch();
for (const [w,h,tag] of [[1440,1100,'desk'],[390,844,'mob']]) {
  const ctx=await b.newContext({viewport:{width:w,height:h},locale:'ar-EG',deviceScaleFactor:2});
  const p=await ctx.newPage(); await ctx.route('**://*.supabase.co/**',r=>r.abort());
  await p.goto('http://127.0.0.1:8080/index.html',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2300);
  await p.evaluate(()=>{sessionRole='admin';sessionUser='owner';proPreview=false;
    proStaffCache=[
      {id:'u1',username:'owner',display_name:'أحمد السيد',role:'admin',active:true,email:'owner@2m-stor.app'},
      {id:'u2',username:'mohamed',display_name:'محمد كاشير',role:'worker',active:true,email:'mohamed@example.com'},
      {id:'u3',username:'sara',display_name:'سارة',role:'worker',active:false,email:'sara@example.com'},
      {id:'u4',username:'hassan',display_name:'حسن عميل',role:'customer',active:true,email:'hassan@example.com'}];
    proOpenAdmin('workers');});
  await p.waitForTimeout(1200);
  await p.screenshot({path:`_test-artifacts/62-workers-${tag}.png`});
  await p.evaluate(()=>proOpenAdmin('security')); await p.waitForTimeout(900);
  await p.screenshot({path:`_test-artifacts/63-security-${tag}.png`});
  await ctx.close();
}
await b.close();
