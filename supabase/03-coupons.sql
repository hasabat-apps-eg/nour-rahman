-- ============================================================
-- أكواد الخصم: صاحب المحل بيعملها ويقفلها من اللوحة
-- ============================================================

create table if not exists nour.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  kind text not null check (kind in ('percent', 'fixed')),
  value numeric(10, 2) not null check (value > 0),
  min_order numeric(10, 2) not null default 0 check (min_order >= 0),
  expires_on date,
  is_active boolean not null default true,
  used_count integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists coupons_code_uidx on nour.coupons (upper(btrim(code)));

alter table nour.coupons enable row level security;

drop policy if exists coupons_admin_all on nour.coupons;
create policy coupons_admin_all on nour.coupons for all to authenticated
  using (nour.is_admin()) with check (nour.is_admin());

revoke all on nour.coupons from anon;
grant select, insert, update, delete on nour.coupons to authenticated;

-- أعمدة الخصم على الطلبات (الطلبات القديمة بتفضل زي ما هي)
alter table nour.orders add column if not exists coupon_code text not null default '';
alter table nour.orders add column if not exists discount numeric(10, 2) not null default 0;

-- ---------- فحص الكود من صفحة الطلب ----------
create or replace function nour.check_coupon(p_code text, p_subtotal numeric)
returns jsonb
language plpgsql security definer set search_path = nour, pg_temp as $$
declare
  c nour.coupons;
  v_disc numeric;
begin
  if coalesce(btrim(p_code), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'empty');
  end if;

  select * into c from nour.coupons where upper(btrim(code)) = upper(btrim(p_code));
  if c.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if not c.is_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;
  if c.expires_on is not null and c.expires_on < current_date then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if coalesce(p_subtotal, 0) < c.min_order then
    return jsonb_build_object('ok', false, 'reason', 'min_order', 'min_order', c.min_order);
  end if;

  v_disc := case
    when c.kind = 'percent' then round(coalesce(p_subtotal, 0) * c.value / 100.0, 2)
    else least(c.value, coalesce(p_subtotal, 0))
  end;

  return jsonb_build_object(
    'ok', true,
    'code', upper(btrim(c.code)),
    'kind', c.kind,
    'value', c.value,
    'discount', v_disc,
    'min_order', c.min_order
  );
end $$;

revoke all on function nour.check_coupon(text, numeric) from public;
grant execute on function nour.check_coupon(text, numeric) to anon, authenticated;

-- ---------- إنشاء الطلب مع كود الخصم ----------
create or replace function nour.place_order(
  p_name text,
  p_phone text,
  p_address text,
  p_note text,
  p_payment text,
  p_items jsonb,
  p_coupon text
) returns jsonb
language plpgsql security definer set search_path = nour, pg_temp as $$
declare
  v_sub numeric := 0;
  v_total numeric := 0;
  v_disc numeric := 0;
  v_coupon text := '';
  v_c record;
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
  if p_payment not in ('cod', 'transfer') then raise exception 'bad_payment'; end if;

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

    v_sub := v_sub + v_w.price * v_qty;
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then raise exception 'no_items'; end if;

  -- كود الخصم: بيتحسب هنا في السيرفر، مش في المتصفح
  if coalesce(btrim(p_coupon), '') <> '' then
    select * into v_c from nour.coupons where upper(btrim(code)) = upper(btrim(p_coupon));
    if v_c.id is null then raise exception 'coupon_not_found'; end if;
    if not v_c.is_active then raise exception 'coupon_inactive'; end if;
    if v_c.expires_on is not null and v_c.expires_on < current_date then raise exception 'coupon_expired'; end if;
    if v_sub < v_c.min_order then raise exception 'coupon_min_order'; end if;
    v_disc := case
      when v_c.kind = 'percent' then round(v_sub * v_c.value / 100.0, 2)
      else least(v_c.value, v_sub)
    end;
    v_coupon := upper(btrim(v_c.code));
    update nour.coupons set used_count = used_count + 1 where id = v_c.id;
  end if;

  v_total := greatest(0, v_sub - v_disc);

  update nour.orders
     set total = v_total, discount = v_disc, coupon_code = v_coupon
   where id = v_order_id;

  return jsonb_build_object(
    'code', v_code,
    'subtotal', v_sub,
    'discount', v_disc,
    'coupon', v_coupon,
    'total', v_total
  );
end $$;

revoke all on function nour.place_order(text, text, text, text, text, jsonb, text) from public;
grant execute on function nour.place_order(text, text, text, text, text, jsonb, text) to anon, authenticated;

-- نسخة قديمة من غير كود، عشان أي صفحة قديمة لسه مفتوحة تفضل تشتغل
create or replace function nour.place_order(
  p_name text,
  p_phone text,
  p_address text,
  p_note text,
  p_payment text,
  p_items jsonb
) returns jsonb
language sql security definer set search_path = nour, pg_temp as $$
  select nour.place_order($1, $2, $3, $4, $5, $6, null::text);
$$;

revoke all on function nour.place_order(text, text, text, text, text, jsonb) from public;
grant execute on function nour.place_order(text, text, text, text, text, jsonb) to anon, authenticated;

-- صلاحيات service_role (زي باقي الجداول)
grant usage on schema nour to service_role;
grant all privileges on all tables in schema nour to service_role;
grant all privileges on all sequences in schema nour to service_role;
grant execute on all functions in schema nour to service_role;
