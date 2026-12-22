// Regras de preço, disponibilidade e funcionamento.
// A MESMA lógica existe no servidor (supabase/schema.sql → create_order).
// No navegador ela serve só para exibir valores; o servidor recalcula tudo.
import { fz, round2, DOW } from './util.js';

const toMin = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };

/** Situação da loja agora. Retorna { open, label, message } */
export function storeStatus(settings, now = new Date()) {
  const s = settings || {};
  const msg = s.status_message || '';
  if (s.store_mode === 'open') return { open: true, label: 'Aberto agora', message: msg };
  if (s.store_mode === 'paused') return { open: false, label: 'Pedidos pausados', message: msg || 'Estamos com alta demanda. Voltamos a receber pedidos em instantes.' };
  if (s.store_mode === 'closed') return { open: false, label: 'Fechado no momento', message: msg };
  // automático pelos horários
  const p = fz(now);
  const cur = p.h * 60 + p.min;
  const hours = Array.isArray(s.hours) ? s.hours : [];
  const today = hours.find((h) => h.dow === p.dow);
  const yest = hours.find((h) => h.dow === (p.dow + 6) % 7);
  const within = (h, minute, prev) => {
    if (!h || !h.enabled) return false;
    const o = toMin(h.open), c = toMin(h.close);
    if (o == null || c == null) return false;
    if (c > o) return !prev && minute >= o && minute < c;
    return prev ? minute < c : minute >= o; // atravessa a meia-noite
  };
  if (within(today, cur, false) || within(yest, cur, true)) return { open: true, label: 'Aberto agora', message: msg };
  // próximo horário
  for (let i = 0; i < 7; i++) {
    const d = (p.dow + i) % 7;
    const h = hours.find((x) => x.dow === d && x.enabled && x.open);
    if (h && (i > 0 || toMin(h.open) > cur)) {
      return { open: false, label: 'Fechado no momento', message: msg || `Abrimos ${i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DOW[d].toLowerCase()} às ${h.open}.` };
    }
  }
  return { open: false, label: 'Fechado no momento', message: msg };
}

export const productImage = (p, cat) => p?.image_url || cat?.image_url || 'assets/img/pastel.jpg';

/** Pode ser pedido? { ok, reason } */
export function orderable(p, cat, cat_) {
  const c = cat_ || {};
  if (!p || p.hidden || (cat && cat.hidden)) return { ok: false, reason: 'Indisponível' };
  if (!p.available) return { ok: false, reason: 'Indisponível no momento' };
  if (p.price == null) return { ok: false, reason: 'Preço a definir' };
  if (p.is_combo) {
    const combo = (c.combos || []).find((x) => x.product_id === p.id);
    for (const slot of combo?.slots || []) {
      if (slot.category_id && comboChoices(slot, c).length === 0) return { ok: false, reason: 'Aguardando opções' };
    }
  }
  return { ok: true, reason: '' };
}

/** Produtos que podem ser escolhidos em uma vaga de combo */
export function comboChoices(slot, c) {
  return (c.products || []).filter((x) => x.category_id === slot.category_id && x.available && !x.hidden && !x.is_combo);
}

/** Adicionais disponíveis para um produto (precisam ter preço definido; 0 = grátis) */
export function productAddons(p, c) {
  const ids = p.addon_ids || [];
  return (c.addons || []).filter((a) => ids.includes(a.id) && a.available && a.price != null).sort((a, b) => (a.sort || 0) - (b.sort || 0));
}
export const productOptions = (p, c) => (c.product_options || []).filter((o) => o.product_id === p.id).sort((a, b) => (a.sort || 0) - (b.sort || 0));

/**
 * Valida e precifica um item do carrinho contra o catálogo.
 * item = { product_id, qty, options: {groupId: [choiceId]}, addons: [addonId], combo: {slotId: [productId]}, notes }
 */
export function priceItem(item, c) {
  const errors = [];
  const p = (c.products || []).find((x) => x.id === item.product_id);
  const cat = p && (c.categories || []).find((x) => x.id === p.category_id);
  const ord = orderable(p, cat, c);
  if (!p) return { ok: false, errors: ['Produto não encontrado'] };
  if (!ord.ok) errors.push(`${p.name}: ${ord.reason}`);
  const qty = Math.floor(Number(item.qty));
  if (!(qty >= 1 && qty <= 50)) errors.push(`${p.name}: quantidade inválida`);
  let unit = Number(p.price || 0);
  const details = [];
  for (const g of productOptions(p, c)) {
    const sel = (item.options?.[g.id] || []).filter(Boolean);
    const max = g.max_select || 1;
    if (g.required && sel.length === 0) errors.push(`${p.name}: escolha ${g.name}`);
    if (sel.length > max) errors.push(`${p.name}: no máximo ${max} em ${g.name}`);
    const names = [];
    for (const cid of sel) {
      const ch = (g.choices || []).find((x) => x.id === cid);
      if (!ch || ch.available === false) { errors.push(`${p.name}: opção indisponível em ${g.name}`); continue; }
      unit += Number(ch.price || 0);
      names.push(ch.name + (Number(ch.price) > 0 ? ` (+${Number(ch.price).toFixed(2).replace('.', ',')})` : ''));
    }
    if (names.length) details.push(`${g.name}: ${names.join(', ')}`);
  }
  const allowed = productAddons(p, c);
  const addNames = [];
  for (const aid of item.addons || []) {
    const a = allowed.find((x) => x.id === aid);
    if (!a) { errors.push(`${p.name}: adicional indisponível`); continue; }
    unit += Number(a.price || 0);
    addNames.push(a.name);
  }
  if (addNames.length) details.push(`Adicionais: ${addNames.join(', ')}`);
  if (p.is_combo) {
    const combo = (c.combos || []).find((x) => x.product_id === p.id);
    for (const slot of combo?.slots || []) {
      if (!slot.category_id) { details.push(`${slot.qty}x ${slot.label}`); continue; }
      const picks = item.combo?.[slot.id] || [];
      if (picks.length !== Number(slot.qty)) { errors.push(`${p.name}: escolha ${slot.qty} em "${slot.label}"`); continue; }
      const valid = comboChoices(slot, c);
      const names = picks.map((pid) => valid.find((v) => v.id === pid)?.name);
      if (names.some((n) => !n)) errors.push(`${p.name}: escolha inválida em "${slot.label}"`);
      else details.push(`${slot.label}: ${names.join(', ')}`);
    }
  }
  const notes = String(item.notes || '').slice(0, 200).trim();
  if (notes) details.push(`Obs.: ${notes}`);
  unit = round2(unit);
  return { ok: errors.length === 0, errors, product: p, qty, unit_price: unit, total: round2(unit * (qty || 0)), details, notes };
}

/** Valida o pedido inteiro. Usado no modo demonstração como "servidor" e no carrinho para exibir totais. */
export function priceOrder(payload, c, now = new Date()) {
  const errors = [];
  const st = storeStatus(c.settings, now);
  if (!st.open) errors.push('A loja não está recebendo pedidos agora.');
  const items = (payload.items || []).map((i) => priceItem(i, c));
  if (!items.length) errors.push('Seu carrinho está vazio.');
  if (items.length > 50) errors.push('Pedido com itens demais.');
  items.forEach((i) => errors.push(...i.errors));
  const subtotal = round2(items.reduce((s, i) => s + (i.total || 0), 0));
  let fee = 0, area = null;
  if (payload.fulfillment === 'entrega') {
    if (c.settings?.delivery_enabled === false) errors.push('Entrega indisponível no momento.');
    area = (c.delivery_areas || []).find((a) => a.id === payload.area_id && a.active);
    if (!area) errors.push('Escolha um bairro atendido.');
    else {
      fee = Number(area.fee || 0);
      if (area.min_order && subtotal < Number(area.min_order)) errors.push(`Pedido mínimo para ${area.name}: R$ ${Number(area.min_order).toFixed(2).replace('.', ',')}`);
    }
    if (!String(payload.address?.street || '').trim()) errors.push('Informe o endereço de entrega.');
  } else if (payload.fulfillment === 'retirada') {
    if (c.settings?.pickup_enabled === false) errors.push('Retirada indisponível no momento.');
  } else errors.push('Escolha entrega ou retirada.');
  const total = round2(subtotal + fee);
  const pm = (c.payment_methods || []).find((m) => m.id === payload.payment_method_id && m.active);
  if (!pm) errors.push('Escolha a forma de pagamento.');
  const changeFor = payload.change_for == null || payload.change_for === '' ? null : Number(payload.change_for);
  if (pm?.allows_change && changeFor != null && changeFor < total) errors.push('O valor para troco é menor que o total.');
  const name = String(payload.customer?.name || '').trim();
  const phone = String(payload.customer?.phone || '').replace(/\D/g, '');
  if (name.length < 2) errors.push('Informe seu nome.');
  if (phone.length < 10 || phone.length > 13) errors.push('Informe um WhatsApp válido com DDD.');
  return { ok: errors.length === 0, errors: [...new Set(errors)], items, subtotal, delivery_fee: round2(fee), total, area, payment: pm, change_for: pm?.allows_change ? changeFor : null, status: st };
}
