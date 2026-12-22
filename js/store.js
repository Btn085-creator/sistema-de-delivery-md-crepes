// Loja virtual pública
import { getDB } from './db.js';
import { brl, esc, digits, fmtPhone, waLink, waNumber, fmtDateTime, fmtTime, uid, timelineFor, statusLabel, DOW, parseMoney } from './util.js';
import { storeStatus, orderable, productImage, productOptions, productAddons, comboChoices, priceItem, priceOrder } from './pricing.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
let db, C = null;
const CART_KEY = 'mdc_cart_v1', MY_KEY = 'mdc_my_orders', CUST_KEY = 'mdc_customer';
let cart = JSON.parse(localStorage.getItem(CART_KEY) || '{"items":[],"notes":""}');
const saveCart = () => { localStorage.setItem(CART_KEY, JSON.stringify(cart)); updateCartBadges(); };

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
const catOf = (p) => C.categories.find((c) => c.id === p.category_id);
const visibleCats = () => C.categories.filter((c) => !c.hidden).sort((a, b) => (a.sort || 0) - (b.sort || 0));
const visibleProducts = (catId) => C.products.filter((p) => !p.hidden && p.category_id === catId).sort((a, b) => (a.sort || 0) - (b.sort || 0));

// ---------------- Renderização ----------------
function bindSettings() {
  const s = C.settings;
  const addrFull = [s.address, s.city].filter(Boolean).join(' · ');
  const map = { ...s, address_full: addrFull };
  $$('[data-bind]').forEach((el) => { const v = map[el.dataset.bind]; if (v != null) el.textContent = v; });
  if (s.logo_url) $$('[data-bind-logo]').forEach((el) => (el.src = s.logo_url));
  if (s.banner_image_url) $('#heroPhoto').src = s.banner_image_url;
  const col = s.colors || {};
  const rs = document.documentElement.style;
  if (/^#[0-9a-f]{6}$/i.test(col.gold || '')) rs.setProperty('--gold', col.gold);
  if (/^#[0-9a-f]{6}$/i.test(col.choco || '')) rs.setProperty('--choco', col.choco);
  if (/^#[0-9a-f]{6}$/i.test(col.caramel || '')) rs.setProperty('--caramel', col.caramel);
  document.title = `${s.store_name} — ${s.banner_title || ''}`;
  const wa = waNumber(s.whatsapp);
  $('#ctaWa').hidden = !wa;
  if (wa) $('#ctaWa').href = waLink(s.whatsapp, s.msg_order_header || 'Olá!');
  $('#footWa').innerHTML = wa ? `💬 <a href="${esc(waLink(s.whatsapp, 'Olá!'))}" target="_blank" rel="noopener">${esc(fmtPhone(s.whatsapp))}</a>` : '';
  $('#footIg').innerHTML = s.instagram ? `📷 <a href="https://instagram.com/${esc(s.instagram.replace('@', ''))}" target="_blank" rel="noopener">@${esc(s.instagram.replace('@', ''))}</a>` : '';
  const hrs = (s.hours || []).slice().sort((a, b) => ((a.dow + 6) % 7) - ((b.dow + 6) % 7));
  const anyHours = hrs.some((h) => h.enabled);
  $('#hoursList').innerHTML = anyHours ? hrs.map((h) => `<li><span>${DOW[h.dow]}</span><b>${h.enabled ? `${esc(h.open)} – ${esc(h.close)}` : 'Fechado'}</b></li>`).join('') : '<li>Horários em breve.</li>';
  const areas = C.delivery_areas.filter((a) => a.active).sort((a, b) => a.name.localeCompare(b.name));
  $('#areasFoot').innerHTML = areas.length ? `<ul class="hours-list">${areas.map((a) => `<li><span>${esc(a.name)}</span><b>${Number(a.fee) ? brl(a.fee) : 'Grátis'}</b></li>`).join('')}</ul>` : '<p>Bairros atendidos em breve.</p>';
  $('#year').textContent = new Date().getFullYear();
}

function renderStatus() {
  const st = storeStatus(C.settings);
  const bar = $('#statusBar');
  bar.className = 'status-bar ' + (st.open ? 'open' : 'closed');
  bar.innerHTML = `<div class="container"><span class="status-dot"></span><b>${esc(st.label)}</b>${st.open ? '<span class="msg">Recebendo pedidos</span>' : '<span class="msg">O cardápio está disponível, mas não estamos recebendo pedidos agora.</span>'}${st.message ? `<span class="msg">· ${esc(st.message)}</span>` : ''}</div>`;
}

function card(p) {
  const cat = catOf(p);
  const o = orderable(p, cat, C);
  const price = p.price == null ? '<span class="price na">Preço a definir</span>' : `<span class="price">${p.is_combo ? '' : ''}${brl(p.price)}</span>`;
  return `<button class="prod-card ${o.ok ? '' : 'off'}" data-product="${esc(p.id)}" aria-label="${esc(p.name)}">
    <div class="ph"><img src="${esc(productImage(p, cat))}" alt="" loading="lazy">${p.featured ? '<span class="tag">⭐ Destaque</span>' : ''}${!o.ok && p.price != null ? `<span class="tag" style="background:#fff">${esc(o.reason)}</span>` : ''}</div>
    <div class="body"><h4>${esc(p.name)}</h4><div class="ing">${esc(p.ingredients || p.description || '')}</div>
    <div class="foot">${price}<span class="add-dot" aria-hidden="true">+</span></div></div></button>`;
}

let activeCat = null, search = '';
function renderMenu() {
  const cats = visibleCats().filter((c) => c.id !== 'cat-combos' || true);
  $('#catGrid').innerHTML = cats.map((c) => `<button class="cat-card" data-goto="${esc(c.id)}"><img src="${esc(c.image_url || 'assets/img/pastel.jpg')}" alt="" loading="lazy"><span>${esc(c.name)}</span></button>`).join('');
  $('#menuTabs').innerHTML = `<button class="chip ${!activeCat ? 'active' : ''}" data-tab="">Todos</button>` + cats.map((c) => `<button class="chip ${activeCat === c.id ? 'active' : ''}" data-tab="${esc(c.id)}">${esc(c.name)}</button>`).join('');
  const q = search.trim().toLowerCase();
  const html = cats.filter((c) => !activeCat || c.id === activeCat).map((c) => {
    let ps = visibleProducts(c.id);
    if (q) ps = ps.filter((p) => (p.name + ' ' + (p.ingredients || '') + ' ' + (p.description || '')).toLowerCase().includes(q));
    if (q && !ps.length) return '';
    return `<div class="menu-cat" id="m-${esc(c.id)}"><h3>${esc(c.name)}</h3>${c.description ? `<p>${esc(c.description)}</p>` : ''}
      ${ps.length ? `<div class="prod-grid">${ps.map(card).join('')}</div>` : '<div class="empty-cat">Sabores desta categoria em breve.</div>'}</div>`;
  }).join('');
  $('#menuList').innerHTML = html || '<div class="empty-cat">Nenhum produto encontrado.</div>';
  const combos = C.products.filter((p) => p.is_combo && !p.hidden);
  $('#combos').hidden = !combos.length;
  $('#comboGrid').innerHTML = combos.map(card).join('');
  const feat = C.products.filter((p) => p.featured && !p.hidden);
  $('#destaques').hidden = !feat.length;
  $('#featGrid').innerHTML = feat.map(card).join('');
  const gal = [...new Set([C.settings.banner_image_url, ...C.products.filter((p) => p.image_url && !p.hidden).map((p) => p.image_url), ...cats.map((c) => c.image_url)].filter(Boolean))].slice(0, 7);
  $('#gallery').innerHTML = gal.map((src) => `<img src="${esc(src)}" alt="Produto ${esc(C.settings.store_name)}" loading="lazy">`).join('');
}

async function renderTop() {
  try {
    const ids = await db.topProducts();
    const ps = ids.map((id) => C.products.find((p) => p.id === id && !p.hidden)).filter(Boolean);
    $('#maisPedidos').hidden = ps.length === 0; // só aparece com pedidos reais
    $('#topGrid').innerHTML = ps.map(card).join('');
  } catch { $('#maisPedidos').hidden = true; }
}

function renderFAQ() {
  const s = C.settings;
  const pms = C.payment_methods.filter((m) => m.active).map((m) => m.name);
  const areas = C.delivery_areas.filter((a) => a.active).map((a) => a.name);
  const faqs = [
    ['Como faço meu pedido?', 'Escolha os produtos no cardápio, personalize e finalize no carrinho. O pedido é registrado com um código e enviado para o nosso WhatsApp, onde confirmamos com você.'],
    ['O pagamento é feito pelo site?', `Não. Nenhum valor é cobrado no site. Você paga na entrega ou na retirada${pms.length ? `: ${pms.join(', ')}` : ''}.`],
    ['Vocês entregam no meu bairro?', areas.length ? `Atendemos: ${areas.join(', ')}. A taxa aparece no carrinho ao escolher o bairro.` : 'Os bairros atendidos e as taxas aparecem na finalização do pedido.'],
    ['Posso retirar no local?', s.pickup_enabled === false ? 'No momento trabalhamos apenas com entrega.' : `Sim. Escolha "Retirada" na finalização.${s.address ? ` Endereço: ${s.address}.` : ''}`],
    ['Como acompanho meu pedido?', 'Toque em "Meu pedido" e informe o código recebido e o seu WhatsApp. Cada atualização da nossa equipe aparece lá.'],
    ['Posso personalizar o meu pastel?', 'Sim. Em cada produto você escolhe as opções disponíveis, adicionais e escreve observações.'],
  ];
  $('#faqList').innerHTML = faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
}

function renderAll() { bindSettings(); renderStatus(); renderMenu(); renderFAQ(); updateCartBadges(); }

// ---------------- Modal de produto ----------------
function openModal(id) { const m = $('#' + id); m.classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeModal(id) { const m = $('#' + id); m.classList.remove('open'); if (!$$('.overlay.open').length) document.body.style.overflow = ''; }
$$('.overlay').forEach((o) => o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-close]')) closeModal(o.id); }));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.overlay.open').forEach((o) => closeModal(o.id)); });

let draft = null; // item em edição
function openProduct(pid, editKey = null) {
  const p = C.products.find((x) => x.id === pid);
  if (!p) return;
  const existing = editKey ? cart.items.find((i) => i.key === editKey) : null;
  draft = existing ? JSON.parse(JSON.stringify(existing)) : { key: null, product_id: p.id, qty: 1, options: {}, addons: [], combo: {}, notes: '' };
  // padrão: primeira opção disponível em grupos obrigatórios de escolha única
  if (!existing) productOptions(p, C).forEach((g) => { if (g.required && (g.max_select || 1) === 1) { const ch = (g.choices || []).find((c) => c.available !== false); if (ch) draft.options[g.id] = [ch.id]; } });
  const cat = catOf(p);
  const o = orderable(p, cat, C);
  const groups = productOptions(p, C);
  const adds = productAddons(p, C);
  const combo = p.is_combo ? C.combos.find((x) => x.product_id === p.id) : null;
  const sheet = $('#productModal .sheet');
  sheet.innerHTML = `
    <div class="sheet-head"><h3 id="pdTitle">${esc(p.name)}</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      <img class="pd-img" src="${esc(productImage(p, cat))}" alt="">
      ${p.description ? `<p style="margin:0">${esc(p.description)}</p>` : ''}
      ${p.ingredients ? `<p class="pd-ing"><b>Ingredientes:</b> ${esc(p.ingredients)}</p>` : ''}
      ${!o.ok ? `<div class="alert warn">${esc(o.reason)}${p.price == null ? ' — este produto ainda não está à venda.' : ''}</div>` : ''}
      ${groups.map((g) => {
        const max = g.max_select || 1, type = max === 1 ? 'radio' : 'checkbox';
        return `<div class="opt-group" data-group="${esc(g.id)}" data-max="${max}"><div class="gh"><span>${esc(g.name)}${max > 1 ? ` <small>(até ${max})</small>` : ''}</span><span class="req ${g.required ? '' : 'opt'}">${g.required ? 'Obrigatório' : 'Opcional'}</span></div>
        ${(g.choices || []).map((ch) => `<label class="opt ${ch.available === false ? 'disabled' : ''}"><input type="${type}" name="g-${esc(g.id)}" value="${esc(ch.id)}" ${ch.available === false ? 'disabled' : ''} ${(draft.options[g.id] || []).includes(ch.id) ? 'checked' : ''}><span class="nm">${esc(ch.name)}${ch.available === false ? ' (indisponível)' : ''}</span>${Number(ch.price) > 0 ? `<span class="pr">+ ${brl(ch.price)}</span>` : ''}</label>`).join('')}</div>`;
      }).join('')}
      ${combo ? combo.slots.map((sl) => {
        if (!sl.category_id) return `<div class="opt-group"><div class="gh"><span>${sl.qty}x ${esc(sl.label)}</span><span class="req opt">Incluso</span></div></div>`;
        const choices = comboChoices(sl, C);
        const picks = draft.combo[sl.id] || [];
        return `<div class="opt-group" data-slot="${esc(sl.id)}" data-slot-qty="${sl.qty}"><div class="gh"><span>${esc(sl.label)} <small>(escolha ${sl.qty})</small></span><span class="req">Obrigatório</span></div>
          ${choices.length ? choices.map((c) => { const n = picks.filter((x) => x === c.id).length; return `<div class="opt"><span class="nm">${esc(c.name)}</span><span class="qty"><button type="button" data-slot-dec="${esc(c.id)}" aria-label="Remover">−</button><span>${n}</span><button type="button" data-slot-inc="${esc(c.id)}" aria-label="Adicionar">+</button></span></div>`; }).join('') : '<div class="alert warn">Opções desta etapa ainda não cadastradas.</div>'}</div>`;
      }).join('') : ''}
      ${adds.length ? `<div class="opt-group" data-addons><div class="gh"><span>Adicionais</span><span class="req opt">Opcional</span></div>
        ${adds.map((a) => `<label class="opt"><input type="checkbox" value="${esc(a.id)}" ${draft.addons.includes(a.id) ? 'checked' : ''}><span class="nm">${esc(a.name)}</span><span class="pr">${Number(a.price) > 0 ? '+ ' + brl(a.price) : 'Grátis'}</span></label>`).join('')}</div>` : ''}
      <div class="field"><label for="pdNotes">Observações</label><textarea id="pdNotes" rows="2" maxlength="200" placeholder="Ex.: bem passado, sem cebola…">${esc(draft.notes)}</textarea></div>
      <div id="pdErr"></div>
    </div>
    <div class="sheet-foot"><div class="foot-row">
      <span class="qty"><button type="button" data-qty="-1" aria-label="Diminuir">−</button><span id="pdQty">${draft.qty}</span><button type="button" data-qty="1" aria-label="Aumentar">+</button></span>
      <button class="btn btn-choco" id="pdAdd" ${o.ok ? '' : 'disabled'}>${existing ? 'Salvar' : 'Adicionar'} · <span id="pdTotal"></span></button>
    </div></div>`;
  const refresh = () => {
    const r = priceItem(draft, C);
    $('#pdTotal').textContent = p.price == null ? 'Preço a definir' : brl(r.total);
    $('#pdQty').textContent = draft.qty;
    $$('[data-slot]', sheet).forEach((el) => {
      const picks = draft.combo[el.dataset.slot] || [];
      $$('[data-slot-inc]', el).forEach((b) => { b.previousElementSibling.textContent = picks.filter((x) => x === b.dataset.slotInc).length; });
    });
  };
  sheet.oninput = sheet.onchange = (e) => {
    const g = e.target.closest('[data-group]');
    if (g && e.target.type) {
      const max = Number(g.dataset.max);
      let sel = $$('input:checked', g).map((i) => i.value);
      if (sel.length > max) { e.target.checked = false; sel = sel.filter((v) => v !== e.target.value); toast(`Escolha no máximo ${max}`); }
      draft.options[g.dataset.group] = sel;
    }
    if (e.target.closest('[data-addons]')) draft.addons = $$('[data-addons] input:checked', sheet).map((i) => i.value);
    if (e.target.id === 'pdNotes') draft.notes = e.target.value;
    refresh();
  };
  sheet.onclick = (e) => {
    const q = e.target.closest('[data-qty]');
    if (q) { draft.qty = Math.max(1, Math.min(50, draft.qty + Number(q.dataset.qty))); refresh(); }
    const inc = e.target.closest('[data-slot-inc]'), dec = e.target.closest('[data-slot-dec]');
    if (inc || dec) {
      const el = (inc || dec).closest('[data-slot]'), sid = el.dataset.slot, max = Number(el.dataset.slotQty);
      const picks = draft.combo[sid] || (draft.combo[sid] = []);
      if (inc) { if (picks.length >= max) toast(`Você já escolheu ${max} em ${el.querySelector('.gh span').textContent.split('(')[0].trim()}`); else picks.push(inc.dataset.slotInc); }
      else { const i = picks.indexOf(dec.dataset.slotDec); if (i >= 0) picks.splice(i, 1); }
      refresh();
    }
    if (e.target.closest('#pdAdd')) {
      const r = priceItem(draft, C);
      if (!r.ok) { $('#pdErr').innerHTML = `<div class="alert err">${esc(r.errors.join('\n'))}</div>`; return; }
      if (draft.key) cart.items = cart.items.map((i) => (i.key === draft.key ? draft : i));
      else { draft.key = uid(); cart.items.push(draft); }
      saveCart(); closeModal('productModal');
      toast(existing ? 'Item atualizado' : `${p.name} adicionado ao carrinho`);
      if (existing) renderCart();
    }
  };
  refresh();
  openModal('productModal');
}

// ---------------- Carrinho ----------------
function cartPriced() {
  return cart.items.map((i) => ({ item: i, r: priceItem(i, C) }));
}
function updateCartBadges() {
  const n = cart.items.reduce((s, i) => s + i.qty, 0);
  $$('[data-cart-count]').forEach((b) => { b.textContent = n || ''; b.dataset.n = n; });
  if (C) {
    const sub = cartPriced().reduce((s, x) => s + (x.r.total || 0), 0);
    $('#fabTotal').textContent = brl(sub);
  }
  $('#cartFab').classList.toggle('show', n > 0);
}

let step = 'cart';
let checkout = JSON.parse(localStorage.getItem(CUST_KEY) || '{}');
function renderCart() {
  const sheet = $('#cartModal .sheet');
  const st = storeStatus(C.settings);
  if (step === 'checkout') return renderCheckout(sheet, st);
  const rows = cartPriced();
  const sub = rows.reduce((s, x) => s + (x.r.total || 0), 0);
  const bad = rows.filter((x) => !x.r.ok);
  sheet.innerHTML = `
    <div class="sheet-head"><h3>Seu carrinho</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      ${!st.open ? `<div class="alert warn">${esc(st.label)}. ${esc(st.message || 'Você pode montar o carrinho, mas não conseguimos receber o pedido agora.')}</div>` : ''}
      ${rows.length ? rows.map(({ item, r }) => {
        const p = r.product; const cat = p && catOf(p);
        return `<div class="cart-item"><img src="${esc(productImage(p, cat))}" alt=""><div><h5>${esc(p?.name || 'Produto removido')}</h5>
          <div class="det">${r.details?.map(esc).join('<br>') || ''}</div>
          ${!r.ok ? `<div class="alert err" style="margin:4px 0;padding:6px 10px;font-size:.8rem">${esc(r.errors.join('\n'))}</div>` : ''}
          <div class="actions"><span class="qty"><button data-cq="-1" data-key="${item.key}" aria-label="Diminuir">−</button><span>${item.qty}</span><button data-cq="1" data-key="${item.key}" aria-label="Aumentar">+</button></span>
          ${p ? `<button class="link-btn" data-edit="${item.key}">Editar</button>` : ''}<button class="link-btn danger" data-del="${item.key}">Excluir</button></div></div>
          <b>${brl(r.total)}</b></div>`;
      }).join('') + `
        <div class="field"><label for="cartNotes">Observações gerais</label><textarea id="cartNotes" rows="2" maxlength="500" placeholder="Algo que precisamos saber?">${esc(cart.notes || '')}</textarea></div>
        <div class="totals"><div><span>Subtotal</span><b>${brl(sub)}</b></div><div><span>Taxa de entrega</span><span>calculada na próxima etapa</span></div><div class="grand"><span>Total estimado</span><span>${brl(sub)}</span></div></div>`
      : `<div class="empty-cart"><div>🥟</div><p><b>Seu carrinho está vazio.</b></p><p>Escolha um pastel ou crepe delicioso!</p><button class="btn btn-gold" data-close data-goto-menu>Ver cardápio</button></div>`}
    </div>
    ${rows.length ? `<div class="sheet-foot"><button class="btn btn-choco btn-block" id="toCheckout" ${bad.length || !st.open ? 'disabled' : ''}>${st.open ? 'Continuar' : 'Loja fechada no momento'}</button></div>` : ''}`;
  sheet.oninput = (e) => { if (e.target.id === 'cartNotes') { cart.notes = e.target.value; saveCart(); } };
  sheet.onclick = (e) => {
    const cq = e.target.closest('[data-cq]');
    if (cq) { const it = cart.items.find((i) => i.key === cq.dataset.key); it.qty = Math.max(1, Math.min(50, it.qty + Number(cq.dataset.cq))); saveCart(); renderCart(); }
    const del = e.target.closest('[data-del]');
    if (del) { cart.items = cart.items.filter((i) => i.key !== del.dataset.del); saveCart(); renderCart(); }
    const ed = e.target.closest('[data-edit]');
    if (ed) { const it = cart.items.find((i) => i.key === ed.dataset.edit); openProduct(it.product_id, it.key); }
    if (e.target.closest('[data-goto-menu]')) location.hash = 'cardapio';
    if (e.target.closest('#toCheckout')) { step = 'checkout'; renderCart(); }
  };
}

function checkoutPayload() {
  return {
    customer: { name: checkout.name || '', phone: digits(checkout.phone) },
    fulfillment: checkout.fulfillment, area_id: checkout.area_id || null,
    address: { street: checkout.street || '', number: checkout.number || '', complement: checkout.complement || '', reference: checkout.reference || '' },
    payment_method_id: checkout.payment_method_id || null,
    change_for: parseMoney(checkout.change_for),
    notes: cart.notes || '',
    items: cart.items.map(({ product_id, qty, options, addons, combo, notes }) => ({ product_id, qty, options, addons, combo, notes })),
  };
}

function renderCheckout(sheet, st) {
  const s = C.settings;
  const areas = C.delivery_areas.filter((a) => a.active).sort((a, b) => a.name.localeCompare(b.name));
  const pms = C.payment_methods.filter((m) => m.active).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const canDeliver = s.delivery_enabled !== false && areas.length > 0;
  const canPickup = s.pickup_enabled !== false;
  if (!checkout.fulfillment || (checkout.fulfillment === 'entrega' && !canDeliver) || (checkout.fulfillment === 'retirada' && !canPickup)) checkout.fulfillment = canDeliver ? 'entrega' : canPickup ? 'retirada' : '';
  sheet.innerHTML = `
    <div class="sheet-head"><button class="link-btn" id="back">← Carrinho</button><h3>Finalizar pedido</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body" id="coForm">
      <div class="field"><label for="coName">Nome</label><input id="coName" name="name" autocomplete="name" maxlength="80" value="${esc(checkout.name || '')}" required></div>
      <div class="field"><label for="coPhone">WhatsApp (com DDD)</label><input id="coPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(85) 9 0000-0000" value="${esc(checkout.phone || '')}" required></div>
      <div class="field"><label>Forma de recebimento</label><div class="seg">
        <label class="${canDeliver ? '' : 'disabled'}"><input type="radio" name="fulfillment" value="entrega" ${checkout.fulfillment === 'entrega' ? 'checked' : ''} ${canDeliver ? '' : 'disabled'}>🛵 Entrega</label>
        <label class="${canPickup ? '' : 'disabled'}"><input type="radio" name="fulfillment" value="retirada" ${checkout.fulfillment === 'retirada' ? 'checked' : ''} ${canPickup ? '' : 'disabled'}>🛍️ Retirada</label></div>
        ${!canDeliver ? '<small style="color:var(--muted)">Entrega indisponível: nenhum bairro atendido cadastrado.</small>' : ''}</div>
      ${checkout.fulfillment === 'entrega' ? `
        <div class="field"><label for="coArea">Bairro</label><select id="coArea" name="area_id"><option value="">Selecione o bairro…</option>${areas.map((a) => `<option value="${esc(a.id)}" ${checkout.area_id === a.id ? 'selected' : ''}>${esc(a.name)} — ${Number(a.fee) ? brl(a.fee) : 'grátis'}</option>`).join('')}</select></div>
        <div class="row2"><div class="field" style="grid-column:span 1"><label for="coStreet">Rua</label><input id="coStreet" name="street" autocomplete="address-line1" maxlength="120" value="${esc(checkout.street || '')}"></div>
        <div class="field"><label for="coNumber">Número</label><input id="coNumber" name="number" maxlength="20" value="${esc(checkout.number || '')}"></div></div>
        <div class="field"><label for="coComp">Complemento</label><input id="coComp" name="complement" maxlength="120" value="${esc(checkout.complement || '')}"></div>
        <div class="field"><label for="coRef">Ponto de referência</label><input id="coRef" name="reference" maxlength="120" value="${esc(checkout.reference || '')}"></div>`
      : checkout.fulfillment === 'retirada' ? `<div class="alert ok">Retirada no local${s.address ? `: ${esc(s.address)}` : ''}.</div>` : ''}
      <div class="field"><label for="coPay">Forma de pagamento</label>
        ${pms.length ? `<select id="coPay" name="payment_method_id"><option value="">Selecione…</option>${pms.map((m) => `<option value="${esc(m.id)}" ${checkout.payment_method_id === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>` : '<div class="alert warn">Nenhuma forma de pagamento cadastrada pela loja.</div>'}</div>
      ${pms.find((m) => m.id === checkout.payment_method_id)?.allows_change ? `<div class="field"><label for="coChange">Troco para quanto? (opcional)</label><input id="coChange" name="change_for" inputmode="decimal" placeholder="Ex.: 100,00" value="${esc(checkout.change_for || '')}"></div>` : ''}
      <div class="field"><label for="coNotes">Observações do pedido</label><textarea id="coNotes" rows="2" maxlength="500">${esc(cart.notes || '')}</textarea></div>
      <div class="totals" id="coTotals"></div>
      <div id="coErr"></div>
      <p style="font-size:.8rem;color:var(--muted)">Nenhum valor é cobrado no site. O pagamento é feito na entrega ou retirada, após a confirmação pelo WhatsApp.</p>
    </div>
    <div class="sheet-foot"><button class="btn btn-gold btn-block" id="placeOrder" ${st.open ? '' : 'disabled'}>Finalizar pedido</button></div>`;
  const updTotals = () => {
    const r = priceOrder(checkoutPayload(), C);
    $('#coTotals').innerHTML = `<div><span>Subtotal</span><b>${brl(r.subtotal)}</b></div><div><span>Taxa de entrega</span><b>${checkout.fulfillment === 'entrega' ? (r.area ? brl(r.delivery_fee) : 'escolha o bairro') : brl(0)}</b></div><div class="grand"><span>Total estimado</span><span>${brl(r.total)}</span></div>`;
  };
  sheet.oninput = sheet.onchange = (e) => {
    const n = e.target.name;
    if (!n) { if (e.target.id === 'coNotes') { cart.notes = e.target.value; saveCart(); } return; }
    checkout[n] = e.target.value;
    localStorage.setItem(CUST_KEY, JSON.stringify({ name: checkout.name, phone: checkout.phone, street: checkout.street, number: checkout.number, complement: checkout.complement, reference: checkout.reference, area_id: checkout.area_id }));
    if (e.type === 'change' && ['fulfillment', 'payment_method_id'].includes(n)) renderCart(); else updTotals();
  };
  sheet.onclick = async (e) => {
    if (e.target.closest('#back')) { step = 'cart'; renderCart(); }
    const btn = e.target.closest('#placeOrder');
    if (!btn) return;
    const payload = checkoutPayload();
    const local = priceOrder(payload, C);
    if (!local.ok) { $('#coErr').innerHTML = `<div class="alert err">${esc(local.errors.join('\n'))}</div>`; $('#coErr').scrollIntoView({ block: 'center' }); return; }
    btn.disabled = true; btn.textContent = 'Enviando…';
    const waWin = waNumber(s.whatsapp) ? window.open('', '_blank') : null; // aberto no clique para não ser bloqueado
    try {
      const res = await db.createOrder(payload);
      const msg = buildWhatsMessage(res.code, payload, local, res.total);
      const link = waNumber(s.whatsapp) ? waLink(s.whatsapp, msg) : null;
      if (waWin && link) waWin.location.href = link;
      const my = JSON.parse(localStorage.getItem(MY_KEY) || '[]');
      my.unshift({ code: res.code, phone: payload.customer.phone, at: new Date().toISOString() });
      localStorage.setItem(MY_KEY, JSON.stringify(my.slice(0, 10)));
      cart = { items: [], notes: '' }; saveCart();
      step = 'cart';
      renderDone(sheet, res, link);
    } catch (err) {
      if (waWin) waWin.close();
      btn.disabled = false; btn.textContent = 'Finalizar pedido';
      $('#coErr').innerHTML = `<div class="alert err">Não foi possível registrar o pedido:\n${esc(err.message)}</div>`;
      $('#coErr').scrollIntoView({ block: 'center' });
      await refreshCatalog();
    }
  };
  updTotals();
}

function buildWhatsMessage(code, payload, r, serverTotal) {
  const s = C.settings;
  const L = [];
  L.push(s.msg_order_header || 'Olá! Quero fazer um pedido.');
  L.push('', `*Pedido ${code}*`);
  r.items.forEach((i) => { L.push(`• ${i.qty}x ${i.product.name} — ${brl(i.total)}`); i.details.forEach((d) => L.push(`   ${d}`)); });
  L.push('', `Subtotal: ${brl(r.subtotal)}`);
  if (payload.fulfillment === 'entrega') L.push(`Entrega (${r.area?.name}): ${brl(r.delivery_fee)}`);
  L.push(`*Total: ${brl(serverTotal ?? r.total)}*`, '');
  L.push(`Cliente: ${payload.customer.name}`, `WhatsApp: ${fmtPhone(payload.customer.phone)}`);
  if (payload.fulfillment === 'entrega') {
    const a = payload.address;
    L.push(`Entrega: ${a.street}, ${a.number}${a.complement ? ' — ' + a.complement : ''} — ${r.area?.name}`);
    if (a.reference) L.push(`Referência: ${a.reference}`);
  } else L.push('Retirada no local');
  L.push(`Pagamento: ${r.payment?.name}${r.change_for ? ` (troco para ${brl(r.change_for)})` : ''}`);
  if (payload.notes) L.push(`Obs.: ${payload.notes}`);
  L.push('', s.msg_order_footer || '');
  return L.join('\n').trim();
}

function renderDone(sheet, res, link) {
  sheet.innerHTML = `
    <div class="sheet-head"><h3>Pedido registrado</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body" style="text-align:center">
      <div class="success-ic">✓</div>
      <p style="margin:0;color:var(--muted);font-weight:700">Código do seu pedido</p>
      <div class="track-code" data-testid="order-code">${esc(res.code)}</div>
      <p>Total: <b>${brl(res.total)}</b></p>
      ${link ? '<p>Abrimos o WhatsApp da loja com a mensagem do pedido. <b>Envie a mensagem</b> para concluir a confirmação.</p>' : '<div class="alert warn">O WhatsApp da loja ainda não foi configurado. Guarde o código do pedido.</div>'}
      ${link ? `<a class="btn btn-wa btn-block" href="${esc(link)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>` : ''}
      <button class="btn btn-ghost btn-block" style="margin-top:10px" data-track-code="${esc(res.code)}">Acompanhar pedido</button>
    </div>`;
  sheet.onclick = (e) => { const t = e.target.closest('[data-track-code]'); if (t) { closeModal('cartModal'); openTrack(t.dataset.trackCode); } };
}

// ---------------- Acompanhamento ----------------
let trackTimer = null;
function openTrack(code = '') {
  const my = JSON.parse(localStorage.getItem(MY_KEY) || '[]');
  const known = my.find((m) => m.code === code);
  const sheet = $('#trackModal .sheet');
  sheet.innerHTML = `
    <div class="sheet-head"><h3>Acompanhe seu pedido</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      <form id="trackForm"><div class="row2">
        <div class="field"><label for="tCode">Código do pedido</label><input id="tCode" required placeholder="MD1234" value="${esc(code)}" autocapitalize="characters"></div>
        <div class="field"><label for="tPhone">Seu WhatsApp</label><input id="tPhone" type="tel" inputmode="tel" required value="${esc(known ? fmtPhone(known.phone) : (checkout.phone || ''))}"></div></div>
        <button class="btn btn-choco btn-block">Consultar</button></form>
      <div id="trackResult"></div>
      ${my.length ? `<h4 style="margin:22px 0 8px;color:var(--choco)">Meus pedidos neste aparelho</h4>${my.map((m) => `<button class="chip" style="margin:0 6px 6px 0" data-my="${esc(m.code)}" data-phone="${esc(m.phone)}">${esc(m.code)} · ${esc(fmtDateTime(m.at))}</button>`).join('')}` : ''}
    </div>`;
  const run = async () => {
    const c = $('#tCode').value.trim(), p = $('#tPhone').value;
    const box = $('#trackResult');
    try {
      const o = await db.trackOrder(c, p);
      if (!o) { box.innerHTML = '<div class="alert err">Pedido não encontrado. Confira o código e o WhatsApp informado no pedido.</div>'; return; }
      const steps = timelineFor(o.fulfillment);
      const hist = Object.fromEntries((o.status_history || []).map((h) => [h.status, h.at]));
      const curIdx = steps.findIndex((s) => s.key === o.status);
      box.innerHTML = `<div style="text-align:center;margin-top:18px"><div class="track-code">${esc(o.code)}</div><p style="margin:0;font-weight:800">${esc(statusLabel(o.status))}</p><small>Feito em ${esc(fmtDateTime(o.created_at))} · Total ${brl(o.total)}</small></div>
        ${o.status === 'cancelado' ? '<div class="alert err">Este pedido foi cancelado. Em caso de dúvida, fale com a loja pelo WhatsApp.</div>' : `<ol class="timeline">${steps.map((s, i) => `<li class="${i < curIdx || (i === curIdx && s.key === 'entregue') ? 'done' : i === curIdx ? 'current' : ''}"><span class="dot">${i < curIdx || s.key === 'entregue' && i === curIdx ? '✓' : s.icon}</span><div><b>${esc(s.label)}</b>${hist[s.key] ? `<small>${esc(fmtTime(hist[s.key]))}</small>` : ''}</div></li>`).join('')}</ol>`}
        <div class="det" style="font-size:.88rem;color:var(--muted)">${(o.items || []).map((i) => `${i.qty}x ${esc(i.product_name)}`).join(' · ')}</div>
        ${waNumber(C.settings.whatsapp) ? `<a class="btn btn-wa btn-block" style="margin-top:14px" target="_blank" rel="noopener" href="${esc(waLink(C.settings.whatsapp, `Olá! Quero saber sobre o pedido ${o.code}.`))}">Acompanhar pelo WhatsApp</a>` : ''}`;
    } catch (e) { box.innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
  };
  sheet.onsubmit = (e) => { e.preventDefault(); run(); clearInterval(trackTimer); trackTimer = setInterval(() => { if ($('#trackModal').classList.contains('open')) run(); else clearInterval(trackTimer); }, 20000); };
  sheet.onclick = (e) => { const m = e.target.closest('[data-my]'); if (m) { $('#tCode').value = m.dataset.my; $('#tPhone').value = fmtPhone(m.dataset.phone); sheet.requestSubmit ? $('#trackForm').requestSubmit() : run(); } };
  openModal('trackModal');
  if (code && $('#tPhone').value) $('#trackForm').requestSubmit();
}

// ---------------- Eventos gerais ----------------
document.addEventListener('click', (e) => {
  const pc = e.target.closest('[data-product]');
  if (pc) return openProduct(pc.dataset.product);
  const a = e.target.closest('[data-action]');
  if (a?.dataset.action === 'cart') { step = 'cart'; renderCart(); openModal('cartModal'); }
  if (a?.dataset.action === 'track') openTrack();
  if (a?.dataset.action === 'order-now') { if (cart.items.length) { step = 'cart'; renderCart(); openModal('cartModal'); } else location.hash = 'cardapio'; }
  const g = e.target.closest('[data-goto]');
  if (g) { activeCat = null; search = ''; $('#menuSearch').value = ''; renderMenu(); document.getElementById('m-' + g.dataset.goto)?.scrollIntoView({ behavior: 'smooth' }); }
  const t = e.target.closest('[data-tab]');
  if (t) { activeCat = t.dataset.tab || null; renderMenu(); $('#cardapio').scrollIntoView({ behavior: 'smooth' }); }
});
$('#menuSearch').addEventListener('input', (e) => { search = e.target.value; renderMenu(); });

// PWA
let deferred;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

async function refreshCatalog() {
  C = await db.getCatalog();
  renderAll();
  if ($('#cartModal').classList.contains('open') && step === 'cart') renderCart();
}

(async function init() {
  try {
    db = await getDB();
    $('#demoFlag').hidden = db.mode !== 'demo';
    await refreshCatalog();
    renderTop();
    db.onChange(() => { refreshCatalog(); renderTop(); });
    setInterval(renderStatus, 60000);
  } catch (e) {
    console.error(e);
    $('#menuList').innerHTML = `<div class="alert err">Não foi possível carregar o cardápio. Tente novamente em instantes.</div>`;
  }
})();
