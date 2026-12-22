-- =====================================================================
-- MD Crepes & Pastéis — estrutura do banco (Supabase / PostgreSQL)
-- IDEMPOTENTE: pode ser executado várias vezes sem apagar dados.
-- Ordem: 1) schema.sql  2) seed.sql  3) cadastrar o proprietário (README)
-- =====================================================================


-- ---------------------------------------------------------------- Tabelas
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  store_name text not null default 'MD Crepes & Pastéis',
  logo_url text, whatsapp text default '', instagram text default '',
  address text default '', city text default '',
  hours jsonb not null default '[]'::jsonb,
  store_mode text not null default 'closed' check (store_mode in ('open','closed','paused','auto')),
  status_message text default '',
  delivery_enabled boolean not null default true,
  pickup_enabled boolean not null default true,
  banner_title text default '', banner_subtitle text default '', banner_image_url text,
  about_text text default '',
  msg_order_header text default '', msg_order_footer text default '', msg_status_template text default '',
  colors jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id text primary key default gen_random_uuid()::text,
  name text not null check (length(name) between 1 and 60),
  description text default '', image_url text,
  sort int not null default 0, hidden boolean not null default false
);

create table if not exists public.addons (
  id text primary key default gen_random_uuid()::text,
  name text not null check (length(name) between 1 and 60),
  price numeric(10,2) check (price is null or price >= 0),
  available boolean not null default true, sort int not null default 0
);

create table if not exists public.products (
  id text primary key default gen_random_uuid()::text,
  category_id text not null references public.categories(id) on delete restrict,
  name text not null check (length(name) between 1 and 80),
  description text default '', ingredients text default '',
  price numeric(10,2) check (price is null or price >= 0),   -- null = "Preço a definir" (não vendável)
  image_url text,
  available boolean not null default true,
  featured boolean not null default false,
  hidden boolean not null default false,
  is_combo boolean not null default false,
  sort int not null default 0,
  addon_ids text[] not null default '{}'
);
create index if not exists products_category_idx on public.products(category_id);

-- Grupos de opções (sabor, recheio, creme, tamanho...). choices: [{id,name,price,available}]
create table if not exists public.product_options (
  id text primary key default gen_random_uuid()::text,
  product_id text not null references public.products(id) on delete cascade,
  name text not null,
  required boolean not null default true,
  max_select int not null default 1 check (max_select between 1 and 20),
  sort int not null default 0,
  choices jsonb not null default '[]'::jsonb
);
create index if not exists product_options_product_idx on public.product_options(product_id);

-- Composição de combos. slots: [{id,label,qty,category_id|null}]
create table if not exists public.combos (
  id text primary key default gen_random_uuid()::text,
  product_id text not null unique references public.products(id) on delete cascade,
  slots jsonb not null default '[]'::jsonb
);

create table if not exists public.delivery_areas (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  fee numeric(10,2) not null default 0 check (fee >= 0),
  min_order numeric(10,2) check (min_order is null or min_order >= 0),
  active boolean not null default true
);

create table if not exists public.payment_methods (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  allows_change boolean not null default false,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists public.customers (
  id text primary key default gen_random_uuid()::text,
  phone text not null unique,
  name text not null default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key default gen_random_uuid()::text,
  code text not null unique,
  created_at timestamptz not null default now(),
  customer_id text references public.customers(id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  fulfillment text not null check (fulfillment in ('entrega','retirada')),
  address jsonb, area_name text,
  payment_method text not null,
  change_for numeric(10,2),
  notes text default '',
  subtotal numeric(10,2) not null, delivery_fee numeric(10,2) not null default 0, total numeric(10,2) not null,
  status text not null default 'recebido' check (status in ('recebido','em_confirmacao','confirmado','em_preparo','saiu_entrega','pronto_retirada','entregue','cancelado')),
  status_history jsonb not null default '[]'::jsonb,
  internal_notes text default ''
);
create index if not exists orders_created_idx on public.orders(created_at desc);
create index if not exists orders_phone_idx on public.orders(customer_phone);

create table if not exists public.order_items (
  id text primary key default gen_random_uuid()::text,
  order_id text not null references public.orders(id) on delete cascade,
  product_id text,
  product_name text not null,
  qty int not null check (qty between 1 and 50),
  unit_price numeric(10,2) not null,
  total numeric(10,2) not null,
  details jsonb not null default '[]'::jsonb
);
create index if not exists order_items_order_idx on public.order_items(order_id);

-- ---------------------------------------------------------------- Funções auxiliares
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Loja aberta agora? (mesma regra de js/pricing.js → storeStatus)
create or replace function public.store_is_open() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  s public.settings;
  lt timestamp := now() at time zone 'America/Fortaleza';
  d int := extract(dow from lt)::int;
  yd int := (extract(dow from lt)::int + 6) % 7;
  mins int := extract(hour from lt)::int * 60 + extract(minute from lt)::int;
  h jsonb; o int; c int;
begin
  select * into s from public.settings where id = 1;
  if not found then return false; end if;
  if s.store_mode = 'open' then return true; end if;
  if s.store_mode <> 'auto' then return false; end if;
  for h in select * from jsonb_array_elements(coalesce(s.hours, '[]'::jsonb)) loop
    if not coalesce((h->>'enabled')::boolean, false) or coalesce(h->>'open', '') = '' or coalesce(h->>'close', '') = '' then continue; end if;
    o := split_part(h->>'open', ':', 1)::int * 60 + split_part(h->>'open', ':', 2)::int;
    c := split_part(h->>'close', ':', 1)::int * 60 + split_part(h->>'close', ':', 2)::int;
    if (h->>'dow')::int = d then
      if c > o and mins >= o and mins < c then return true; end if;
      if c <= o and mins >= o then return true; end if;
    elsif (h->>'dow')::int = yd and c <= o and mins < c then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- Histórico de status automático
create or replace function public.orders_status_history() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.status_history := jsonb_build_array(jsonb_build_object('status', new.status, 'at', now()));
  elsif new.status is distinct from old.status then
    new.status_history := coalesce(old.status_history, '[]'::jsonb) || jsonb_build_object('status', new.status, 'at', now());
  else
    new.status_history := old.status_history;
  end if;
  return new;
end $$;
drop trigger if exists trg_orders_status_history on public.orders;
create trigger trg_orders_status_history before insert or update on public.orders
  for each row execute function public.orders_status_history();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_settings_touch on public.settings;
create trigger trg_settings_touch before update on public.settings for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- Criação de pedido (validação no servidor)
-- O navegador envia apenas IDs e escolhas. Preços, adicionais, taxas e totais são
-- recalculados aqui a partir do banco. Valores enviados pelo navegador são ignorados.
create or replace function public.create_order(payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.settings; p public.products; cat public.categories; g public.product_options;
  a public.addons; cb public.combos; area public.delivery_areas; pm public.payment_methods;
  it jsonb; sel jsonb; ch jsonb; sl jsonb; picks jsonb; addr jsonb; items_out jsonb := '[]'::jsonb;
  cid text; pid text; nm text; v_name text; v_phone text; v_ful text; v_code text; v_order_id text; v_cust_id text; v_notes text;
  names text[]; details text[];
  unit numeric; qty int; n_sel int; tries int := 0;
  subtotal numeric := 0; fee numeric := 0; v_total numeric; v_change numeric;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'Pedido inválido.'; end if;
  select * into s from public.settings where id = 1;
  if not public.store_is_open() then raise exception 'A loja não está recebendo pedidos agora.'; end if;

  v_name := btrim(coalesce(payload #>> '{customer,name}', ''));
  v_phone := regexp_replace(coalesce(payload #>> '{customer,phone}', ''), '\D', '', 'g');
  if length(v_name) < 2 or length(v_name) > 80 then raise exception 'Informe seu nome.'; end if;
  if length(v_phone) not between 10 and 13 then raise exception 'Informe um WhatsApp válido com DDD.'; end if;
  if (select count(*) from public.orders where customer_phone = v_phone and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Muitos pedidos em sequência. Aguarde alguns minutos ou fale conosco pelo WhatsApp.';
  end if;
  if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') = 0 then raise exception 'Seu carrinho está vazio.'; end if;
  if jsonb_array_length(payload->'items') > 50 then raise exception 'Pedido com itens demais.'; end if;

  for it in select * from jsonb_array_elements(payload->'items') loop
    select * into p from public.products where id = it->>'product_id';
    if not found then raise exception 'Produto não encontrado.'; end if;
    select * into cat from public.categories where id = p.category_id;
    if p.hidden or coalesce(cat.hidden, false) or not p.available then raise exception '%: indisponível no momento.', p.name; end if;
    if p.price is null then raise exception '%: preço a definir.', p.name; end if;
    qty := (it->>'qty')::int;
    if qty is null or qty < 1 or qty > 50 then raise exception '%: quantidade inválida.', p.name; end if;
    unit := p.price; details := '{}';

    -- opções (sabor, creme, tamanho...)
    for g in select * from public.product_options where product_id = p.id order by sort loop
      sel := coalesce(it->'options'->g.id, '[]'::jsonb);
      if jsonb_typeof(sel) <> 'array' then raise exception 'Opções inválidas.'; end if;
      n_sel := jsonb_array_length(sel);
      if g.required and n_sel = 0 then raise exception '%: escolha %.', p.name, g.name; end if;
      if n_sel > g.max_select then raise exception '%: no máximo % em %.', p.name, g.max_select, g.name; end if;
      names := '{}';
      for cid in select jsonb_array_elements_text(sel) loop
        select c.value into ch from jsonb_array_elements(g.choices) as c(value) where c.value->>'id' = cid and coalesce((c.value->>'available')::boolean, true) limit 1;
        if not found then raise exception '%: opção indisponível em %.', p.name, g.name; end if;
        unit := unit + greatest(coalesce((ch->>'price')::numeric, 0), 0);
        names := names || (ch->>'name');
      end loop;
      if coalesce(array_length(names, 1), 0) > 0 then details := details || (g.name || ': ' || array_to_string(names, ', ')); end if;
    end loop;

    -- adicionais permitidos e com preço
    names := '{}';
    for cid in select jsonb_array_elements_text(coalesce(it->'addons', '[]'::jsonb)) loop
      select * into a from public.addons where id = cid and available and price is not null and id = any(p.addon_ids);
      if not found then raise exception '%: adicional indisponível.', p.name; end if;
      unit := unit + a.price; names := names || a.name;
    end loop;
    if coalesce(array_length(names, 1), 0) > 0 then details := details || ('Adicionais: ' || array_to_string(names, ', ')); end if;

    -- combos: cada vaga precisa da quantidade exata de escolhas válidas
    if p.is_combo then
      select * into cb from public.combos where product_id = p.id;
      if found then
        for sl in select * from jsonb_array_elements(cb.slots) loop
          if coalesce(sl->>'category_id', '') = '' then
            details := details || ((sl->>'qty') || 'x ' || (sl->>'label'));
            continue;
          end if;
          picks := coalesce(it->'combo'->(sl->>'id'), '[]'::jsonb);
          if jsonb_typeof(picks) <> 'array' or jsonb_array_length(picks) <> (sl->>'qty')::int then
            raise exception '%: escolha % em "%".', p.name, sl->>'qty', sl->>'label';
          end if;
          names := '{}';
          for pid in select jsonb_array_elements_text(picks) loop
            select name into nm from public.products where id = pid and category_id = sl->>'category_id' and available and not hidden and not is_combo;
            if not found then raise exception '%: escolha inválida em "%".', p.name, sl->>'label'; end if;
            names := names || nm;
          end loop;
          details := details || ((sl->>'label') || ': ' || array_to_string(names, ', '));
        end loop;
      end if;
    end if;

    v_notes := left(btrim(coalesce(it->>'notes', '')), 200);
    if v_notes <> '' then details := details || ('Obs.: ' || v_notes); end if;
    unit := round(unit, 2);
    items_out := items_out || jsonb_build_object('product_id', p.id, 'product_name', p.name, 'qty', qty, 'unit_price', unit, 'total', round(unit * qty, 2), 'details', to_jsonb(details));
    subtotal := subtotal + round(unit * qty, 2);
  end loop;

  v_ful := payload->>'fulfillment';
  if v_ful = 'entrega' then
    if not s.delivery_enabled then raise exception 'Entrega indisponível no momento.'; end if;
    select * into area from public.delivery_areas where id = payload->>'area_id' and active;
    if not found then raise exception 'Escolha um bairro atendido.'; end if;
    fee := area.fee;
    if area.min_order is not null and subtotal < area.min_order then raise exception 'Pedido mínimo para %: R$ %', area.name, replace(to_char(area.min_order, 'FM999990.00'), '.', ','); end if;
    addr := jsonb_build_object(
      'street', left(btrim(coalesce(payload #>> '{address,street}', '')), 120),
      'number', left(btrim(coalesce(payload #>> '{address,number}', '')), 20),
      'complement', left(btrim(coalesce(payload #>> '{address,complement}', '')), 120),
      'reference', left(btrim(coalesce(payload #>> '{address,reference}', '')), 120));
    if addr->>'street' = '' then raise exception 'Informe o endereço de entrega.'; end if;
  elsif v_ful = 'retirada' then
    if not s.pickup_enabled then raise exception 'Retirada indisponível no momento.'; end if;
    addr := null;
  else
    raise exception 'Escolha entrega ou retirada.';
  end if;
  v_total := round(subtotal + fee, 2);

  select * into pm from public.payment_methods where id = payload->>'payment_method_id' and active;
  if not found then raise exception 'Escolha a forma de pagamento.'; end if;
  v_change := nullif(payload->>'change_for', '')::numeric;
  if not pm.allows_change then v_change := null;
  elsif v_change is not null and v_change < v_total then raise exception 'O valor para troco é menor que o total.';
  end if;

  insert into public.customers (phone, name) values (v_phone, v_name)
    on conflict (phone) do update set name = excluded.name, updated_at = now()
    returning id into v_cust_id;

  loop
    tries := tries + 1;
    v_code := 'MD' || case when tries <= 30 then lpad((1000 + floor(random() * 9000))::int::text, 4, '0') else (100000 + floor(random() * 900000))::int::text end;
    exit when not exists (select 1 from public.orders where code = v_code);
    if tries > 200 then raise exception 'Não foi possível gerar o código do pedido. Tente novamente.'; end if;
  end loop;

  insert into public.orders (code, customer_id, customer_name, customer_phone, fulfillment, address, area_name, payment_method, change_for, notes, subtotal, delivery_fee, total, status)
  values (v_code, v_cust_id, v_name, v_phone, v_ful, addr, case when v_ful = 'entrega' then area.name end, pm.name, v_change,
          left(btrim(coalesce(payload->>'notes', '')), 500), round(subtotal, 2), round(fee, 2), v_total, 'recebido')
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, product_name, qty, unit_price, total, details)
  select v_order_id, x->>'product_id', x->>'product_name', (x->>'qty')::int, (x->>'unit_price')::numeric, (x->>'total')::numeric, x->'details'
  from jsonb_array_elements(items_out) x;

  return jsonb_build_object('code', v_code, 'subtotal', round(subtotal, 2), 'delivery_fee', round(fee, 2), 'total', v_total);
exception
  when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'Dados do pedido inválidos.';
end $$;

-- Acompanhamento: exige código + WhatsApp (últimos 8 dígitos). Não expõe endereço nem dados de terceiros.
create or replace function public.track_order(p_code text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; d text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(d) < 8 then return null; end if;
  select * into o from public.orders where upper(code) = upper(btrim(coalesce(p_code, '')));
  if not found or right(o.customer_phone, 8) <> right(d, 8) then return null; end if;
  return jsonb_build_object('code', o.code, 'status', o.status, 'status_history', o.status_history, 'fulfillment', o.fulfillment,
    'created_at', o.created_at, 'total', o.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_name', i.product_name, 'qty', i.qty, 'details', i.details)) from public.order_items i where i.order_id = o.id), '[]'::jsonb));
end $$;

-- "Mais pedidos": só IDs dos produtos, a partir de pedidos reais (30 dias). Não expõe quantidades.
create or replace function public.top_products() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(product_id), '[]'::jsonb) from (
    select i.product_id from public.order_items i join public.orders o on o.id = i.order_id
    where o.status <> 'cancelado' and o.created_at > now() - interval '30 days' and i.product_id is not null
    group by i.product_id order by sum(i.qty) desc limit 6) t;
$$;

revoke all on function public.create_order(jsonb) from public;
revoke all on function public.track_order(text, text) from public;
revoke all on function public.top_products() from public;
grant execute on function public.create_order(jsonb) to anon, authenticated;
grant execute on function public.track_order(text, text) to anon, authenticated;
grant execute on function public.top_products() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.store_is_open() to anon, authenticated;

-- ---------------------------------------------------------------- Permissões e RLS
grant usage on schema public to anon, authenticated;
grant select on public.settings, public.categories, public.products, public.product_options, public.addons,
  public.combos, public.delivery_areas, public.payment_methods to anon, authenticated;
grant select, insert, update, delete on public.settings, public.categories, public.products, public.product_options,
  public.addons, public.combos, public.delivery_areas, public.payment_methods, public.orders, public.order_items,
  public.customers to authenticated;
grant select on public.admins to authenticated;

do $$
declare t text;
begin
  foreach t in array array['admins','settings','categories','products','product_options','addons','combos','delivery_areas','payment_methods','orders','order_items','customers'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Catálogo: leitura pública (itens ocultos só para o proprietário); escrita só do proprietário
  foreach t in array array['settings','product_options','addons','combos','delivery_areas','payment_methods'] loop
    execute format('drop policy if exists %I on public.%I', t || '_public_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_public_read', t);
  end loop;
  drop policy if exists categories_public_read on public.categories;
  create policy categories_public_read on public.categories for select to anon, authenticated using (not hidden or public.is_admin());
  drop policy if exists products_public_read on public.products;
  create policy products_public_read on public.products for select to anon, authenticated using (not hidden or public.is_admin());

  -- Proprietário: acesso total ao catálogo, pedidos e clientes
  foreach t in array array['settings','categories','products','product_options','addons','combos','delivery_areas','payment_methods','orders','order_items','customers'] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;

  -- admins: cada um vê apenas o próprio registro; inclusão só pelo SQL Editor
  drop policy if exists admins_self_read on public.admins;
  create policy admins_self_read on public.admins for select to authenticated using (user_id = auth.uid());
end $$;
-- Pedidos, itens e clientes NÃO têm política para anon: o público só cria pedidos via create_order().

-- ---------------------------------------------------------------- Fotos (Storage)
insert into storage.buckets (id, name, public) values ('produtos', 'produtos', true) on conflict (id) do nothing;
drop policy if exists produtos_admin_insert on storage.objects;
create policy produtos_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'produtos' and public.is_admin());
drop policy if exists produtos_admin_update on storage.objects;
create policy produtos_admin_update on storage.objects for update to authenticated using (bucket_id = 'produtos' and public.is_admin());
drop policy if exists produtos_admin_delete on storage.objects;
create policy produtos_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'produtos' and public.is_admin());

-- ---------------------------------------------------------------- Tempo real (catálogo reflete na loja)
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['settings','categories','products','product_options','addons','combos','delivery_areas','payment_methods'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
