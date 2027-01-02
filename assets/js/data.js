// طبقة البيانات: كل حاجة بتروح على Supabase في schema nour
import { db, imageUrl, getSession } from './api.js';

const SELECT = 'products?select=id,name,cat,tagline,description,benefits,is_hidden,is_sold_out,sort_order,created_at,product_weights(id,label,price,old_price,sort_order),product_images(id,path,sort_order)';

const norm = (p) => {
  const weights = (p.product_weights || []).slice().sort((a, b) => (a.sort_order - b.sort_order) || (Number(a.price) - Number(b.price)));
  const imgs = (p.product_images || []).slice().sort((a, b) => a.sort_order - b.sort_order);
  return {
    ...p,
    weights: weights.map((w) => ({ id: w.id, label: w.label, price: Number(w.price), old_price: w.old_price == null ? null : Number(w.old_price) })),
    imageRows: imgs,
    images: imgs.map((i) => imageUrl(i.path)),
  };
};

export const api = {
  async products() {
    const rows = await db.get(`${SELECT}&is_hidden=eq.false&order=sort_order.asc,created_at.desc`);
    return rows.map(norm);
  },
  async product(id) {
    const rows = await db.get(`${SELECT}&id=eq.${encodeURIComponent(id)}&is_hidden=eq.false`);
    return rows.length ? norm(rows[0]) : null;
  },
  async allProducts() {
    if (!getSession()) throw new Error('مش مسجل دخول');
    const rows = await db.getAuth(`${SELECT}&order=sort_order.asc,created_at.desc`);
    return rows.map(norm);
  },
  async categories() {
    return db.get('categories?select=key,label,sort_order,is_hidden&order=sort_order.asc');
  },
  async placeOrder({ name, phone, address, note, pay, items, coupon }) {
    return db.rpc('place_order', {
      p_name: name,
      p_phone: phone,
      p_address: address,
      p_note: note,
      p_payment: pay,
      p_items: items.map((i) => ({ id: i.id, weight_id: i.wid, qty: i.qty })),
      p_coupon: coupon || null,
    });
  },
  async checkCoupon(code, subtotal) {
    return db.rpc('check_coupon', { p_code: code, p_subtotal: Number(subtotal) || 0 });
  },

  /* ---------- اللوحة ---------- */
  async saveProduct(p) {
    const row = {
      name: p.name, cat: p.cat, tagline: p.tagline || '', description: p.description || '',
      benefits: p.benefits || '', is_hidden: !!p.is_hidden, is_sold_out: !!p.is_sold_out,
      sort_order: Number(p.sort_order || 0),
    };
    if (p.id) {
      const r = await db.update(`products?id=eq.${p.id}`, row);
      return r[0];
    }
    const r = await db.insert('products', row);
    return r[0];
  },
  async deleteProduct(id) {
    const imgs = await db.getAuth(`product_images?select=id,path&product_id=eq.${id}`);
    await db.remove(`products?id=eq.${id}`);
    return imgs.map((i) => i.path);
  },
  async saveWeights(productId, weights) {
    await db.remove(`product_weights?product_id=eq.${productId}`);
    if (!weights.length) return [];
    return db.insert('product_weights', weights.map((w, i) => ({
      product_id: productId, label: w.label, price: Number(w.price),
      old_price: w.old_price === '' || w.old_price == null ? null : Number(w.old_price),
      sort_order: i,
    })));
  },
  async saveImageRow(productId, path, sortOrder) {
    return db.insert('product_images', { product_id: productId, path, sort_order: sortOrder });
  },
  async deleteImageRow(id) {
    return db.remove(`product_images?id=eq.${id}`);
  },
  async orders() {
    return db.getAuth('orders?select=*,order_items(*)&order=created_at.desc&limit=100');
  },
  async setOrderStatus(id, status) {
    return db.update(`orders?id=eq.${id}`, { status });
  },
  async unopenedCount() {
    const rows = await db.getAuth('orders?select=id&status=eq.new');
    return rows.length;
  },
};
