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

## التحقق المحلي
- `npm run build`: نجح، وتم توليد مسارات Next الإنتاجية.
- `npm run lint`: ناجح.
- `npm run typecheck`: ناجح.
- `npm test`: **175/175** اختبارًا ناجحًا (13 ملفًا).
- `node scripts/verify-stock-projection-ui.js`: **19/19**.
- `node scripts/verify-csp-strict.js`: **16/16**.
- `node scripts/verify-pro-admin-ui.js`: **15/15**.
- `node scripts/verify-actions-dispatch.js`: **22/22**.
- `node scripts/verify-static-headers.js`: **49/49**.
- `python scripts/verify-ci-config.py`: **45/45**.
- `python scripts/verify-actions-args.py`: 243 pAct · 90 data-act · 204 اسمًا فريدًا · صفر eval.
- `node scripts/verify-schema-drift.js --repo`: **32/32**.
- `bash -n scripts/verify-sql-live.sh`: ناجح.
- **فحص SQL التنفيذي لم يُشغّل**: `psql` غير مثبت؛ تشغيل `scripts/verify-sql-live.sh` تعذّر بإنشاء قاعدة الاختبار. يجب أن تنفذه CI ذات PostgreSQL 17 قبل أي نشر/تطبيق.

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