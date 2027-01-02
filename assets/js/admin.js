import { db, signIn, currentUser, signOut, loadSettings, saveSettings as saveSettingsApi, uploadImage, deleteImage, imageUrl, changePassword, getSession } from './api.js';
import { api } from './data.js';
import { CATEGORIES, DEFAULT_WEIGHTS, BRAND, VAPID_PUBLIC_KEY, PUSH_FN_URL, catLabel } from './config.js';
import { esc, money, toast, waLink, svgIcon, paintCartCount } from './ui.js';

const $ = (id) => document.getElementById(id);
const STATUS = [
  ['new', 'جديد'], ['confirmed', 'تم التأكيد'], ['shipped', 'في الشحن'],
  ['delivered', 'اتسلّم'], ['cancelled', 'ملغي'],
];
const statusLabel = (k) => (STATUS.find((s) => s[0] === k) || [k, k])[1];

let settingsMap = {};
let products = [];
let cats = [];
let editing = null;      // المنتج المفتوح في الفورم
let formWeights = [];    // صفوف الأوزان في الفورم
let formImages = [];     // {id, path} للصور المحفوظة
let orderFilter = 'new';
let coupons = [];

/* ================= الدخول ================= */
async function boot() {
  const user = await currentUser();
  if (user) showApp(user);
  else { $('login').classList.remove('hidden'); $('app').classList.add('hidden'); }
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  $('loginErr').classList.add('hidden');
  btn.disabled = true; btn.textContent = 'بندخل…';
  try {
    const user = await signIn($('lemail').value.trim(), $('lpass').value);
    showApp(user);
  } catch (err) {
    $('loginErr').textContent = /invalid|credentials|grant/i.test(err.message) ? 'الإيميل أو كلمة السر غلط' : (err.message || 'مش عارفين ندخل دلوقتي');
    $('loginErr').classList.remove('hidden');
    btn.disabled = false; btn.textContent = 'دخول';
  }
});

$('signOut').addEventListener('click', () => { signOut(); location.reload(); });

async function showApp(user) {
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');
  settingsMap = await loadSettings();
  fillSettings();
  $('brandName').textContent = BRAND.name;
  try {
    cats = await api.categories();
  } catch { cats = CATEGORIES.map((c, i) => ({ key: c.key, label: c.label, sort_order: i, is_hidden: false })); }
  await loadProducts();
  await loadCoupons();
  paintPushState();
  refreshNewCount();
}

/* ================= التابات ================= */
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  document.querySelectorAll('.atab').forEach((x) => x.classList.toggle('on', x === b));
  ['products', 'form', 'orders', 'cats', 'coupons', 'settings'].forEach((k) => $('s-' + k).classList.add('hidden'));
  $('s-' + b.dataset.tab).classList.remove('hidden');
  if (b.dataset.tab === 'orders') renderOrders();
  if (b.dataset.tab === 'cats') renderCats();
  if (b.dataset.tab === 'coupons') renderCoupons();
  window.scrollTo({ top: 0 });
});

/* ================= المنتجات ================= */
async function loadProducts() {
  try {
    products = await api.allProducts();
    renderProducts();
  } catch (e) {
    console.error(e);
    $('productsList').innerHTML = '<div class="notice err">مش عارفين نحمّل المنتجات.</div>';
  }
}

function priceRange(p) {
  if (!p.weights.length) return 'من غير سعر';
  const lo = Math.min(...p.weights.map((w) => w.price));
  const hi = Math.max(...p.weights.map((w) => w.price));
  return lo === hi ? `${money(lo)} ج.م` : `${money(lo)} - ${money(hi)} ج.م`;
}

function renderProducts() {
  if (!products.length) {
    $('productsList').innerHTML = '<div class="notice">مفيش منتجات لسه. اضغط «+ منتج جديد».</div>';
    return;
  }
  $('productsList').innerHTML = products.map((p) => `
    <div class="prow">
      <img class="pthumb" src="${p.images[0] || './assets/img/placeholder.svg'}" alt="">
      <div class="pinfo">
        <b>${esc(p.name)}</b>
        <span class="pmeta">${esc(catLabel(p.cat))} · ${p.weights.length} وزن · ${priceRange(p)}</span>
        <span class="pbadges">
          ${p.is_hidden ? '<i class="b off">مخفي</i>' : '<i class="b on">معروض</i>'}
          ${p.is_sold_out ? '<i class="b warn">خلص</i>' : ''}
        </span>
      </div>
      <div class="pacts">
        <button class="mini" type="button" data-edit="${p.id}">تعديل</button>
        <button class="mini" type="button" data-hide="${p.id}">${p.is_hidden ? 'إظهار' : 'إخفاء'}</button>
        <button class="mini del" type="button" data-del="${p.id}">حذف</button>
      </div>
    </div>`).join('');
}

$('productsList').addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-edit]');
  if (ed) { openForm(products.find((p) => p.id === ed.dataset.edit)); return; }
  const dl = e.target.closest('[data-del]');
  if (dl) {
    const p = products.find((x) => x.id === dl.dataset.del);
    if (!p) return;
    if (!confirm(`تحذف «${p.name}» خالص؟ مش هينفع ترجع.`)) return;
    try {
      const paths = await api.deleteProduct(p.id);
      for (const path of paths || []) { try { await deleteImage(path); } catch { /* الصورة ممكن تكون اتشالت */ } }
      await loadProducts();
      toast('المنتج اتحذف');
    } catch (err) { console.error(err); toast('مش عارفين نحذف المنتج', true); }
    return;
  }
  const hd = e.target.closest('[data-hide]');
  if (hd) {
    const p = products.find((x) => x.id === hd.dataset.hide);
    try {
      await api.saveProduct({ ...p, is_hidden: !p.is_hidden });
      await loadProducts();
      toast(p.is_hidden ? 'المنتج بقى معروض' : 'المنتج اتخفي');
    } catch (err) { toast('مش عارفين نعدّل المنتج', true); }
  }
});

/* ================= فورم المنتج ================= */
$('newProduct').addEventListener('click', () => openForm(null));
$('formBack').addEventListener('click', closeForm);
$('cancelForm').addEventListener('click', closeForm);

function openForm(p) {
  editing = p;
  formWeights = p ? p.weights.map((w) => ({ label: w.label, price: w.price, old_price: w.old_price == null ? '' : w.old_price }))
    : DEFAULT_WEIGHTS.map((l) => ({ label: l, price: '', old_price: '' }));
  formImages = p ? p.imageRows.map((i) => ({ id: i.id, path: i.path })) : [];
  $('formTitle').textContent = p ? 'تعديل منتج' : 'منتج جديد';
  $('pname').value = p ? p.name : '';
  $('pcat').innerHTML = cats.map((c) => `<option value="${esc(c.key)}"${p && p.cat === c.key ? ' selected' : ''}>${esc(c.label)}</option>`).join('');
  $('psort').value = p ? p.sort_order : (products.length + 1);
  $('pline').value = p ? p.tagline : '';
  $('pdesc').value = p ? p.description : '';
  $('pben').value = p ? p.benefits : '';
  $('pvisible').classList.toggle('on', !p || !p.is_hidden);
  $('psoldout').classList.toggle('on', !!(p && p.is_sold_out));
  renderWeightRows();
  renderUploads();
  ['products', 'orders', 'cats', 'settings'].forEach((k) => $('s-' + k).classList.add('hidden'));
  $('s-form').classList.remove('hidden');
  window.scrollTo({ top: 0 });
}

function closeForm() {
  $('s-form').classList.add('hidden');
  $('s-products').classList.remove('hidden');
  document.querySelectorAll('.atab').forEach((x) => x.classList.toggle('on', x.dataset.tab === 'products'));
  editing = null;
}

function renderWeightRows() {
  $('wrows').innerHTML = formWeights.map((w, i) => `
    <div class="wrow">
      <div class="field"><input type="text" value="${esc(w.label)}" data-wl="${i}" placeholder="100 جم"></div>
      <div class="field"><input type="number" value="${w.price === '' ? '' : esc(w.price)}" data-wp="${i}" inputmode="numeric" placeholder="0"></div>
      <div class="field"><input type="number" value="${w.old_price === '' ? '' : esc(w.old_price)}" data-wo="${i}" inputmode="numeric" placeholder="مفيش"></div>
      <button class="del-w" type="button" data-wd="${i}" aria-label="حذف الوزن">×</button>
    </div>`).join('');
}

$('wrows').addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.wl !== undefined) formWeights[+t.dataset.wl].label = t.value;
  if (t.dataset.wp !== undefined) formWeights[+t.dataset.wp].price = t.value;
  if (t.dataset.wo !== undefined) formWeights[+t.dataset.wo].old_price = t.value;
});
$('wrows').addEventListener('click', (e) => {
  const d = e.target.closest('[data-wd]');
  if (!d) return;
  if (formWeights.length <= 1) { toast('لازم وزن واحد على الأقل', true); return; }
  formWeights.splice(+d.dataset.wd, 1);
  renderWeightRows();
});
$('addW').addEventListener('click', () => {
  formWeights.push({ label: '', price: '', old_price: '' });
  renderWeightRows();
});

function renderUploads() {
  const box = $('upl');
  box.innerHTML = formImages.map((im, i) => `
    <div class="shot">
      <img src="${imageUrl(im.path)}" alt="">
      <button class="x" type="button" data-imd="${i}" aria-label="حذف">×</button>
      ${i === 0 ? '<span class="main">الصورة الأساسية</span>' : ''}
    </div>`).join('') +
    `<button class="u" type="button" id="pickFiles"><svg viewBox="0 0 24 24"><path d="M12 16V6"/><path d="M8 10l4-4 4 4"/><path d="M5 17v2h14v-2"/></svg>ارفع صورة</button>`;
}

$('upl').addEventListener('click', async (e) => {
  const del = e.target.closest('[data-imd]');
  if (del) {
    const im = formImages[+del.dataset.imd];
    formImages.splice(+del.dataset.imd, 1);
    renderUploads();
    if (im.id) { try { await api.deleteImageRow(im.id); await deleteImage(im.path); } catch { /* الصورة ممكن تكون اتمسحت */ } }
    return;
  }
  if (e.target.closest('#pickFiles')) $('fileInput').click();
});

$('fileInput').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  const btn = $('pickFiles');
  if (btn) btn.textContent = 'بنرفع…';
  try {
    const pid = await ensureProduct();
    for (const f of files) {
      const path = await uploadImage(f, pid);
      const row = await api.saveImageRow(pid, path, formImages.length);
      formImages.push({ id: row[0].id, path });
      renderUploads();
    }
    toast('الصور اترفعت');
  } catch (err) {
    console.error(err);
    toast('مش عارفين نرفع الصورة', true);
    renderUploads();
  }
});

function collectForm() {
  return {
    id: editing ? editing.id : null,
    name: $('pname').value.trim(),
    cat: $('pcat').value,
    tagline: $('pline').value.trim(),
    description: $('pdesc').value.trim(),
    benefits: $('pben').value.trim(),
    sort_order: Number($('psort').value || 0),
    is_hidden: !$('pvisible').classList.contains('on'),
    is_sold_out: $('psoldout').classList.contains('on'),
  };
}

async function ensureProduct() {
  if (editing && editing.id) return editing.id;
  const p = collectForm();
  if (p.name.length < 2) throw new Error('اكتب اسم المنتج الأول');
  const row = await api.saveProduct(p);
  editing = { ...row, weights: [], imageRows: [], images: [] };
  toast('المنتج اتحفظ مبدئيًا');
  return row.id;
}

$('pvisible').addEventListener('click', (e) => e.currentTarget.classList.toggle('on'));
$('psoldout').addEventListener('click', (e) => e.currentTarget.classList.toggle('on'));

$('saveProduct').addEventListener('click', async () => {
  const btn = $('saveProduct');
  const p = collectForm();
  if (p.name.length < 2) { toast('اكتب اسم المنتج', true); return; }
  const clean = formWeights
    .filter((w) => w.label.trim() && String(w.price).trim() !== '')
    .map((w) => ({ label: w.label.trim(), price: Number(w.price), old_price: w.old_price === '' ? null : Number(w.old_price) }));
  if (!clean.length) { toast('ضيف وزن واحد بسعر على الأقل', true); return; }
  btn.disabled = true; btn.textContent = 'بنحفظ…';
  try {
    const row = await api.saveProduct(p);
    await api.saveWeights(row.id, clean);
    toast('المنتج اتحفظ');
    await loadProducts();
    closeForm();
  } catch (err) {
    console.error(err);
    toast('مش عارفين نحفظ المنتج: ' + (err.message || ''), true);
  } finally {
    btn.disabled = false; btn.textContent = 'حفظ المنتج';
  }
});

/* ================= الأوردرات ================= */
async function refreshNewCount() {
  try {
    const n = await api.unopenedCount();
    const el = $('newCount');
    el.textContent = n ? String(n) : '';
    el.classList.toggle('hidden', !n);
  } catch { /* مش مشكلة */ }
}

function renderOrderFilters() {
  $('orderFilters').innerHTML = [['all', 'الكل'], ...STATUS]
    .map(([k, l]) => `<button class="chip${orderFilter === k ? ' on' : ''}" type="button" data-of="${k}">${l}</button>`).join('');
}

$('orderFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-of]');
  if (!b) return;
  orderFilter = b.dataset.of;
  renderOrders();
});

async function renderOrders() {
  renderOrderFilters();
  const box = $('ordersList');
  box.innerHTML = '<div class="notice">بنحمّل الأوردرات…</div>';
  let rows = [];
  try { rows = await api.orders(); } catch (e) {
    console.error(e);
    box.innerHTML = '<div class="notice err">مش عارفين نحمّل الأوردرات.</div>';
    return;
  }
  const list = orderFilter === 'all' ? rows : rows.filter((o) => o.status === orderFilter);
  if (!list.length) { box.innerHTML = '<div class="notice">مفيش أوردرات في الحالة دي.</div>'; return; }
  box.innerHTML = list.map((o) => {
    const items = (o.order_items || []).map((i) => `${esc(i.product_name)} (${esc(i.weight_label)}) × ${i.qty}`).join(' · ');
    const when = new Date(o.created_at).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const wa = waLink(o.phone, `أهلاً ${o.customer_name}، بخصوص أوردر ${o.code} من ${BRAND.name}`);
    return `
    <div class="ocard">
      <div class="ohead">
        <b class="ocode">${esc(o.code)}</b>
        <span class="otime">${esc(when)}</span>
        <span class="ostatus s-${esc(o.status)}">${esc(statusLabel(o.status))}</span>
      </div>
      <div class="obody">
        <div class="orow"><span>الاسم</span><b>${esc(o.customer_name)}</b></div>
        <div class="orow"><span>الموبايل</span><b class="ltr">${esc(o.phone)}</b></div>
        <div class="orow"><span>العنوان</span><b>${esc(o.address)}</b></div>
        ${o.note ? `<div class="orow"><span>ملاحظة</span><b>${esc(o.note)}</b></div>` : ''}
        <div class="orow"><span>الطلب</span><b>${items}</b></div>
        <div class="orow"><span>الدفع</span><b>${o.payment_method === 'transfer' ? 'تحويل إنستاباي / فودافون كاش' : 'عند الاستلام'}</b></div>
        <div class="orow tot"><span>الإجمالي</span><b>${money(o.total)} ج.م</b></div>
      </div>
      <div class="oacts">
        <select data-ost="${esc(o.id)}">
          ${STATUS.map(([k, l]) => `<option value="${k}"${o.status === k ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
        ${wa ? `<a class="mini wa" href="${wa}" target="_blank" rel="noopener">واتساب العميل</a>` : ''}
      </div>
    </div>`;
  }).join('');
}

$('ordersList').addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-ost]');
  if (!sel) return;
  try {
    await api.setOrderStatus(sel.dataset.ost, sel.value);
    toast('حالة الأوردر اتحدّثت');
    refreshNewCount();
  } catch { toast('مش عارفين نحدّث الحالة', true); }
});

/* ================= الأقسام ================= */
function renderCats() {
  $('catsList').innerHTML = cats.map((c, i) => `
    <div class="catrow">
      <input type="text" value="${esc(c.label)}" data-cl="${i}" aria-label="اسم القسم">
      <input type="number" value="${c.sort_order || i + 1}" data-cs="${i}" inputmode="numeric" aria-label="الترتيب">
      <button class="tg${c.is_hidden ? '' : ' on'}" type="button" data-ch="${i}" aria-label="ظاهر"></button>
    </div>`).join('');
}

$('catsList').addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.cl !== undefined) cats[+t.dataset.cl].label = t.value;
  if (t.dataset.cs !== undefined) cats[+t.dataset.cs].sort_order = Number(t.value || 0);
});
$('catsList').addEventListener('click', (e) => {
  const t = e.target.closest('[data-ch]');
  if (!t) return;
  const c = cats[+t.dataset.ch];
  c.is_hidden = !c.is_hidden;
  t.classList.toggle('on', !c.is_hidden);
});

$('addCat').addEventListener('click', () => {
  const key = prompt('مفتاح القسم بالإنجليزي (حروف صغيرة، مثال: nuts)');
  if (!key) return;
  cats.push({ key: key.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''), label: 'قسم جديد', sort_order: cats.length + 1, is_hidden: false });
  renderCats();
});

$('saveCats').addEventListener('click', async () => {
  try {
    await db.get('categories?select=key&limit=1'); // فحص بسيط للاتصال
    for (const c of cats) {
      await db.insert('categories?on_conflict=key', [{ key: c.key, label: c.label, sort_order: Number(c.sort_order || 0), is_hidden: !!c.is_hidden }]);
    }
    toast('الأقسام اتحفظت');
    cats = await api.categories();
    renderCats();
  } catch (e) { console.error(e); toast('مش عارفين نحفظ الأقسام', true); }
});

/* ================= أكواد الخصم ================= */
async function loadCoupons() {
  try {
    coupons = await db.getAuth('coupons?select=id,code,kind,value,min_order,expires_on,is_active,used_count,created_at&order=created_at.desc');
  } catch (e) {
    console.error(e);
    coupons = [];
  }
}

function couponDesc(c) {
  const val = c.kind === 'percent' ? `خصم ${Number(c.value)}%` : `خصم ${money(c.value)} ج.م`;
  const parts = [val];
  if (Number(c.min_order) > 0) parts.push(`لطلبات من ${money(c.min_order)} ج.م`);
  if (c.expires_on) parts.push(`لحد ${c.expires_on}`);
  parts.push(c.used_count ? `اتستخدم ${c.used_count} مرة` : 'لسه ما اتستخدمش');
  return parts.join(' · ');
}

function renderCoupons() {
  const box = $('couponsList');
  if (!box) return;
  if ($('cMsg')) $('cMsg').textContent = '';
  if (!coupons.length) {
    box.innerHTML = '<p class="fh">مفيش أكواد لحد دلوقتي. اعمل كود من الفورم اللي فوق.</p>';
    return;
  }
  box.innerHTML = coupons.map((c) => `
    <div class="cprow${c.is_active ? '' : ' off'}">
      <div>
        <div class="cpn">${esc(c.code)}</div>
        <div class="cpm">${esc(couponDesc(c))}</div>
      </div>
      <button class="tg${c.is_active ? ' on' : ''}" type="button" data-ct="${c.id}" aria-label="مفعّل"></button>
      <button class="cpx" type="button" data-cd="${c.id}" aria-label="حذف">✕</button>
    </div>`).join('');
}

$('couponsList').addEventListener('click', async (e) => {
  const tgl = e.target.closest('[data-ct]');
  const del = e.target.closest('[data-cd]');
  if (tgl) {
    const c = coupons.find((x) => x.id === tgl.dataset.ct);
    if (!c) return;
    const next = !c.is_active;
    tgl.classList.toggle('on', next);
    try {
      await db.update(`coupons?id=eq.${c.id}`, { is_active: next });
      c.is_active = next;
      toast(next ? 'الكود اتفعّل' : 'الكود اتقفل');
      renderCoupons();
    } catch (err) {
      console.error(err);
      tgl.classList.toggle('on', !next);
      toast('مش عارفين نغيّر الكود', true);
    }
  }
  if (del) {
    const c = coupons.find((x) => x.id === del.dataset.cd);
    if (!c) return;
    if (!confirm(`تحذف كود ${c.code}؟ اللي استخدمه قبل كده مش هيتأثر.`)) return;
    try {
      await db.remove(`coupons?id=eq.${c.id}`);
      coupons = coupons.filter((x) => x.id !== c.id);
      renderCoupons();
      toast('الكود اتحذف');
    } catch (err) {
      console.error(err);
      toast('مش عارفين نحذف الكود', true);
    }
  }
});

$('addCoupon').addEventListener('click', async () => {
  const msg = $('cMsg');
  msg.textContent = '';
  const code = ($('cCode').value || '').trim().toUpperCase().replace(/\s+/g, '');
  const kind = $('cKind').value;
  const value = Number($('cValue').value);
  const min = Number($('cMin').value || 0);
  const exp = $('cExp').value || null;

  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) { msg.textContent = 'الكود لازم يكون من ٣ لـ ٢٤ حرف إنجليزي أو رقم.'; return; }
  if (!(value > 0)) { msg.textContent = 'اكتب قيمة الخصم.'; return; }
  if (kind === 'percent' && value > 90) { msg.textContent = 'نسبة الخصم لازم تكون ٩٠% أو أقل.'; return; }
  if (min < 0) { msg.textContent = 'أقل مبلغ للطلب مش ممكن يكون بالسالب.'; return; }
  if (coupons.some((c) => String(c.code).toUpperCase() === code)) { msg.textContent = 'فيه كود بنفس الاسم بالفعل.'; return; }

  const btn = $('addCoupon');
  btn.disabled = true; btn.textContent = 'بنعمل الكود…';
  try {
    const row = { code, kind, value, min_order: min || 0, expires_on: exp, is_active: true };
    const r = await db.insert('coupons', [row]);
    coupons.unshift(r[0]);
    renderCoupons();
    $('cCode').value = ''; $('cValue').value = ''; $('cMin').value = ''; $('cExp').value = '';
    msg.textContent = `كود ${code} جاهز وشغال على صفحة الطلب.`;
    toast('الكود اتعمل');
  } catch (err) {
    console.error(err);
    msg.textContent = /duplicate|unique/i.test(String(err.message || '')) ? 'فيه كود بنفس الاسم بالفعل.' : 'مش عارفين نعمل الكود دلوقتي.';
  }
  btn.disabled = false; btn.textContent = 'إنشاء الكود';
});

/* ================= الإعدادات ================= */
const SETTING_FIELDS = {
  brand_name: 'sname', brand_line: 'sline', whatsapp: 'swa', whatsapp_local: 'swalocal',
  phone: 'sphone', phone_local: 'sphonelocal', facebook: 'sfb', instapay: 'sip',
  vodafone_cash: 'svf', delivery_note: 'snote', delivery_time: 'stime',
};

function fillSettings() {
  Object.entries(SETTING_FIELDS).forEach(([k, id]) => {
    const el = $(id);
    if (el) el.value = settingsMap[k] || '';
  });
}

$('saveSettings').addEventListener('click', async () => {
  const rows = Object.entries(SETTING_FIELDS).map(([k, id]) => ({ key: k, value: ($(id).value || '').trim() }));
  const btn = $('saveSettings');
  btn.disabled = true; btn.textContent = 'بنحفظ…';
  try {
    await saveSettingsApi(rows);
    settingsMap = await loadSettings();
    fillSettings();
    $('brandName').textContent = BRAND.name;
    toast('الإعدادات اتحفظت');
  } catch (e) {
    console.error(e);
    toast('مش عارفين نحفظ الإعدادات', true);
  } finally {
    btn.disabled = false; btn.textContent = 'حفظ الإعدادات';
  }
});

$('changePass').addEventListener('click', async () => {
  const v = $('npass').value;
  if (v.length < 8) { toast('كلمة السر ٨ حروف على الأقل', true); return; }
  try {
    await changePassword(v);
    $('npass').value = '';
    toast('كلمة السر اتغيرت');
  } catch (e) { toast(e.message || 'مش عارفين نغير كلمة السر', true); }
});

/* ================= إشعارات الويب ================= */
function b64ToU8(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function paintPushState() {
  const el = $('pushState');
  if (!el) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    el.textContent = 'المتصفح ده مش بيدعم الإشعارات. جرّب كروم على الأندرويد.';
    $('pushBtn').classList.add('hidden');
    return;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('./sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    el.textContent = sub ? 'الإشعارات شغالة على الجهاز ده.' : (Notification.permission === 'denied' ? 'الإشعارات مرفوضة من إعدادات المتصفح. لازم تسمح بها من إعدادات الموقع.' : 'الإشعارات مش مفعّلة على الجهاز ده.');
    $('pushBtn').textContent = sub ? 'الإشعارات مفعّلة ✓' : 'شغّل إشعارات الأوردرات على الجهاز ده';
    $('pushBtn').disabled = !!sub;
  } catch (e) {
    el.textContent = 'مش عارفين نقرا حالة الإشعارات.';
  }
}

$('pushBtn').addEventListener('click', async () => {
  try {
    if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY.startsWith('__')) throw new Error('مفتاح الإشعارات مش متظبط');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('لازم توافق على الإشعارات');
    const reg = await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToU8(VAPID_PUBLIC_KEY),
    });
    const j = sub.toJSON();
    await db.insert('push_subscriptions?on_conflict=endpoint', [{
      endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: navigator.userAgent.slice(0, 180),
    }]);
    toast('الإشعارات اتفعّلت');
    paintPushState();
  } catch (e) {
    console.error(e);
    toast(e.message || 'مش عارفين نفعّل الإشعارات', true);
  }
});

boot();
