/* أدوات مشتركة: أرقام، سلة، أيقونات، هيدر وفوتر */
import { BRAND, CATEGORIES } from './config.js';

export const money = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// رقم مصري محلي (01xxxxxxxxx) أو دولي، بيطلع منه لينك واتساب صح
export function waLink(phone, text) {
  let p = String(phone || '').replace(/\D/g, '');
  if (!p) return '';
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0')) p = '20' + p.slice(1);
  return `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}`;
}

export const telLink = (phone) => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;

export const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function toast(msg, isErr = false) {
  let host = document.getElementById('toast');
  if (!host) { host = document.createElement('div'); host.id = 'toast'; document.body.appendChild(host); }
  host.innerHTML = `<div class="${isErr ? 'err' : ''}">${esc(msg)}</div>`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (host.innerHTML = ''), 2400);
}

/* ---------- أيقونات ---------- */
export const ICON = {
  leaf: '<path d="M17 7c0 6-4 10-10 10 0-6 4-10 10-10z"/><path d="M7 17c2-4 4-6 8-8"/>',
  spice: '<circle cx="9" cy="10" r="2.2"/><circle cx="14.5" cy="8.5" r="1.7"/><circle cx="12" cy="15" r="2.4"/><circle cx="6.5" cy="15.5" r="1.4"/>',
  drop: '<path d="M12 4c3 4 5.5 6.6 5.5 9.4A5.5 5.5 0 0 1 12 19a5.5 5.5 0 0 1-5.5-5.6C6.5 10.6 9 8 12 4z"/>',
  jar: '<path d="M8 8h8v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z"/><path d="M7 5.5h10V8H7z"/><path d="M9.5 12.5h5"/>',
  mix: '<path d="M5 7h9l-2 4h-5z"/><path d="M7 14h10l-2 4H9z"/><path d="M16 7l2 3"/>',
  cup: '<path d="M6 8h10v5a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"/><path d="M16 9h2a2 2 0 0 1 0 4h-2"/><path d="M5 20h12"/>',
  cart: '<path d="M4 6h2l2 9h9l2-6H7"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
  arrow: '<path d="M15 5l-7 7 7 7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  upload: '<path d="M12 16V6"/><path d="M8 10l4-4 4 4"/><path d="M5 17v2h14v-2"/>',
  wa: '<path d="M4.5 19.5l1.2-4A8 8 0 1 1 9 18.6z"/><path d="M9 9.5c.6 2 2 3.4 4 4"/>',
  phone: '<path d="M6 4h3l1.5 4-2 1.5a10 10 0 0 0 5 5L15 12.5 19 14v3a2 2 0 0 1-2.2 2A14 14 0 0 1 4 6.2 2 2 0 0 1 6 4z"/>',
};

export const svgIcon = (name, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ''}</svg>`;

export const catIcon = (key) => {
  const c = CATEGORIES.find((x) => x.key === key);
  return svgIcon(c ? c.icon : 'leaf');
};

/* ---------- السلة ---------- */
const CART_KEY = 'nour_cart_v1';
export function getCart() {
  try {
    const c = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(c) ? c.filter((i) => i && i.id) : [];
  } catch { return []; }
}
export function setCart(items) {
  localStorage.setItem(CART_KEY, JSON.stringify(items.filter((i) => i.qty > 0)));
  paintCartCount();
}
export const sameLine = (a, b) => a.id === b.id && String(a.wid || '') === String(b.wid || '');
export function addToCart(id, qty = 1, wid = '', w = '') {
  const c = getCart();
  const found = c.find((i) => sameLine(i, { id, wid }));
  if (found) found.qty = Math.min(20, found.qty + qty);
  else c.push({ id, wid: wid || '', w: w || '', qty: Math.min(20, Math.max(1, qty)) });
  setCart(c);
}
export function paintCartCount() {
  const n = getCart().reduce((a, i) => a + i.qty, 0);
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    el.textContent = n ? String(n) : '';
  });
}

/* ---------- أسعار ---------- */
export const minPrice = (p) => (p.weights && p.weights.length ? Math.min(...p.weights.map((w) => Number(w.price))) : null);
export const weightsHint = (p) => (p.weights || []).map((w) => w.label).join(' · ');
export function priceLabel(p) {
  const lo = minPrice(p);
  if (lo == null) return 'السعر عند الطلب';
  return (p.weights || []).length > 1 ? `من ${money(lo)}` : money(lo);
}
export function oldPriceLabel(p) {
  const w = (p.weights || []).find((x) => Number(x.old_price) > Number(x.price));
  return w ? money(w.old_price) : '';
}

/* ---------- الهيدر والفوتر ---------- */
export function headerHTML() {
  return `
  <div class="wrap">
    <a class="logo" href="./index.html" aria-label="${esc(BRAND.name)}">
      <img src="./assets/img/logo.svg" alt="" width="34" height="34">
      <span class="lw"><b>${esc(BRAND.name)}</b><span>${esc(BRAND.line)}</span></span>
    </a>
    <div class="head-actions">
      <a class="icon-btn" href="./checkout.html" aria-label="السلة">
        ${svgIcon('cart')}
        <span class="cart-count" data-cart-count></span>
      </a>
    </div>
  </div>`;
}

export function footerHTML() {
  const pay = [];
  if (BRAND.instapay) pay.push(`<span class="f">إنستاباي ${esc(BRAND.instapay)}</span>`);
  if (BRAND.vodafone) pay.push(`<span class="f">فودافون كاش ${esc(BRAND.vodafone)}</span>`);
  pay.push('<span class="f">الدفع عند الاستلام</span>');
  const touch = [];
  if (BRAND.whatsapp) touch.push(`<a href="${waLink(BRAND.whatsapp, 'أهلاً، عايز أسأل عن ' + BRAND.name)}" target="_blank" rel="noopener">واتساب <span class="ltr">${esc(BRAND.whatsappLocal || BRAND.whatsapp)}</span></a>`);
  if (BRAND.phone) touch.push(`<a href="${telLink(BRAND.phone)}">تليفون <span class="ltr">${esc(BRAND.phoneLocal || BRAND.phone)}</span></a>`);
  if (BRAND.facebook) touch.push(`<a href="${esc(BRAND.facebook)}" target="_blank" rel="noopener">فيسبوك</a>`);
  touch.push('<a href="./admin.html">دخول صاحب المتجر</a>');
  return `
  <div class="wrap">
    <div class="fbrand">
      <img src="./assets/img/logo-light.svg" alt="" width="38" height="38">
      <span><b>${esc(BRAND.name)}</b><span>${esc(BRAND.line)}</span></span>
    </div>
    <div class="cols">
      <div>
        <h4>الدفع</h4>
        ${pay.join('')}
      </div>
      <div>
        <h4>تواصل</h4>
        ${touch.join('')}
      </div>
    </div>
    <div class="fnote">
      <span>${esc(BRAND.deliveryNote)} · ${esc(BRAND.deliveryTime)}</span>
      <span>© ${new Date().getFullYear()} ${esc(BRAND.name)}</span>
    </div>
  </div>`;
}

export function paintChrome() {
  const h = document.getElementById('head');
  const f = document.getElementById('foot');
  if (h) h.innerHTML = headerHTML();
  if (f) f.innerHTML = footerHTML();
  paintCartCount();
}
