# RLS — سياسات الأمان كما هي فعلًا

> هذا الملف **مُتحقَّق آليًا**: `node scripts/verify-schema-drift.js --repo`
> يفشل إن تغيّر عدد الجداول أو السياسات هنا ولم يُحدَّث الملف.
> آخر تحديث: 26 ديسمبر 2026 — بعد ترحيلات إدارة العاملين `20261226120000` وأكواد الخصم `20261226130000` وتقارير Muse `20261226140000` (`muse_report` بنطاق تواريخ · `muse_set_stock` المحروسة).

## الأرقام الحقيقية (من ملفات الترحيل لا من الذاكرة)

| البند | العدد | المصدر |
|---|---|---|
| جداول في `public` | **16** | الترحيلات كلها (7 أساس + `login_attempts` + `client_errors` + `banners` + `order_chat_links` + `telegram_config` + `telegram_admins` + `telegram_inbox`) |
| سياسات RLS | **31** | الترحيلات كلها بالترتيب (منها 3 لـ`client_errors` و2 لـ`banners` و2 لـ`coupons` و1 لـ`coupon_redemptions`) |
| دوال | **52** | منها 4 مساعدة أمنية · 4 دوال قفل دخول · `public_settings` للزائر · `client_errors_purge` · `place_store_order` · `get_order_by_token` · 8 دوال تيليجرام (`tg_*` · `admin_set_order_status`) · **`upsert_item` · `archive_all_items` (SEC-2)** · **`admin_set_profile` · `admin_profiles_with_email` · `guard_profile_privileges` (B2)** · **`coupon_check` · `coupon_redeem_prepare` · `admin_coupons` · `admin_coupon_upsert` · `admin_coupon_toggle` · `admin_coupon_delete` · `muse_report` · `muse_set_stock` · `touch_coupons` (A1/A2)** |
| مشغّلات (Triggers) | 12 | منها حارس تصعيد الدور · **`trg_profiles_guard_privileges` (B2: لا أحد يفعّل نفسه)** · **`trg_coupons_touch` (A1)** · `trg_banners_touch` · `trg_invoices_telegram` |
| فهارس | 25 | منها فهرسان نصيان عربيان · 3 لجدول محاولات الدخول · فهرس زمني لأخطاء المستخدمين · 4 لطلبات الأونلاين والبنرات |

> **الأرقام في هذا الجدول مُفحوصة آليًا صفًّا صفًّا** (`verify-schema-drift.js --repo`): لا يكفي
> أن يظهر الرقم في الملف، بل يجب أن يكون في الصف الصحيح — وهذا ما كشف تأخّر الملف عن
> إضافة `login_attempts`.

**الجداول الستة عشر:** `profiles` · `categories` · `items` · `invoices` · `invoice_items` · `settings` · `audit_log` · `login_attempts` · `client_errors` · `banners` · `order_chat_links` · `telegram_config` · `telegram_admins` · `telegram_inbox` · `coupons` · `coupon_redemptions`
— كلها عليها `enable row level security` (يُفحَص آليًا).

### `profiles.active` — «قفل الكونت» (B2 · 2026-12-26)

`active = false` يعني حسابًا موقوفًا. التنفيذ على مستوى القاعدة لا المتصفح:

| الطبقة | السلوك |
|---|---|
| `my_role()` | ترجع `null` للحساب الموقوف ⇒ **كل** سياسات RLS تُغلَق تلقائيًا (لوحة · مخزون · فواتير · إعدادات) |
| `login_gate()` | ترفض الدخول بـ`scope = 'disabled'` قبل أي محاولة (بالإيميل أو اسم المستخدم) |
| العميل | `onCloudSession` يطرده ويقول «حسابك موقوف» |
| من يغيّرها؟ | `admin_set_profile()` فقط (مدير + `audit_log` + منع إيقاف آخر مدير نشط) |
| العامل نفسه | `guard_profile_privileges` يرفض أن يفعّل نفسه أو يغيّر دوره |

**كلمة المرور لا يراها أحد** — لا المدير ولا `service_role` ولا Edge Function:
المدير يرسل رابطًا (`admin_profiles_with_email` يعطيه الإيميلات، و`resetPasswordForEmail` يرسل)،
والعامل يفتح الرابط (`PASSWORD_RECOVERY`) ويعيّن كلمته بنفسه.

### `login_attempts` — الاستثناء الوحيد: RLS مُفعَّل **وبلا سياسات عن قصد**

| البند | الحقيقة |
|---|---|
| من يقرأه/يكتبه | **لا أحد مباشرة**: `revoke all on table public.login_attempts from anon, authenticated` |
| كيف يُستخدم | فقط عبر `login_gate()` · `login_fail()` · `login_ok()` (security definer، منفَّذة بـ`owner`) |
| لماذا بلا سياسات | سياسة واحدة «للقراءة» تكفي لكشف متى/من حاول الدخول (تسريب معلومات)؛ و«للكتابة» تسمح بتلويث العدّاد وتعطيل القفل نفسه. فالحل: صفر وصول + دالة واحدة محسوبة |
| ماذا تخزّن | `username_hash = md5(lower(username))` — لا اسم ولا إيميل صريحًا · `device_id` · `ip` · `success` · `at` |
| الاحتفاظ | تنظيف تلقائي لما تجاوز **30 يومًا** عند كل فحص |

### إسقاطات القراءة — `items_public` · `items_staff` (SEC-1 · 7 نوفمبر 2026)

| الإسقاط | من يقرأه | ماذا يعطي |
|---|---|---|
| `public.items_public` | `anon` + `authenticated` | بيانات المنتج + **حالة** المخزون (`out` · `low` · `in`) و`low_qty` (العدد الحقيقي فقط عندما ≤ 3) — بلا `stock_q`/`display_qs`/`min_alert` |
| `public.items_staff` | `authenticated` فقط | كل أعمدة `items` — ويفلتر بـ`public.is_staff()` فيرجع **صفر صفوف** للعميل العادي |

**لماذا:** سياسة `items_read` صفّية لا عمودية، وكان `anon` يملك `select` على الجدول كله ⇒
`GET /rest/v1/items?select=stock_q,display_qs` يقرأ جرد المتجر كاملًا. إخفاء الرقم في الواجهة
(`availText`) لا يحمي شيئًا: البيانات كانت تُحمَّل إلى متصفح الزائر أصلًا.

**الإغلاق:** `revoke select on public.items from anon` — القراءة العامة تمرّ عبر `items_public`
حصرًا. التطبيق يختار الإسقاط بحسب الدور (`web/cloud.js` → `pullAll`)، ويسقط إلى `items` تلقائيًا
إن لم يكن الترحيل منفَّذًا بعد (فلا ينكسر المتجر بترتيب النشر).
التحقق: `bash scripts/verify-sql-live.sh` — القسم 【10】 يفتح قاعدة حقيقية ويحاول القراءة بصلاحية
`anon` فعلًا (96/96).

### الجدول `items` — مقفل تمامًا (SEC-2 · 7 نوفمبر 2026)

| العملية | المسار الوحيد المسموح |
|---|---|
| قراءة الزائر/العميل | `public.items_public` (بلا أرقام مخزون) |
| قراءة الموظف | `public.items_staff` (كل الأعمدة · صفر صفوف لغير الموظف) |
| إضافة/تعديل صنف | `public.upsert_item(p jsonb)` — `security definer` + `is_staff()` + تحقق من المدخلات |
| أرشفة الكل | `public.archive_all_items()` |
| حذف ناعم / استعادة | `soft_delete_item(id)` / `restore_item(id)` (استعادة للمدير) |

`revoke select, insert, update, delete on public.items from anon, authenticated;`

**لماذا سُحبت الكتابة أيضًا؟** لأن أي `insert/update` من PostgREST يحتاج `select` على
أعمدة الصف العائد (`return=representation`) وعلى أعمدة شرط `where` — فلا يمكن سحب
القراءة وبقاء الكتابة من المتصفح. ونقل الكتابة للدالة أفاد أمنيًا مرتين: التحقق من
الدور صار **في القاعدة**، والمدخلات (اسم فارغ · سعر سالب · كمية سالبة) تُرفض على
السيرفر لا في المتصفح.
التحقق: `bash scripts/verify-sql-live.sh` القسم 【11】 (111/111).

### `order_chat_links` — استثناء ثانٍ: RLS مُفعَّل **وبلا سياسات**

| البند | الحقيقة |
|---|---|
| من يقرأه/يكتبه | **لا أحد** من `anon`/`authenticated`: `revoke all on table public.order_chat_links` |
| كيف يُستخدم | من دالة Edge `telegram-order-bot` بمفتاح `service_role` (يتجاوز RLS) |
| لماذا بلا سياسات | يربط **محادثة تيليجرام العميل** برمز تتبّع الطلب؛ أي وصول عام = كشف محادثات العملاء |
| ماذا يخزّن | `order_token` · `chat_id` · `linked_at` — لا اسم ولا هاتف |
| هل هذا استثناء مقبول آليًا؟ | نعم — لكنه **مُقفل**: الفاحص لا يتجاوز «كل جدول عليه سياسة» إلا لجدول مذكور بالاسم هنا، ويشترط وجود `revoke` فعلًا في الترحيل |

### `telegram_config` و`telegram_admins` و`telegram_inbox` — استثناءات ثالث ورابع وخامس: RLS مُفعَّل **وبلا سياسات**

| البند | الحقيقة |
|---|---|
| من يقرأهما/يكتبهما | **لا أحد** من `anon`/`authenticated`: `revoke all on table …` في الترحيل |
| كيف يُستخدمان | المشغّل `tg_invoice_alert` ودالة Edge `telegram-order-bot` بمفتاح `service_role` (يتجاوز RLS) |
| لماذا بلا سياسات | `telegram_config` فيه **توكن البوت** و`webhook_secret`؛ أي قراءة عامة = سيطرة كاملة على البوت. و`telegram_admins` قائمة المحادثات المصرّح لها بتغيير حالات الطلبات — كشفها وتعديلها خطر مباشر |
| ماذا يخزّنان | `telegram_config`: التوكن · كود ربط المدير · سرّ الـwebhook · رابط المتجر · مفاتيح تشغيل الإشعارات. `telegram_admins`: `chat_id` · الاسم/المستخدم · وقت الإضافة — **لا أسرار** |
| التبديل | `notify_admin` · `notify_customer` · `notify_pos` في `telegram_config` (صف واحد `id = 1`) |

## السياسات جدولًا جدولًا

السياسات كانت مكتوبة **بلا `to <role>`**، وهذا كان **عطلًا حقيقيًا (N-1 ≙ N-2)**: أي سياسة
تستدعي `my_role()` تفشل للزائر بـ`permission denied for function my_role` لأن الدالة
`revoke` من `anon` — فلا يقرأ الزائر أصنافًا ولا إعدادات، فيبدو التطبيق «أوفلاين» عند كل زائر
وعميل. الإصلاح في `20260921050000_rls_anon_access.sql`:

- السياسات المتعلقة بالمستخدمين صارت `for … to authenticated` (لا تُقيَّم للزائر أصلًا)،
- ما يحتاجه الزائر فعلًا (`categories` · `items` · إعدادات المتجر) يمر عبر
  **`public_settings()`** (security definer · قائمة بيضاء بـ**22 مفتاحًا**) **وسياسة
  `settings_public_read` على الجدول بنفس القائمة** — فلا يُكشف أي مفتاح داخلي، ولا يُمنح
  الزائر تنفيذ `my_role()`.

  المفاتيح الاثنان والعشرون = **مفاتيح `mergeSettings()` في `web/cloud.js` حرفيًا**:
  `store_name` · `address` · `phone` · `footer` · `tax_pct` · `store_desc` · `return_days` ·
  `return_note` · `shipping_fee` · `free_shipping_over` · `coupon_code` · `coupon_pct` ·
  `stock_mode` · `oversell_policy` · `role_perms` ·
  `store_open` · `announce_text` · `store_logo` · `brand_color` ·
  `pay_vodafone` · `pay_instapay` · `pay_bank`
  — **مفحوصة آليًا**: يفشل الفاحص إن أضافت الواجهة مفتاحًا ولم يُضَف للقائمة (أو العكس).

  > ⚠️ **عطل حقيقي اكتُشف وأُصلح (21 سبتمبر 2026):** القائمة كُتبت أول مرة من الذاكرة
  > بأسماء لا وجود لها (`store_phone` · `store_address` · `currency`) وأغفلت
  > `footer` · `coupon_code` · `coupon_pct` · `role_perms` — أي أن الواجهة كانت ستفقد
  > التذييل والكوبون للزائر بعد الترحيل، صامتةً. والسبب الجذري: قائمة مكتوبة في SQL
  > تُوازَن بذاكرة بشرية لا بمصدر الكود. الحل: فحص آلي يقارن القائمتين.
  >
  > وثانيًا: الجدول كان سيصير مقصورًا على `to authenticated`، والواجهة تقرأه مباشرة
  > ⇒ كان الزائر سيقرأ **صفرًا** بلا خطأ. لذلك أُضيفت `settings_public_read` لنفس
  > المفاتيح: واجهة الزائر لا تتغير، وصلاحيته لا تتوسع (نفس القائمة بالضبط).
- **دوال القفل الثلاث ممنوحة للزائر عن قصد** (`login_gate` · `login_fail` · `login_ok`):
  من يحاول الدخول هو غير مسجَّل بالتعريف، فلو مُنعت الدوال لانهار القفل. وهي لا تكشف شيئًا:
  تُرجع `allowed`/`locked_seconds`/`attempts_left` فقط، والقفل نفسه محسوب داخل الجدول المحجوب.

### `client_errors` — سجل أخطاء متصفحات المستخدمين (T5.3)

| العملية | من | القاعدة |
|---|---|---|
| INSERT | أي زائر · مسجَّل | مفتوح — لا يمكن التقاط عطل قبل تسجيل الدخول بغير ذلك |
| SELECT | المدير فقط | `profiles.role = 'admin'` |
| DELETE | المدير فقط | تنظيف السجل (أو `client_errors_purge(days)`) |
| UPDATE | لا أحد | `revoke update` — سجل يُلحق ولا يُعدَّل (سلامة الأدلة) |

> لا يحتوي الجدول أي كلمة مرور أو مفتاح: الرسالة والمسافة والمتصفح فقط، وسقف 300 حرف
> للرسالة داخل التطبيق. الهدف: ألّا يختفي عطل المتصفح بلا أثر، بلا كشف بيانات المستخدمين.

| الجدول | السياسات | القاعدة |
|---|---|---|
| `categories` | `cats_read` (select) · `cats_write` (all) | القراءة للجميع (المتجر مفتوح بلا تسجيل) · الكتابة لـ`admin`/`worker` |
| `items` | `items_read` (select) · `items_write` (all) | نفس القاعدة |
| `settings` | `settings_read` (select · `authenticated`) · `settings_public_read` (select · `anon` — 15 مفتاحًا عامًّا فقط) · `settings_write` (all · مدير) | المسجَّل يقرأ كل الإعدادات · الزائر يقرأ المفاتيح العامة فقط |
| `invoices` | `inv_read` · `inv_create` · `inv_update` · `inv_delete` | قراءة: الإدارة أو البائع نفسه أو العميل باسمه · إنشاء: أي مسجَّل · تعديل: الإدارة · حذف: المدير |
| `invoice_items` | `iitems_insert` · `iitems_update` · `iitems_delete` | إنشاء لأي مسجَّل · تعديل/حذف للإدارة (`iitems_rw` القديمة **محذوفة**) |
| `audit_log` | `audit_read` (select) · `audit_write` (insert) | كتابة للعامل والمدير فقط (كانت لأي مسجَّل) |
| `profiles` | `profiles_read` · `profiles_self_update` · `profiles_write` | القراءة للجميع · التعديل الذاتي بشرط أن يبقى الدور كما هو · الكتابة للإدارة |
| `storage.objects` | `products_public_read` · `products_staff_insert/update/delete` | القراءة عامة · الرفع/التعديل/الحذف للمدير والعامل فقط (كانت لأي مسجَّل) |

## الحُرّاس (لا يمكن تجاوزهم من الواجهة)

1. **`prevent_role_escalation`** — مشغّل `before update on profiles`: يكشف إن حاول أحدهم
   تغيير دوره إلى `admin` بنفسه. لا تُغني عنه سياسة `profiles_self_update` بل تسنده.
2. **`handle_new_user`** — كل حساب جديد يُولَد بدور `customer` دائمًا؛ لا «أول مستخدم = مدير».
3. **`my_role()` / `my_username()`** — `revoke execute` من `public, anon` و`grant` لـ`authenticated` فقط.
   (ولهذا صار كل استدعاء لهما في السياسات محصورًا في `to authenticated`.)
6. **قفل محاولات الدخول (F2)** — `login_attempts` + `login_gate/login_fail/login_ok`: قفل الحساب
   (5 محاولات/15 دقيقة ⇒ 5 دقائق تتضاعف ×2 حتى 60)، وقفل الجهاز (15/15د ⇒ 15د)، وقفل
   الشبكة (40/15د ⇒ 30د)، وسقف كتابة 200/ساعة/جهاز. القفل **على السيرفر** لا في المتصفح،
   فمسح بيانات المتصفح أو استخدام نافذة خاصة لا يُلغيه (مُثبَت في `scripts/verify-login-throttle.js`).
7. **الترقيم المركزي** — `next_invoice_no()` + `assign_invoice_no` (مشغّل) + حارس إدراج:
   لا رقم مكرر حتى مع جهازين في نفس اللحظة، والزائر مرفوض.
4. **`guard_item_category`** — يمنع نقل صنف إلى قسم غير موجود (يحفظ سلامة المراجع).
5. **حدود الصلاحيات على الأعمدة** (`profiles.role`): مذكورة كخيار في `security-fixes.sql:62`
   **ولم تُنفَّذ** لأنها قد تمنع التعديل الذاتي المشروع؛ الحماية الفعلية من المشغّل أعلاه.

## ما يعمل بدون تسجيل (مقصود)

الزائر (anon) يقرأ `categories` و`items` **والقائمة البيضاء من `settings` عبر `public_settings()`**
— المتجر يعمل بلا تسجيل (كان معطّلًا فعليًا قبل ترحيل `20260921050000`).
الزائر أيضًا ينفّذ دوال القفل الثلاث لأن محاولة الدخول تأتي منه.
أي كتابة، وأي قراءة لفاتورة أو حساب أو مفتاح إعدادات غير عام، تتطلّب `authenticated` + الدور المناسب.

## كيف تتحقق (ثلاث طبقات)

```bash
# 0) الأقوى: تنفيذ كل الترحيلات على PostgreSQL حقيقي واختبار السلوك فعلًا (77 فحصًا)
bash scripts/verify-sql-live.sh

# 1) المستودع نفسه: هل السياسات/الجداول/الدوال متّسقة مع ما يستدعيه التطبيق؟
node scripts/verify-schema-drift.js --repo

# 2) القاعدة الحقيقية: هل عليها كائنات ليست في المستودع (العكس خطير)؟
#    نفّذ scripts/schema-inventory.sql في SQL Editor ثم:
node scripts/verify-schema-drift.js inventory.txt

# 3) الاختبار السلوكي: ماذا يستطيع كل دور أن يفعل فعلًا؟
#    نفّذ supabase/tests/rls-test-suite.sql على مشروع تجريبي واقرأ جدول النتائج
```

طبقات أخرى: `supabase db lint` · `get_advisors(security)` · قسم 8 من `security-fixes.sql`
· `scripts/verify-login-throttle.js` (قفل الدخول في متصفح حقيقي) · `scripts/monthly-review.sql`
(مراجعة شهرية) · `scripts/health-check.sql`.
