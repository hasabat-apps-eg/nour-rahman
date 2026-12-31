import { api } from './data.js';
import { loadSettings } from './api.js';
import { CATEGORIES, catLabel } from './config.js';
import { paintChrome, esc, catIcon, priceLabel, oldPriceLabel, weightsHint, svgIcon, waLink, telLink } from './ui.js';
import { BRAND } from './config.js';

function paintContacts() {
  const box = document.getElementById('contacts');
  if (!box) return;
  const cards = [];
  if (BRAND.whatsapp) {
    cards.push(`<a class="contact-card" href="${waLink(BRAND.whatsapp, 'أهلاً، عايز أسأل عن ' + BRAND.name)}" target="_blank" rel="noopener">
      <b>${svgIcon('wa')}واتساب</b><span>${esc(BRAND.whatsappLocal || BRAND.whatsapp)}</span></a>`);
  }
  if (BRAND.phone) {
    cards.push(`<a class="contact-card" href="${telLink(BRAND.phone)}">
      <b>${svgIcon('phone')}تليفون</b><span>${esc(BRAND.phoneLocal || BRAND.phone)}</span></a>`);
  }
  if (BRAND.facebook) {
    cards.push(`<a class="contact-card" href="${esc(BRAND.facebook)}" target="_blank" rel="noopener">
      <b>فيسبوك</b><span class="plain">صفحة العطارة على فيسبوك</span></a>`);
  }
  box.innerHTML = cards.length ? cards.join('') : '<div class="empty">أرقام التواصل بتتظبط من لوحة التحكم</div>';
  box.style.gridTemplateColumns = cards.length === 1 ? '1fr' : '';
}
paintContacts();

paintChrome();
loadSettings().then(() => paintChrome());

const grid = document.getElementById('grid');
const chips = document.getElementById('chips');
const catsGrid = document.getElementById('cats-grid');
let all = [];
let current = '';

let cats = CATEGORIES.slice();
function catByKey(k) { return cats.find((c) => c.key === k) || { key: k, label: k, icon: 'leaf' }; }

function catCount(key) {
  return all.filter((p) => p.cat === key).length;
}

function renderCats() {
  if (!cats.length) return;
  catsGrid.innerHTML = cats.map((c) => `
    <button class="cat${current === c.key ? ' on' : ''}" type="button" data-cat="${esc(c.key)}">
      <span class="ic">${catIcon(c.key)}</span>
      <b>${esc(c.short || c.label)}</b>
      <span>${catCount(c.key)} منتج</span>
    </button>`).join('');
}

function renderChips() {
  chips.innerHTML =
    `<button class="chip${current === '' ? ' on' : ''}" type="button" data-cat="">الكل</button>` +
    cats.filter((c) => catCount(c.key)).map((c) =>
      `<button class="chip${current === c.key ? ' on' : ''}" type="button" data-cat="${esc(c.key)}">${esc(c.label)}</button>`
    ).join('');
}

function cardHTML(p) {
  const old = oldPriceLabel(p);
  const label = priceLabel(p);
  const discount = old ? `<span class="badge">خصم</span>` : '';
  return `
  <a class="card" href="./product.html?id=${encodeURIComponent(p.id)}">
    <div class="thumb">
      <img src="${p.images[0]}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="400" height="500">
      ${discount}
    </div>
    <div class="body">
      <span class="cat-line">${esc(catByKey(p.cat).label)}</span>
      <h3>${esc(p.name)}</h3>
      <p class="line">${esc(p.tagline)}</p>
      <div class="wts">${esc(weightsHint(p))}</div>
      <div class="prices">
        <span class="price">${esc(label)}${/^\d/.test(label) || label.startsWith('من') ? '<span class="cur">ج.م</span>' : ''}</span>
        ${old ? `<span class="old-price">${old}</span>` : ''}
      </div>
    </div>
  </a>`;
}

function render() {
  const rows = current ? all.filter((p) => p.cat === current) : all;
  grid.innerHTML = rows.length
    ? rows.map(cardHTML).join('')
    : `<div class="notice" style="grid-column:1/-1">مفيش حاجة في القسم ده دلوقتي.</div>`;
  document.getElementById('count').textContent = `${rows.length} منتج بالوزن`;
  renderCats();
  renderChips();
}

function select(cat) {
  current = cat;
  render();
  const sec = document.getElementById('products');
  if (sec && window.scrollY > sec.offsetTop) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  e.preventDefault();
  select(b.dataset.cat || '');
  if (b.classList.contains('cat')) document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

(async function load() {
  try {
    const [rows, dbCats] = await Promise.all([api.products(), api.categories().catch(() => [])]);
    if (dbCats && dbCats.length) {
      cats = dbCats.filter((c) => !c.is_hidden).map((c) => {
        const icon = (CATEGORIES.find((x) => x.key === c.key) || {}).icon || 'leaf';
        return { key: c.key, label: c.label, short: c.label, icon };
      });
    }
    all = rows;
    if (!all.length) {
      grid.innerHTML = '<div class="notice">مفيش منتجات معروضة دلوقتي.</div>';
      return;
    }
    render();
  } catch (err) {
    console.error(err);
    document.getElementById('err').classList.remove('hidden');
    document.getElementById('err').textContent = 'مش عارفين نحمّل المنتجات دلوقتي. اتأكد من النت وجرّب تحدّث الصفحة.';
  }
})();
