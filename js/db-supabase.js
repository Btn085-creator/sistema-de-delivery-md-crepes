// MODO PRODUÇÃO: Supabase (banco, autenticação e armazenamento de fotos).
// O navegador só lê o catálogo público. Pedidos passam pela função create_order,
// que recalcula preços e totais no servidor. Escrita administrativa é bloqueada por RLS
// para quem não estiver na tabela admins.
import { resizeImage, uid } from './util.js';

const CATALOG = ['categories', 'products', 'product_options', 'addons', 'combos', 'delivery_areas', 'payment_methods'];

export async function create(CONFIG) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const listeners = new Set();
  let channel = null;

  return {
    mode: 'supabase',
    onChange(f) {
      listeners.add(f);
      if (!channel) {
        channel = sb.channel('catalogo');
        [...CATALOG, 'settings'].forEach((t) => channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => listeners.forEach((l) => l())));
        channel.subscribe();
      }
    },
    async getCatalog() {
      const [settings, ...rest] = await Promise.all([
        sb.from('settings').select('*').eq('id', 1).maybeSingle().then(ok),
        ...CATALOG.map((t) => sb.from(t).select('*').then(ok)),
      ]);
      const c = { settings: settings || {} };
      CATALOG.forEach((t, i) => (c[t] = rest[i]));
      return c;
    },
    async topProducts() { return ok(await sb.rpc('top_products')) || []; },
    async createOrder(payload) {
      const r = ok(await sb.rpc('create_order', { payload }));
      return r;
    },
    async trackOrder(code, phone) { return ok(await sb.rpc('track_order', { p_code: code, p_phone: phone })); },

    async getSession() { const { data } = await sb.auth.getSession(); return data.session; },
    async signIn(email, password) { return ok(await sb.auth.signInWithPassword({ email, password })).session; },
    async signOut() { await sb.auth.signOut(); },
    async isAdmin() { return !!ok(await sb.rpc('is_admin')); },

    async list(table) { return ok(await sb.from(table).select('*')); },
    async save(table, row) { return ok(await sb.from(table).upsert(row).select().single()); },
    async update(table, id, patch) { return ok(await sb.from(table).update(patch).eq('id', id).select().single()); },
    async remove(table, id) { ok(await sb.from(table).delete().eq('id', id)); },
    async saveSettings(patch) { return ok(await sb.from('settings').update(patch).eq('id', 1).select().single()); },
    async listOrders() {
      const rows = ok(await sb.from('orders').select('*, items:order_items(*)').order('created_at', { ascending: false }).limit(2000));
      return rows;
    },
    async updateOrder(id, patch) {
      const p = {};
      if (patch.status) p.status = patch.status;
      if (patch.internal_notes != null) p.internal_notes = patch.internal_notes;
      return ok(await sb.from('orders').update(p).eq('id', id).select().single());
    },
    async uploadImage(file) {
      const blob = await resizeImage(file, 1200, 0.85);
      const path = `${new Date().getFullYear()}/${uid()}.jpg`;
      ok(await sb.storage.from(CONFIG.STORAGE_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
      return sb.storage.from(CONFIG.STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
    },
  };
}
