// بيانات الاتصال والإعدادات الافتراضية للمتجر
// المفتاح ده «publishable» — آمن إنه يبان في المتصفح، والحماية كلها في قواعد RLS.

export const SUPABASE_URL = 'https://qdckpxjpfcfmneafyads.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_oy-y3u_dxKHb31uoiaescg_PHZuG6rQ';

// كل جداول المتجر في schema مستقل اسمه nour جوه نفس مشروع حساباتك
export const SCHEMA = 'nour';
export const BUCKET = 'nour-images';

// مفتاح VAPID العام — مفتاح عام بطبيعته، بيستخدمه المتصفح عشان يسجّل الجهاز للإشعارات
export const VAPID_PUBLIC_KEY = 'BCxzr0EYYlKkJYSwvZSFqyeP-2x2CLOtR7Q1fArZlou03dc1qsM68xGD_j4BPI9fkJxN4nZrJTKG8PMYCpNKhpY';
export const PUSH_FN_URL = `${SUPABASE_URL}/functions/v1/nour-push`;

// القيم دي بتتغيّر من لوحة التحكم (تاب الإعدادات) — اللي هنا مجرد بداية
export const BRAND = {
  name: 'عطارة نور الرحمن',
  line: 'أعشاب وتوابل بالوزن',
  whatsapp: '+201061653847',
  whatsappLocal: '01061653847',
  phone: '+201061653847',
  phoneLocal: '01061653847',
  facebook: 'https://www.facebook.com/tartnwralrhmn',
  instapay: '',
  vodafone: '',
  deliveryNote: 'توصيل لكل محافظات مصر',
  deliveryTime: 'التوصيل من يومين لـ ٤ أيام',
  couponEnabled: false,
  couponCode: '',
  couponPercent: 0,
};

export function applySettings(map) {
  if (!map) return BRAND;
  const g = (k, d) => (map[k] !== undefined && map[k] !== '' ? map[k] : d);
  BRAND.name = g('brand_name', BRAND.name);
  BRAND.line = g('brand_line', BRAND.line);
  BRAND.whatsapp = g('whatsapp', BRAND.whatsapp);
  BRAND.whatsappLocal = g('whatsapp_local', BRAND.whatsappLocal);
  BRAND.phone = g('phone', BRAND.phone);
  BRAND.phoneLocal = g('phone_local', BRAND.phoneLocal);
  BRAND.facebook = g('facebook', '');
  BRAND.instapay = g('instapay', '');
  BRAND.vodafone = g('vodafone_cash', '');
  BRAND.deliveryNote = g('delivery_note', BRAND.deliveryNote);
  BRAND.deliveryTime = g('delivery_time', BRAND.deliveryTime);
  BRAND.couponEnabled = String(map.coupon_enabled || '0') === '1';
  BRAND.couponCode = g('coupon_code', '');
  BRAND.couponPercent = Number(map.coupon_percent || 0);
  if (BRAND.name) document.title = document.title.replace(/^[^—]*—\s*/, '') ? document.title : document.title;
  return BRAND;
}

// أيقونات الأقسام (الأقسام نفسها وأسماؤها وترتيبها من قاعدة البيانات)
export const CATEGORIES = [
  { key: 'herbs',  label: 'أعشاب',       icon: 'leaf',  short: 'أعشاب' },
  { key: 'spices', label: 'توابل',       icon: 'spice', short: 'توابل' },
  { key: 'oils',   label: 'زيوت طبيعية', icon: 'drop',  short: 'زيوت' },
  { key: 'honey',  label: 'عسل',         icon: 'jar',   short: 'عسل' },
  { key: 'blends', label: 'خلطات',       icon: 'mix',   short: 'خلطات' },
  { key: 'tea',    label: 'شاي',         icon: 'cup',   short: 'شاي' },
];

export const catLabel = (k) => (CATEGORIES.find((c) => c.key === k) || {}).label || '';

export const DEFAULT_WEIGHTS = ['100 جم', '250 جم'];

export const PAYMENTS = [
  { key: 'cod', label: 'الدفع عند الاستلام', hint: 'بتدفع للمندوب لما الأوردر يوصلك' },
  { key: 'transfer', label: 'تحويل إنستاباي / فودافون كاش', hint: 'بتحوّل المبلغ قبل الشحن' },
];
