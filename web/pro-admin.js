// ── T7.4: أفعال data-act للوحة الإدارة (بديل onclick/oninput/onchange) ──────
//  كل دالة هنا كانت سطرًا داخل معالج مضمّن. الحجج تصل بأنواعها الحقيقية
//  من سجلّ pAct، فلا نصّ ولا تخمين.

/** إعدادات العلامة التجارية: لون + إعادة تطبيق + إعادة رسم */
function proSettingBrandColor(v) {
    proSetSetting('brandColor', v);
    proApplyBranding();
    proAdminRender();
}

/** إزالة الشعار ثم إعادة الرسم */
function proSettingLogoClear() {
    proSetSetting('logo', '');
    proAdminRender();
}

/** صلاحيات الأدوار: تغيير ثم إعادة رسم مؤجّلة */
function proRolePerm(role, permKey, checked) {
    setRolePerm(role, permKey, checked);
    setTimeout(proAdminRender, 120);
}

/** إغلاق نموذج البنر بالكامل */
function proBannerFormClear() {
    proAdminState.editing = null;
    proAdminState.form = null;
    proAdminRender();
}

/** مسح صورة البنر */
function proBannerImageClear() {
    proAdminState.form.image_url = '';
    proAdminRender();
}

/** حقل من حقول نموذج البنر */
function proBannerField(key, value) {
    proAdminState.form[key] = value;
}

/** تصفية المنتجات بالقسم */
function proAdminFilterCat(v) {
    proAdminState.prodCat = v;
    proAdminRender();
}

/** بحث المنتجات (مع تأجيل 240ms — نفس سلوك ما قبل التحويل) */
function proAdminSearchProd(v) {
    proAdminState.prodQ = v;
    clearTimeout(window.__proPq);
    window.__proPq = setTimeout(proAdminRender, 240);
}

/** بحث الطلبات (مع تأجيل 260ms) */
function proAdminSearchOrder(v) {
    proAdminState.orderQ = v;
    clearTimeout(window.__proOq);
    window.__proOq = setTimeout(proAdminRender, 260);
}

/** إغلاق اللوحة ثم وجهات مختلفة */
function proCloseAdminInvoices() { proCloseAdmin(); showInvoiceHistory(); }
function proCloseAdminDashboard() { proCloseAdmin(); toggleDashboard(); }
function proCloseAdminShop() { proCloseAdmin(); setView('shop'); }
function proCloseAdminLogout() { proCloseAdmin(); logout(); }

// ═══════════════════════════════════════════════════════════════════════════
//  🖥️ pro-admin.js — لوحة تحكم احترافية كاملة (شريط جانبي + 8 شاشات)
//
//  لماذا ملف جديد بدل تعديل dashOverlay القديمة؟
//   • القديمة نافذة منبثقة تعرض أول 12 صنفًا من كل قسم بلا بحث ولا ترقيم.
//   • الجديدة واجهة كاملة مستقلة: رئيسية · طلبات + تفاصيل طلب · منتجات
//     (بحث/فلترة/صور متعددة/سعر قبل الخصم/وصف) · أقسام (ترتيب وصور) ·
//     بنرات · عملاء وصلاحيات · إعدادات وهوية المتجر.
//
//  ⚠️ مبدأ الأمان: لا تُكتب أي كتابة على السحابة في «وضع المعاينة» (?preview).
//  ⚠️ مبدأ التوافق: تعمل كاملة أوفلاين على البيانات المحلية، وتتزامن عند الاتصال.
// ═══════════════════════════════════════════════════════════════════════════

let proAdminState = {
    view: 'overview',
    orderFilter: 'all',
    orderQ: '',
    openOrder: null,
    prodQ: '',
    prodCat: 'all',
    editing: null,       // { ci, ii } للمنتج · { idx } للقسم · { idx } للبنر
    form: null,          // مسودة التحرير
    loadingOrders: false
};
let proCloudOrders = [];
let proPreview = false;
let proAdminSidebarCollapsed = false;

function proIsManager() {
    return proPreview || (typeof can === 'function' && (can('dash') || can('del')));
}
function proQueueSafe(entry) {
    if (proPreview) return;                 // وضع المعاينة: لا كتابة على السحابة
    if (typeof queue === 'function') queue(entry);
}

// ═══════════════════════════════════════════════════════════════════════════
//  1) هيكل اللوحة (يُنشأ مرة واحدة ويُعاد استخدامه)
// ═══════════════════════════════════════════════════════════════════════════
function proAdminEnsureShell() {
    let el = document.getElementById('proAdmin');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'proAdmin';
    el.className = 'pro-admin-overlay';
    el.innerHTML =
        '<aside class="pro-admin-sidebar desktop-only" id="proAdminSidebar">' +
            '<div class="pro-admin-brand">' +
                '<span class="pro-admin-logo" id="proAdminLogo">2M</span>' +
                '<div id="proAdminBrandTxt" style="min-width:0">' +
                    '<div style="font-weight:900;font-size:.92rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" id="proAdminStoreName">المتجر</div>' +
                    '<div style="font-size:.68rem;opacity:.6;font-weight:700">لوحة التحكم</div>' +
                '</div>' +
            '</div>' +
            '<nav class="pro-admin-nav" id="proAdminNav"></nav>' +
            '<div class="pro-admin-foot" id="proAdminFoot"></div>' +
        '</aside>' +
        '<div class="pro-admin-main">' +
            '<div class="pro-admin-topbar">' +
                '<button class="pro-admin-iconbtn pro-admin-menu-btn" ' + pAct("proAdminOpenDrawer", [], "click") + ' aria-label="القائمة">☰</button>' +
                '<button class="pro-admin-iconbtn pro-admin-collapse-btn" ' + pAct("proAdminToggleSidebar", [], "click") + ' aria-label="طي القائمة">⟨</button>' +
                '<div style="flex:1;min-width:0"><div id="proAdminTitle" style="font-weight:900;font-size:.98rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>' +
                '<div id="proAdminSub" style="font-size:.7rem;color:var(--text-muted);font-weight:700"></div></div>' +
                '<button class="pro-admin-iconbtn" ' + pAct("proAdminRefresh", [], "click") + ' title="تحديث البيانات">🔄</button>' +
                '<button class="pro-admin-iconbtn" ' + pAct("proCloseAdmin", [], "click") + ' title="إغلاق">✕</button>' +
            '</div>' +
            '<div class="pro-admin-scroll"><div class="pro-admin-container" id="proAdminContent"></div></div>' +
        '</div>' +
        '<div class="pro-admin-drawer-bg" id="proAdminDrawerBg" ' + pAct("proAdminCloseDrawer", [], "click") + '></div>' +
        '<aside class="pro-admin-drawer" id="proAdminDrawer">' +
            '<div class="pro-admin-brand"><span class="pro-admin-logo">2M</span>' +
            '<div><div style="font-weight:900;font-size:.9rem">لوحة التحكم</div><div style="font-size:.68rem;opacity:.6;font-weight:700">' + esc(settings.store || '') + '</div></div></div>' +
            '<nav class="pro-admin-nav" id="proAdminNavMobile"></nav>' +
        '</aside>';
    document.body.appendChild(el);
    return el;
}

function proAdminNavItems() {
    return [
        { v: 'overview', ic: '🏠', l: 'الرئيسية' },
        { v: 'orders', ic: '🧾', l: 'الطلبات', badge: true },
        { v: 'products', ic: '📦', l: 'المنتجات والمخزون' },
        { v: 'categories', ic: '📂', l: 'الأقسام' },
        { v: 'banners', ic: '🖼️', l: 'البنرات والعروض' },
        { v: 'customers', ic: '👥', l: 'العملاء والصلاحيات' },
        // 🆕 B2 (2026-12-26): شاشتان كانتا ناقصتين فعلًا
        { v: 'workers', ic: '👷', l: 'العاملون' },
        { v: 'security', ic: '🔒', l: 'الأمان والحساب' },
        // 🏷️ A1 (2026-12-26): أكواد الخصم جدول حقيقي بدل كوبون واحد في الإعدادات
        { v: 'coupons', ic: '🏷️', l: 'أكواد الخصم' },
        { v: 'settings', ic: '⚙️', l: 'إعدادات المتجر' }
    ];
}
function proAdminNavHtml() {
    const n = proNewOrdersCount();
    const items = proAdminNavItems();
    const link = (it) =>
        '<button class="pro-admin-link' + (proAdminState.view === it.v || (proAdminState.view === 'order' && it.v === 'orders') ? ' active' : '') + '"' +
        ' data-view="' + it.v + '" ' + pAct("proAdminGo", [('' + it.v + '')], "click") + '>' +
        '<span class="pro-admin-ic">' + it.ic + '</span>' +
        '<span class="pro-admin-txt">' + it.l + '</span>' +
        (it.badge ? '<span class="pro-admin-badge" style="display:' + (n > 0 ? 'grid' : 'none') + '">' + n + '</span>' : '') +
        '</button>';
    const bottom =
        '<button class="pro-admin-link" ' + pAct("proCloseAdminShop", [], "click") + '><span class="pro-admin-ic">🏪</span><span class="pro-admin-txt">معاينة المتجر</span></button>' +
        '<button class="pro-admin-link" ' + pAct("proCloseAdminDashboard", [], "click") + '><span class="pro-admin-ic">📊</span><span class="pro-admin-txt">التقارير المتقدمة</span></button>' +
        (sessionUser ? '<button class="pro-admin-link" ' + pAct("proCloseAdminLogout", [], "click") + '><span class="pro-admin-ic">🚪</span><span class="pro-admin-txt">تسجيل الخروج</span></button>' : '');
    return items.map(link).join('');
}

function proOpenAdmin(view) {
    if (!proIsManager()) return toast('⛔ لوحة التحكم للمدير فقط');
    const el = proAdminEnsureShell();
    el.classList.add('open');
    document.body.style.overflow = 'hidden';
    proAdminState.view = view || 'overview';
    proAdminRender();
    proLoadCloudOrders();
}
function proCloseAdmin() {
    const el = document.getElementById('proAdmin');
    if (el) el.classList.remove('open');
    document.body.style.overflow = '';
    if (currentView === 'home') renderHome(); else renderAll();
    proSyncHeaderAdminBtn();
}
function proAdminGo(view) {
    proAdminState.view = view;
    proAdminState.editing = null;
    proAdminState.form = null;
    proAdminCloseDrawer();
    proAdminRender();
    const sc = document.querySelector('.pro-admin-scroll');
    if (sc) sc.scrollTop = 0;
}
function proAdminToggleSidebar() {
    proAdminSidebarCollapsed = !proAdminSidebarCollapsed;
    const sb = document.getElementById('proAdminSidebar');
    if (sb) sb.classList.toggle('collapsed', proAdminSidebarCollapsed);
    try { localStorage.setItem('al_sayed_admin_collapsed', proAdminSidebarCollapsed ? '1' : '0'); } catch (e) {}
}
function proAdminOpenDrawer() {
    const d = document.getElementById('proAdminDrawer'), bg = document.getElementById('proAdminDrawerBg');
    if (d) d.classList.add('open');
    if (bg) bg.classList.add('open');
}
function proAdminCloseDrawer() {
    const d = document.getElementById('proAdminDrawer'), bg = document.getElementById('proAdminDrawerBg');
    if (d) d.classList.remove('open');
    if (bg) bg.classList.remove('open');
}
function proAdminRefresh() {
    toast('🔄 جاري التحديث...');
    const p = (typeof cloudReady === 'function' && cloudReady() && !proPreview)
        ? pullAll().catch(() => {})
        : Promise.resolve();
    p.then(() => proLoadCloudOrders()).then(() => { proAdminRender(); toast('✅ تم التحديث'); });
}

/** طلب تجريبي للمعاينة فقط — لا يُكتب على السحابة ولا يمس المخزون الحقيقي */
function proCreateDemoOrder() {
    if (!proPreview) return;
    const picks = [];
    (db || []).slice(0, 2).forEach((c, ci) => {
        const ii = (c.items || []).findIndex(it => getQs(it) > 0);
        if (ii >= 0) picks.push({ ci: ci, ii: ii });
    });
    if (!picks.length) return toast('⚠️ لا توجد منتجات متاحة لبناء طلب تجريبي');
    const lines = picks.map(p => {
        const it = db[p.ci].items[p.ii];
        return { name: it.n, cat: db[p.ci].name, qty: 2, price: itemPrice(it), lid: it.lid };
    });
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const shipping = proNum(settings.shipping);
    invCounter = (invCounter || 0) + 1;
    const demo = {
        id: Date.now(), lid: genLid(), cid: null, no: invCounter, date: new Date().toISOString(),
        customer: 'أحمد السيد (طلب تجريبي)', user: 'متجر', phone: '01012345678',
        city: 'الدقهلية', area: 'المشاية السفلية', address: 'شارع الجيش — عمارة 12، الدور الثالث',
        notes: 'اتصل قبل الوصول', payment: 'cod', paymentStatus: 'unpaid', receipt: '',
        fulfillment: 'delivery', source: 'web', token: 'DEMO' + Date.now().toString(36).toUpperCase(),
        items: lines, subtotal: subtotal, discount: 0, tax: 0, shipping: shipping,
        total: subtotal + shipping, status: 'قيد المعالجة', updated_at: new Date().toISOString(),
        stockApplied: false, demo: true
    };
    invoices.push(demo);
    proAdminState.view = 'orders';
    proAdminRender();
    toast('✅ تم إنشاء طلب تجريبي (محلي فقط — لن يُرفع للسحابة)');
}

// ═══════════════════════════════════════════════════════════════════════════
//  2) الرسم العام
// ═══════════════════════════════════════════════════════════════════════════
function proAdminRender() {
    const content = document.getElementById('proAdminContent');
    if (!content) return;
    const navHtml = proAdminNavHtml();
    const nav = document.getElementById('proAdminNav'); if (nav) nav.innerHTML = navHtml;
    const navM = document.getElementById('proAdminNavMobile'); if (navM) navM.innerHTML = navHtml;
    const foot = document.getElementById('proAdminFoot');
    if (foot) foot.innerHTML =
        '<button class="pro-admin-link" ' + pAct("proCloseAdminShop", [], "click") + '><span class="pro-admin-ic">🏪</span><span class="pro-admin-txt">معاينة المتجر</span></button>' +
        '<button class="pro-admin-link" ' + pAct("proCloseAdminDashboard", [], "click") + '><span class="pro-admin-ic">📊</span><span class="pro-admin-txt">التقارير المتقدمة</span></button>';

    const storeName = settings.store || 'متجرك';
    const sn = document.getElementById('proAdminStoreName'); if (sn) sn.textContent = storeName;
    const logo = document.getElementById('proAdminLogo');
    if (logo) logo.innerHTML = settings.logo ? '<img src="' + esc(settings.logo) + '" alt="">' : esc((storeName || '2M').slice(0, 2));

    const titles = {
        overview: ['🏠 نظرة عامة', 'كل ما يهمك في شاشة واحدة'],
        orders: ['🧾 إدارة الطلبات', 'تابع كل طلب من الاستلام حتى التسليم'],
        order: ['📄 تفاصيل الطلب', 'بيانات العميل والأصناف والإجراءات'],
        products: ['📦 المنتجات والمخزون', 'بحث وتعديل وتوفر فوري'],
        productForm: ['✏️ تحرير منتج', 'الصور والوصف والسعر قبل الخصم'],
        categories: ['📂 الأقسام', 'إضافة وترتيب وتصوير الأقسام'],
        banners: ['🖼️ البنرات والعروض', 'سلايدر الصفحة الرئيسية'],
        customers: ['👥 العملاء والصلاحيات', 'الأدوار وما يستطيعه كل دور'],
        workers: ['👷 العاملون', 'من يدخل النظام · إيقاف · استعادة كلمة المرور'],
        security: ['🔒 الأمان والحساب', 'كلمة مرورك · قفل الكاونتر · الحسابات الموقوفة'],
        coupons: ['🏷️ أكواد الخصم', 'كود بنسبة أو مبلغ · حد استخدام · تاريخ انتهاء'],
        settings: ['⚙️ إعدادات المتجر', 'الهوية والدفع والشحن']
    };
    const t = titles[proAdminState.view] || titles.overview;
    const tt = document.getElementById('proAdminTitle'); if (tt) tt.textContent = t[0];
    const ts = document.getElementById('proAdminSub'); if (ts) ts.textContent = t[1];

    let html = '';
    if (proPreview) {
        html += '<div style="background:#fff7e6;border:1px solid #f5b62c;color:#7a5200;border-radius:14px;padding:11px 14px;margin-bottom:16px;font-size:.82rem;font-weight:800;line-height:1.7">' +
            '🔍 <b>وضع المعاينة</b> — أنت تستعرض اللوحة على البيانات الحقيقية. أي تعديل هنا <b>لا يُحفظ على السحابة</b>. ' +
            'للعمل الفعلي: سجّل دخولك بحساب المدير من الموقع.</div>';
    }

    switch (proAdminState.view) {
        case 'orders': html += proViewOrders(); break;
        case 'order': html += proViewOrderDetail(); break;
        case 'products': html += proViewProducts(); break;
        case 'productForm': html += proViewProductForm(); break;
        case 'categories': html += proViewCategories(); break;
        case 'banners': html += proViewBanners(); break;
        case 'customers': html += proViewCustomers(); break;
        case 'workers': html += proViewWorkers(); break;
        case 'security': html += proViewSecurity(); break;
        case 'coupons': html += proViewCoupons(); break;
        case 'settings': html += proViewSettings(); break;
        default: html += proViewOverview();
    }
    content.innerHTML = html;
    if (proAdminState.view === 'customers') proLoadCustomers();
    if (proAdminState.view === 'workers') proLoadStaff();
    if (proAdminState.view === 'security') proLoadStaff();
    if (proAdminState.view === 'coupons') proLoadCoupons();
    if (proAdminState.view === 'overview') proLoadMuseReport();
    if (proAdminState.view === 'banners') proLoadBanners().then(() => {
        const c = document.getElementById('proAdminContent');
        if (c && proAdminState.view === 'banners') c.innerHTML = (proPreview ? '' : '') + proViewBanners();
    });
}

// ═══════════════════════════════════════════════════════════════════════════
//  3) البيانات: الطلبات (محلي + سحابي)
// ═══════════════════════════════════════════════════════════════════════════
async function proLoadCloudOrders() {
    if (proPreview || typeof cloudReady !== 'function' || !cloudReady() || sessionRole !== 'admin') return;
    if (proAdminState.loadingOrders) return;
    proAdminState.loadingOrders = true;
    try {
        const { data, error } = await sb.from('invoices')
            .select('*, invoice_items(*), profiles(username)')
            .order('created_at', { ascending: false })
            .limit(300);
        if (!error && Array.isArray(data)) proCloudOrders = data;
    } catch (e) {}
    proAdminState.loadingOrders = false;
    if (proAdminState.view === 'orders' || proAdminState.view === 'overview') proAdminRender();
}

function proNormalizeCloudOrder(r) {
    return {
        key: 'c' + r.id,
        cid: r.id,
        lid: null,
        no: r.invoice_no,
        date: r.created_at,
        status: r.status || 'قيد المعالجة',
        customer: r.customer_name || 'عميل',
        seller: (r.profiles && r.profiles.username) || '—',
        phone: r.customer_phone || '',
        city: r.customer_city || '',
        area: r.customer_area || '',
        address: r.customer_address || '',
        notes: r.notes || '',
        payment: r.payment_method || 'cash',
        paymentStatus: r.payment_status || 'unpaid',
        receipt: r.receipt_url || '',
        fulfillment: r.fulfillment || 'delivery',
        source: r.source || 'pos',
        token: r.order_token || '',
        items: (r.invoice_items || []).map(x => ({ name: x.item_name, cat: x.category_name, qty: x.qty, price: x.price })),
        subtotal: r.subtotal || 0, discount: r.discount || 0, tax: r.tax || 0,
        total: r.total || 0, cloud: true
    };
}
function proNormalizeLocalOrder(inv) {
    return {
        key: inv.lid || ('l' + inv.no),
        cid: inv.cid || null,
        lid: inv.lid || null,
        no: inv.no,
        date: inv.date,
        status: inv.status || 'قيد المعالجة',
        customer: inv.customer || 'عميل',
        seller: inv.user || '—',
        phone: inv.phone || '',
        city: inv.city || '',
        area: inv.area || '',
        address: inv.address || '',
        notes: inv.notes || '',
        payment: inv.payment || 'cash',
        paymentStatus: inv.paymentStatus || 'unpaid',
        receipt: inv.receipt || '',
        fulfillment: inv.fulfillment || 'delivery',
        source: inv.source || 'pos',
        token: inv.token || '',
        items: (inv.items || []).map(x => ({ name: x.name, cat: x.cat, qty: x.qty, price: x.price })),
        subtotal: inv.subtotal || 0, discount: inv.discount || 0, tax: inv.tax || 0,
        total: inv.total || 0, cloud: false
    };
}
function proAllOrders() {
    const byCid = {};
    const out = [];
    (invoices || []).forEach(inv => {
        const o = proNormalizeLocalOrder(inv);
        if (o.cid) byCid[String(o.cid)] = o;
        out.push(o);
    });
    proCloudOrders.forEach(r => {
        const c = proNormalizeCloudOrder(r);
        const local = byCid[String(c.cid)];
        if (local) {
            // نكمّل بيانات الطلب المحلي (الأغنى عادة) بما لا يوجد فيه
            ['phone', 'city', 'area', 'address', 'notes', 'receipt', 'token'].forEach(k => {
                if (!local[k] && c[k]) local[k] = c[k];
            });
            if (!local.items.length && c.items.length) local.items = c.items;
            return;
        }
        out.push(c);
    });
    out.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    return out;
}
function proOrderByKey(key) {
    return proAllOrders().filter(o => o.key === key)[0] || null;
}
const PRO_STATUS_GROUPS = {
    all: () => true,
    new: o => o.status === 'قيد المعالجة',
    confirmed: o => o.status === 'مؤكد',
    shipping: o => o.status === 'في الطريق',
    delivered: o => o.status === 'تم التوصيل',
    cancelled: o => o.status === 'ملغي' || o.status === 'تم رفض الطلب'
};
function proStatusLabel(s) {
    const m = { 'قيد المعالجة': '🆕 جديد', 'مؤكد': '✅ مؤكد', 'في الطريق': '🚚 في الطريق', 'تم التوصيل': '📦 تم التوصيل', 'تم رفض الطلب': '❌ مرفوض', 'ملغي': '🚫 ملغي' };
    return m[s] || s;
}
function proSourceLabel(s) {
    const m = { web: ['🌐', 'الموقع'], telegram: ['✈️', 'تيليجرام'], pos: ['🧾', 'الكاشير'], whatsapp: ['💬', 'واتساب'] };
    const v = m[s] || m.pos;
    return '<span class="pro-src-ic" title="' + v[1] + '">' + v[0] + '</span>';
}
function proPayLabel(p) {
    const m = { cod: '💵 عند الاستلام', cash: '💵 نقدي', vodafone: '📱 فودافون كاش', instapay: '⚡ إنستاباي', bank: '🏦 تحويل بنكي' };
    return m[p] || p;
}

// ═══════════════════════════════════════════════════════════════════════════
//  4) الشاشة الرئيسية
// ═══════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════════════
//  📊 A2 (2026-12-26) — تقرير اليوم من السيرفر
//
//  نفس الدالة التي يقرأها Muse (`muse_report`) ⇒ كارت «مبيعات اليوم» هنا
//  و`stor sales --today` هناك يُخرجان الرقم نفسه بالضبط، لأنه رقم واحد من
//  مصدر واحد — لا حسابان في مكانين.
//  بلا اتصال: نرجع لأرقام نسخة الجهاز ونقول ذلك صراحة في الكارت.
// ═══════════════════════════════════════════════════════════════════════════

let proMuseReport = null;
let proMuseLoading = false;

function proTodayIso() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function proLoadMuseReport(force) {
    if (proPreview) return null;
    if (typeof cloudReady !== 'function' || !cloudReady() || typeof sb === 'undefined' || !sb) return null;
    if (proMuseLoading) return proMuseReport;
    if (proMuseReport && !force) return proMuseReport;
    proMuseLoading = true;
    try {
        const day = proTodayIso();
        const { data, error } = await sb.rpc('muse_report', { p_from: day, p_to: day });
        if (!error && data && data.sales) proMuseReport = data;
    } catch (e) { /* بلا اتصال — نكمل بأرقام الجهاز */ }
    proMuseLoading = false;
    if (proAdminState.view === 'overview') {
        const c = document.getElementById('proAdminContent');
        if (c) c.innerHTML = proViewOverview();
    }
    return proMuseReport;
}

function proMuseRefresh() { proMuseReport = null; proAdminRender(); proLoadMuseReport(true); }

/** خانة رقم صغيرة داخل بطاقة التقرير */
function proMiniStat(label, value) {
    return '<div style="background:var(--bg-soft);border:1px solid var(--border);border-radius:12px;padding:9px 10px;text-align:center">' +
        '<div style="font-size:.68rem;font-weight:800;color:var(--text-muted);margin-bottom:3px">' + esc(label) + '</div>' +
        '<div style="font-size:.95rem;font-weight:900">' + esc(value) + '</div>' +
    '</div>';
}

function proViewOverview() {
    const orders = proAllOrders();
    const today = new Date().toDateString();
    const todayOrders = orders.filter(o => new Date(o.date || 0).toDateString() === today);
    const todaySales = todayOrders.filter(o => o.status !== 'ملغي' && o.status !== 'تم رفض الطلب')
        .reduce((s, o) => s + proNum(o.total), 0);
    const newCount = orders.filter(o => o.status === 'قيد المعالجة').length;
    // 📊 A2: لو التقرير السيرفري متاح، أرقامه هي الحقيقة (ونقول المصدر في الكارت)
    const rep = proMuseReport;
    const srvSales = rep && rep.sales ? rep.sales : null;
    const srvStock = rep && rep.stock ? rep.stock : null;
    let totalItems = 0, outCount = 0, lowCount = 0, stockValue = 0;
    (db || []).forEach(c => (c.items || []).forEach(it => {
        totalItems++;
        const q = getQ(it);
        stockValue += q * itemPrice(it);
        if (q === 0) outCount++; else if (q <= getMin(it)) lowCount++;
    }));
    if (srvStock) {
        totalItems = proNum(srvStock.products);
        outCount = proNum(srvStock.out_of_stock);
        lowCount = proNum(srvStock.low_stock);
        stockValue = proNum(srvStock.stock_value);
    }
    const todaySalesShown = srvSales ? proNum(srvSales.total) : todaySales;
    const todayOrdersShown = srvSales ? proNum(srvSales.net_orders) : todayOrders.length;
    const srvNote = srvSales ? '☁️ من السيرفر' : (proMuseLoading ? '⏳ جاري التحديث' : '💾 نسخة الجهاز');

    // مبيعات آخر 7 أيام
    const days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toDateString();
        const sum = orders.filter(o => new Date(o.date || 0).toDateString() === key && o.status !== 'ملغي' && o.status !== 'تم رفض الطلب')
            .reduce((s, o) => s + proNum(o.total), 0);
        days.push({ label: d.toLocaleDateString('ar-EG', { weekday: 'short' }), sum: sum });
    }
    const maxDay = Math.max.apply(null, days.map(d => d.sum).concat([1]));
    const chart = days.map(d =>
        '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0">' +
            '<div style="width:100%;height:70px;display:flex;align-items:flex-end"><div style="width:100%;height:' + Math.max(3, Math.round(d.sum / maxDay * 100)) + '%;background:linear-gradient(180deg,var(--accent),var(--primary));border-radius:6px 6px 3px 3px;min-height:3px"></div></div>' +
            '<div style="font-size:.66rem;font-weight:800;color:var(--text-muted)">' + d.label + '</div>' +
        '</div>').join('');

    const recent = orders.slice(0, 6).map(o =>
        '<div class="pro-order-row" ' + pAct("proOrderOpen", [('' + o.key + '')], "click") + '>' +
            proSourceLabel(o.source) +
            '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">#' + String(o.no || '').padStart(4, '0') + ' · ' + esc(o.customer) + '</div>' +
            '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700">' + (o.items || []).length + ' صنف · ' + proPayLabel(o.payment) + '</div></div>' +
            '<div style="text-align:left"><div style="font-weight:900;font-size:.86rem">' + fmt(proNum(o.total)) + ' ج</div>' +
            '<div style="font-size:.7rem;font-weight:800;color:var(--text-muted)">' + proStatusLabel(o.status) + '</div></div>' +
        '</div>').join('') || '<div style="padding:18px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.85rem">لا توجد طلبات بعد</div>';

    const lowList = (db || []).flatMap(c => (c.items || []).filter(it => getQ(it) <= getMin(it)).map(it => ({ c: c, it: it })))
        .slice(0, 6).map(x =>
            '<div style="display:flex;align-items:center;gap:9px;padding:8px 0;border-bottom:1px solid var(--border)">' +
                '<span style="font-size:1rem">' + (getQ(x.it) === 0 ? '❌' : '⚠️') + '</span>' +
                '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(x.it.n) + '</div>' +
                '<div style="font-size:.7rem;color:var(--text-muted);font-weight:700">' + esc(x.c.name) + '</div></div>' +
                '<span style="font-weight:900;font-size:.8rem;color:' + (getQ(x.it) === 0 ? 'var(--danger)' : 'var(--gold)') + '">' + getQ(x.it) + '</span>' +
            '</div>').join('') || '<div style="padding:16px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.82rem">كل المنتجات بمخزون كافٍ ✅</div>';

    return '' +
    '<div class="pro-kpi-grid">' +
        '<button class="pro-kpi-card accent" ' + pAct("proAdminGo", ["orders"], "click") + '>' +
            '<div class="pro-kpi-lbl">طلبات جديدة بانتظار التأكيد</div>' +
            '<div class="pro-kpi-val">' + newCount + '</div>' +
            '<div class="pro-kpi-note">اضغط لإدارتها فورًا ←</div>' +
        '</button>' +
        '<button class="pro-kpi-card" ' + pAct("proAdminGo", ["orders"], "click") + '>' +
            '<div class="pro-kpi-lbl">💵 مبيعات اليوم</div>' +
            '<div class="pro-kpi-val">' + fmt(todaySalesShown) + '</div>' +
            '<div class="pro-kpi-note">' + todayOrdersShown + ' طلب اليوم · ' + srvNote + '</div>' +
        '</button>' +
        '<button class="pro-kpi-card" ' + pAct("proAdminGo", ["products"], "click") + '>' +
            '<div class="pro-kpi-lbl">📦 المنتجات</div>' +
            '<div class="pro-kpi-val">' + totalItems + '</div>' +
            '<div class="pro-kpi-note">قيمة المخزون ' + fmt(stockValue) + ' ج</div>' +
        '</button>' +
        '<button class="pro-kpi-card" ' + pAct("proAdminGo", ["products"], "click") + '>' +
            '<div class="pro-kpi-lbl">⚠️ تنبيهات المخزون</div>' +
            '<div class="pro-kpi-val">' + (outCount + lowCount) + '</div>' +
            '<div class="pro-kpi-note">' + outCount + ' نافد · ' + lowCount + ' منخفض</div>' +
        '</button>' +
    '</div>' +

    '<div class="pro-quick-grid">' +
        '<button class="pro-quick-btn" ' + pAct("proProductNew", [], "click") + '><span class="pro-quick-ic">➕</span> إضافة منتج</button>' +
        '<button class="pro-quick-btn" ' + pAct("proAdminGo", ["banners"], "click") + '><span class="pro-quick-ic">🖼️</span> إضافة بنر إعلاني</button>' +
        '<button class="pro-quick-btn" ' + pAct("proAdminGo", ["settings"], "click") + '><span class="pro-quick-ic">⚙️</span> إعدادات المتجر</button>' +
        '<button class="pro-quick-btn" ' + pAct("proCloseAdminInvoices", [], "click") + '><span class="pro-quick-ic">📊</span> سجل الفواتير</button>' +
    '</div>' +

    /* 📊 A2 — بطاقة تقرير اليوم: نفس أرقام stor sales --today */
    '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>📊 تقرير اليوم (السيرفر)</h3>' +
            '<button class="pro-sec-more" ' + pAct("proMuseRefresh", [], "click") + '>🔄 تحديث</button></div>' +
        (srvSales
            ? '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:10px">' +
                proMiniStat('الطلبات', String(proNum(srvSales.net_orders)) + (proNum(srvSales.cancelled) ? ' (+' + proNum(srvSales.cancelled) + ' ملغي)' : '')) +
                proMiniStat('الإجمالي', fmt(proNum(srvSales.total)) + ' ج') +
                proMiniStat('متوسط السلة', fmt(proNum(srvSales.avg_basket)) + ' ج') +
                proMiniStat('وحدات مبيعة', String(proNum(srvSales.items_sold))) +
                proMiniStat('خصومات', fmt(proNum(srvSales.discount)) + ' ج') +
              '</div>' +
              '<div style="font-size:.72rem;font-weight:800;color:var(--text-muted);margin-top:11px;line-height:1.9">' +
                '☁️ الأرقام من القاعدة مباشرة — نفس ما يطبعه <span style="direction:ltr;display:inline-block;font-weight:900">stor sales --today</span> حرفًا بحرف.' +
                (rep && rep.generated_at ? '<br>⏱️ آخر قراءة: ' + new Date(rep.generated_at).toLocaleTimeString('ar-EG') : '') +
              '</div>'
            : '<div style="padding:16px;text-align:center;color:var(--text-muted);font-weight:800;font-size:.83rem;line-height:1.9">' +
                (proMuseLoading ? '⏳ جاري قراءة تقرير اليوم من السيرفر…' :
                 '📡 تقرير السيرفر غير متاح الآن (بلا اتصال) — الأرقام أعلى الشاشة من نسخة الجهاز.<br>' +
                 '<span style="font-size:.75rem">لو الحساب ليس عاملًا/مديرًا، السيرفر يرفض التقرير بحق.</span>') +
              '</div>') +
    '</div>' +

    '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>📈 مبيعات آخر 7 أيام</h3>' +
        '<span style="font-size:.8rem;font-weight:900;color:var(--primary)">' + fmt(days.reduce((s, d) => s + d.sum, 0)) + ' ج.م</span></div>' +
        '<div style="display:flex;gap:8px;align-items:flex-end">' + chart + '</div>' +
    '</div>' +

    '<div class="pro-detail-grid">' +
        '<div class="pro-card" style="margin:0">' +
            '<div class="pro-card-head"><h3>🧾 أحدث الطلبات</h3>' +
            '<button class="pro-sec-more" ' + pAct("proAdminGo", ["orders"], "click") + '>الكل ←</button></div>' +
            recent +
        '</div>' +
        '<div class="pro-card" style="margin:0">' +
            '<div class="pro-card-head"><h3>⚠️ تحتاج إعادة طلب</h3>' +
            '<button class="pro-sec-more" ' + pAct("proAdminGo", ["products"], "click") + '>المخزون ←</button></div>' +
            lowList +
        '</div>' +
    '</div>' +

    (proIsOpen() ? '' : '<div class="pro-card" style="border-color:var(--gold);background:#fffbf0">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="font-size:1.4rem">🌙</span>' +
        '<div style="flex:1;font-size:.85rem;font-weight:800">المتجر <b>مغلق حاليًا</b> — الزوار لا يستطيعون إتمام طلبات جديدة.</div>' +
        '<button class="btn btn-primary" style="padding:8px 16px" ' + pAct("proToggleStoreOpen", [], "click") + '>🔓 فتح المتجر الآن</button></div></div>');
}

// ═══════════════════════════════════════════════════════════════════════════
//  5) إدارة الطلبات
// ═══════════════════════════════════════════════════════════════════════════
function proViewOrders() {
    const all = proAllOrders();
    const counts = {};
    Object.keys(PRO_STATUS_GROUPS).forEach(k => { counts[k] = all.filter(PRO_STATUS_GROUPS[k]).length; });
    const tabs = [
        ['all', 'الكل'], ['new', '🆕 جديدة'], ['confirmed', '✅ مؤكدة'],
        ['shipping', '🚚 في الطريق'], ['delivered', '📦 تم التوصيل'], ['cancelled', '🚫 ملغية']
    ];
    const pills = tabs.map(t =>
        '<button class="pro-pill' + (proAdminState.orderFilter === t[0] ? ' active' : '') + '" ' + pAct("proOrderFilter", [('' + t[0] + '')], "click") + '>' +
        t[1] + '<span class="pro-pill-cnt">' + (counts[t[0]] || 0) + '</span></button>').join('');

    const q = (proAdminState.orderQ || '').trim().toLowerCase();
    let list = all.filter(PRO_STATUS_GROUPS[proAdminState.orderFilter] || PRO_STATUS_GROUPS.all);
    if (q) {
        list = list.filter(o =>
            String(o.no || '').indexOf(q) !== -1 ||
            String(o.customer || '').toLowerCase().indexOf(q) !== -1 ||
            String(o.phone || '').indexOf(q) !== -1 ||
            String(o.city || '').toLowerCase().indexOf(q) !== -1);
    }

    const rows = list.map(o => {
        const st = o.status;
        return '<div class="pro-order-row" ' + pAct("proOrderOpen", [('' + o.key + '')], "click") + '>' +
            proSourceLabel(o.source) +
            '<div style="flex:1;min-width:0">' +
                '<div style="font-weight:900;font-size:.86rem">#' + String(o.no || '').padStart(4, '0') + ' · ' + esc(o.customer) + '</div>' +
                '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
                    (o.phone ? '📞 ' + esc(o.phone) + ' · ' : '') +
                    (o.fulfillment === 'pickup' ? '🏬 استلام من المحل' : ('🚚 ' + esc(o.city || o.address || 'توصيل'))) +
                '</div>' +
            '</div>' +
            '<div style="text-align:center"><div style="font-weight:900;font-size:.86rem;white-space:nowrap">' + fmt(proNum(o.total)) + ' ج</div>' +
            '<div style="font-size:.68rem;font-weight:800;color:var(--text-muted);white-space:nowrap">' + new Date(o.date || 0).toLocaleDateString('ar-EG') + '</div></div>' +
            '<span class="status ' + statusClass(st) + '" style="white-space:nowrap;font-size:.7rem">' + proStatusLabel(st) + '</span>' +
        '</div>';
    }).join('') || '<div style="padding:34px 16px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.88rem">لا توجد طلبات في هذا التصنيف' +
        (proPreview ? '<br><button class="btn btn-outline" style="margin-top:12px;padding:9px 16px;font-size:.82rem" ' + pAct("proCreateDemoOrder", [], "click") + '>➕ إنشاء طلب تجريبي لتجربة الشاشة</button>' : '') +
        '</div>';

    return '<div class="pro-card">' +
        '<div class="pro-card-head">' +
            '<h3>🧾 ' + list.length + ' طلب</h3>' +
            '<button class="btn btn-outline" style="padding:8px 14px;font-size:.8rem" ' + pAct("proAdminRefresh", [], "click") + '>🔄 تحديث</button>' +
        '</div>' +
        '<input type="search" placeholder="🔍 ابحث برقم الطلب أو الاسم أو الهاتف..." value="' + esc(proAdminState.orderQ) + '" ' +
            '' + pAct("proAdminSearchOrder", [pAct.VALUE], "input") + ' ' +
            'style="width:100%;padding:11px 14px;border-radius:12px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:700;margin-bottom:12px">' +
        '<div class="pro-pills">' + pills + '</div>' +
        '<div style="margin:0 -4px">' + rows + '</div>' +
    '</div>';
}
function proOrderFilter(f) {
    proAdminState.orderFilter = f;
    proAdminRender();
}
function proOrderOpen(key) {
    proAdminState.openOrder = key;
    proAdminState.view = 'order';
    proAdminRender();
    const sc = document.querySelector('.pro-admin-scroll'); if (sc) sc.scrollTop = 0;
}
function proOrderBack() {
    proAdminState.view = 'orders';
    proAdminState.openOrder = null;
    proAdminRender();
}

function proViewOrderDetail() {
    const o = proOrderByKey(proAdminState.openOrder);
    if (!o) return '<div class="pro-card"><div style="padding:30px;text-align:center;font-weight:800">الطلب غير موجود — <a ' + pAct("proOrderBack", [], "click") + ' style="color:var(--primary);cursor:pointer">رجوع</a></div></div>';
    const lines = (o.items || []).map(it =>
        '<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--border)">' +
            '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.85rem">' + esc(it.name) + '</div>' +
            '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700">' + esc(it.cat || '') + ' · ' + fmt(proNum(it.price)) + ' ج × ' + it.qty + '</div></div>' +
            '<div style="font-weight:900;font-size:.85rem;white-space:nowrap">' + fmt(proNum(it.price) * it.qty) + ' ج</div>' +
        '</div>').join('');

    const timeline = ['قيد المعالجة', 'مؤكد', 'في الطريق', 'تم التوصيل'];
    const idx = timeline.indexOf(o.status);
    const steps = timeline.map((s, i) =>
        '<div class="pro-track-node' + (i < idx ? ' done' : i === idx ? ' current' : '') + '">' +
            '<div class="pro-track-dot">' + (i < idx ? '✓' : ['🆕', '✅', '🚚', '📦'][i]) + '</div>' +
            '<div style="font-size:.7rem">' + s + '</div>' +
        '</div>').join('');

    const cancelled = o.status === 'ملغي' || o.status === 'تم رفض الطلب';
    const nextBtn = (label, status, color) =>
        '<button class="btn" style="background:' + color + ';color:#fff;border:none;padding:10px 15px;font-size:.82rem" ' + pAct("proOrderSetStatus", [('' + o.key + ''), ('' + status + '')], "click") + '>' + label + '</button>';

    let actions = '';
    if (!cancelled && o.status !== 'تم التوصيل') {
        if (o.status === 'قيد المعالجة') actions += nextBtn('✅ تأكيد الطلب', 'مؤكد', 'var(--primary)');
        if (o.status === 'مؤكد') actions += nextBtn('🚚 خرج للتوصيل', 'في الطريق', '#20a4c9');
        if (o.status === 'في الطريق') actions += nextBtn('📦 تم التسليم', 'تم التوصيل', 'var(--success)');
    }
    if (!cancelled && o.status !== 'تم التوصيل') {
        actions += '<button class="btn btn-outline" style="padding:10px 15px;font-size:.82rem;color:#c0392b;border-color:#c0392b" ' + pAct("proOrderSetStatus", [('' + o.key + ''), "ملغي"], "click") + '>🚫 إلغاء الطلب</button>';
    } else if (cancelled) {
        actions += '<span style="font-size:.82rem;font-weight:800;color:var(--pro-sale)">هذا الطلب ' + proStatusLabel(o.status) + ' — والمخزون أُعيد تلقائيًا.</span>';
    }

    const waPhone = waNumber(o.phone);
    const contactBtns =
        (o.phone ? '<a class="btn btn-primary" style="padding:10px 14px;font-size:.82rem;text-decoration:none;display:inline-flex;align-items:center;gap:6px" href="tel:' + esc(o.phone) + '">📞 اتصال</a>' : '') +
        (waPhone ? '<a class="btn" style="padding:10px 14px;font-size:.82rem;text-decoration:none;display:inline-flex;align-items:center;gap:6px;background:var(--pro-whatsapp);color:#fff" target="_blank" rel="noopener" href="https://wa.me/' + waPhone + '?text=' + encodeURIComponent('مرحبًا ' + (o.customer || '') + '، بخصوص طلبك رقم #' + String(o.no || '').padStart(4, '0') + ' من ' + (settings.store || 'المتجر')) + '">💬 واتساب</a>' : '') +
        (o.token ? '<button class="btn btn-outline" style="padding:10px 14px;font-size:.82rem" ' + pAct("proCopyTrackLink", [('' + esc(o.token) + '')], "click") + '>🔗 رابط التتبّع</button>' : '');

    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">' +
        '<button class="btn btn-outline" style="padding:8px 14px;font-size:.82rem" ' + pAct("proOrderBack", [], "click") + '>← كل الطلبات</button>' +
        '<button class="btn btn-outline" style="padding:8px 14px;font-size:.82rem" ' + pAct("proPrintOrder", [('' + o.key + '')], "click") + '>🖨️ طباعة</button>' +
    '</div>' +
    '<div class="pro-detail-grid">' +
        '<div>' +
            '<div class="pro-card">' +
                '<div class="pro-card-head"><h3>#' + String(o.no || '').padStart(4, '0') + '</h3>' +
                '<span class="status ' + statusClass(o.status) + '" style="font-size:.74rem">' + proStatusLabel(o.status) + '</span></div>' +
                '<div class="pro-track-steps">' + steps + '</div>' +
                '<div style="font-size:.76rem;color:var(--text-muted);font-weight:700;text-align:center">' +
                    'أُنشئ في ' + (o.date ? new Date(o.date).toLocaleString('ar-EG') : '—') + ' · المصدر: ' + (o.source === 'pos' ? 'الكاشير' : o.source === 'telegram' ? 'تيليجرام' : 'الموقع') +
                '</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">' + actions + '</div>' +
            '</div>' +
            '<div class="pro-card">' +
                '<div class="pro-card-head"><h3>🛍️ الأصناف (' + (o.items || []).length + ')</h3></div>' +
                lines +
                '<div style="margin-top:12px">' +
                    '<div class="ct-row" style="display:flex;justify-content:space-between;font-size:.83rem;font-weight:700;padding:5px 0"><span>المجموع الفرعي</span><span>' + fmt(proNum(o.subtotal)) + ' ج</span></div>' +
                    (proNum(o.discount) > 0 ? '<div class="ct-row" style="display:flex;justify-content:space-between;font-size:.83rem;font-weight:700;padding:5px 0;color:var(--success)"><span>الخصم</span><span>−' + fmt(proNum(o.discount)) + ' ج</span></div>' : '') +
                    (proNum(o.tax) > 0 ? '<div class="ct-row" style="display:flex;justify-content:space-between;font-size:.83rem;font-weight:700;padding:5px 0"><span>الضريبة</span><span>' + fmt(proNum(o.tax)) + ' ج</span></div>' : '') +
                    '<div class="ct-row" style="display:flex;justify-content:space-between;font-size:.95rem;font-weight:900;padding:9px 0;border-top:1px solid var(--border);margin-top:6px"><span>الإجمالي</span><span>' + fmt(proNum(o.total)) + ' ج.م</span></div>' +
                '</div>' +
            '</div>' +
        '</div>' +
        '<div>' +
            '<div class="pro-card">' +
                '<div class="pro-card-head"><h3>👤 بيانات العميل</h3></div>' +
                '<div style="font-size:.86rem;font-weight:800;margin-bottom:8px">' + esc(o.customer) + '</div>' +
                (o.phone ? '<div style="font-size:.84rem;font-weight:700;margin-bottom:6px;direction:ltr;text-align:right">📞 ' + esc(o.phone) + '</div>' : '<div style="font-size:.8rem;color:var(--muted);font-weight:700;margin-bottom:6px">📞 لا يوجد رقم مسجّل</div>') +
                '<div style="font-size:.84rem;font-weight:700;margin-bottom:6px">🚚 ' + (o.fulfillment === 'pickup' ? 'استلام من المحل' : 'توصيل') + '</div>' +
                (o.city || o.area ? '<div style="font-size:.84rem;font-weight:700;margin-bottom:6px">📍 ' + esc((o.city || '') + (o.area ? ' · ' + o.area : '')) + '</div>' : '') +
                (o.address ? '<div style="font-size:.82rem;font-weight:700;background:var(--bg-soft);padding:9px 11px;border-radius:10px;margin:8px 0;line-height:1.7">' + esc(o.address) + '</div>' : '') +
                (o.notes ? '<div style="font-size:.8rem;font-weight:700;color:var(--text-muted);background:var(--bg-soft);padding:9px 11px;border-radius:10px;margin:8px 0">📝 ' + esc(o.notes) + '</div>' : '') +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' + contactBtns + '</div>' +
            '</div>' +
            '<div class="pro-card">' +
                '<div class="pro-card-head"><h3>💳 الدفع</h3></div>' +
                '<div style="font-size:.86rem;font-weight:800">' + proPayLabel(o.payment) + '</div>' +
                '<div style="font-size:.78rem;font-weight:700;color:var(--text-muted);margin-top:4px">' +
                    ({ unpaid: 'غير مدفوع', review: 'بانتظار مراجعة التحويل', paid: 'مدفوع' }[o.paymentStatus] || o.paymentStatus) + '</div>' +
                (o.receipt ? '<div style="margin-top:10px"><div style="font-size:.76rem;font-weight:800;margin-bottom:6px">🧾 إيصال التحويل</div>' +
                    '<a href="' + esc(o.receipt) + '" target="_blank" rel="noopener"><img src="' + esc(o.receipt) + '" alt="" style="width:100%;max-height:240px;object-fit:contain;border-radius:12px;border:1px solid var(--border);background:var(--bg-soft)"></a></div>' : '') +
                (o.phone && o.payment !== 'cod' ? '<button class="btn btn-outline" style="margin-top:10px;width:100%;padding:8px;font-size:.8rem" ' + pAct("proOrderSetStatus", [('' + o.key + ''), ('' + o.status + '')], "click") + '>✅ تأكيد استلام المبلغ</button>' : '') +
            '</div>' +
        '</div>' +
    '</div>';
}

async function proOrderSetStatus(key, status) {
    const o = proOrderByKey(key);
    if (!o) return;
    if (status === 'ملغي' && !confirm('إلغاء الطلب #' + String(o.no || '').padStart(4, '0') + '؟ سيُرجَع المخزون تلقائيًا.')) return;
    // (أ) محليًا عبر المسار الموجود (يحافظ على خصم/استرجاع المخزون)
    const idx = (invoices || []).findIndex(inv => (inv.lid && inv.lid === o.lid) || (inv.cid && String(inv.cid) === String(o.cid)));
    if (idx >= 0 && typeof updateOrderStatus === 'function') {
        updateOrderStatus(idx, status);
    } else if (o.cloud && !proPreview) {
        // (ب) سحابيًا لطلب لم يُسحب محليًا
        try {
            const up = { status: status, updated_at: new Date().toISOString() };
            const { error } = await sb.from('invoices').update(up).eq('id', o.cid);
            if (error) throw error;
            const row = proCloudOrders.filter(r => String(r.id) === String(o.cid))[0];
            if (row) row.status = status;
            toast('✅ تم تحديث الطلب إلى: ' + status);
        } catch (e) {
            toast('❌ تعذّر تحديث الطلب: ' + ((e && e.message) || ''));
            return;
        }
    }
    proHaptic('success');
    proAdminRender();
}

function proCopyTrackLink(token) {
    const url = location.origin + location.pathname + '?order=' + token;
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('🔗 تم نسخ رابط تتبّع الطلب')).catch(() => toast(url, 6000));
    else toast(url, 6000);
}
function proPrintOrder(key) {
    const o = proOrderByKey(key);
    if (!o) return;
    const w = window.open('', '_blank', 'width=380,height=640');
    if (!w) return toast('⚠️ اسمح بالنوافذ المنبثقة للطباعة');
    const rows = (o.items || []).map(i =>
        '<tr><td>' + esc(i.name) + '</td><td>' + i.qty + '</td><td>' + fmt(proNum(i.price) * i.qty) + '</td></tr>').join('');
    w.document.write('<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>طلب #' + o.no + '</title>' +
        '<style>body{font-family:Tahoma,Arial;padding:14px;font-size:12px}h2{text-align:center;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px dashed #ccc;padding:5px;text-align:right}th{background:#f2f2f2}.tot{font-weight:900;font-size:14px;margin-top:8px;text-align:left}</style>' +
        '</head><body><h2>' + esc(settings.store || '') + '</h2><div style="text-align:center">طلب #' + String(o.no || '').padStart(4, '0') + '</div>' +
        '<div>👤 ' + esc(o.customer) + '</div><div>📞 ' + esc(o.phone || '—') + '</div><div>📍 ' + esc(o.address || '—') + '</div>' +
        '<table><thead><tr><th>الصنف</th><th>الكمية</th><th>الإجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<div class="tot">الإجمالي: ' + fmt(proNum(o.total)) + ' ج.م</div>' +
        '<div style="text-align:center;margin-top:14px;font-size:10px">' + esc(settings.footer || '') + '</div>' +
        '<script>window.onload=function(){window.print()}<\/script></body></html>');
    w.document.close();
}

// ═══════════════════════════════════════════════════════════════════════════
//  6) المنتجات
// ═══════════════════════════════════════════════════════════════════════════
function proViewProducts() {
    const q = (proAdminState.prodQ || '').trim().toLowerCase();
    const catF = proAdminState.prodCat;
    const rows = [];
    (db || []).forEach((c, ci) => (c.items || []).forEach((it, ii) => {
        if (catF !== 'all' && String(ci) !== String(catF)) return;
        if (q && String(it.n).toLowerCase().indexOf(q) === -1 && String(it.b || '').indexOf(q) === -1) return;
        rows.push({ c: c, ci: ci, it: it, ii: ii });
    }));
    const catOpts = ['<option value="all">كل الأقسام (' + (db || []).length + ')</option>']
        .concat((db || []).map((c, i) => '<option value="' + i + '"' + (String(catF) === String(i) ? ' selected' : '') + '>' + esc(c.name) + '</option>')).join('');

    const table = rows.map(r => {
        const it = r.it, imgs = proItemImages(it), pct = proDiscountPct(it);
        const qs = getQs(it);
        return '<tr>' +
            '<td style="min-width:190px"><div style="display:flex;align-items:center;gap:9px">' +
                '<div style="width:42px;height:42px;border-radius:10px;overflow:hidden;background:var(--bg-soft);display:grid;place-items:center;flex-shrink:0;font-size:1.1rem">' +
                    (imgs.length ? '<img src="' + esc(imgs[0]) + '" style="width:100%;height:100%;object-fit:cover" loading="lazy">' : '📦') + '</div>' +
                '<div style="min-width:0"><div style="font-weight:800;font-size:.84rem">' + esc(it.n) + '</div>' +
                '<div style="font-size:.7rem;color:var(--text-muted);font-weight:700">' + esc(r.c.name) + (imgs.length > 1 ? ' · 🖼️ ' + imgs.length : '') + (String(it.desc || '').trim() ? ' · 📝' : '') + '</div></div>' +
            '</div></td>' +
            '<td style="white-space:nowrap"><div style="font-weight:900;font-size:.84rem">' + fmt(itemPrice(it)) + ' ج</div>' +
                (proOldPrice(it) > itemPrice(it) ? '<div style="font-size:.7rem"><span class="pro-old-price">' + fmt(proOldPrice(it)) + '</span> <span style="color:var(--pro-sale);font-weight:900">-' + pct + '%</span></div>' : '') + '</td>' +
            '<td><div style="font-weight:900;font-size:.84rem;color:' + (qs === 0 ? 'var(--danger)' : qs <= getMin(it) ? 'var(--gold)' : 'var(--success)') + '">' + qs + '</div>' +
                '<div style="font-size:.68rem;color:var(--text-muted);font-weight:700">مخزن ' + getQ(it) + '</div></td>' +
            '<td><label class="pro-switch"><input type="checkbox" ' + (qs > 0 ? 'checked' : '') + ' ' + pAct("proProductToggle", [r.ci, r.ii, pAct.CHECKED], "change") + '><span class="pro-switch-track"></span></label></td>' +
            '<td><div class="mini-actions"><button class="mini-btn" title="تعديل" ' + pAct("proProductEdit", [r.ci, r.ii], "click") + '>✏️</button>' +
                '<button class="mini-btn" title="حذف" ' + pAct("proProductDelete", [r.ci, r.ii], "click") + ' style="color:var(--danger)">🗑️</button></div></td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="5" style="text-align:center;padding:30px;color:var(--text-muted);font-weight:700">لا توجد منتجات مطابقة</td></tr>';

    return '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>📦 ' + rows.length + ' منتج</h3>' +
            '<button class="btn btn-primary" style="padding:8px 15px;font-size:.82rem" ' + pAct("proProductNew", [], "click") + '>➕ منتج جديد</button></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
            '<input type="search" placeholder="🔍 ابحث بالاسم أو الباركود..." value="' + esc(proAdminState.prodQ) + '" ' +
                '' + pAct("proAdminSearchProd", [pAct.VALUE], "input") + ' ' +
                'style="flex:1;min-width:180px;padding:10px 13px;border-radius:11px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:700">' +
            '<select ' + pAct("proAdminFilterCat", [pAct.VALUE], "change") + ' style="padding:10px 13px;border-radius:11px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:800">' + catOpts + '</select>' +
        '</div>' +
        '<div class="table-wrap" style="margin:0"><table><thead><tr><th>المنتج</th><th>السعر</th><th>المتاح</th><th>متوفر</th><th>إجراءات</th></tr></thead><tbody>' + table + '</tbody></table></div>' +
    '</div>';
}
function proProductToggle(ci, ii, on) {
    const it = db[ci] && db[ci].items[ii];
    if (!it) return;
    const target = on ? Math.max(getQ(it), 1) : 0;
    it.qs = target;
    if (on && getQ(it) < target) it.q = target;
    save();
    proQueueSafe({ t: 'item-upd', lid: it.lid, catLid: db[ci].lid });
    toast(on ? '✅ صار المنتج متاحًا للبيع' : '⏸️ أُوقف عرض المنتج');
    proAdminRender();
}
function proProductNew() {
    if (!db || !db.length) return toast('⚠️ أضف قسمًا أولًا');
    proAdminState.view = 'productForm';
    proAdminState.editing = { ci: 0, ii: -1 };
    proAdminState.form = { n: '', p: '', pn: '', oldP: '', q: 0, qs: 0, min: 5, b: '', desc: '', catCi: 0, imgs: [] };
    proAdminRender();
}
function proProductEdit(ci, ii) {
    const it = db[ci] && db[ci].items[ii];
    if (!it) return;
    proAdminState.view = 'productForm';
    proAdminState.editing = { ci: ci, ii: ii };
    proAdminState.form = {
        n: it.n || '', p: it.p || '', pn: it.pn !== undefined ? it.pn : itemPrice(it),
        oldP: proOldPrice(it) || '', q: getQ(it), qs: getQs(it), min: getMin(it),
        b: it.b || '', desc: it.desc || '', catCi: ci, imgs: proItemImages(it).slice(0, 8)
    };
    proAdminRender();
}
function proProductFormSet(k, v) {
    if (!proAdminState.form) return;
    proAdminState.form[k] = v;
}
function proViewProductForm() {
    const f = proAdminState.form;
    if (!f) return '';
    const isNew = proAdminState.editing.ii === -1;
    const catOpts = (db || []).map((c, i) => '<option value="' + i + '"' + (String(f.catCi) === String(i) ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
    const tiles = f.imgs.map((u, k) =>
        '<div class="pro-img-tile">' +
            '<img src="' + esc(u) + '" alt="">' +
            '<button class="pro-img-del" ' + pAct("proProductImgRemove", [k], "click") + ' title="حذف">✕</button>' +
            '<button class="pro-img-cover" ' + pAct("proProductImgCover", [k], "click") + '>' + (k === 0 ? '✓ الغلاف' : 'اجعله غلافًا') + '</button>' +
        '</div>').join('');

    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">' +
        '<button class="btn btn-outline" style="padding:8px 14px;font-size:.82rem" ' + pAct("proAdminGo", ["products"], "click") + '>← رجوع للمنتجات</button></div>' +
    '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>' + (isNew ? '➕ منتج جديد' : '✏️ تعديل: ' + esc(f.n)) + '</h3></div>' +
        '<div class="pro-choice-grid" style="grid-template-columns:1fr 1fr">' +
            '<div class="form-group"><label>اسم المنتج *</label><input type="text" value="' + esc(f.n) + '" ' + pAct("proProductFormSet", ["n", pAct.VALUE], "input") + ' placeholder="مثال: كراسة 60 ورقة"></div>' +
            '<div class="form-group"><label>القسم</label><select ' + pAct("proProductFormSet", ["catCi", pAct.VALUE], "change") + '>' + catOpts + '</select></div>' +
        '</div>' +
        '<div class="pro-choice-grid" style="grid-template-columns:1fr 1fr 1fr">' +
            '<div class="form-group"><label>السعر (يظهر للعميل) *</label><input type="text" value="' + esc(f.p) + '" ' + pAct("proProductFormSet", ["p", pAct.VALUE], "input") + ' placeholder="25"></div>' +
            '<div class="form-group"><label>السعر قبل الخصم</label><input type="number" value="' + esc(f.oldP) + '" ' + pAct("proProductFormSet", ["oldP", pAct.VALUE], "input") + ' placeholder="35" min="0" step="0.5"></div>' +
            '<div class="form-group"><label>حد التنبيه</label><input type="number" value="' + esc(f.min) + '" ' + pAct("proProductFormSet", ["min", pAct.VALUE], "input") + ' min="0"></div>' +
        '</div>' +
        '<div class="pro-choice-grid" style="grid-template-columns:1fr 1fr 1fr">' +
            '<div class="form-group"><label>إجمالي المخزن</label><input type="number" value="' + esc(f.q) + '" ' + pAct("proProductFormSet", ["q", pAct.VALUE], "input") + ' min="0"></div>' +
            '<div class="form-group"><label>المتاح للبيع (المعروض)</label><input type="number" value="' + esc(f.qs) + '" ' + pAct("proProductFormSet", ["qs", pAct.VALUE], "input") + ' min="0"></div>' +
            '<div class="form-group"><label>الباركود</label><input type="text" value="' + esc(f.b) + '" ' + pAct("proProductFormSet", ["b", pAct.VALUE], "input") + ' style="direction:ltr;text-align:left"></div>' +
        '</div>' +
        '<div class="form-group"><label>📝 وصف المنتج (يظهر في صفحة المنتج)</label>' +
            '<textarea rows="4" ' + pAct("proProductFormSet", ["desc", pAct.VALUE], "input") + ' placeholder="اكتب وصفًا يوضّح المقاس والمادة والاستخدام..." style="width:100%;padding:11px;border-radius:11px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:600;resize:vertical">' + esc(f.desc) + '</textarea></div>' +
        '<div class="form-group"><label>🖼️ صور المنتج (حتى 8 — الأولى هي الغلاف)</label>' +
            '<div class="pro-imgs-grid">' + tiles +
                '<label class="pro-img-add"><input type="file" accept="image/*" multiple style="display:none" ' + pAct("proProductImgPick", [pAct.EVENT], "change") + '>' +
                '<span style="font-size:1.4rem">＋</span><span>إضافة صورة</span></label>' +
            '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">' +
            '<button class="btn btn-primary" style="padding:12px 24px" ' + pAct("proProductSave", [], "click") + '>💾 حفظ المنتج</button>' +
            '<button class="btn btn-outline" style="padding:12px 18px" ' + pAct("proAdminGo", ["products"], "click") + '>إلغاء</button>' +
            (isNew ? '' : '<button class="btn btn-outline" style="padding:12px 18px;color:var(--danger);border-color:var(--danger);margin-inline-start:auto" ' + pAct("proProductDelete", [proAdminState.editing.ci, proAdminState.editing.ii], "click") + '>🗑️ حذف</button>') +
        '</div>' +
    '</div>';
}
function proProductImgPick(ev) {
    const files = Array.prototype.slice.call(ev.target.files || []);
    if (!files.length) return;
    const f = proAdminState.form;
    const room = 8 - f.imgs.length;
    files.slice(0, Math.max(0, room)).forEach(file => {
        if (file.size > 12 * 1024 * 1024) { toast('⚠️ صورة كبيرة جدًا: ' + file.name); return; }
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.onload = function () {
                const max = 900;
                const scale = Math.min(max / img.width, max / img.height, 1);
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale));
                c.height = Math.max(1, Math.round(img.height * scale));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                const data = c.toDataURL('image/jpeg', 0.78);
                proAdminState.form.imgs.push(data);
                proAdminRender();
            };
            img.onerror = function () { toast('⚠️ تعذّر قراءة الصورة'); };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
    ev.target.value = '';
}
function proProductImgRemove(k) {
    proAdminState.form.imgs.splice(k, 1);
    proAdminRender();
}
function proProductImgCover(k) {
    const f = proAdminState.form;
    const im = f.imgs.splice(k, 1)[0];
    f.imgs.unshift(im);
    proAdminRender();
}
async function proUploadImage(dataUrl, key) {
    if (proPreview || !dataUrl || dataUrl.indexOf('data:image') !== 0) return dataUrl;
    if (typeof cloudReady !== 'function' || !cloudReady()) return dataUrl;
    try {
        const blob = await (await fetch(dataUrl)).blob();
        const path = 'p_' + key + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.jpg';
        const { error } = await sb.storage.from('products').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
        if (error) return dataUrl;
        return sb.storage.from('products').getPublicUrl(path).data.publicUrl || dataUrl;
    } catch (e) { return dataUrl; }
}
async function proProductSave() {
    const f = proAdminState.form;
    if (!f) return;
    if (!String(f.n).trim()) return toast('✍️ اكتب اسم المنتج');
    if (!String(f.p).trim()) return toast('✍️ اكتب سعر المنتج');
    const ci = parseInt(f.catCi, 10) || 0;
    const isNew = proAdminState.editing.ii === -1;
    toast('⏳ جاري الحفظ...');
    // رفع الصور الجديدة (data:) إلى Storage — مع إبقائها كما هي أوفلاين
    const key = isNew ? ('new' + Date.now()) : (db[ci].items[proAdminState.editing.ii] || {}).lid || 'p';
    const finalImgs = [];
    for (let i = 0; i < f.imgs.length; i++) finalImgs.push(await proUploadImage(f.imgs[i], key + '_' + i));

    const pn = proNum(f.pn !== '' && f.pn !== undefined ? f.pn : firstNum(f.p));
    let it;
    if (isNew) {
        it = { n: String(f.n).trim(), p: String(f.p).trim(), pn: firstNum(String(f.p)) || pn, q: proNum(f.q), qs: proNum(f.qs), min: proNum(f.min), b: String(f.b).trim(), img: finalImgs[0] || '', imgUrl: '', lid: genLid() };
        db[ci].items.push(it);
        proAdminState.editing = { ci: ci, ii: db[ci].items.length - 1 };
    } else {
        it = db[proAdminState.editing.ci].items[proAdminState.editing.ii];
        it.n = String(f.n).trim();
        it.p = String(f.p).trim();
        it.pn = firstNum(String(f.p)) || pn;
        it.q = proNum(f.q);
        it.qs = proNum(f.qs);
        it.min = proNum(f.min);
        it.b = String(f.b).trim();
    }
    it.oldP = proNum(f.oldP) > 0 ? proNum(f.oldP) : 0;
    it.desc = String(f.desc || '').trim();
    it.imgs = finalImgs.slice(1);
    it.img = finalImgs[0] || it.img || '';
    save();
    proQueueSafe({ t: isNew ? 'item-ins' : 'item-upd', lid: it.lid, catLid: db[ci].lid });
    toast('✅ تم حفظ المنتج');
    proAdminState.view = 'products';
    proAdminState.form = null;
    proAdminRender();
}
function proProductDelete(ci, ii) {
    const it = db[ci] && db[ci].items[ii];
    if (!it) return;
    if (!confirm('حذف «' + it.n + '»؟ يمكن استعادته من سلة المحذوفات.')) return;
    const removed = db[ci].items.splice(ii, 1)[0];
    trashPush({ type: 'item', lid: removed.lid, cid: removed.cid || null, name: removed.n, catName: db[ci].name, catLid: db[ci].lid, snapshot: removed });
    proQueueSafe({ t: 'item-del', lid: removed.lid, cid: removed.cid });
    logAction('حذف صنف', removed.n);
    save();
    toast('🗑️ تم الحذف — يمكنك استعادته من سلة المحذوفات');
    proAdminState.view = 'products';
    proAdminState.form = null;
    proAdminRender();
}

// ═══════════════════════════════════════════════════════════════════════════
//  7) الأقسام
// ═══════════════════════════════════════════════════════════════════════════
function proViewCategories() {
    const rows = (db || []).map((c, ci) => {
        const n = (c.items || []).length;
        const avail = (c.items || []).filter(it => getQs(it) > 0).length;
        return '<div style="display:flex;align-items:center;gap:11px;padding:11px 2px;border-bottom:1px solid var(--border)">' +
            '<div style="width:46px;height:46px;border-radius:50%;overflow:hidden;background:var(--bg-soft);display:grid;place-items:center;font-size:1.2rem;flex-shrink:0">' +
                (c.image ? '<img src="' + esc(c.image) + '" style="width:100%;height:100%;object-fit:cover" loading="lazy">' : (c.icon || '📦')) + '</div>' +
            '<div style="flex:1;min-width:0">' +
                '<div style="font-weight:800;font-size:.88rem">' + esc(c.name) + '</div>' +
                '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700">' + n + ' منتج · ' + avail + ' متاح</div>' +
            '</div>' +
            '<div style="display:flex;gap:5px">' +
                '<button class="mini-btn" title="أعلى" ' + pAct("proCatMove", [ci, -1], "click") + ' ' + (ci === 0 ? 'disabled style="opacity:.35"' : '') + '>↑</button>' +
                '<button class="mini-btn" title="أسفل" ' + pAct("proCatMove", [ci, 1], "click") + ' ' + (ci === db.length - 1 ? 'disabled style="opacity:.35"' : '') + '>↓</button>' +
                '<button class="mini-btn" title="صورة" ' + pAct("proCatPickImage", [ci], "click") + '>🖼️</button>' +
                '<button class="mini-btn" title="تعديل" ' + pAct("proCatRename", [ci], "click") + '>✏️</button>' +
                '<button class="mini-btn" title="حذف" style="color:var(--danger)" ' + pAct("proCatDelete", [ci], "click") + '>🗑️</button>' +
            '</div>' +
        '</div>';
    }).join('') || '<div style="padding:26px;text-align:center;color:var(--text-muted);font-weight:700">لا توجد أقسام بعد</div>';

    return '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>📂 ' + (db || []).length + ' قسم</h3>' +
            '<button class="btn btn-primary" style="padding:8px 15px;font-size:.82rem" ' + pAct("proCatAdd", [], "click") + '>➕ قسم جديد</button></div>' +
        '<div style="font-size:.78rem;color:var(--text-muted);font-weight:700;margin-bottom:8px">ترتيب الأقسام هنا هو نفسه ترتيب ظهورها للعميل في المتجر.</div>' +
        rows +
    '</div>';
}
function proCatAdd() {
    const name = prompt('اسم القسم الجديد:');
    if (!name || !name.trim()) return;
    db.push({ name: name.trim(), lid: genLid(), items: [] });
    save();
    proQueueSafe({ t: 'cat-ins', lid: db[db.length - 1].lid, so: db.length - 1 });
    logAction('إضافة قسم', name.trim());
    toast('✅ أُضيف القسم');
    proAdminRender();
}
function proCatRename(ci) {
    const c = db[ci];
    if (!c) return;
    const name = prompt('اسم القسم:', c.name);
    if (!name || !name.trim() || name.trim() === c.name) return;
    c.name = name.trim();
    save();
    proQueueSafe({ t: 'cat-upd', lid: c.lid });
    toast('✅ تم تحديث اسم القسم');
    proAdminRender();
}
function proCatMove(ci, dir) {
    const to = ci + dir;
    if (to < 0 || to >= db.length) return;
    const tmp = db[ci]; db[ci] = db[to]; db[to] = tmp;
    save();
    // ترتيب السحابة يُحدَّث مباشرة (لا يعتمد على الطابور لأنه لا يحمل sort_order)
    if (!proPreview && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
        db.forEach((c, i) => { if (c.cid) sb.from('categories').update({ sort_order: i }).eq('id', c.cid).then(() => {}, () => {}); });
    }
    proAdminRender();
}
function proCatPickImage(ci) {
    const c = db[ci];
    if (!c) return;
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = function () {
        const file = inp.files && inp.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.onload = function () {
                const max = 400;
                const scale = Math.min(max / img.width, max / img.height, 1);
                const cv = document.createElement('canvas');
                cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
                cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                const data = cv.toDataURL('image/jpeg', 0.8);
                proUploadImage(data, 'cat_' + (c.cid || c.lid)).then(url => {
                    c.image = url;
                    save();
                    if (!proPreview && c.cid && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
                        sb.from('categories').update({ image_url: url }).eq('id', c.cid).then(() => {}, () => {});
                    }
                    toast('✅ تم تحديث صورة القسم');
                    proAdminRender();
                });
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    };
    inp.click();
}
function proCatDelete(ci) {
    const c = db[ci];
    if (!c) return;
    if ((c.items || []).length > 0 && !confirm('القسم «' + c.name + '» فيه ' + c.items.length + ' منتج. سيُحذف القسم وتُنقل منتجاته إلى أول قسم آخر. متابعة؟')) return;
    else if ((c.items || []).length === 0 && !confirm('حذف القسم «' + c.name + '»؟')) return;
    const target = db.filter((_, i) => i !== ci)[0];
    if (c.items.length && !target) return toast('⚠️ لا يمكن حذف القسم الأخير وفيه منتجات');
    if (c.items.length) target.items = target.items.concat(c.items);
    db.splice(ci, 1);
    if (c.cid) proQueueSafe({ t: 'cat-del', lid: c.lid, cid: c.cid });
    save();
    toast('🗑️ تم حذف القسم');
    proAdminRender();
}

// ═══════════════════════════════════════════════════════════════════════════
//  8) البنرات
// ═══════════════════════════════════════════════════════════════════════════
async function proLoadBanners() {
    if (typeof cloudReady === 'function' && cloudReady() && !proPreview) {
        try {
            const { data, error } = await sb.from('banners').select('*').is('deleted_at', null).order('sort_order');
            if (!error && Array.isArray(data)) { proCacheBanners(data); return; }
        } catch (e) {}
    }
    if (!proBanners.length) proBanners = proLocalBanners();
}
function proBannerPersistLocal() {
    try { localStorage.setItem('al_sayed_banners', JSON.stringify(proBanners)); } catch (e) {}
}
function proViewBanners() {
    const rows = proBanners.map((b, i) =>
        '<div style="display:flex;align-items:center;gap:11px;padding:11px 2px;border-bottom:1px solid var(--border)">' +
            '<div style="width:82px;height:46px;border-radius:10px;overflow:hidden;background:linear-gradient(135deg,var(--primary),var(--accent));display:grid;place-items:center;color:#fff;font-size:1.3rem;flex-shrink:0">' +
                (b.image_url ? '<img src="' + esc(b.image_url) + '" style="width:100%;height:100%;object-fit:cover" loading="lazy">' : (b.emoji || '🖼️')) + '</div>' +
            '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(b.title || '(بلا عنوان)') + '</div>' +
                '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(b.subtitle || '') + '</div></div>' +
            '<label class="pro-switch"><input type="checkbox" ' + (b.active !== false ? 'checked' : '') + ' ' + pAct("proBannerToggle", [i, pAct.CHECKED], "change") + '><span class="pro-switch-track"></span></label>' +
            '<div style="display:flex;gap:5px">' +
                '<button class="mini-btn" ' + pAct("proBannerMove", [i, -1], "click") + ' ' + (i === 0 ? 'disabled style="opacity:.35"' : '') + '>↑</button>' +
                '<button class="mini-btn" ' + pAct("proBannerMove", [i, 1], "click") + ' ' + (i === proBanners.length - 1 ? 'disabled style="opacity:.35"' : '') + '>↓</button>' +
                '<button class="mini-btn" ' + pAct("proBannerEdit", [i], "click") + '>✏️</button>' +
                '<button class="mini-btn" style="color:var(--danger)" ' + pAct("proBannerDelete", [i], "click") + '>🗑️</button>' +
            '</div>' +
        '</div>').join('') ||
        '<div style="padding:26px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.86rem">لا توجد بنرات — سيظهر بنر افتراضي أنيق في الصفحة الرئيسية</div>';

    const editing = proAdminState.editing && proAdminState.editing.bannerIdx !== undefined;
    const form = editing ? proBannerFormHtml() : '';
    return '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>🖼️ بنرات الصفحة الرئيسية</h3>' +
            '<button class="btn btn-primary" style="padding:8px 15px;font-size:.82rem" ' + pAct("proBannerNew", [], "click") + '>➕ بنر جديد</button></div>' +
        '<div style="font-size:.78rem;color:var(--text-muted);font-weight:700;margin-bottom:8px">تظهر هذه البنرات كسلايدر متحرك أعلى الصفحة الرئيسية للعميل.</div>' +
        rows +
    '</div>' + form;
}
function proBannerFormHtml() {
    const f = proAdminState.form || {};
    const linkTypes = [['category', 'قسم'], ['product', 'منتج'], ['url', 'رابط خارجي'], ['none', 'بدون رابط']];
    const opts = linkTypes.map(t => '<option value="' + t[0] + '"' + (f.link_type === t[0] ? ' selected' : '') + '>' + t[1] + '</option>').join('');
    return '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>' + (f.id ? '✏️ تعديل بنر' : '➕ بنر جديد') + '</h3></div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>العنوان *</label><input type="text" value="' + esc(f.title || '') + '" ' + pAct("proBannerField", ["title", pAct.VALUE], "input") + ' placeholder="عروض العودة للمدارس"></div>' +
            '<div class="form-group"><label>العنوان الفرعي</label><input type="text" value="' + esc(f.subtitle || '') + '" ' + pAct("proBannerField", ["subtitle", pAct.VALUE], "input") + ' placeholder="خصومات حتى 30%"></div>' +
        '</div>' +
        '<div class="pro-choice-grid" style="grid-template-columns:1fr 1fr 1fr">' +
            '<div class="form-group"><label>نص الزر</label><input type="text" value="' + esc(f.cta_text || '') + '" ' + pAct("proBannerField", ["cta_text", pAct.VALUE], "input") + ' placeholder="تسوّق الآن"></div>' +
            '<div class="form-group"><label>إيموجي</label><input type="text" value="' + esc(f.emoji || '') + '" ' + pAct("proBannerField", ["emoji", pAct.VALUE], "input") + ' placeholder="🎒"></div>' +
            '<div class="form-group"><label>نوع الرابط</label><select ' + pAct("proBannerField", ["link_type", pAct.VALUE], "change") + '>' + opts + '</select></div>' +
        '</div>' +
        '<div class="form-group"><label>قيمة الرابط (رقم القسم أو المنتج أو رابط)</label><input type="text" value="' + esc(f.link_value || '') + '" ' + pAct("proBannerField", ["link_value", pAct.VALUE], "input") + ' style="direction:ltr;text-align:left"></div>' +
        '<div class="form-group"><label>صورة الخلفية (اختياري)</label>' +
            '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
                (f.image_url ? '<div class="pro-img-tile" style="width:120px;height:64px"><img src="' + esc(f.image_url) + '" alt=""></div>' : '') +
                '<label class="pro-img-add" style="width:120px;height:64px"><input type="file" accept="image/*" style="display:none" ' + pAct("proBannerImgPick", [pAct.EVENT], "change") + '><span>＋</span><span>صورة</span></label>' +
                (f.image_url ? '<button class="btn btn-ghost" style="font-size:.78rem" ' + pAct("proBannerImageClear", [], "click") + '>حذف الصورة</button>' : '') +
            '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">' +
            '<button class="btn btn-primary" style="padding:11px 22px" ' + pAct("proBannerSave", [], "click") + '>💾 حفظ البنر</button>' +
            '<button class="btn btn-outline" style="padding:11px 16px" ' + pAct("proBannerFormClear", [], "click") + '>إلغاء</button>' +
        '</div>' +
    '</div>';
}
function proBannerNew() {
    proAdminState.editing = { bannerIdx: proBanners.length, isNew: true };
    proAdminState.form = { title: '', subtitle: '', image_url: '', emoji: '', cta_text: 'تسوّق الآن', link_type: 'none', link_value: '', active: true };
    proAdminRender();
}
function proBannerEdit(i) {
    const b = proBanners[i];
    proAdminState.editing = { bannerIdx: i, isNew: false };
    proAdminState.form = Object.assign({}, b);
    proAdminRender();
}
function proBannerImgPick(ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            const max = 1400;
            const scale = Math.min(max / img.width, max / img.height, 1);
            const cv = document.createElement('canvas');
            cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            proUploadImage(cv.toDataURL('image/jpeg', 0.8), 'banner_' + Date.now()).then(url => {
                proAdminState.form.image_url = url;
                proAdminRender();
            });
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}
async function proBannerSave() {
    const f = proAdminState.form;
    if (!f || !String(f.title || '').trim()) return toast('✍️ اكتب عنوان البنر');
    const i = proAdminState.editing.bannerIdx;
    const rec = {
        title: String(f.title).trim(), subtitle: String(f.subtitle || '').trim(),
        image_url: f.image_url || '', emoji: f.emoji || '', cta_text: f.cta_text || 'تسوّق الآن',
        link_type: f.link_type || 'none', link_value: f.link_value || '',
        sort_order: i, active: f.active !== false
    };
    if (!proPreview && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
        try {
            if (proAdminState.editing.isNew) {
                const { data, error } = await sb.from('banners').insert(rec).select().single();
                if (error) throw error;
                rec.id = data.id;
            } else if (f.id) {
                const { error } = await sb.from('banners').update(rec).eq('id', f.id);
                if (error) throw error;
                rec.id = f.id;
            }
        } catch (e) { toast('⚠️ لم يُحفظ على السحابة: ' + ((e && e.message) || 'تحقّق من تنفيذ ترقية قاعدة البيانات')); }
    }
    if (proAdminState.editing.isNew) proBanners.push(rec);
    else proBanners[i] = Object.assign({}, proBanners[i], rec);
    proBannerPersistLocal();
    proAdminState.editing = null; proAdminState.form = null;
    toast('✅ تم حفظ البنر');
    proAdminRender();
}
function proBannerDelete(i) {
    const b = proBanners[i];
    if (!b || !confirm('حذف البنر «' + (b.title || '') + '»؟')) return;
    if (!proPreview && b.id && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
        sb.from('banners').update({ deleted_at: new Date().toISOString() }).eq('id', b.id).then(() => {}, () => {});
    }
    proBanners.splice(i, 1);
    proBannerPersistLocal();
    toast('🗑️ تم حذف البنر');
    proAdminRender();
}
function proBannerToggle(i, on) {
    proBanners[i].active = !!on;
    proBannerPersistLocal();
    if (!proPreview && proBanners[i].id && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
        sb.from('banners').update({ active: !!on }).eq('id', proBanners[i].id).then(() => {}, () => {});
    }
    toast(on ? '✅ البنر ظاهر الآن' : '⏸️ أُخفي البنر');
}
function proBannerMove(i, dir) {
    const to = i + dir;
    if (to < 0 || to >= proBanners.length) return;
    const t = proBanners[i]; proBanners[i] = proBanners[to]; proBanners[to] = t;
    proBanners.forEach((b, k) => {
        b.sort_order = k;
        if (!proPreview && b.id && typeof cloudReady === 'function' && cloudReady() && sessionRole === 'admin') {
            sb.from('banners').update({ sort_order: k }).eq('id', b.id).then(() => {}, () => {});
        }
    });
    proBannerPersistLocal();
    proAdminRender();
}

// ═══════════════════════════════════════════════════════════════════════════
//  9) العملاء والصلاحيات
// ═══════════════════════════════════════════════════════════════════════════
let proCustomersCache = null;
async function proLoadCustomers() {
    if (proCustomersCache) return;
    if (typeof cloudReady !== 'function' || !cloudReady()) { proCustomersCache = []; return; }
    try {
        const { data } = await sb.from('profiles').select('*').order('created_at');
        proCustomersCache = data || [];
    } catch (e) { proCustomersCache = []; }
    if (proAdminState.view === 'customers') {
        const c = document.getElementById('proAdminContent');
        if (c) c.innerHTML = proViewCustomers();
    }
}
function proViewCustomers() {
    const list = proCustomersCache || [];
    const roleNames = { admin: '🛡️ مدير', worker: '👷 عامل', customer: '👤 عميل' };
    const counts = {
        admin: list.filter(u => u.role === 'admin').length,
        worker: list.filter(u => u.role === 'worker').length,
        customer: list.filter(u => u.role === 'customer').length
    };
    const rows = list.map(u =>
        '<div style="display:flex;align-items:center;gap:11px;padding:10px 2px;border-bottom:1px solid var(--border)">' +
            '<div style="width:38px;height:38px;border-radius:50%;background:var(--bg-soft);display:grid;place-items:center;font-size:1rem;flex-shrink:0">' + (u.role === 'admin' ? '🛡️' : u.role === 'worker' ? '👷' : '👤') + '</div>' +
            '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.85rem">' + esc(u.display_name || u.username) + '</div>' +
            '<div style="font-size:.72rem;color:var(--text-muted);font-weight:700">@' + esc(u.username) + '</div></div>' +
            '<select ' + pAct("proChangeRole", [('' + u.id + ''), pAct.VALUE], "change") + ' style="padding:6px 10px;border-radius:9px;border:1px solid var(--border);background:var(--bg-card);font-family:inherit;font-weight:800;font-size:.78rem">' +
                ['admin', 'worker', 'customer'].map(r => '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + roleNames[r] + '</option>').join('') +
            '</select>' +
        '</div>').join('') || '<div style="padding:24px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.85rem">' +
            (typeof cloudReady === 'function' && cloudReady() ? 'لا توجد حسابات بعد' : 'قائمة الحسابات تحتاج اتصالًا بالسحابة') + '</div>';

    const permKeys = [['stock', '📦 صفحة المخزن'], ['add', '➕ إضافة'], ['del', '✏️ تعديل وحذف'], ['dash', '📊 لوحة التحكم'], ['history', '📋 سجل الطلبات'], ['exp', '📥 تصدير'], ['invoice', '🧾 إنشاء فاتورة']];
    const permBlock = ['worker', 'customer'].map(role =>
        '<div style="margin-bottom:12px">' +
            '<div style="font-weight:900;font-size:.86rem;margin-bottom:7px">' + (role === 'worker' ? '👷 صلاحيات العامل' : '👤 صلاحيات العميل') + ' (' + counts[role] + ')</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:7px">' +
                permKeys.map(k =>
                    '<label class="pro-pill" style="cursor:pointer;' + (effectivePerm(role, k[0]) ? 'background:var(--primary);color:#fff;border-color:var(--primary)' : '') + '">' +
                        '<input type="checkbox" ' + (effectivePerm(role, k[0]) ? 'checked' : '') + ' ' + pAct("proRolePerm", [role, k[0], pAct.CHECKED], "change") + ' style="width:14px;height:14px">' +
                        k[1] +
                    '</label>').join('') +
            '</div>' +
        '</div>').join('');

    return '<div class="pro-kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
        '<div class="pro-kpi-card"><div class="pro-kpi-lbl">🛡️ مديرون</div><div class="pro-kpi-val">' + counts.admin + '</div></div>' +
        '<div class="pro-kpi-card"><div class="pro-kpi-lbl">👷 عاملون</div><div class="pro-kpi-val">' + counts.worker + '</div></div>' +
        '<div class="pro-kpi-card"><div class="pro-kpi-lbl">👤 عملاء</div><div class="pro-kpi-val">' + counts.customer + '</div></div>' +
    '</div>' +
    '<div class="pro-card"><div class="pro-card-head"><h3>👥 الحسابات (' + list.length + ')</h3></div>' + rows + '</div>' +
    '<div class="pro-card"><div class="pro-card-head"><h3>🔐 الصلاحيات</h3></div>' + permBlock + '</div>';
}
async function proChangeRole(id, role) {
    if (proPreview) return toast('🔍 وضع المعاينة — لا يُحفظ تغيير الصلاحيات');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('⚠️ يحتاج اتصالًا بالسحابة');
    const { error } = await sb.from('profiles').update({ role: role }).eq('id', id);
    if (error) return toast(proStaffErrMsg(error), 5000);
    if (proCustomersCache) proCustomersCache.forEach(u => { if (u.id === id) u.role = role; });
    toast('✅ تم تغيير الدور');
    logAction('تغيير دور مستخدم', role);
}

// ═══════════════════════════════════════════════════════════════════════════
//  10) إعدادات المتجر والهوية
// ═══════════════════════════════════════════════════════════════════════════
function proToggleStoreOpen() {
    settings.open = proIsOpen() ? '0' : '1';
    saveSettings();
    proSaveSettingsCloud(['store_open']);
    proApplyBranding();
    toast(proIsOpen() ? '✅ المتجر يستقبل الطلبات الآن' : '🌙 المتجر مغلق مؤقتًا');
    proAdminRender();
}
function proSaveSettingsCloud(keys) {
    if (proPreview) return;
    if (typeof cloudReady !== 'function' || !cloudReady() || sessionRole !== 'admin') return;
    const map = { store: 'store_name', address: 'address', phone: 'phone', footer: 'footer', tax: 'tax_pct',
                  desc: 'store_desc', returnDays: 'return_days', returnNote: 'return_note',
                  shipping: 'shipping_fee', freeShip: 'free_shipping_over',
                  couponCode: 'coupon_code', couponPct: 'coupon_pct',
                  open: 'store_open', announce: 'announce_text', logo: 'store_logo', brandColor: 'brand_color',
                  payVodafone: 'pay_vodafone', payInstapay: 'pay_instapay', payBank: 'pay_bank' };
    const rows = [];
    Object.keys(map).forEach(k => { if (!keys || keys.indexOf(map[k]) !== -1) rows.push({ key: map[k], value: String(settings[k] === undefined ? '' : settings[k]) }); });
    if (!rows.length) return;
    Promise.resolve(sb.from('settings').upsert(rows)).then(r => {
        if (r && r.error) toast('⚠️ لم تُحفظ الإعدادات على السحابة: ' + r.error.message);
    }).catch(() => {});
}
function proSetSetting(k, v) {
    settings[k] = v;
}
function proViewSettings() {
    const swatch = ['', '#0d4f6c', '#0f766e', '#7c3aed', '#b91c1c', '#1f2937', '#c2410c'].map(c =>
        '<button class="pro-swatch' + (String(settings.brandColor || '') === c ? ' active' : '') + '" ' +
        'style="background:' + (c || 'linear-gradient(135deg,#0d4f6c,#00c9a7)') + '" ' + pAct("proSettingBrandColor", [c], "click") + ' title="' + (c || 'افتراضي') + '"></button>').join('');

    return '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>🏪 حالة المتجر</h3></div>' +
        '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:var(--bg-soft);padding:13px;border-radius:13px">' +
            '<span style="font-size:1.6rem">' + (proIsOpen() ? '🟢' : '🌙') + '</span>' +
            '<div style="flex:1;min-width:150px"><div style="font-weight:900;font-size:.9rem">' + (proIsOpen() ? 'المتجر مفتوح ويستقبل الطلبات' : 'المتجر مغلق مؤقتًا') + '</div>' +
            '<div style="font-size:.75rem;color:var(--text-muted);font-weight:700">' + (proIsOpen() ? 'الزوار يستطيعون إتمام الطلبات الآن.' : 'الزوار يرون المنتجات لكن لا يمكنهم إتمام الطلب.') + '</div></div>' +
            '<label class="pro-switch"><input type="checkbox" ' + (proIsOpen() ? 'checked' : '') + ' ' + pAct("proToggleStoreOpen", [], "change") + '><span class="pro-switch-track"></span></label>' +
        '</div>' +
    '</div>' +

    '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>🎨 هوية المتجر</h3></div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>اسم المتجر</label><input type="text" value="' + esc(settings.store || '') + '" ' + pAct("proSetSetting", ["store", pAct.VALUE], "input") + '></div>' +
            '<div class="form-group"><label>رقم الهاتف / واتساب</label><input type="tel" value="' + esc(settings.phone || '') + '" ' + pAct("proSetSetting", ["phone", pAct.VALUE], "input") + ' style="direction:ltr;text-align:left"></div>' +
        '</div>' +
        '<div class="form-group"><label>وصف المتجر (يظهر في الرئيسية والتذييل)</label><textarea rows="2" ' + pAct("proSetSetting", ["desc", pAct.VALUE], "input") + ' style="width:100%;padding:11px;border-radius:11px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:600;resize:vertical">' + esc(settings.desc || '') + '</textarea></div>' +
        '<div class="form-group"><label>📣 شريط الإعلان العلوي (اتركه فارغًا لإخفائه)</label><input type="text" value="' + esc(settings.announce || '') + '" ' + pAct("proSetSetting", ["announce", pAct.VALUE], "input") + ' placeholder="مثال: شحن مجاني لأي طلب فوق 300 ج.م"></div>' +
        '<div class="form-group"><label>الشعار</label>' +
            '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">' +
                (settings.logo ? '<img src="' + esc(settings.logo) + '" style="width:52px;height:52px;border-radius:12px;object-fit:contain;background:#fff;border:1px solid var(--border);padding:3px">' : '') +
                '<label class="pro-img-add" style="width:52px;height:52px;border-radius:12px"><input type="file" accept="image/*" style="display:none" ' + pAct("proLogoPick", [pAct.EVENT], "change") + '><span>＋</span></label>' +
                (settings.logo ? '<button class="btn btn-ghost" style="font-size:.78rem" ' + pAct("proSettingLogoClear", [], "click") + '>حذف</button>' : '') +
            '</div>' +
        '</div>' +
        '<div class="form-group"><label>لون الهوية</label><div class="pro-swatches">' + swatch +
            '<input type="color" value="' + (/^#[0-9a-f]{6}$/i.test(settings.brandColor || '') ? settings.brandColor : '#0d4f6c') + '" ' + pAct("proSettingBrandColor", [pAct.VALUE], "change") + ' style="width:44px;height:38px;border-radius:10px;border:1px solid var(--border);cursor:pointer;background:none">' +
        '</div></div>' +
        '<div class="form-group"><label>العنوان</label><input type="text" value="' + esc(settings.address || '') + '" ' + pAct("proSetSetting", ["address", pAct.VALUE], "input") + '></div>' +
    '</div>' +

    /* 💵 2026-12-26 (قرار المالك): طريقة الدفع الوحيدة = كاش عند الاستلام.
       حُذفت بطاقة «طرق الدفع» بالكامل (فودافون كاش · إنستاباي · تحويل بنكي) وحُذف
       حقلا «مصاريف الشحن» و«شحن مجاني فوق» — لا توصيل ⇒ لا شحن. */
    '<div class="pro-card">' +
        '<div class="pro-card-head"><h3>🏷️ الخصومات والضريبة والإرجاع</h3></div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>الضريبة %</label><input type="number" value="' + proNum(settings.tax) + '" ' + pAct("proSetSetting", ["tax", pAct.VALUE], "input") + ' min="0"></div>' +
            '<div class="form-group"><label>أيام الإرجاع</label><input type="number" value="' + proNum(settings.returnDays) + '" ' + pAct("proSetSetting", ["returnDays", pAct.VALUE], "input") + ' min="0"></div>' +
        '</div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>كود الكوبون</label><input type="text" value="' + esc(settings.couponCode || '') + '" ' + pAct("proSetSetting", ["couponCode", pAct.VALUE], "input") + ' style="direction:ltr;text-align:left"></div>' +
            '<div class="form-group"><label>نسبة الكوبون %</label><input type="number" value="' + proNum(settings.couponPct) + '" ' + pAct("proSetSetting", ["couponPct", pAct.VALUE], "input") + ' min="0" max="100"></div>' +
        '</div>' +
    '</div>' +

    '<div style="display:flex;gap:8px;flex-wrap:wrap;position:sticky;bottom:0;background:var(--bg-body);padding:12px 0;border-top:1px solid var(--border)">' +
        '<button class="btn btn-primary" style="padding:13px 30px" ' + pAct("proSaveSettingsForm", [], "click") + '>💾 حفظ كل الإعدادات</button>' +
        '<button class="btn btn-outline" style="padding:13px 18px" ' + pAct("openSyncStatus", [], "click") + '>☁️ حالة المزامنة</button>' +
        '<button class="btn btn-outline" style="padding:13px 18px" ' + pAct("openTrash", [], "click") + '>🗑️ سلة المحذوفات</button>' +
        '<button class="btn btn-outline" style="padding:13px 18px" ' + pAct("manualBackup", [], "click") + '>💾 نسخة احتياطية</button>' +
    '</div>';
}
function proLogoPick(ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            const max = 320;
            const scale = Math.min(max / img.width, max / img.height, 1);
            const cv = document.createElement('canvas');
            cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            proUploadImage(cv.toDataURL('image/png'), 'logo_' + Date.now()).then(url => {
                settings.logo = url;
                saveSettings();
                proSaveSettingsCloud(['store_logo']);
                proAdminRender();
                toast('✅ تم تحديث الشعار');
            });
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}
function proSaveSettingsForm() {
    saveSettings();
    proSaveSettingsCloud();
    proApplyBranding();
    toast('✅ تم حفظ الإعدادات' + (proPreview ? ' (وضع المعاينة — محليًا فقط)' : ' وستظهر على كل الأجهزة'));
    logAction('تحديث إعدادات المتجر', 'من لوحة التحكم الجديدة');
    proAdminRender();
}

// ═══════════════════════════════════════════════════════════════════════════
//  11) وضع المعاينة (لتجربة اللوحة هنا قبل أي نشر)
// ═══════════════════════════════════════════════════════════════════════════
function proInitPreviewMode() {
    const params = new URLSearchParams(location.search || '');
    if (!params.has('preview')) return false;
    proPreview = true;
    sessionUser = 'مدير (معاينة)';
    sessionRole = 'admin';
    try { applyRoleUI(); } catch (e) {}
    const what = params.get('preview') || 'admin';
    setTimeout(() => {
        try {
            if (what === 'store') { setView('home'); }
            else if (what === 'shop') { setView('shop'); }
            else if (what === 'checkout') { setView('shop'); setTimeout(proOpenCheckout, 400); }
            else { proOpenAdmin('overview'); }
        } catch (e) {}
    }, 700);
    return true;
}

// ═══════════════════════════════════════════════════════════════════════════
//  11-ب) B2 — العاملون · قفل الحساب · كلمة المرور   (2026-12-26)
//
//  المبدأ: لا أحد يرى كلمة مرور أحد — ولا المدير.
//    · إيقاف/تفعيل حساب      → RPC admin_set_profile (مدير فقط + audit_log)
//    · تغيير الدور           → نفس الـRPC (يمنع فقدان آخر مدير نشط)
//    · كلمة مرور عامل نُسيها → رابط إعادة تعيين على إيميله (resetPasswordForEmail)
//    · كلمة مرورك أنت        → تغييرها بكلمة المرور الحالية (updateUser)
//    · الموقوف               → my_role() ترجع null ⇒ كل RLS تُغلَق + login_gate يرفضه
// ═══════════════════════════════════════════════════════════════════════════

let proStaffCache = null;      // [{id, username, display_name, role, active, email}]
let proStaffLoading = false;
let proStaffQuery = '';

function proStaffRoleName(r) {
    return { admin: '🛡️ مدير', worker: '👷 عامل', customer: '👤 عميل' }[r] || r;
}

/** يجلب الفريق مع الإيميلات عبر RPC مدير-فقط، ويسقط بأمان لقائمة profiles */
async function proLoadStaff(force) {
    if (proStaffCache && !force) return proStaffCache;
    if (proStaffLoading) return proStaffCache;
    if (proPreview) {
        // في وضع المعاينة نعرض كاش العملاء المحمّل إن وُجد (بلا إيميلات)
        proStaffCache = (proCustomersCache || []).map(u => Object.assign({}, u, { email: '' }));
        proStaffRenderIfNeeded();
        return proStaffCache;
    }
    if (typeof cloudReady !== 'function' || !cloudReady()) { proStaffCache = []; proStaffRenderIfNeeded(); return proStaffCache; }
    proStaffLoading = true;
    try {
        if (sb && typeof sb.rpc === 'function') {
            const { data, error } = await sb.rpc('admin_profiles_with_email');
            if (!error && Array.isArray(data)) { proStaffCache = data; proStaffLoading = false; proStaffRenderIfNeeded(); return proStaffCache; }
            // الترحيل لم يُطبَّق بعد؟ نكمل بقائمة profiles العادية (بلا إيميل)
            if (error) console.warn('[staff] admin_profiles_with_email:', error.message);
        }
        const { data } = await sb.from('profiles').select('*').order('created_at');
        proStaffCache = (data || []).map(u => Object.assign({ active: true, email: '' }, u));
    } catch (e) { proStaffCache = []; }
    proStaffLoading = false;
    proStaffRenderIfNeeded();
    return proStaffCache;
}

function proStaffRenderIfNeeded() {
    if (proAdminState.view !== 'workers' && proAdminState.view !== 'security') return;
    const c = document.getElementById('proAdminContent');
    if (!c) return;
    c.innerHTML = proAdminState.view === 'workers' ? proViewWorkers() : proViewSecurity();
}

function proStaffList() {
    return (proStaffCache || []).filter(u => u.role === 'admin' || u.role === 'worker');
}
function proStaffCustomers() {
    const q = proStaffQuery.trim().toLowerCase();
    return (proStaffCache || []).filter(u => {
        if (u.role !== 'customer' || u.active === false) return false;
        if (!q) return true;
        return (String(u.username || '') + ' ' + String(u.display_name || '') + ' ' + String(u.email || '')).toLowerCase().includes(q);
    });
}

function proViewWorkers() {
    const staff = proStaffList();
    const suspended = staff.filter(u => u.active === false).length;
    const cloudOff = !(typeof cloudReady === 'function' && cloudReady());

    const row = (u) => {
        const suspendedRow = u.active === false;
        return '<div style="display:flex;align-items:center;gap:11px;padding:11px 2px;border-bottom:1px solid var(--border);flex-wrap:wrap">' +
            '<div style="width:40px;height:40px;border-radius:50%;background:var(--bg-soft);display:grid;place-items:center;font-size:1.05rem;flex-shrink:0;' + (suspendedRow ? 'opacity:.5;filter:grayscale(1)' : '') + '">' +
                (u.role === 'admin' ? '🛡️' : '👷') + '</div>' +
            '<div style="flex:1;min-width:150px">' +
                '<div style="font-weight:800;font-size:.86rem">' + esc(u.display_name || u.username) +
                    (suspendedRow ? ' <span style="font-size:.68rem;font-weight:900;color:#c0392b;background:#fdecea;padding:2px 7px;border-radius:99px">موقوف</span>' : '') + '</div>' +
                '<div style="font-size:.71rem;color:var(--text-muted);font-weight:700">@' + esc(u.username) +
                    (u.email ? ' · ' + esc(u.email) : '') + '</div>' +
            '</div>' +
            '<select ' + pAct("proStaffSetRole", [('' + u.id + ''), pAct.VALUE], "change") + ' style="padding:6px 10px;border-radius:9px;border:1px solid var(--border);background:var(--bg-card);font-family:inherit;font-weight:800;font-size:.76rem">' +
                ['admin', 'worker', 'customer'].map(r => '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + proStaffRoleName(r) + '</option>').join('') +
            '</select>' +
            '<button class="btn btn-outline" style="padding:7px 11px;font-size:.74rem;white-space:nowrap" ' + pAct("proStaffResetPass", [('' + u.id + '')], "click") + ' title="إرسال رابط تعيين كلمة المرور على إيميله">📧 كلمة المرور</button>' +
            '<button class="btn btn-outline" style="padding:7px 11px;font-size:.74rem;white-space:nowrap' + (suspendedRow ? ';color:var(--success);border-color:var(--success)' : ';color:#c0392b;border-color:#c0392b') + '" ' +
                pAct("proStaffToggleActive", [('' + u.id + ''), !suspendedRow], "click") + '>' +
                (suspendedRow ? '🔓 تفعيل' : '🔒 إيقاف') + '</button>' +
        '</div>';
    };

    const customerRows = proStaffCustomers().slice(0, 40).map(u =>
        '<div style="display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid var(--border)">' +
            '<div style="width:34px;height:34px;border-radius:50%;background:var(--bg-soft);display:grid;place-items:center;flex-shrink:0">👤</div>' +
            '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:.83rem">' + esc(u.display_name || u.username) + '</div>' +
            '<div style="font-size:.7rem;color:var(--text-muted);font-weight:700">@' + esc(u.username) + (u.email ? ' · ' + esc(u.email) : '') + '</div></div>' +
            '<button class="btn btn-primary" style="padding:7px 12px;font-size:.75rem" ' + pAct("proStaffSetRole", [('' + u.id + ''), 'worker'], "click") + '>👷 تعيين كعامل</button>' +
        '</div>').join('');

    return '<div class="pro-kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">🛡️ المديرون</div><div class="pro-kpi-val">' + staff.filter(u => u.role === 'admin').length + '</div></div>' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">👷 العاملون</div><div class="pro-kpi-val">' + staff.filter(u => u.role === 'worker').length + '</div></div>' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">⛔ الموقوفون</div><div class="pro-kpi-val" style="' + (suspended ? 'color:#c0392b' : '') + '">' + suspended + '</div></div>' +
        '</div>' +

        (cloudOff ? '<div class="pro-card"><div style="font-weight:800;font-size:.84rem;color:#7a5200;background:#fff7e6;border:1px solid #f5b62c;padding:11px 13px;border-radius:12px">📡 إدارة الحسابات تحتاج اتصالًا بالسحابة — افتح اللوحة من الموقع وأنت متصل.</div></div>' : '') +

        '<div class="pro-card"><div class="pro-card-head"><h3>👥 الفريق (' + staff.length + ')</h3></div>' +
            (staff.length ? staff.map(row).join('') : '<div style="padding:20px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.84rem">' +
                (proStaffLoading ? '⏳ جاري التحميل...' : 'لا يوجد عاملون بعد — عيّن حسابًا من القائمة أدناه') + '</div>') +
            '<div style="font-size:.74rem;color:var(--text-muted);font-weight:700;margin-top:10px;line-height:1.9">' +
                '🔑 «📧 كلمة المرور» ترسل رابط تعيين على إيميل العامل — <b>لا يراها أحد ولا تُخزَّن في الصفحة</b>.<br>' +
                '⛔ «إيقاف» يُخرج الحساب من كل الصلاحيات فورًا (ولو كان داخلًا)، ويمنعه من الدخول.' +
            '</div>' +
        '</div>' +

        '<div class="pro-card"><div class="pro-card-head"><h3>➕ إضافة عامل</h3></div>' +
            '<div style="font-size:.78rem;color:var(--text-muted);font-weight:700;margin-bottom:10px;line-height:1.8">' +
                'العامل يعمل حسابًا بنفسه من الموقع (إيميل + كلمة مرور)، ثم تختاره من هنا وتعيّنه عاملًا. ' +
                'هذا هو المسار الآمن: لا مدير يكتب كلمة مرور أحد.</div>' +
            '<input type="text" value="' + esc(proStaffQuery) + '" placeholder="🔍 ابحث باسم المستخدم أو الإيميل" ' +
                pAct("proStaffSearch", [pAct.VALUE], "input") + ' style="width:100%;padding:11px 13px;border-radius:11px;border:1px solid var(--border);background:var(--bg-body);font-family:inherit;font-weight:700;margin-bottom:6px">' +
            (customerRows || '<div style="padding:16px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.82rem">' +
                (proStaffLoading ? '⏳ جاري التحميل...' : (proStaffQuery ? 'لا نتائج لهذا البحث' : 'لا يوجد عملاء مسجّلون بعد')) + '</div>') +
        '</div>';
}

function proViewSecurity() {
    const me = (proStaffCache || []).find(u => u.username === sessionUser) || null;
    const suspended = proStaffList().filter(u => u.active === false);

    return '<div class="pro-card"><div class="pro-card-head"><h3>👤 حسابك</h3></div>' +
            '<div style="display:flex;align-items:center;gap:11px;padding:4px 2px 12px">' +
                '<div style="width:46px;height:46px;border-radius:50%;background:var(--bg-soft);display:grid;place-items:center;font-size:1.2rem">' + (sessionRole === 'admin' ? '🛡️' : '👷') + '</div>' +
                '<div><div style="font-weight:900;font-size:.95rem">' + esc(sessionUser || '—') + '</div>' +
                '<div style="font-size:.75rem;color:var(--text-muted);font-weight:700">' + proStaffRoleName(sessionRole) +
                    (me && me.email ? ' · ' + esc(me.email) : '') + '</div></div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
                '<button class="btn btn-primary" style="padding:11px 16px;font-size:.83rem" ' + pAct("openPassModal", [], "click") + '>🔑 تغيير كلمة المرور</button>' +
                '<button class="btn btn-outline" style="padding:11px 16px;font-size:.83rem" ' + pAct("proSelfResetPass", [], "click") + '>📧 رابط تعيين على إيميلي</button>' +
                (typeof proCloseAdminLogout === 'function' ? '<button class="btn btn-outline" style="padding:11px 16px;font-size:.83rem" ' + pAct("proCloseAdminLogout", [], "click") + '>🚪 تسجيل الخروج</button>' : '') +
            '</div>' +
            '<div style="font-size:.74rem;color:var(--text-muted);font-weight:700;margin-top:10px;line-height:1.9">' +
                '«تغيير كلمة المرور» يحتاج كلمتك الحالية (يتم التحقق منها على السحابة).<br>' +
                '«رابط تعيين» يرسل رسالة على بريدك — مناسب لو نسيت كلمتك وأنت داخل.' +
            '</div>' +
        '</div>' +

        '<div class="pro-card"><div class="pro-card-head"><h3>🔒 قفل الكاونتر</h3></div>' +
            '<div style="font-size:.8rem;font-weight:700;line-height:1.9;margin-bottom:11px">' +
                'تقفل الشاشة فورًا لو سبت الكاشير — ما حدش يقدر يبيع أو يعدّل قبل ما تدخل كلمة مرورك.</div>' +
            '<button class="btn btn-primary" style="padding:12px 18px;font-size:.86rem" ' + pAct("proLockCounterNow", [], "click") + '>🔒 اقفل الشاشة دلوقتي</button>' +
        '</div>' +

        '<div class="pro-card"><div class="pro-card-head"><h3>⛔ الحسابات الموقوفة (' + suspended.length + ')</h3></div>' +
            (suspended.length
                ? suspended.map(u => '<div style="display:flex;align-items:center;gap:9px;padding:8px 2px;border-bottom:1px solid var(--border)">' +
                    '<span style="font-size:.95rem">🚫</span><div style="flex:1"><div style="font-weight:800;font-size:.84rem">' + esc(u.display_name || u.username) + '</div>' +
                    '<div style="font-size:.7rem;color:var(--text-muted);font-weight:700">@' + esc(u.username) + '</div></div>' +
                    '<button class="btn btn-outline" style="padding:6px 11px;font-size:.74rem" ' + pAct("proStaffToggleActive", [('' + u.id + ''), true], "click") + '>🔓 تفعيل</button></div>').join('')
                : '<div style="padding:16px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.83rem">لا حسابات موقوفة ✅</div>') +
            '<button class="btn btn-outline" style="margin-top:10px;padding:10px 14px;font-size:.8rem" ' + pAct("proAdminGo", ["workers"], "click") + '>👷 إدارة الفريق</button>' +
        '</div>' +

        '<div class="pro-card"><div class="pro-card-head"><h3>ℹ️ كيف نحمي الحسابات</h3></div>' +
            '<div style="font-size:.79rem;font-weight:700;line-height:2">' +
                '• لا تُخزَّن كلمات المرور في الصفحة ولا في قاعدة البيانات — Supabase Auth وحدها تتحقق منها.<br>' +
                '• لا مدير (ولا أنت) يستطيع رؤية كلمة مرور أحد — فقط إرسال رابط تعيين.<br>' +
                '• الحساب الموقوف: تُلغى صلاحياته على مستوى القاعدة (RLS) لا في المتصفح فقط.<br>' +
                '• كل تغيير دور أو إيقاف يُكتب في audit_log باسم من قام به.' +
            '</div>' +
        '</div>';
}

// ── الإجراءات ───────────────────────────────────────────────────────────
function proStaffUpdateLocal(id, patch) {
    if (!proStaffCache) return;
    proStaffCache.forEach(u => { if (u.id === id) Object.assign(u, patch); });
    if (proCustomersCache) proCustomersCache.forEach(u => { if (u.id === id) Object.assign(u, patch); });
}

/** رسالة خطأ مفهومة لأي عملية إدارية (شبكة · صلاحية · غير ذلك) */
function proFriendlyErr(e) {
    const m = String((e && e.message) || e || '');
    if (/Failed to fetch|NetworkError|network|TypeError|ERR_/i.test(m)) return '📡 مشكلة في الاتصال بالسحابة — راجع الإنترنت وحاول تاني';
    if (/42501|يتطلب|ممنوع|مدير/i.test(m)) return '⛔ ' + m;
    return '❌ ' + (m || 'خطأ غير متوقع');
}
function proStaffErrMsg(e) { return proFriendlyErr(e); }

async function proStaffSetRole(id, role) {
    const u = (proStaffCache || []).find(x => x.id === id);
    if (proPreview) return toast('🔍 وضع المعاينة — لا يُحفظ تغيير الأدوار');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('⚠️ إدارة الحسابات تحتاج اتصالًا بالسحابة');
    const label = { admin: 'مدير', worker: 'عامل', customer: 'عميل' }[role] || role;
    if (role === 'customer' && !confirm('إخراج «' + ((u && (u.display_name || u.username)) || 'الحساب') + '» من الفريق وجعله عميلًا؟')) return;
    if (role === 'admin' && !confirm('ترقية «' + ((u && (u.display_name || u.username)) || 'الحساب') + '» إلى مدير؟\nالمدير يرى كل شيء ويستطيع إيقاف أي حساب.')) return;
    try {
        const { error } = await sb.rpc('admin_set_profile', { p_id: id, p_role: role, p_active: null });
        if (error) return toast(proStaffErrMsg(error), 5000);
        proStaffUpdateLocal(id, { role: role });
        logAction('تغيير دور حساب', (u ? u.username : id) + ' → ' + label);
        toast('✅ صار الدور: ' + label);
        proLoadStaff(true).then(proStaffRenderIfNeeded);
    } catch (e) {
        toast(proStaffErrMsg(e), 5000);
    }
}

async function proStaffToggleActive(id, makeActive) {
    const u = (proStaffCache || []).find(x => x.id === id);
    if (proPreview) return toast('🔍 وضع المعاينة — لا يُحفظ إيقاف/تفعيل الحسابات');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('⚠️ إدارة الحسابات تحتاج اتصالًا بالسحابة');
    const who = (u && (u.display_name || u.username)) || 'الحساب';
    if (!makeActive && !confirm('إيقاف «' + who + '»؟\nمش هيقدر يدخل ولا يبيع ولا يعدّل أي حاجة لحد ما تفعّله تاني.')) return;
    try {
        const { error } = await sb.rpc('admin_set_profile', { p_id: id, p_role: null, p_active: !!makeActive });
        if (error) return toast(proStaffErrMsg(error), 5000);
        proStaffUpdateLocal(id, { active: !!makeActive });
        logAction(makeActive ? 'تفعيل حساب' : 'إيقاف حساب', u ? u.username : id);
        toast(makeActive ? '✅ تم تفعيل الحساب' : '⛔ تم إيقاف الحساب');
        proLoadStaff(true).then(proStaffRenderIfNeeded);
    } catch (e) {
        toast(proStaffErrMsg(e), 5000);
    }
}

function proStaffResetPass(id) {
    const u = (proStaffCache || []).find(x => x.id === id);
    if (proPreview) return toast('🔍 وضع المعاينة — لا تُرسل رسائل');
    if (!u || !u.email) return toast('⚠️ إيميل هذا الحساب غير متاح — طبّق ترحيل 20261226120000 على القاعدة أولًا', 6000);
    return proSendResetLink(u.email, u.display_name || u.username);
}

/** يرسل رابط تعيين كلمة مرور — نفس المسار للعامل ولنفسك. لا نرى كلمة المرور ولا نُخزّنها. */
async function proSendResetLink(email, who) {
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('⚠️ إرسال الروابط يحتاج اتصالًا بالسحابة');
    const redirectTo = location.origin + location.pathname;
    try {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectTo });
        if (error) {
            const m = error.message || '';
            if (/rate limit|Too many/i.test(m)) return toast('⏳ طلبات كثيرة — استنى دقيقة وحاول تاني', 5000);
            if (/Failed to fetch|Network/i.test(m)) return toast('📡 مشكلة في الاتصال بالسحابة — راجع الإنترنت وحاول تاني', 5000);
            return toast('❌ ' + (m || 'تعذّر إرسال الرابط'));
        }
        logAction('إرسال رابط تعيين كلمة مرور', who + ' · ' + email);
        toast('📧 بعتنا رابط تعيين كلمة المرور على ' + email + ' — يفتحه ويختار كلمة جديدة', 6000);
    } catch (e) {
        toast(proStaffErrMsg(e), 5000);
    }
}

function proSelfResetPass() {
    if (typeof cloudReady !== 'function' || !cloudReady() || !sb) return toast('⚠️ يحتاج اتصالًا بالسحابة');
    sb.auth.getUser().then(({ data }) => {
        const email = data && data.user ? data.user.email : '';
        if (!email) return toast('❌ تعذّر قراءة إيميل حسابك — أعد تسجيل الدخول');
        proSendResetLink(email, sessionUser || email);
    }).catch(() => toast('❌ تعذّر قراءة إيميل حسابك'));
}

function proStaffSearch(q) {
    proStaffQuery = String(q || '');
    proStaffRenderIfNeeded();
}

/** قفل شاشة الكاونتر من داخل اللوحة (كان متاحًا من قائمة الهامبرجر فقط) */
function proLockCounterNow() {
    try {
        if (typeof quickLock === 'function') { quickLock(); return; }
    } catch (e) {}
    toast('⚠️ القفل غير متاح على هذا الجهاز');
}

// ═══════════════════════════════════════════════════════════════════════════
//  11-ج) A1 — أكواد الخصم (2026-12-26)
//
//  كل كود صار صفًّا في جدول `coupons` بحدوده: نسبة/مبلغ · حد أدنى للطلب ·
//  حد استخدام كلي · حد لكل عميل · نافذة زمنية · إيقاف فوري.
//  التحقق النهائي **على السيرفر** داخل place_store_order (coupon_redeem_prepare
//  يُقفل صف الكود ⇒ طلبان متزامنان لا يتجاوزان الحد).
// ═══════════════════════════════════════════════════════════════════════════

let proCouponsCache = null;
let proCouponsLoading = false;
let proCouponForm = null;   // { id, code, kind, value, min, maxUses, perCustomer, expires, note }

function proCouponKindLabel(k) { return k === 'amount' ? '💵 مبلغ' : '％ نسبة'; }

async function proLoadCoupons(force) {
    if (proCouponsCache && !force) return proCouponsCache;
    if (proCouponsLoading) return proCouponsCache;
    if (proPreview || typeof cloudReady !== 'function' || !cloudReady()) { proCouponsCache = []; return proCouponsCache; }
    proCouponsLoading = true;
    try {
        const { data, error } = await sb.rpc('admin_coupons');
        if (error) { console.warn('[coupons]', error.message); proCouponsCache = []; }
        else proCouponsCache = Array.isArray(data) ? data : [];
    } catch (e) { proCouponsCache = []; }
    proCouponsLoading = false;
    if (proAdminState.view === 'coupons') {
        const c = document.getElementById('proAdminContent');
        if (c) c.innerHTML = proViewCoupons();
    }
    return proCouponsCache;
}

function proCouponsRender() {
    if (proAdminState.view !== 'coupons') return;
    const c = document.getElementById('proAdminContent');
    if (c) c.innerHTML = proViewCoupons();
}

function proCouponFormHtml() {
    const f = proCouponForm;
    if (!f) return '';
    const set = (k) => pAct("proCouponSet", [k, pAct.VALUE], "input");
    const exp = f.expires ? String(f.expires).slice(0, 10) : '';
    return '<div class="pro-card" style="border:2px solid var(--primary)">' +
        '<div class="pro-card-head"><h3>' + (f.id ? '✏️ تعديل كود' : '➕ كود خصم جديد') + '</h3></div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>الكود (حروف إنجليزية/أرقام)</label>' +
                '<input type="text" value="' + esc(f.code) + '" placeholder="BACK20" ' + set('code') + ' style="direction:ltr;text-align:left;font-weight:900;letter-spacing:1px"></div>' +
            '<div class="form-group"><label>نوع الخصم</label>' +
                '<select ' + pAct("proCouponSet", ["kind", pAct.VALUE], "change") + '>' +
                    '<option value="percent"' + (f.kind !== 'amount' ? ' selected' : '') + '>نسبة %</option>' +
                    '<option value="amount"' + (f.kind === 'amount' ? ' selected' : '') + '>مبلغ ثابت (ج.م)</option>' +
                '</select></div>' +
        '</div>' +
        '<div class="pro-choice-grid">' +
            '<div class="form-group"><label>القيمة (' + (f.kind === 'amount' ? 'ج.م' : '%') + ')</label>' +
                '<input type="number" value="' + esc(f.value) + '" min="0" step="0.5" ' + set('value') + '></div>' +
            '<div class="form-group"><label>حد أدنى للطلب (ج.م)</label>' +
                '<input type="number" value="' + esc(f.min) + '" min="0" step="5" ' + set('min') + '></div>' +
            '<div class="form-group"><label>حد استخدام كلي</label>' +
                '<input type="number" value="' + esc(f.maxUses) + '" min="1" placeholder="بلا حد" ' + set('maxUses') + '></div>' +
            '<div class="form-group"><label>حد لكل عميل (رقم الموبايل)</label>' +
                '<input type="number" value="' + esc(f.perCustomer) + '" min="1" placeholder="بلا حد" ' + set('perCustomer') + '></div>' +
            '<div class="form-group"><label>تاريخ الانتهاء</label>' +
                '<input type="date" value="' + esc(exp) + '" ' + set('expires') + '></div>' +
        '</div>' +
        '<div class="form-group"><label>ملاحظة داخلية (اختياري)</label>' +
            '<input type="text" value="' + esc(f.note || '') + '" placeholder="مثال: حملة العودة للمدارس" ' + set('note') + '></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button class="btn btn-primary" style="padding:12px 20px" ' + pAct("proCouponSave", [], "click") + '>💾 حفظ الكود</button>' +
            '<button class="btn btn-outline" style="padding:12px 20px" ' + pAct("proCouponCancel", [], "click") + '>إلغاء</button>' +
        '</div>' +
        '<div style="font-size:.74rem;color:var(--text-muted);font-weight:700;margin-top:9px;line-height:1.8">' +
            'الحساب على السيرفر: النسبة تُحسب من المجموع الفرعي، والمبلغ لا يتجاوز المجموع. ' +
            'الحد لكل عميل يُحسب برقم الموبايل المستخدم في الطلب.</div>' +
    '</div>';
}

function proViewCoupons() {
    const list = proCouponsCache || [];
    const cloudOff = !(typeof cloudReady === 'function' && cloudReady());
    const activeCodes = list.filter(c => c.active).length;
    const uses = list.reduce((s, c) => s + (parseInt(c.used_count, 10) || 0), 0);
    const given = list.reduce((s, c) => s + (parseFloat(c.discount_total) || 0), 0);

    const row = (c) => {
        const isExpired = c.expires_at && new Date(c.expires_at) < new Date();
        const exhausted = c.max_uses && c.used_count >= c.max_uses;
        const dead = !c.active || isExpired || exhausted;
        const usage = (c.used_count || 0) + (c.max_uses ? ' / ' + c.max_uses : '');
        const when = c.expires_at ? new Date(c.expires_at).toLocaleDateString('ar-EG') : 'بلا نهاية';
        return '<div style="display:flex;align-items:center;gap:10px;padding:11px 2px;border-bottom:1px solid var(--border);flex-wrap:wrap;' + (dead ? 'opacity:.62' : '') + '">' +
            '<div style="min-width:104px"><div style="font-weight:900;font-size:.92rem;letter-spacing:1px;direction:ltr;text-align:right">' + esc(c.code) + '</div>' +
                '<div style="font-size:.7rem;font-weight:800;color:var(--text-muted)">' + proCouponKindLabel(c.kind) + ' ' +
                    fmt(proNum(c.value)) + (c.kind === 'amount' ? ' ج.م' : '%') + '</div></div>' +
            '<div style="flex:1;min-width:130px;font-size:.74rem;font-weight:700;color:var(--text-muted);line-height:1.9">' +
                '📊 استُخدم: <b style="color:var(--text-main)">' + usage + '</b>' +
                (proNum(c.discount_total) > 0 ? ' · خصومات: ' + fmt(proNum(c.discount_total)) + ' ج' : '') +
                '<br>⏳ ينتهي: ' + when +
                (proNum(c.min_subtotal) > 0 ? ' · حد أدنى ' + fmt(proNum(c.min_subtotal)) + ' ج' : '') +
                (c.max_uses_per_customer ? ' · ' + c.max_uses_per_customer + ' لكل عميل' : '') +
            '</div>' +
            (isExpired ? '<span style="font-size:.68rem;font-weight:900;color:#c0392b">منتهي</span>' : '') +
            (exhausted ? '<span style="font-size:.68rem;font-weight:900;color:#c0392b">استُنفد</span>' : '') +
            (!c.active ? '<span style="font-size:.68rem;font-weight:900;color:#c0392b">موقوف</span>' : '') +
            '<button class="btn btn-outline" style="padding:6px 10px;font-size:.74rem" ' + pAct("proCouponEdit", [('' + c.id + '')], "click") + '>✏️</button>' +
            '<button class="btn btn-outline" style="padding:6px 10px;font-size:.74rem" ' + pAct("proCouponToggle", [('' + c.id + ''), !c.active], "click") + '>' + (c.active ? '⏸️ إيقاف' : '▶️ تفعيل') + '</button>' +
            '<button class="btn btn-outline" style="padding:6px 10px;font-size:.74rem;color:#c0392b;border-color:#c0392b" ' + pAct("proCouponDelete", [('' + c.id + ''), esc(c.code)], "click") + '>🗑️</button>' +
        '</div>';
    };

    return '<div class="pro-kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">🏷️ الأكواد</div><div class="pro-kpi-val">' + list.length + '</div></div>' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">✅ النشطة</div><div class="pro-kpi-val">' + activeCodes + '</div></div>' +
            '<div class="pro-kpi-card"><div class="pro-kpi-lbl">📊 استخدامات</div><div class="pro-kpi-val">' + uses + '</div></div>' +
        '</div>' +

        (cloudOff ? '<div class="pro-card"><div style="font-weight:800;font-size:.84rem;color:#7a5200;background:#fff7e6;border:1px solid #f5b62c;padding:11px 13px;border-radius:12px">📡 أكواد الخصم تحتاج اتصالًا بالسحابة — افتح اللوحة من الموقع وأنت متصل.</div></div>' : '') +

        (proCouponForm ? proCouponFormHtml() : '<button class="btn btn-primary" style="padding:12px 20px;margin-bottom:14px" ' + pAct("proCouponNew", [], "click") + '>➕ كود خصم جديد</button>') +

        '<div class="pro-card"><div class="pro-card-head"><h3>🏷️ الأكواد (' + list.length + ')</h3></div>' +
            (list.length ? list.map(row).join('') : '<div style="padding:22px;text-align:center;color:var(--text-muted);font-weight:700;font-size:.85rem">' +
                (proCouponsLoading ? '⏳ جاري التحميل...' : 'لا أكواد بعد — اضغط «كود خصم جديد»') + '</div>') +
            (given > 0 ? '<div style="font-size:.74rem;font-weight:800;color:var(--text-muted);margin-top:10px">💸 إجمالي الخصومات الممنوحة: ' + fmt(given) + ' ج.م</div>' : '') +
        '</div>';
}

// ── إجراءات الأكواد ─────────────────────────────────────────────────────
function proCouponNew() {
    proCouponForm = { id: null, code: '', kind: 'percent', value: '10', min: '0', maxUses: '', perCustomer: '', expires: '', note: '' };
    proCouponsRender();
}

function proCouponEdit(id) {
    const c = (proCouponsCache || []).find(x => String(x.id) === String(id));
    if (!c) return toast('⚠️ الكود غير موجود');
    proCouponForm = {
        id: c.id, code: c.code, kind: c.kind, value: String(c.value),
        min: String(c.min_subtotal || 0),
        maxUses: c.max_uses ? String(c.max_uses) : '',
        perCustomer: c.max_uses_per_customer ? String(c.max_uses_per_customer) : '',
        expires: c.expires_at ? String(c.expires_at).slice(0, 10) : '',
        note: c.note || ''
    };
    proCouponsRender();
}

function proCouponCancel() { proCouponForm = null; proCouponsRender(); }

/** تعديل حقل في النموذج — بلا إعادة رسم (حتى لا يفقد المستخدم مؤشر الكتابة) */
function proCouponSet(k, v) {
    if (!proCouponForm) return;
    proCouponForm[k] = v;
    if (k === 'kind') proCouponsRender();   // الوحيد الذي يغيّر التسميات
}

async function proCouponSave() {
    const f = proCouponForm;
    if (!f) return;
    if (proPreview) return toast('🔍 وضع المعاينة — لا تُحفظ الأكواد');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('📡 حفظ الأكواد يحتاج اتصالًا بالسحابة');

    const code = String(f.code || '').trim().toUpperCase();
    const value = parseFloat(f.value);
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return toast('✍️ الكود 3–32 حرفًا إنجليزيًا/أرقامًا (مثل BACK20)', 5000);
    if (!(value > 0)) return toast('✍️ اكتب قيمة خصم أكبر من صفر');
    if (f.kind === 'percent' && value > 100) return toast('✍️ النسبة لا تتجاوز 100%');

    try {
        const { data, error } = await sb.rpc('admin_coupon_upsert', {
            p_id: f.id || null,
            p_code: code,
            p_kind: f.kind === 'amount' ? 'amount' : 'percent',
            p_value: value,
            p_min_subtotal: parseFloat(f.min) || 0,
            p_max_uses: f.maxUses ? parseInt(f.maxUses, 10) : null,
            p_max_uses_per_customer: f.perCustomer ? parseInt(f.perCustomer, 10) : null,
            p_expires_at: f.expires ? new Date(f.expires + 'T23:59:59').toISOString() : null,
            p_note: f.note || null
        });
        if (error) return toast(proFriendlyErr(error), 6000);
        logAction(f.id ? 'تعديل كود خصم' : 'إنشاء كود خصم', code);
        toast('✅ تم حفظ الكود: ' + code);
        proCouponForm = null;
        await proLoadCoupons(true);
        proCouponsRender();
    } catch (e) {
        toast(proFriendlyErr(e), 5000);
    }
}

async function proCouponToggle(id, makeActive) {
    if (proPreview) return toast('🔍 وضع المعاينة — لا يُحفظ إيقاف الأكواد');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('📡 إدارة الأكواد تحتاج اتصالًا بالسحابة');
    try {
        const { error } = await sb.rpc('admin_coupon_toggle', { p_id: parseInt(id, 10), p_active: !!makeActive });
        if (error) return toast(proFriendlyErr(error), 5000);
        toast(makeActive ? '▶️ تم تفعيل الكود' : '⏸️ تم إيقاف الكود');
        await proLoadCoupons(true);
        proCouponsRender();
    } catch (e) { toast(proFriendlyErr(e), 5000); }
}

async function proCouponDelete(id, code) {
    if (proPreview) return toast('🔍 وضع المعاينة — لا يُحذف شيء');
    if (typeof cloudReady !== 'function' || !cloudReady()) return toast('📡 إدارة الأكواد تحتاج اتصالًا بالسحابة');
    if (!confirm('حذف الكود «' + (code || '') + '»؟\nسجل استخداماته سيُحذف معه، والطلبات تبقى كما هي.')) return;
    try {
        const { error } = await sb.rpc('admin_coupon_delete', { p_id: parseInt(id, 10) });
        if (error) return toast(proFriendlyErr(error), 5000);
        logAction('حذف كود خصم', code || id);
        toast('🗑️ تم حذف الكود');
        await proLoadCoupons(true);
        proCouponsRender();
    } catch (e) { toast(proFriendlyErr(e), 5000); }
}

// ═══════════════════════════════════════════════════════════════════════════
//  12) التهيئة
// ═══════════════════════════════════════════════════════════════════════════
/** T7.4/و: زر «لوحة التحكم» في قائمة الهامبرجر — كان onclick يُحقن نصًّا. */
function actProOpenFromBurger() {
    proOpenAdmin('overview');
    closeBurger();
}

function proInitAdmin() {
    try {
        proAdminSidebarCollapsed = localStorage.getItem('al_sayed_admin_collapsed') === '1';
    } catch (e) {}
    // زر اللوحة في قائمة الهامبرجر
    const burgerDash = document.getElementById('burger-dash');
    if (burgerDash) {
        burgerDash.textContent = '🖥️ لوحة التحكم الاحترافية';
        // T7.4/و: كان setAttribute('onclick', …) — أي معالج مضمّن يُنشأ وقت التشغيل
        // فيظل CSP مضطرًّا للسماح بـ 'unsafe-inline' للجميع. الفعل صار مسمًّى
        // والوسم في index.html يحمله (data-act="actProOpenFromBurger").
        burgerDash.setAttribute('data-act', 'actProOpenFromBurger');
    }
    proSyncHeaderAdminBtn();
    setInterval(proRefreshNewOrdersBadge, 20000);
    proInitPreviewMode();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', proInitAdmin);
} else {
    proInitAdmin();
}
