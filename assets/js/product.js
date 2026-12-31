import { api } from './data.js';
import { loadSettings } from './api.js';
import { catLabel, BRAND } from './config.js';
import { paintChrome, esc, money, addToCart, toast, priceLabel } from './ui.js';

paintChrome();

const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get('id');
let p = null;
let sel = 0;
let qty = 1;

const priceOf = () => (p.weights[sel] ? Number(p.weights[sel].price) : null);
const label = () => p.weights[sel] ? p.weights[sel].label : '';

function paintGallery(i) {
  $('gmain').src = p.images[i];
  $('gmain').alt = p.name;
  $('gdots').innerHTML = p.images.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  $('gthumbs').innerHTML = p.images.map((src, k) =>
    `<button type="button" class="${k === i ? 'on' : ''}" data-i="${k}"><img src="${src}" alt=""></button>`).join('');
}

function paintWeights() {
  $('weights').innerHTML = p.weights.map((w, i) => `
    <button type="button" class="wopt${i === sel ? ' on' : ''}" data-w="${i}">
      <b>${esc(w.label)}</b>
      <span>${money(w.price)} ج.م</span>
    </button>`).join('');
  const w = p.weights[sel];
  $('pprice').innerHTML = `${money(w ? w.price : 0)}<span class="cur">ج.م</span>`;
  $('pold').textContent = w && w.old_price > w.price ? money(w.old_price) + ' ج.م' : '';
  const tot = (priceOf() || 0) * qty;
  $('tot').textContent = `${money(tot)} ج.م`;
  const bar = $('barTotal');
  if (bar) bar.textContent = `${money(tot)} ج.م`;
}

function paintRelated(all) {
  const others = all.filter((x) => x.id !== p.id).slice(0, 4);
  $('related').innerHTML = others.map((x) => `
    <a class="card" href="./product.html?id=${encodeURIComponent(x.id)}">
      <div class="thumb"><img src="${x.images[0] || './assets/img/placeholder.svg'}" alt="${esc(x.name)}" loading="lazy"></div>
      <div class="body">
        <span class="cat-line">${esc(catLabel(x.cat))}</span>
        <h3>${esc(x.name)}</h3>
        <div class="prices"><span class="price">${esc(priceLabel(x))}<span class="cur">ج.م</span></span></div>
      </div>
    </a>`).join('');
}

(async function load() {
  loadSettings().then(() => paintChrome());
  try {
    p = await api.product(id);
    if (!p) {
      document.querySelector('main').innerHTML = '<div class="wrap section"><div class="notice">المنتج ده مش موجود. <a href="./index.html">ارجع للمتجر</a></div></div>';
      return;
    }
    document.title = `${p.name} · ${BRAND.name}`;
    $('crumbCat').textContent = catLabel(p.cat);
    $('catLine').textContent = catLabel(p.cat);
    $('pname').textContent = p.name;
    $('pline').textContent = p.tagline;
    $('pdesc').textContent = p.description;
    $('pfacts').innerHTML = String(p.benefits || '').split(/[،\n]/).filter((b) => b.trim()).map((b) => `<li>${esc(b.trim())}</li>`).join('');
    if (!$('pfacts').children.length) $('benefitBlock').remove();
    if (!p.images.length) p.images = ['./assets/img/placeholder.svg'];
    paintGallery(0);
    paintWeights();
    paintRelated(await api.products());
  } catch (e) {
    console.error(e);
    toast('مش عارفين نحمّل المنتج', true);
  }
})();

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-i]');
  if (t) { paintGallery(Number(t.dataset.i)); return; }
  const w = e.target.closest('[data-w]');
  if (w) { sel = Number(w.dataset.w); paintWeights(); }
});

$('plus').addEventListener('click', () => { qty = Math.min(20, qty + 1); $('qty').textContent = qty; paintWeights(); });
$('minus').addEventListener('click', () => { qty = Math.max(1, qty - 1); $('qty').textContent = qty; paintWeights(); });

function addNow() {
  if (!p || !p.weights.length) { toast('المنتج مش متاح دلوقتي', true); return; }
  addToCart(p.id, qty, p.weights[sel].id, p.weights[sel].label);
  toast('اتضاف للسلة');
  setTimeout(() => (location.href = './checkout.html'), 450);
}
$('add').addEventListener('click', addNow);
if ($('addBar')) $('addBar').addEventListener('click', addNow);
