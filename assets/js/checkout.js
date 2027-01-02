import { api } from './data.js';
import { loadSettings } from './api.js';
import { BRAND } from './config.js';
import { esc, money, getCart, setCart, toast, waLink, paintChrome } from './ui.js';

const $ = (id) => document.getElementById(id);
let items = [];
let coupon = { code: '', percent: 0 };

function payChannels() {
  const out = [];
  if (BRAND.vodafone) out.push('فودافون كاش ' + BRAND.vodafone);
  if (BRAND.instapay) out.push('إنستاباي ' + BRAND.instapay);
  return out;
}

function paintPayHint() {
  let el = document.getElementById('payTransferHint');
  if (!el) {
    const radio = document.querySelector('input[name="pay"][value="transfer"]');
    const wrap = radio && radio.closest('label');
    const spans = wrap ? wrap.querySelectorAll('span span') : [];
    if (spans.length) { el = spans[spans.length - 1]; el.id = 'payTransferHint'; }
  }
  if (!el) return;
  const ch = payChannels();
  el.textContent = ch.length
    ? `حوّل على ${ch.join(' أو ')}، وابعت صورة التحويل`
    : 'بتحوّل المبلغ قبل الشحن، وتبعت صورة التحويل';
}

const subtotal = () => items.reduce((a, i) => a + i.price * i.qty, 0);
const discount = () => (coupon.percent ? Math.round(subtotal() * coupon.percent) / 100 : 0);
const total = () => Math.max(0, subtotal() - discount());

function renderTotals() {
  $('totals').innerHTML = `
    <div class="r"><span>المنتجات (${items.reduce((a, i) => a + i.qty, 0)})</span><span>${money(subtotal())} ج.م</span></div>
    ${discount() ? `<div class="r"><span>خصم ${coupon.percent}%</span><span>− ${money(discount())} ج.م</span></div>` : ''}
    <div class="r"><span>التوصيل</span><span>بيتحدد مع المحافظة</span></div>
    <div class="r big"><span>الإجمالي</span><span class="price">${money(total())}<span class="cur">ج.م</span></span></div>`;
  $('barTotal').textContent = `${money(total())} ج.م`;
}

function renderLines() {
  $('lines').innerHTML = items.map((i) => `
    <div class="li">
      <img src="${i.img}" alt="" loading="lazy">
      <div class="mid">
        <span class="nm">${esc(i.name)}</span>
        <span class="mt">${esc(i.w)} · ${money(i.price)} ج.م</span>
        <div class="row2">
          <div class="mini-stepper">
            <button type="button" data-minus="${esc(i.key)}">−</button>
            <span>${i.qty}</span>
            <button type="button" data-plus="${esc(i.key)}">+</button>
          </div>
          <span class="pr">${money(i.price * i.qty)} ج.م</span>
        </div>
      </div>
      <button class="link-x" type="button" data-rm="${esc(i.key)}">شيل</button>
    </div>`).join('');
  renderTotals();
}

function syncCart() {
  setCart(items.map((i) => ({ id: i.id, wid: i.wid, w: i.w, qty: i.qty })));
}

(async function load() {
  paintChrome();
  await loadSettings();
  paintChrome();
  paintPayHint();
  if (BRAND.couponEnabled && BRAND.couponCode) {
    document.querySelector('.coupon-field')?.classList.remove('hidden');
    document.querySelector('.coupon-field')?.setAttribute('data-on', '1');
  }
  const cart = getCart();
  if (!cart.length) { $('empty').classList.remove('hidden'); $('bar').classList.add('hidden'); return; }
  let all = [];
  try { all = await api.products(); } catch (e) {
    $('empty').classList.remove('hidden');
    $('empty').innerHTML = '<div class="notice">مش عارفين نحمّل السلة دلوقتي. اتأكد من النت وجرّب تاني.</div>';
    $('bar').classList.add('hidden');
    return;
  }
  items = cart.map((c) => {
    const p = all.find((x) => x.id === c.id);
    if (!p) return null;
    const w = p.weights.find((x) => x.id === c.wid) || p.weights[0];
    if (!w) return null;
    return { key: `${p.id}::${w.id}`, id: p.id, wid: w.id, name: p.name, w: w.label, price: Number(w.price), qty: c.qty, img: p.images[0] || './assets/img/placeholder.svg' };
  }).filter(Boolean);
  if (!items.length) { $('empty').classList.remove('hidden'); $('bar').classList.add('hidden'); return; }
  $('checkout').classList.remove('hidden');
  renderLines();
})();

document.addEventListener('click', (e) => {
  const rm = e.target.closest('[data-rm]');
  if (rm) {
    items = items.filter((i) => i.key !== rm.dataset.rm);
    syncCart();
    if (!items.length) { $('checkout').classList.add('hidden'); $('empty').classList.remove('hidden'); $('bar').classList.add('hidden'); }
    else renderLines();
    return;
  }
  const plus = e.target.closest('[data-plus]');
  if (plus) { const it = items.find((i) => i.key === plus.dataset.plus); if (it) { it.qty = Math.min(20, it.qty + 1); syncCart(); renderLines(); } return; }
  const minus = e.target.closest('[data-minus]');
  if (minus) { const it = items.find((i) => i.key === minus.dataset.minus); if (it) { it.qty = Math.max(1, it.qty - 1); syncCart(); renderLines(); } return; }
  const pay = e.target.closest('.pay-opt');
  if (pay) {
    document.querySelectorAll('.pay-opt').forEach((x) => x.classList.toggle('on', x === pay));
    pay.querySelector('input').checked = true;
  }
});

$('applyCoupon').addEventListener('click', () => {
  const code = $('coupon').value.trim();
  const msg = $('couponMsg');
  msg.classList.remove('hidden');
  if (BRAND.couponEnabled && code && code.toLowerCase() === String(BRAND.couponCode).toLowerCase()) {
    coupon = { code, percent: Number(BRAND.couponPercent) || 0 };
    msg.textContent = `اتطبق خصم ${coupon.percent}% على الطلب`;
  } else {
    coupon = { code: '', percent: 0 };
    msg.textContent = code ? 'الكود مش صح' : 'اكتب الكود الأول';
  }
  renderTotals();
});

$('submit').addEventListener('click', async () => {
  const name = $('name').value.trim();
  const phone = $('phone').value.trim();
  const address = $('address').value.trim();
  const note = $('note').value.trim();
  const pay = document.querySelector('input[name="pay"]:checked').value;
  const problems = [];
  if (name.length < 2) problems.push('اكتب اسمك');
  if (phone.replace(/\D/g, '').length < 8) problems.push('رقم الموبايل ناقص');
  if (address.length < 5) problems.push('اكتب العنوان');
  if (problems.length) { toast(problems.join(' · '), true); return; }

  const btn = $('submit');
  btn.disabled = true;
  btn.textContent = 'بنسجل الطلب…';
  try {
    const res = await api.placeOrder({ name, phone, address, note, pay, items });
    setCart([]);
    $('checkout').classList.add('hidden');
    $('empty').classList.add('hidden');
    $('bar').classList.add('hidden');
    $('done').classList.remove('hidden');
    $('orderCode').textContent = res.code;
    if (BRAND.whatsapp) {
      const msg = `طلب ${BRAND.name}\nرقم الطلب: ${res.code}\nالاسم: ${name}\nالموبايل: ${phone}\nالعنوان: ${address}\n` +
        (note ? `ملاحظة: ${note}\n` : '') +
        `الدفع: ${pay === 'transfer' ? 'تحويل على ' + (payChannels().join(' أو ') || 'إنستاباي / فودافون كاش') : 'عند الاستلام'}\n` +
        `المنتجات: ${items.map((i) => `${i.name} (${i.w}) × ${i.qty}`).join('، ')}\n` +
        `الإجمالي: ${money(res.total)} ج.م`;
      const wa = $('waSend');
      wa.href = waLink(BRAND.whatsapp, msg);
      wa.classList.remove('hidden');
    }
    $('payNote').innerHTML = pay === 'transfer'
      ? (BRAND.instapay || BRAND.vodafone
        ? `حوّل ${money(res.total)} ج.م على ${BRAND.instapay ? 'إنستاباي ' + esc(BRAND.instapay) : ''}${BRAND.instapay && BRAND.vodafone ? ' أو ' : ''}${BRAND.vodafone ? 'فودافون كاش ' + esc(BRAND.vodafone) : ''}، وابعت صورة التحويل مع رقم الطلب.`
        : `المتجر هيبعتلك رقم التحويل على واتساب مع رقم الطلب ${esc(res.code)}.`)
      : `هتدفع ${money(res.total)} ج.م كاش للمندوب عند الاستلام.`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    console.error(e);
    const m = String(e.message || '');
    toast(
      m.includes('product_unavailable') || m.includes('weight_unavailable')
        ? 'في منتج في السلة اتغيّر أو خلص. شيله وجرّب تاني'
        : m.includes('bad_phone') ? 'رقم الموبايل مش واضح' : 'مش عارفين نسجل الطلب دلوقتي',
      true
    );
    btn.disabled = false;
    btn.textContent = 'تأكيد الطلب';
  }
});
