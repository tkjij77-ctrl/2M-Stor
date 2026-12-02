# خطة تطوير 2M-Stor — سجل التنفيذ الحالي

## الهدف من هذه الجولة
تجهيز الواجهة وقاعدة البيانات لإغلاق الوصول المباشر إلى `public.items`، من دون تنفيذ تغييرات على الإنتاج قبل نشر النسخة الجديدة والتحقق منها.

## التعديلات المنفذة
- `web/cloud.js`: الأصناف تُقرأ من `items_public`/`items_staff` فقط، وتُكتب عبر RPC فقط. لا يوجد fallback للجدول الخام. أُزيل الاشتراك من المتصفح في Realtime للجدول الخام، واستُبدل تحديث الأصناف بسحب الإسقاط المناسب كل 45 ثانية أثناء ظهور الصفحة واتصالها.
- `lib/sync/outbox.ts`: إزالة fallback للقراءة والكتابة المباشرتين على `items`؛ فشل RPC يُصنّف ويظهر في آلية فشل الطابور وإعادة المحاولة.
- `lib/hooks/useShop.ts` و`app/product/[id]/page.tsx`: إزالة fallback العام والموظف إلى `items`، وتحديث بيانات الأصناف من الإسقاطات.
- `lib/sync/realtime.ts`: إزالة الاشتراك بالعميل في تغييرات `items`.
- `supabase/post_deploy/20261109120000_t76b_close_raw_items_read.sql`: إعداد إغلاق قابل لإعادة التشغيل، مع حراس توافر الإسقاطات والدوال، وسحب القراءة/الكتابة الجدولية، وحصر تنفيذ دوال الأصناف/سلة المحذوفات للمستخدمين المسجلين، والتحقق قبل/بعد التنفيذ.
- `scripts/verify-sql-live.sh`: إضافة فحوص T7.6/ب على قاعدة الاختبار المؤقتة، بما في ذلك منع العميل من الحذف عبر الدالة المحروسة.
- `scripts/verify-schema-drift.js`, `docs/sync.md`, `tests/unit/*`: توثيق التزامن الجديد واختبارات تمنع fallback أو اشتراك العميل في الجدول الخام.

## التحقق على فرع `security/close-raw-items-read`
- `npm run build`: ناجح محليًا وعلى CI.
- `npm run lint` و`npm run typecheck`: ناجحان محليًا وعلى CI.
- `npm test`: **175/175** اختبارًا ناجحًا محليًا وعلى CI (13 ملفًا).
- `node scripts/verify-stock-projection-ui.js`: **19/19**، ونجح فحص `ui-verify` على CI.
- `node scripts/verify-csp-strict.js`: **16/16**.
- `python scripts/verify-ci-config.py`: **45/45**.
- `python scripts/verify-actions-args.py`: 243 pAct · 90 data-act · 204 اسمًا فريدًا · صفر eval.
- `node scripts/verify-schema-drift.js`: **32/32**.
- PostgreSQL 17: تعذّر إنشاء قاعدة الاختبار محليًا، لكن مهمة `db-verify` في GitHub Actions نجحت، وشغّلت فحص SQL التنفيذي بما فيه قسم T7.6/ب.
- كشف فحص Actions الأول 9 ثغرات انتقالية (high/critical) في الاعتماديات؛ عولجت في `package-lock.json` بتحديثات متوافقة عبر `npm audit fix` من دون ترقية الحزم العليا. فحص `npm audit --audit-level=high`: صفر ثغرات.
- Pull Request **#10**: نجحت الجولة الثانية من CI بالكامل، **8/8 مهام** (build، lint/typecheck، test، security-audit، db-verify، ui-verify، e2e، Supabase lint). طلب الدمج جاهز للمراجعة، ولم يُدمج.

## Supabase الإنتاجية — قراءات فقط، لم تتغير
- `items_public` و`items_staff` موجودتان، وصلاحيات القراءة الأساسية مناسبة.
- `anon` و`authenticated` ما زالا يملكان SELECT على `public.items`؛ لذلك لم يُطبق ملف post-deploy.
- بعض دوال الأصناف وسلة المحذوفات تمنح `EXECUTE` لـ`anon` حاليًا. الإغلاق الجديد يسحبها من `anon` ويُبقيها لـ`authenticated`، وتبقى حواجز الدور داخل الدوال.
- لم تُجرَ أي كتابة أو ترحيل على قاعدة الإنتاج.

## ما يلزم قبل الإغلاق النهائي
1. اجتياز `scripts/verify-sql-live.sh` في CI/بيئة PostgreSQL 17 بعد هذا التعديل.
2. نشر نسخة الواجهة المعدلة على الاستضافة المستخدمة والتحقق عمليًا من المتجر والكاشير وتحديث الأصناف. لا يوجد ما يثبت أن النشر تم.
3. بعدها فقط، مراجعة ملف `supabase/post_deploy/20261109120000_t76b_close_raw_items_read.sql` وتطبيقه على الإنتاج في توقيت مناسب.
4. إعادة قراءة الامتيازات الحية واختبار طلبات `anon` و`authenticated`، ثم تحديث هذا السجل بنتيجة ما بعد النشر.

> **لم يتم تنفيذ الترحيل على الإنتاج.** نشر الواجهة أولًا شرط، لأن الواجهة القديمة قد تعتمد على صلاحية الجدول التي سيُغلقها الترحيل.