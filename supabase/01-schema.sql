-- ============================================================
-- عطارة نور الرحمن — قاعدة البيانات وقواعد الأمان
-- نفس مشروع حساباتك (qdckpxjpfcfmneafyads) لكن schema مستقل: nour
-- شغّل الملف ده كامل في SQL Editor مرة واحدة.
-- ============================================================
create schema if not exists nour;
grant usage on schema nour to anon, authenticated;

create table if not exists nour.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create or replace function nour.is_admin() returns boolean
language sql stable security definer set search_path = nour, pg_temp as $$
  select exists (select 1 from nour.admins a where a.user_id = auth.uid());
$$;
grant execute on function nour.is_admin() to anon, authenticated;

-- ---------- الأقسام ----------
create table if not exists nour.categories (
  key text primary key,
  label text not null,
  sort_order int not null default 0,
  is_hidden boolean not null default false
);

-- ---------- المنتجات ----------
create table if not exists nour.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cat text not null references nour.categories(key) on update cascade,
  tagline text not null default '',
  description text not null default '',
  benefits text not null default '',
  is_hidden boolean not null default false,
  is_sold_out boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_cat_idx on nour.products(cat);

create table if not exists nour.product_weights (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references nour.products(id) on delete cascade,
  label text not null,
  price numeric(10,2) not null check (price >= 0),
  old_price numeric(10,2) check (old_price is null or old_price >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pw_product_idx on nour.product_weights(product_id);

create table if not exists nour.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references nour.products(id) on delete cascade,
  path text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pi_product_idx on nour.product_images(product_id);

-- ---------- الطلبات ----------
create table if not exists nour.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_name text not null,
  phone text not null,
  address text not null,
  note text not null default '',
  payment_method text not null check (payment_method in ('cod','transfer')),
  total numeric(10,2) not null default 0,
  status text not null default 'new' check (status in ('new','confirmed','shipped','delivered','cancelled')),
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists nour.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references nour.orders(id) on delete cascade,
  product_id uuid references nour.products(id) on delete set null,
  product_name text not null,
  weight_label text not null default '',
  price numeric(10,2) not null,
  qty int not null check (qty > 0 and qty <= 20)
);
create index if not exists oi_order_idx on nour.order_items(order_id);

create table if not exists nour.settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists nour.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  ua text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- RLS ----------
alter table nour.admins             enable row level security;
alter table nour.categories         enable row level security;
alter table nour.products           enable row level security;
alter table nour.product_weights    enable row level security;
alter table nour.product_images     enable row level security;
alter table nour.orders             enable row level security;
alter table nour.order_items        enable row level security;
alter table nour.settings           enable row level security;
alter table nour.push_subscriptions enable row level security;

drop policy if exists admins_read_self on nour.admins;
create policy admins_read_self on nour.admins for select to authenticated using (user_id = auth.uid());

drop policy if exists cats_public_read on nour.categories;
create policy cats_public_read on nour.categories for select to anon, authenticated using (true);
drop policy if exists cats_admin_write on nour.categories;
create policy cats_admin_write on nour.categories for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

drop policy if exists products_public_read on nour.products;
create policy products_public_read on nour.products for select to anon, authenticated using (is_hidden = false);
drop policy if exists products_admin_all on nour.products;
create policy products_admin_all on nour.products for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

drop policy if exists weights_public_read on nour.product_weights;
create policy weights_public_read on nour.product_weights for select to anon, authenticated
  using (nour.is_admin() or exists (
    select 1 from nour.products p where p.id = product_id and p.is_hidden = false
  ));
drop policy if exists weights_admin_all on nour.product_weights;
create policy weights_admin_all on nour.product_weights for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

drop policy if exists images_public_read on nour.product_images;
create policy images_public_read on nour.product_images for select to anon, authenticated
  using (nour.is_admin() or exists (
    select 1 from nour.products p where p.id = product_id and p.is_hidden = false
  ));
drop policy if exists images_admin_all on nour.product_images;
create policy images_admin_all on nour.product_images for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

drop policy if exists orders_admin_read on nour.orders;
create policy orders_admin_read on nour.orders for select to authenticated using (nour.is_admin());
drop policy if exists orders_admin_update on nour.orders;
create policy orders_admin_update on nour.orders for update to authenticated
  using (nour.is_admin()) with check (nour.is_admin());
drop policy if exists oi_admin_read on nour.order_items;
create policy oi_admin_read on nour.order_items for select to authenticated using (nour.is_admin());

drop policy if exists settings_public_read on nour.settings;
create policy settings_public_read on nour.settings for select to anon, authenticated using (true);
drop policy if exists settings_admin_write on nour.settings;
create policy settings_admin_write on nour.settings for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

drop policy if exists push_admin_all on nour.push_subscriptions;
create policy push_admin_all on nour.push_subscriptions for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

-- ---------- الصلاحيات ----------
grant select on nour.categories to anon, authenticated;
grant select on nour.products to anon, authenticated;
grant select on nour.product_weights to anon, authenticated;
grant select on nour.product_images to anon, authenticated;
grant select on nour.settings to anon, authenticated;

grant select, insert, update, delete on nour.categories to authenticated;
grant select, insert, update, delete on nour.products to authenticated;
grant select, insert, update, delete on nour.product_weights to authenticated;
grant select, insert, update, delete on nour.product_images to authenticated;
grant select, insert, update, delete on nour.settings to authenticated;
grant select, insert, update, delete on nour.push_subscriptions to authenticated;
grant select on nour.admins to authenticated;
grant select, update on nour.orders to authenticated;
grant select on nour.order_items to authenticated;

revoke insert, update, delete on nour.orders from anon;
revoke insert, update, delete on nour.order_items from anon;
revoke insert, update, delete on nour.products from anon;
revoke insert, update, delete on nour.product_weights from anon;
revoke insert, update, delete on nour.product_images from anon;
revoke insert, update, delete on nour.categories from anon;

-- ---------- إنشاء الطلب ----------
create or replace function nour.place_order(
  p_name text,
  p_phone text,
  p_address text,
  p_note text,
  p_payment text,
  p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = nour, pg_temp as $$
declare
  v_total numeric := 0;
  v_code text;
  v_order_id uuid;
  it jsonb;
  v_prod record;
  v_w record;
  v_qty int;
  v_count int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'no_items';
  end if;
  if jsonb_array_length(p_items) > 20 then raise exception 'too_many_items'; end if;
  if length(coalesce(btrim(p_name), '')) < 2 or length(p_name) > 80 then raise exception 'bad_name'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 8 then raise exception 'bad_phone'; end if;
  if length(coalesce(btrim(p_address), '')) < 5 or length(p_address) > 400 then raise exception 'bad_address'; end if;
  if coalesce(length(p_note), 0) > 500 then raise exception 'bad_note'; end if;
  if p_payment not in ('cod','transfer') then raise exception 'bad_payment'; end if;

  v_code := 'NR-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into nour.orders (code, customer_name, phone, address, note, payment_method, total)
  values (v_code, btrim(p_name), btrim(p_phone), btrim(p_address), coalesce(p_note, ''), p_payment, 0)
  returning id into v_order_id;

  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(20, coalesce((it->>'qty')::int, 1)));
    v_prod := null; v_w := null;
    begin
      select id, name, is_hidden, is_sold_out into v_prod
        from nour.products where id = (it->>'id')::uuid;
    exception when others then v_prod := null;
    end;
    if v_prod.id is null or v_prod.is_hidden or v_prod.is_sold_out then
      raise exception 'product_unavailable';
    end if;

    begin
      select label, price into v_w
        from nour.product_weights
       where product_id = v_prod.id and id = (it->>'weight_id')::uuid;
    exception when others then v_w := null;
    end;
    if v_w.label is null then raise exception 'weight_unavailable'; end if;

    insert into nour.order_items (order_id, product_id, product_name, weight_label, price, qty)
    values (v_order_id, v_prod.id, v_prod.name, v_w.label, v_w.price, v_qty);

    v_total := v_total + v_w.price * v_qty;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then raise exception 'no_items'; end if;

  update nour.orders set total = v_total where id = v_order_id;
  return jsonb_build_object('code', v_code, 'total', v_total);
end $$;

revoke all on function nour.place_order(text, text, text, text, text, jsonb) from public;
grant execute on function nour.place_order(text, text, text, text, text, jsonb) to anon, authenticated;

-- ---------- التخزين ----------
insert into storage.buckets (id, name, public)
values ('nour-images', 'nour-images', true)
on conflict (id) do update set public = true;

drop policy if exists nour_img_public_read on storage.objects;
create policy nour_img_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'nour-images');
drop policy if exists nour_img_admin_insert on storage.objects;
create policy nour_img_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'nour-images' and nour.is_admin());
drop policy if exists nour_img_admin_update on storage.objects;
create policy nour_img_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'nour-images' and nour.is_admin())
  with check (bucket_id = 'nour-images' and nour.is_admin());
drop policy if exists nour_img_admin_delete on storage.objects;
create policy nour_img_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'nour-images' and nour.is_admin());

-- ---------- الإعدادات الافتراضية ----------
insert into nour.settings (key, value) values
  ('brand_name', 'عطارة نور الرحمن'),
  ('brand_line', 'أعشاب وتوابل بالوزن'),
  ('whatsapp', '+201061653847'),
  ('whatsapp_local', '01061653847'),
  ('phone', '+201061653847'),
  ('phone_local', '01061653847'),
  ('facebook', 'https://www.facebook.com/tartnwralrhmn'),
  ('instapay', ''),
  ('vodafone_cash', ''),
  ('delivery_note', 'توصيل لكل محافظات مصر'),
  ('delivery_time', 'التوصيل من يومين لـ ٤ أيام'),
  ('coupon_enabled', '0'),
  ('coupon_code', ''),
  ('coupon_percent', '0')
on conflict (key) do nothing;

insert into nour.categories (key, label, sort_order) values
  ('herbs',  'أعشاب', 1),
  ('spices', 'توابل', 2),
  ('oils',   'زيوت طبيعية', 3),
  ('honey',  'عسل', 4),
  ('blends', 'خلطات', 5),
  ('tea',    'شاي', 6)
on conflict (key) do nothing;

create or replace function nour.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists products_touch on nour.products;
create trigger products_touch before update on nour.products
  for each row execute function nour.touch_updated_at();

drop trigger if exists settings_touch on nour.settings;
create trigger settings_touch before update on nour.settings
  for each row execute function nour.touch_updated_at();

-- ---------- إشعار ويب عند طلب جديد ----------
create extension if not exists pg_net;

create or replace function nour.notify_new_order() returns trigger
language plpgsql security definer set search_path = nour, pg_temp as $$
begin
  perform net.http_post(
    url := 'https://qdckpxjpfcfmneafyads.supabase.co/functions/v1/nour-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('type', 'INSERT', 'record', to_jsonb(new)),
    timeout_milliseconds := 5000
  );
  return new;
end $$;

drop trigger if exists orders_notify_push on nour.orders;
create trigger orders_notify_push after insert on nour.orders
  for each row execute function nour.notify_new_order();
