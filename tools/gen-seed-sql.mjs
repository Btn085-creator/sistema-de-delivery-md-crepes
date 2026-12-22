// Gera supabase/seed.sql a partir de js/seed.js (cardápio inicial, sem preços).
// Uso: node tools/gen-seed-sql.mjs
import { writeFileSync } from 'node:fs';
import { SEED } from '../js/seed.js';
const q = (v) => v == null ? 'null' : typeof v === 'boolean' || typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const j = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
const arr = (a) => `array[${a.map(q).join(',')}]::text[]`;
const L = ['-- Cardápio inicial MD Crepes & Pastéis (gerado por tools/gen-seed-sql.mjs).', '-- Idempotente: só insere o que ainda não existe; nunca sobrescreve alterações do proprietário.', 'begin;'];
const s = SEED.settings;
L.push(`insert into public.settings (id, store_name, logo_url, whatsapp, instagram, address, city, hours, store_mode, status_message, delivery_enabled, pickup_enabled, banner_title, banner_subtitle, banner_image_url, about_text, msg_order_header, msg_order_footer, msg_status_template, colors)
values (1, ${q(s.store_name)}, ${q(s.logo_url)}, ${q(s.whatsapp)}, ${q(s.instagram)}, ${q(s.address)}, ${q(s.city)}, ${j(s.hours)}, ${q(s.store_mode)}, ${q(s.status_message)}, ${s.delivery_enabled}, ${s.pickup_enabled}, ${q(s.banner_title)}, ${q(s.banner_subtitle)}, ${q(s.banner_image_url)}, ${q(s.about_text)}, ${q(s.msg_order_header)}, ${q(s.msg_order_footer)}, ${q(s.msg_status_template)}, ${j(s.colors)})
on conflict (id) do nothing;`);
for (const c of SEED.categories) L.push(`insert into public.categories (id, name, description, image_url, sort, hidden) values (${q(c.id)}, ${q(c.name)}, ${q(c.description)}, ${q(c.image_url)}, ${c.sort}, ${c.hidden}) on conflict (id) do nothing;`);
for (const a of SEED.addons) L.push(`insert into public.addons (id, name, price, available, sort) values (${q(a.id)}, ${q(a.name)}, null, ${a.available}, ${a.sort}) on conflict (id) do nothing;`);
for (const p of SEED.products) L.push(`insert into public.products (id, category_id, name, description, ingredients, price, image_url, available, featured, hidden, is_combo, sort, addon_ids) values (${q(p.id)}, ${q(p.category_id)}, ${q(p.name)}, ${q(p.description)}, ${q(p.ingredients)}, null, null, ${p.available}, ${p.featured}, ${p.hidden}, ${p.is_combo}, ${p.sort}, ${arr(p.addon_ids)}) on conflict (id) do nothing;`);
for (const o of SEED.product_options) L.push(`insert into public.product_options (id, product_id, name, required, max_select, sort, choices) values (${q(o.id)}, ${q(o.product_id)}, ${q(o.name)}, ${o.required}, ${o.max_select}, ${o.sort}, ${j(o.choices)}) on conflict (id) do nothing;`);
for (const c of SEED.combos) L.push(`insert into public.combos (id, product_id, slots) values (${q(c.id)}, ${q(c.product_id)}, ${j(c.slots)}) on conflict (id) do nothing;`);
L.push('commit;', '');
writeFileSync(new URL('../supabase/seed.sql', import.meta.url), L.join('\n'));
console.log('supabase/seed.sql gerado:', L.length, 'linhas');
