// MODO DEMONSTRAÇÃO: os dados ficam no localStorage deste navegador.
// Serve para testar a loja e o painel sem Supabase. Não use em produção.
import { SEED } from './seed.js';
import { priceOrder } from './pricing.js';
import { uid, digits, round2, blobToDataURL, resizeImage } from './util.js';

const KEY = 'mdc_demo_v1';
const TABLES = ['categories', 'products', 'product_options', 'addons', 'combos', 'delivery_areas', 'payment_methods', 'orders', 'order_items', 'customers'];
const clone = (o) => JSON.parse(JSON.stringify(o));
let memDB = null; // usado se o navegador bloquear o localStorage

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { if (memDB) return clone(memDB); }
  const db = clone(SEED);
  db.orders = []; db.order_items = []; db.customers = [];
  save(db);
  return db;
}
function save(db) {
  memDB = clone(db);
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) {
    if (e?.name === 'QuotaExceededError') throw new Error('Armazenamento do navegador cheio. Use imagens menores ou configure o Supabase.');
  }
}
const catalogOf = (db) => ({
  settings: db.settings, categories: db.categories, products: db.products, product_options: db.product_options,
  addons: db.addons, combos: db.combos, delivery_areas: db.delivery_areas, payment_methods: db.payment_methods,
});

export function create() {
  let session = null;
  try { session = JSON.parse(sessionStorage.getItem('mdc_demo_admin') || 'null'); } catch {}
  const ss = (v) => { try { v ? sessionStorage.setItem('mdc_demo_admin', JSON.stringify(v)) : sessionStorage.removeItem('mdc_demo_admin'); } catch {} };
  const listeners = new Set();
  window.addEventListener('storage', (e) => { if (e.key === KEY) listeners.forEach((f) => f()); });
  const emit = () => listeners.forEach((f) => f());
  const requireAdmin = () => { if (!session) throw new Error('Acesso negado: faça login no painel.'); };

  return {
    mode: 'demo',
    onChange: (f) => listeners.add(f),
    async getCatalog() { return clone(catalogOf(load())); },

    async topProducts() {
      const db = load();
      const valid = new Set(db.orders.filter((o) => o.status !== 'cancelado').map((o) => o.id));
      const count = {};
      db.order_items.filter((i) => valid.has(i.order_id)).forEach((i) => { count[i.product_id] = (count[i.product_id] || 0) + i.qty; });
      return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => id);
    },

    // "Servidor" de demonstração: recalcula tudo a partir do catálogo, ignora valores do navegador.
    async createOrder(payload) {
      const db = load();
      const r = priceOrder(payload, catalogOf(db));
      if (!r.ok) throw new Error(r.errors.join('\n'));
      let code;
      do { code = 'MD' + String(Math.floor(1000 + Math.random() * 9000)); } while (db.orders.some((o) => o.code === code));
      const phone = digits(payload.customer.phone);
      let cust = db.customers.find((c) => c.phone === phone);
      const now = new Date().toISOString();
      if (!cust) { cust = { id: uid(), phone, name: '', notes: '', created_at: now }; db.customers.push(cust); }
      cust.name = String(payload.customer.name).trim().slice(0, 80);
      const order = {
        id: uid(), code, created_at: now, customer_id: cust.id, customer_name: cust.name, customer_phone: phone,
        fulfillment: payload.fulfillment, address: payload.fulfillment === 'entrega' ? sanitizeAddr(payload.address) : null,
        area_name: r.area?.name || null, payment_method: r.payment.name, change_for: r.change_for,
        notes: String(payload.notes || '').slice(0, 500), subtotal: r.subtotal, delivery_fee: r.delivery_fee, total: r.total,
        status: 'recebido', status_history: [{ status: 'recebido', at: now }], internal_notes: '',
      };
      db.orders.push(order);
      r.items.forEach((i) => db.order_items.push({ id: uid(), order_id: order.id, product_id: i.product.id, product_name: i.product.name, qty: i.qty, unit_price: i.unit_price, total: i.total, details: i.details }));
      save(db); emit();
      return { code, total: r.total, order: { ...order, items: db.order_items.filter((i) => i.order_id === order.id) } };
    },

    async trackOrder(code, phone) {
      const db = load();
      const o = db.orders.find((x) => x.code.toUpperCase() === String(code).trim().toUpperCase());
      if (!o || !digits(phone) || !o.customer_phone.endsWith(digits(phone).slice(-8))) return null;
      return { code: o.code, status: o.status, status_history: o.status_history, fulfillment: o.fulfillment, created_at: o.created_at, total: o.total, items: db.order_items.filter((i) => i.order_id === o.id).map((i) => ({ product_name: i.product_name, qty: i.qty, details: i.details })) };
    },

    // ---- autenticação (demonstração: sem senha real) ----
    async getSession() { return session; },
    async signIn() { session = { email: 'demo@local', demo: true }; ss(session); return session; },
    async signOut() { session = null; ss(null); },
    async isAdmin() { return !!session; },

    // ---- administração ----
    async list(table) { requireAdmin(); if (!TABLES.includes(table)) throw new Error('Tabela inválida'); return clone(load()[table]); },
    async save(table, row) {
      requireAdmin();
      const db = load();
      const r = clone(row);
      if (!r.id) r.id = uid();
      const i = db[table].findIndex((x) => x.id === r.id);
      if (i >= 0) db[table][i] = { ...db[table][i], ...r }; else db[table].push(r);
      save(db); emit(); return r;
    },
    async update(table, id, patch) {
      requireAdmin();
      const db = load();
      const r = db[table].find((x) => x.id === id);
      if (!r) throw new Error('Registro não encontrado');
      Object.assign(r, clone(patch)); save(db); emit(); return r;
    },
    async remove(table, id) {
      requireAdmin();
      const db = load();
      db[table] = db[table].filter((x) => x.id !== id);
      if (table === 'products') { db.product_options = db.product_options.filter((o) => o.product_id !== id); db.combos = db.combos.filter((c) => c.product_id !== id); }
      save(db); emit();
    },
    async saveSettings(patch) { requireAdmin(); const db = load(); db.settings = { ...db.settings, ...clone(patch) }; save(db); emit(); return db.settings; },
    async listOrders() {
      requireAdmin();
      const db = load();
      return clone(db.orders).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((o) => ({ ...o, items: db.order_items.filter((i) => i.order_id === o.id) }));
    },
    async updateOrder(id, patch) {
      requireAdmin();
      const db = load();
      const o = db.orders.find((x) => x.id === id);
      if (!o) throw new Error('Pedido não encontrado');
      if (patch.status && patch.status !== o.status) o.status_history.push({ status: patch.status, at: new Date().toISOString() });
      Object.assign(o, { status: patch.status ?? o.status, internal_notes: patch.internal_notes ?? o.internal_notes });
      save(db); emit(); return o;
    },
    async uploadImage(file) { requireAdmin(); return blobToDataURL(await resizeImage(file, 700, 0.78)); },
    async resetDemo() { try { localStorage.removeItem(KEY); } catch {} memDB = null; load(); emit(); },
  };
}

function sanitizeAddr(a = {}) {
  const f = (v, n = 120) => String(v || '').trim().slice(0, n);
  return { street: f(a.street), number: f(a.number, 20), complement: f(a.complement), reference: f(a.reference) };
}
export { round2 };
