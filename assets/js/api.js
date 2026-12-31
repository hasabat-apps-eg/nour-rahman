// طبقة صغيرة فوق REST API بتاع Supabase — من غير أي مكتبة خارجية
import { SUPABASE_URL, SUPABASE_KEY, SCHEMA, BUCKET, applySettings } from './config.js';

const SESSION_KEY = 'nour_session_v1';

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!s || !s.access_token) return null;
    return s;
  } catch { return null; }
}
function setSession(s) {
  if (!s) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}
export function signOut() { setSession(null); }

function headers(auth) {
  const s = getSession();
  const h = {
    apikey: SUPABASE_KEY,
    'Content-Type': 'application/json',
    'Accept-Profile': SCHEMA,
    'Content-Profile': SCHEMA,
  };
  if (auth && s) h.Authorization = 'Bearer ' + s.access_token;
  return h;
}

async function refresh() {
  const s = getSession();
  if (!s || !s.refresh_token) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: s.refresh_token }),
  });
  if (!r.ok) { setSession(null); return null; }
  const d = await r.json();
  const next = {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: Date.now() + (d.expires_in || 3600) * 1000,
    user: d.user,
  };
  setSession(next);
  return next;
}

export async function signIn(email, password) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = d.error_description || d.msg || d.error || '';
    throw new Error(msg || 'بيانات الدخول غلط');
  }
  setSession({
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: Date.now() + (d.expires_in || 3600) * 1000,
    user: d.user,
  });
  return d.user;
}

export async function currentUser() {
  let s = getSession();
  if (!s) return null;
  if (s.expires_at && Date.now() > s.expires_at - 60000) s = await refresh();
  if (!s) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token },
  });
  if (!r.ok) { setSession(null); return null; }
  return r.json();
}

export async function changePassword(newPassword) {
  const s = getSession();
  if (!s) throw new Error('مش مسجل دخول');
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: newPassword }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.msg || d.error_description || d.message || 'مش عارف أغيّر كلمة السر');
  return true;
}

async function request(path, { method = 'GET', body, auth = false, prefer, retry = true } = {}) {
  const url = path.startsWith('http') ? path : `${SUPABASE_URL}/rest/v1/${path}`;
  const opts = { method, headers: headers(auth) };
  if (body !== undefined) opts.body = JSON.stringify(body);
  if (prefer) opts.headers.Prefer = prefer;
  const r = await fetch(url, opts);
  if (r.status === 401 && auth && retry) {
    const s = await refresh();
    if (s) return request(path, { method, body, auth, prefer, retry: false });
  }
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    const err = new Error((data && (data.message || data.hint || data.details)) || `خطأ ${r.status}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const upsert = (table, rows, onConflict) =>
  request(`${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
    method: 'POST',
    body: rows,
    auth: true,
    prefer: 'resolution=merge-duplicates,return=representation',
  });

export const db = {
  get: (path) => request(path),
  getAuth: (path) => request(path, { auth: true }),
  insert: (table, rows) => request(table, { method: 'POST', body: rows, auth: true, prefer: 'return=representation' }),
  update: (path, patch) => request(path, { method: 'PATCH', body: patch, auth: true, prefer: 'return=representation' }),
  remove: (path) => request(path, { method: 'DELETE', auth: true, prefer: 'return=minimal' }),
  rpc: (fn, args) => request(`rpc/${fn}`, { method: 'POST', body: args }),
};

/* ---------- إعدادات المتجر ---------- */
const SETTINGS_CACHE = 'nour_settings_v1';

export function cachedSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_CACHE) || 'null'); } catch { return null; }
}

export async function loadSettings() {
  const cached = cachedSettings();
  if (cached) applySettings(cached);
  try {
    const rows = await db.get('settings?select=key,value');
    const map = {};
    rows.forEach((r) => { map[r.key] = r.value; });
    localStorage.setItem(SETTINGS_CACHE, JSON.stringify(map));
    applySettings(map);
    return map;
  } catch (e) {
    return cached || {};
  }
}

export function saveSettings(rows) {
  return request('settings?on_conflict=key', {
    method: 'POST',
    body: rows,
    auth: true,
    prefer: 'resolution=merge-duplicates,return=representation',
  });
}

/* ---------- الصور ---------- */
export function imageUrl(path) {
  if (!path) return '';
  if (/^(https?:)?\/\//.test(path) || path.startsWith('./') || path.startsWith('/')) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
}

// تصغير في المتصفح: أطول ضلع ١٢٠٠ بكسل وأقل من ٢٥٠ كيلوبايت
function shrink(file, maxSide = 1200, maxBytes = 250 * 1024) {
  return new Promise((resolve) => {
    if (!/^image\//.test(file.type) || file.type === 'image/gif') return resolve(file);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      let type = 'image/jpeg';
      try { if (canvas.toDataURL('image/webp').startsWith('data:image/webp')) type = 'image/webp'; } catch { /* متصفح قديم */ }
      let q = 0.82;
      const step = () => {
        canvas.toBlob((blob) => {
          if (!blob) return resolve(file);
          if (blob.size <= maxBytes || q <= 0.45) return resolve(blob);
          q = Math.round((q - 0.1) * 100) / 100;
          step();
        }, type, q);
      };
      step();
    };
    img.onerror = () => resolve(file);
    img.src = url;
  });
}

export async function uploadImage(file, productId) {
  const s = getSession();
  if (!s) throw new Error('مش مسجل دخول');
  const blob = await shrink(file);
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${productId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + s.access_token,
      'Content-Type': blob.type,
      'cache-control': '31536000',
    },
    body: blob,
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error('فشل رفع الصورة: ' + (t || r.status));
  }
  return path;
}

export async function deleteImage(path) {
  const s = getSession();
  if (!s || !path || path.startsWith('./') || /^https?:/.test(path)) return;
  await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'DELETE',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token },
  });
}
