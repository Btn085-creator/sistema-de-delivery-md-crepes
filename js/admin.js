// Painel administrativo exclusivo do proprietário
import { getDB } from './db.js';
import { barChart } from './charts.js';
import { storeStatus, productImage } from './pricing.js';
import { brl, esc, digits, fmtPhone, waLink, fmtDate, fmtTime, fmtDateTime, fz, fzDayStart, keyToBR, STATUSES, statusLabel, DOW, parseMoney, moneyInput, uid, shortId, debounce } from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = $('#root');
let db, C, orders = [], customers = [];
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); };
const fail = (e) => { console.error(e); toast('Erro: ' + (e.message || e)); };
const catName = (id) => C.categories.find((c) => c.id === id)?.name || '—';
const sortBy = (k) => (a, b) => (a[k] || 0) - (b[k] || 0);

const VIEWS = [
  ['dashboard', '📊', 'Dashboard'], ['pedidos', '🧾', 'Pedidos'], ['produtos', '🥟', 'Produtos e preços'],
  ['cardapio', '📋', 'Categorias e adicionais'], ['clientes', '👥', 'Clientes'], ['entrega', '🛵', 'Entrega e pagamento'],
  ['funcionamento', '🕒', 'Funcionamento'], ['config', '⚙️', 'Configurações'],
];

// ---------------- Login ----------------
async function showLogin(msg = '') {
  const demo = db.mode === 'demo';
  root.innerHTML = `<div class="login-wrap"><div class="login-card">
    <img src="assets/img/logo.webp" alt="MD Crepes"><h1>Painel do proprietário</h1>
    ${demo ? `<div class="alert warn" style="text-align:left">Modo demonstração: o Supabase não está configurado. Os dados ficam só neste navegador e não há senha real.</div>
      <button class="btn btn-gold btn-block" id="demoIn">Entrar na demonstração</button>`
    : `<form id="loginForm"><div class="field"><label for="em">E-mail</label><input id="em" type="email" autocomplete="username" required></div>
      <div class="field"><label for="pw">Senha</label><input id="pw" type="password" autocomplete="current-password" required></div>
      ${msg ? `<div class="alert err">${esc(msg)}</div>` : ''}<button class="btn btn-choco btn-block">Entrar</button></form>`}
    <p><a href="index.html" style="color:var(--caramel);font-weight:800">← Voltar para a loja</a></p></div></div>`;
  $('#demoIn')?.addEventListener('click', async () => { await db.signIn(); boot(); });
  $('#loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await db.signIn($('#em').value, $('#pw').value); boot(); } catch (err) { showLogin('E-mail ou senha inválidos.'); }
  });
}

// ---------------- Estrutura ----------------
async function loadAll() {
  [C, orders, customers] = await Promise.all([db.getCatalog(), db.listOrders(), db.list('customers')]);
}
function shell() {
  const view = (location.hash.slice(1) || 'dashboard').split('/')[0];
  const pend = orders.filter((o) => ['recebido', 'em_confirmacao'].includes(o.status)).length;
  const st = storeStatus(C.settings);
  root.innerHTML = `<div class="app">
    <aside class="side" id="side"><div class="logo"><img src="${esc(C.settings.logo_url || 'assets/img/logo.webp')}" alt=""><b>${esc(C.settings.store_name)}</b></div>
      ${VIEWS.map(([k, ic, n]) => `<a href="#${k}" class="${view === k ? 'active' : ''}">${ic} ${n}${k === 'pedidos' && pend ? `<span class="pill">${pend}</span>` : ''}</a>`).join('')}
      <div class="spacer"></div>
      <a href="index.html" target="_blank">🏪 Ver loja</a>
      <a href="#" id="logout">🚪 Sair</a></aside>
    <main class="main"><div class="topbar"><button class="icon-btn menu-toggle" id="menuT" aria-label="Menu">☰</button><h1>${esc(VIEWS.find((v) => v[0] === view)?.[2] || '')}</h1>
      <a href="#funcionamento" class="store-pill ${st.open ? 'open' : 'closed'}">● ${esc(st.label)}</a></div>
      ${db.mode === 'demo' ? '<div class="note">Modo demonstração — dados salvos apenas neste navegador.</div>' : ''}
      <div id="view"></div></main></div>`;
  $('#logout').onclick = async (e) => { e.preventDefault(); await db.signOut(); showLogin(); };
  $('#menuT').onclick = () => $('#side').classList.toggle('open');
  $('#side').onclick = (e) => { if (e.target.closest('a')) $('#side').classList.remove('open'); };
  const fn = { dashboard, pedidos, produtos, cardapio, clientes, entrega, funcionamento, config }[view] || dashboard;
  fn($('#view'));
}
async function refresh() { await loadAll(); shell(); }
window.addEventListener('hashchange', () => C && shell());

function modal(html, cls = '') {
  const m = $('#modal'); const s = $('.sheet', m);
  s.className = 'sheet wide ' + cls; s.innerHTML = html;
  m.classList.add('open'); document.body.style.overflow = 'hidden';
  return s;
}
// Caixas de confirmação e texto dentro da página (confirm/prompt nativos são bloqueados em alguns ambientes)
function ask(msg, { input = false, ok = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    const d = $('#dlg'), s = $('.sheet', d);
    s.innerHTML = `<div class="sheet-body"><p style="white-space:pre-line;font-weight:700;margin:4px 0 12px">${esc(msg)}</p>
      ${input ? '<div class="field"><input id="dlgIn" maxlength="60"></div>' : ''}</div>
      <div class="sheet-foot"><div class="foot-row"><button class="btn btn-ghost" data-a="0">Cancelar</button><button class="btn ${danger ? 'btn-choco' : 'btn-gold'}" data-a="1" ${danger ? 'style="background:var(--danger);color:#fff"' : ''}>${esc(ok)}</button></div></div>`;
    d.classList.add('open');
    const done = (v) => { d.classList.remove('open'); d.onclick = null; d.onkeydown = null; resolve(v); };
    d.onclick = (e) => { const b = e.target.closest('[data-a]'); if (e.target === d) done(input ? null : false); else if (b) done(b.dataset.a === '1' ? (input ? $('#dlgIn').value : true) : (input ? null : false)); };
    d.onkeydown = (e) => { if (e.key === 'Enter' && input) done($('#dlgIn').value); if (e.key === 'Escape') { e.stopPropagation(); done(input ? null : false); } };
    (input ? $('#dlgIn') : $('[data-a="1"]', s)).focus();
  });
}
const askYes = (msg, ok = 'Excluir') => ask(msg, { ok, danger: true });

function closeModal() { $('#modal').classList.remove('open'); document.body.style.overflow = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// ---------------- Dashboard ----------------
function dashboard(el) {
  const now = new Date();
  const valid = orders.filter((o) => o.status !== 'cancelado');
  const since = (d) => valid.filter((o) => new Date(o.created_at) >= d);
  const sum = (arr) => arr.reduce((s, o) => s + Number(o.total || 0), 0);
  const today = since(fzDayStart(0, now)), d7 = since(fzDayStart(6, now)), month = since(fzDayStart(fz(now).day - 1, now));
  const cnt = (...st) => orders.filter((o) => st.includes(o.status)).length;
  const ticket = month.length ? sum(month) / month.length : 0;
  const noPrice = C.products.filter((p) => p.price == null && !p.hidden).length;
  el.innerHTML = `
    ${noPrice ? `<div class="note">⚠️ <b>${noPrice} produto(s) sem preço</b> aparecem como "Preço a definir" e não podem ser comprados. <a href="#produtos">Definir preços →</a></div>` : ''}
    <div class="kpis">
      <div class="kpi"><span>Vendas hoje</span><b>${brl(sum(today))}</b><small>${today.length} pedido(s)</small></div>
      <div class="kpi"><span>Últimos 7 dias</span><b>${brl(sum(d7))}</b><small>${d7.length} pedido(s)</small></div>
      <div class="kpi"><span>Mês atual</span><b>${brl(sum(month))}</b><small>${month.length} pedido(s)</small></div>
      <div class="kpi alt"><span>Ticket médio (mês)</span><b>${brl(ticket)}</b></div>
      <div class="kpi warn"><span>Aguardando confirmação</span><b>${cnt('recebido', 'em_confirmacao')}</b></div>
      <div class="kpi alt"><span>Em preparação</span><b>${cnt('confirmado', 'em_preparo')}</b></div>
      <div class="kpi alt"><span>Prontos p/ retirada</span><b>${cnt('pronto_retirada')}</b></div>
      <div class="kpi alt"><span>Em entrega</span><b>${cnt('saiu_entrega')}</b></div>
    </div>
    <div class="note">ℹ️ <b>Faturamento não é lucro.</b> Os valores são a soma dos pedidos não cancelados, incluindo taxas de entrega. Não descontam custos de ingredientes, embalagens, entregadores, taxas e despesas fixas.</div>
    <div class="grid2">
      <div class="panel"><h2>Faturamento — últimos 30 dias <small>pedidos não cancelados</small></h2><div id="chRev"></div></div>
      <div class="panel"><h2>Mais vendidos <small>30 dias, por quantidade</small></h2><div id="topList"></div></div>
    </div>
    <div class="panel"><h2>Horários de maior movimento <small>pedidos por hora, 30 dias</small></h2><div id="chHours"></div></div>
    <div class="panel"><h2>Histórico de vendas <small>por dia</small></h2><div class="tbl-wrap" id="hist"></div></div>`;
  const start30 = fzDayStart(29, now);
  const last30 = valid.filter((o) => new Date(o.created_at) >= start30);
  const days = [];
  for (let i = 29; i >= 0; i--) { const k = fz(fzDayStart(i, now)).key; days.push({ key: k, value: 0, n: 0 }); }
  last30.forEach((o) => { const d = days.find((x) => x.key === fz(o.created_at).key); if (d) { d.value += Number(o.total); d.n++; } });
  if (!orders.length) {
    ['#chRev', '#chHours'].forEach((s) => ($(s).innerHTML = '<div class="empty">Sem pedidos ainda. Os gráficos aparecem com os primeiros pedidos.</div>'));
  } else {
    barChart($('#chRev'), days.map((d) => ({ label: d.key.slice(8) + '/' + d.key.slice(5, 7), value: Math.round(d.value * 100) / 100, tip: `${keyToBR(d.key)} · ${d.n} pedido(s)` })), { fmt: brl, fmtAxis: (v) => 'R$ ' + Math.round(v), labelEvery: 5, caption: 'Faturamento por dia', labelHead: 'Dia', valueHead: 'Faturamento' });
    const hours = Array.from({ length: 24 }, (_, h) => ({ label: String(h).padStart(2, '0') + 'h', value: 0 }));
    last30.forEach((o) => hours[fz(o.created_at).h].value++);
    barChart($('#chHours'), hours.map((h) => ({ ...h, tip: `${h.label}` })), { fmt: (v) => `${v} pedido(s)`, fmtAxis: (v) => String(Math.round(v * 10) / 10), labelEvery: 2, height: 180, caption: 'Pedidos por hora', labelHead: 'Hora', valueHead: 'Pedidos' });
  }
  const ids = new Set(last30.map((o) => o.id));
  const agg = {};
  last30.forEach((o) => (o.items || []).forEach((i) => { const a = agg[i.product_name] || (agg[i.product_name] = { q: 0, v: 0 }); a.q += i.qty; a.v += Number(i.total); }));
  const top = Object.entries(agg).sort((a, b) => b[1].q - a[1].q).slice(0, 8);
  $('#topList').innerHTML = top.length ? `<table class="tbl"><thead><tr><th>Produto</th><th class="num">Qtd.</th><th class="num">Valor</th></tr></thead><tbody>${top.map(([n, a]) => `<tr><td>${esc(n)}</td><td class="num">${a.q}</td><td class="num">${brl(a.v)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sem vendas no período.</div>';
  const withSales = days.filter((d) => d.n).reverse();
  $('#hist').innerHTML = withSales.length ? `<table class="tbl"><thead><tr><th>Data</th><th class="num">Pedidos</th><th class="num">Faturamento</th><th class="num">Ticket médio</th></tr></thead><tbody>${withSales.map((d) => `<tr><td>${keyToBR(d.key)}</td><td class="num">${d.n}</td><td class="num">${brl(d.value)}</td><td class="num">${brl(d.value / d.n)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sem vendas nos últimos 30 dias.</div>';
  void ids;
}

// ---------------- Pedidos ----------------
let oq = '', ost = 'ativos', operiod = 'todos';
function filteredOrders() {
  const q = oq.trim().toLowerCase(), qd = digits(oq);
  return orders.filter((o) => {
    if (ost === 'ativos' && ['entregue', 'cancelado'].includes(o.status)) return false;
    if (ost !== 'ativos' && ost !== 'todos' && o.status !== ost) return false;
    if (operiod === 'hoje' && new Date(o.created_at) < fzDayStart(0)) return false;
    if (operiod === '7' && new Date(o.created_at) < fzDayStart(6)) return false;
    if (operiod === '30' && new Date(o.created_at) < fzDayStart(29)) return false;
    if (!q) return true;
    return o.code.toLowerCase().includes(q) || (o.customer_name || '').toLowerCase().includes(q) || (qd.length >= 3 && o.customer_phone.includes(qd));
  });
}
function pedidos(el) {
  el.innerHTML = `<div class="toolbar">
      <input type="search" id="oq" placeholder="Buscar por código, cliente ou telefone" value="${esc(oq)}">
      <select id="ost"><option value="ativos">Em andamento</option><option value="todos">Todos os status</option>${STATUSES.map((s) => `<option value="${s.key}">${s.label}</option>`).join('')}</select>
      <select id="oper"><option value="todos">Todo o período</option><option value="hoje">Hoje</option><option value="7">7 dias</option><option value="30">30 dias</option></select>
      <button class="btn btn-ghost btn-sm" id="csv">⬇️ Exportar CSV</button>
      <button class="btn btn-ghost btn-sm" id="reload">🔄 Atualizar</button></div>
    <div class="order-list" id="olist"></div>`;
  $('#ost').value = ost; $('#oper').value = operiod;
  const draw = () => {
    const list = filteredOrders();
    $('#olist').innerHTML = list.length ? list.map((o) => `<div class="order-row" data-order="${esc(o.id)}"><div class="code">${esc(o.code)}</div>
      <div class="who"><b>${esc(o.customer_name)}</b><small>${esc(fmtDateTime(o.created_at))} · ${o.fulfillment === 'entrega' ? '🛵 ' + esc(o.area_name || 'Entrega') : '🛍️ Retirada'} · ${(o.items || []).reduce((s, i) => s + i.qty, 0)} item(ns)</small></div>
      <span class="tag-s st-${esc(o.status)}">${esc(statusLabel(o.status))}</span><b>${brl(o.total)}</b></div>`).join('') : '<div class="empty">Nenhum pedido encontrado.</div>';
  };
  draw();
  $('#oq').oninput = debounce((e) => { oq = e.target.value; draw(); }, 200);
  $('#ost').onchange = (e) => { ost = e.target.value; draw(); };
  $('#oper').onchange = (e) => { operiod = e.target.value; draw(); };
  $('#reload').onclick = () => refresh().catch(fail);
  $('#csv').onclick = () => exportCSV(filteredOrders());
  $('#olist').onclick = (e) => { const r = e.target.closest('[data-order]'); if (r) openOrder(r.dataset.order); };
}

function exportCSV(list) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const num = (v) => Number(v || 0).toFixed(2).replace('.', ',');
  const head = ['Código', 'Data', 'Hora', 'Status', 'Cliente', 'WhatsApp', 'Recebimento', 'Bairro', 'Endereço', 'Pagamento', 'Troco para', 'Itens', 'Subtotal', 'Taxa de entrega', 'Total', 'Observações', 'Anotações internas'];
  const rows = list.map((o) => [o.code, fmtDate(o.created_at), fmtTime(o.created_at), statusLabel(o.status), o.customer_name, fmtPhone(o.customer_phone), o.fulfillment, o.area_name || '',
    o.address ? `${o.address.street}, ${o.address.number} ${o.address.complement || ''}`.trim() : '', o.payment_method, o.change_for ? num(o.change_for) : '',
    (o.items || []).map((i) => `${i.qty}x ${i.product_name}${(i.details || []).length ? ' (' + i.details.join('; ') + ')' : ''}`).join(' | '), num(o.subtotal), num(o.delivery_fee), num(o.total), o.notes, o.internal_notes]);
  const csv = '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `pedidos-${fz().key}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function orderDetailHTML(o) {
  const a = o.address;
  return `<div class="totals" style="margin-top:0">
    <div><span>Cliente</span><b>${esc(o.customer_name)}</b></div>
    <div><span>WhatsApp</span><b>${esc(fmtPhone(o.customer_phone))}</b></div>
    <div><span>Recebimento</span><b>${o.fulfillment === 'entrega' ? 'Entrega' : 'Retirada'}</b></div>
    ${o.fulfillment === 'entrega' && a ? `<div><span>Endereço</span><b style="text-align:right">${esc(a.street)}, ${esc(a.number)}${a.complement ? ' — ' + esc(a.complement) : ''}<br>${esc(o.area_name || '')}${a.reference ? '<br><small>Ref.: ' + esc(a.reference) + '</small>' : ''}</b></div>` : ''}
    <div><span>Pagamento</span><b>${esc(o.payment_method)}${o.change_for ? ` · troco p/ ${brl(o.change_for)}` : ''}</b></div>
    ${o.notes ? `<div><span>Observações</span><b style="text-align:right">${esc(o.notes)}</b></div>` : ''}</div>
    <table class="tbl" style="margin-top:12px"><thead><tr><th>Item</th><th class="num">Qtd.</th><th class="num">Unit.</th><th class="num">Total</th></tr></thead><tbody>
    ${(o.items || []).map((i) => `<tr><td><b>${esc(i.product_name)}</b>${(i.details || []).length ? `<br><small style="color:var(--muted)">${i.details.map(esc).join('<br>')}</small>` : ''}</td><td class="num">${i.qty}</td><td class="num">${brl(i.unit_price)}</td><td class="num">${brl(i.total)}</td></tr>`).join('')}
    </tbody></table>
    <div class="totals"><div><span>Subtotal</span><b>${brl(o.subtotal)}</b></div><div><span>Taxa de entrega</span><b>${brl(o.delivery_fee)}</b></div><div class="grand"><span>Total</span><span>${brl(o.total)}</span></div></div>`;
}

function openOrder(id) {
  const o = orders.find((x) => x.id === id);
  if (!o) return;
  const flow = STATUSES.filter((s) => o.fulfillment === 'retirada' ? s.key !== 'saiu_entrega' : s.key !== 'pronto_retirada');
  const s = modal(`<div class="sheet-head"><h3>Pedido ${esc(o.code)}</h3><span class="tag-s st-${esc(o.status)}">${esc(statusLabel(o.status))}</span><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body">
      <p style="margin:0 0 10px;color:var(--muted);font-weight:700">Feito em ${esc(fmtDateTime(o.created_at))}</p>
      <div class="field"><label>Alterar status</label><div class="toolbar">${flow.map((st) => `<button class="btn btn-sm ${st.key === o.status ? 'btn-choco' : 'btn-ghost'}" data-status="${st.key}">${st.icon} ${st.label}</button>`).join('')}</div></div>
      ${orderDetailHTML(o)}
      <div class="field"><label for="inotes">Anotações internas (o cliente não vê)</label><textarea id="inotes" rows="2">${esc(o.internal_notes || '')}</textarea></div>
      <details><summary style="cursor:pointer;font-weight:800;color:var(--choco)">Histórico de status</summary><ul>${(o.status_history || []).map((h) => `<li>${esc(statusLabel(h.status))} — ${esc(fmtDateTime(h.at))}</li>`).join('')}</ul></details>
    </div>
    <div class="sheet-foot"><div class="toolbar" style="margin:0">
      <button class="btn btn-choco btn-sm" id="saveNotes">Salvar anotações</button>
      <a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="${esc(waLink(o.customer_phone, (C.settings.msg_status_template || 'Olá, {nome}! Seu pedido {codigo} está: {status}.').replace('{nome}', o.customer_name.split(' ')[0]).replace('{codigo}', o.code).replace('{status}', statusLabel(o.status))))}">💬 Contatar cliente</a>
      <button class="btn btn-ghost btn-sm" id="print">🖨️ Imprimir</button></div></div>`);
  s.onclick = async (e) => {
    const b = e.target.closest('[data-status]');
    if (b && b.dataset.status !== o.status) {
      if (b.dataset.status === 'cancelado' && !(await askYes(`Cancelar o pedido ${o.code}?`, 'Cancelar pedido'))) return;
      try { await db.updateOrder(o.id, { status: b.dataset.status }); toast(`Pedido ${o.code}: ${statusLabel(b.dataset.status)}`); await loadAll(); shell(); openOrder(o.id); } catch (err) { fail(err); }
    }
    if (e.target.closest('#saveNotes')) { try { await db.updateOrder(o.id, { internal_notes: $('#inotes').value }); toast('Anotações salvas'); await loadAll(); } catch (err) { fail(err); } }
    if (e.target.closest('#print')) printOrder(o);
  };
}

function printOrder(o) {
  const a = o.address;
  $('#printArea').innerHTML = `<div style="text-align:center"><b style="font-size:15px">${esc(C.settings.store_name)}</b><br>PEDIDO ${esc(o.code)}<br>${esc(fmtDateTime(o.created_at))}</div><hr>
    ${(o.items || []).map((i) => `<div>${i.qty}x ${esc(i.product_name)} <span style="float:right">${brl(i.total)}</span></div>${(i.details || []).map((d) => `<div style="padding-left:10px">- ${esc(d)}</div>`).join('')}`).join('')}<hr>
    <div>Subtotal <span style="float:right">${brl(o.subtotal)}</span></div><div>Entrega <span style="float:right">${brl(o.delivery_fee)}</span></div><div><b>TOTAL <span style="float:right">${brl(o.total)}</span></b></div><hr>
    <div>${esc(o.customer_name)} · ${esc(fmtPhone(o.customer_phone))}</div>
    <div>${o.fulfillment === 'entrega' && a ? `ENTREGA: ${esc(a.street)}, ${esc(a.number)} ${esc(a.complement || '')} — ${esc(o.area_name || '')}${a.reference ? '<br>Ref.: ' + esc(a.reference) : ''}` : 'RETIRADA NO LOCAL'}</div>
    <div>Pagamento: ${esc(o.payment_method)}${o.change_for ? ` (troco p/ ${brl(o.change_for)})` : ''}</div>${o.notes ? `<div>Obs.: ${esc(o.notes)}</div>` : ''}`;
  try { window.print(); } catch { toast('Impressão indisponível nesta visualização.'); }
}

// ---------------- Produtos ----------------
let pq = '', pcat = '';
function produtos(el) {
  const noPrice = C.products.filter((p) => p.price == null).length;
  el.innerHTML = `${noPrice ? `<div class="note">💡 ${noPrice} produto(s) sem preço (campo laranja). Digite o valor e saia do campo: salva na hora e aparece na loja.</div>` : ''}
    <div class="toolbar"><input type="search" id="pq" placeholder="Buscar produto" value="${esc(pq)}">
      <select id="pcat"><option value="">Todas as categorias</option>${C.categories.slice().sort(sortBy('sort')).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
      <button class="btn btn-gold btn-sm" id="newP">+ Novo produto</button></div>
    <div class="panel tbl-wrap" style="padding:8px"><table class="tbl"><thead><tr><th></th><th>Produto</th><th class="num">Preço (R$)</th><th>Disponível</th><th>Destaque</th><th>Visível</th><th></th></tr></thead><tbody id="ptb"></tbody></table></div>`;
  $('#pcat').value = pcat;
  const draw = () => {
    const q = pq.toLowerCase();
    const list = C.products.filter((p) => (!pcat || p.category_id === pcat) && (!q || p.name.toLowerCase().includes(q)))
      .sort((a, b) => (C.categories.find((c) => c.id === a.category_id)?.sort || 0) - (C.categories.find((c) => c.id === b.category_id)?.sort || 0) || (a.sort || 0) - (b.sort || 0));
    $('#ptb').innerHTML = list.map((p) => `<tr data-id="${esc(p.id)}">
      <td><img class="thumb" src="${esc(productImage(p, C.categories.find((c) => c.id === p.category_id)))}" alt=""></td>
      <td><b>${esc(p.name)}</b>${p.is_combo ? ' <span class="tag-s">Combo</span>' : ''}<br><small style="color:var(--muted)">${esc(catName(p.category_id))}</small></td>
      <td class="num"><input class="price-in ${p.price == null ? 'missing' : ''}" data-price inputmode="decimal" placeholder="definir" value="${esc(moneyInput(p.price))}" aria-label="Preço de ${esc(p.name)}"></td>
      <td><label class="switch"><input type="checkbox" data-flag="available" ${p.available ? 'checked' : ''}><span></span></label></td>
      <td><label class="switch"><input type="checkbox" data-flag="featured" ${p.featured ? 'checked' : ''}><span></span></label></td>
      <td><label class="switch"><input type="checkbox" data-flag="visible" ${!p.hidden ? 'checked' : ''}><span></span></label></td>
      <td style="white-space:nowrap"><button class="btn btn-ghost btn-xs" data-edit>Editar</button> <button class="btn btn-ghost btn-xs" data-dup>Duplicar</button> <button class="btn btn-ghost btn-xs" data-del style="color:var(--danger)">Excluir</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nenhum produto.</td></tr>';
  };
  draw();
  $('#pq').oninput = debounce((e) => { pq = e.target.value; draw(); }, 150);
  $('#pcat').onchange = (e) => { pcat = e.target.value; draw(); };
  $('#newP').onclick = () => editProduct(null);
  const tb = $('#ptb');
  const prodOf = (e) => C.products.find((p) => p.id === e.target.closest('tr')?.dataset.id);
  tb.addEventListener('change', async (e) => {
    const p = prodOf(e); if (!p) return;
    try {
      if (e.target.dataset.price != null) {
        const v = parseMoney(e.target.value);
        if (e.target.value.trim() && v == null) { toast('Preço inválido'); return; }
        if (v != null && v < 0) { toast('Preço não pode ser negativo'); return; }
        p.price = v; await db.save('products', p);
        e.target.value = moneyInput(v); e.target.classList.toggle('missing', v == null); e.target.classList.add('saved');
        setTimeout(() => e.target.classList.remove('saved'), 1200);
        toast(`${p.name}: ${v == null ? 'sem preço' : brl(v)}`);
      }
      const f = e.target.dataset.flag;
      if (f) {
        if (f === 'visible') p.hidden = !e.target.checked; else p[f] = e.target.checked;
        await db.save('products', p); toast('Salvo');
      }
    } catch (err) { fail(err); }
  });
  tb.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.price != null) e.target.blur(); });
  tb.addEventListener('click', async (e) => {
    const p = prodOf(e); if (!p) return;
    if (e.target.closest('[data-edit]')) editProduct(p.id);
    if (e.target.closest('[data-dup]')) {
      try {
        const np = { ...JSON.parse(JSON.stringify(p)), id: uid(), name: p.name + ' (cópia)', hidden: true, featured: false };
        await db.save('products', np);
        for (const g of C.product_options.filter((o) => o.product_id === p.id)) await db.save('product_options', { ...g, id: uid(), product_id: np.id });
        const cb = C.combos.find((c) => c.product_id === p.id);
        if (cb) await db.save('combos', { ...cb, id: uid(), product_id: np.id });
        toast('Produto duplicado (oculto até você revisar)'); await refresh();
      } catch (err) { fail(err); }
    }
    if (e.target.closest('[data-del]')) {
      if (!(await askYes(`Excluir "${p.name}"? Esta ação não pode ser desfeita.\nDica: para tirar da loja temporariamente, desligue "Visível".`))) return;
      try { await db.remove('products', p.id); toast('Produto excluído'); await refresh(); } catch (err) { fail(err); }
    }
  });
}

function editProduct(id) {
  const orig = C.products.find((p) => p.id === id);
  const p = orig ? JSON.parse(JSON.stringify(orig)) : { id: uid(), category_id: pcat || C.categories[0]?.id, name: '', description: '', ingredients: '', price: null, image_url: null, available: true, featured: false, hidden: false, is_combo: false, sort: C.products.length + 1, addon_ids: [] };
  let groups = JSON.parse(JSON.stringify(C.product_options.filter((o) => o.product_id === p.id).sort(sortBy('sort'))));
  let combo = JSON.parse(JSON.stringify(C.combos.find((c) => c.product_id === p.id) || { id: uid(), product_id: p.id, slots: [] }));
  const removedGroups = [];
  const cats = C.categories.slice().sort(sortBy('sort'));
  const s = modal(`<div class="sheet-head"><h3>${orig ? 'Editar produto' : 'Novo produto'}</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body"><form id="pf" class="form-grid">
      <div class="field full"><label>Foto</label><div class="img-pick"><img id="pimg" src="${esc(productImage(p, C.categories.find((c) => c.id === p.category_id)))}" alt=""><div><input type="file" id="pfile" accept="image/*"><br><button type="button" class="link-sm" id="rmImg">Usar foto da categoria</button></div></div></div>
      <div class="field full"><label for="pn">Nome</label><input id="pn" required maxlength="80" value="${esc(p.name)}"></div>
      <div class="field"><label for="pc">Categoria</label><select id="pc">${cats.map((c) => `<option value="${esc(c.id)}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="pp">Preço (R$)</label><input id="pp" inputmode="decimal" placeholder="Deixe vazio = Preço a definir" value="${esc(moneyInput(p.price))}"></div>
      <div class="field full"><label for="pi">Ingredientes</label><input id="pi" maxlength="300" value="${esc(p.ingredients)}"></div>
      <div class="field full"><label for="pd">Descrição</label><textarea id="pd" rows="2" maxlength="400">${esc(p.description)}</textarea></div>
      <div class="field"><label for="ps">Ordem de exibição</label><input id="ps" type="number" value="${esc(p.sort)}"></div>
      <div class="field"><label>&nbsp;</label>
        <label class="check"><input type="checkbox" id="pav" ${p.available ? 'checked' : ''}> Disponível</label>
        <label class="check"><input type="checkbox" id="pfe" ${p.featured ? 'checked' : ''}> Destaque da casa</label>
        <label class="check"><input type="checkbox" id="phi" ${p.hidden ? 'checked' : ''}> Ocultar temporariamente</label>
        <label class="check"><input type="checkbox" id="pco" ${p.is_combo ? 'checked' : ''}> É um combo</label></div>
      <div class="field full"><label>Adicionais permitidos <small style="font-weight:600;color:var(--muted)">(só aparecem na loja quando têm preço; 0 = grátis)</small></label>
        <div class="toolbar">${C.addons.slice().sort(sortBy('sort')).map((a) => `<label class="check" style="padding:2px 10px 2px 0"><input type="checkbox" data-addon="${esc(a.id)}" ${p.addon_ids?.includes(a.id) ? 'checked' : ''}> ${esc(a.name)} <small>(${a.price == null ? 'sem preço' : brl(a.price)})</small></label>`).join('') || '<small>Nenhum adicional cadastrado.</small>'}</div></div>
      <div class="field full"><label>Opções do produto <small style="font-weight:600;color:var(--muted)">(sabor, recheio, creme, tamanho… cada opção pode ter acréscimo)</small></label><div id="groups"></div>
        <button type="button" class="btn btn-ghost btn-sm" id="addGroup">+ Grupo de opções</button></div>
      <div class="field full" id="comboBox"><label>Composição do combo <small style="font-weight:600;color:var(--muted)">(vagas com categoria = o cliente escolhe o sabor; sem categoria = item fixo)</small></label><div id="slots"></div>
        <button type="button" class="btn btn-ghost btn-sm" id="addSlot">+ Item do combo</button></div>
    </form><div id="perr"></div></div>
    <div class="sheet-foot"><div class="foot-row"><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-choco" id="psave">Salvar produto</button></div></div>`);
  const drawGroups = () => {
    $('#groups', s).innerHTML = groups.map((g, gi) => `<div class="subcard" data-g="${gi}">
      <div class="row" style="grid-template-columns:1fr 110px auto auto"><input data-gf="name" placeholder="Nome do grupo (ex.: Creme)" value="${esc(g.name)}">
        <select data-gf="max_select" title="Quantas escolhas"><option value="1" ${g.max_select == 1 ? 'selected' : ''}>Escolha 1</option>${[2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${g.max_select == n ? 'selected' : ''}>Até ${n}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" data-gf="required" ${g.required ? 'checked' : ''}> Obrigatório</label>
        <button type="button" class="btn btn-ghost btn-xs" data-rmg style="color:var(--danger)">Remover grupo</button></div>
      ${(g.choices || []).map((ch, ci) => `<div class="row" data-c="${ci}"><input data-cf="name" placeholder="Opção" value="${esc(ch.name)}"><input data-cf="price" inputmode="decimal" placeholder="+ R$ 0,00" value="${esc(Number(ch.price) ? moneyInput(ch.price) : '')}">
        <label class="check"><input type="checkbox" data-cf="available" ${ch.available !== false ? 'checked' : ''}> Disponível</label><button type="button" class="btn btn-ghost btn-xs" data-rmc>✕</button></div>`).join('')}
      <button type="button" class="link-sm" data-addc>+ opção</button></div>`).join('');
  };
  const drawSlots = () => {
    $('#comboBox', s).hidden = !$('#pco', s).checked;
    $('#slots', s).innerHTML = combo.slots.map((sl, si) => `<div class="subcard"><div class="row slot" data-s="${si}"><input data-sf="label" placeholder="Descrição (ex.: Crepe doce)" value="${esc(sl.label)}"><input data-sf="qty" type="number" min="1" max="10" value="${esc(sl.qty)}" title="Quantidade">
      <select data-sf="category_id"><option value="">Item fixo (sem escolha)</option>${cats.filter((c) => c.id !== p.category_id).map((c) => `<option value="${esc(c.id)}" ${sl.category_id === c.id ? 'selected' : ''}>Cliente escolhe de: ${esc(c.name)}</option>`).join('')}</select>
      <button type="button" class="btn btn-ghost btn-xs" data-rms>✕</button></div></div>`).join('') || '<small>Nenhum item.</small>';
  };
  drawGroups(); drawSlots();
  s.oninput = s.onchange = (e) => {
    const t = e.target;
    const g = t.closest('[data-g]');
    if (g && t.dataset.gf) { const G = groups[g.dataset.g]; G[t.dataset.gf] = t.type === 'checkbox' ? t.checked : t.dataset.gf === 'max_select' ? Number(t.value) : t.value; }
    if (g && t.dataset.cf) { const ch = groups[g.dataset.g].choices[t.closest('[data-c]').dataset.c]; ch[t.dataset.cf] = t.type === 'checkbox' ? t.checked : t.dataset.cf === 'price' ? (parseMoney(t.value) || 0) : t.value; }
    const sl = t.closest('[data-s]');
    if (sl && t.dataset.sf) { const S = combo.slots[sl.dataset.s]; S[t.dataset.sf] = t.dataset.sf === 'qty' ? Math.max(1, Number(t.value) || 1) : t.dataset.sf === 'category_id' ? (t.value || null) : t.value; }
    if (t.id === 'pco') drawSlots();
  };
  s.onclick = async (e) => {
    const t = e.target;
    if (t.id === 'addGroup') { groups.push({ id: uid(), product_id: p.id, name: '', required: true, max_select: 1, sort: groups.length + 1, choices: [{ id: shortId(), name: '', price: 0, available: true }] }); drawGroups(); }
    const g = t.closest('[data-g]');
    if (g && t.closest('[data-addc]')) { groups[g.dataset.g].choices.push({ id: shortId(), name: '', price: 0, available: true }); drawGroups(); }
    if (g && t.closest('[data-rmc]')) { groups[g.dataset.g].choices.splice(t.closest('[data-c]').dataset.c, 1); drawGroups(); }
    if (g && t.closest('[data-rmg]')) { removedGroups.push(groups[g.dataset.g].id); groups.splice(g.dataset.g, 1); drawGroups(); }
    if (t.id === 'addSlot') { combo.slots.push({ id: shortId(), label: '', qty: 1, category_id: null }); drawSlots(); }
    if (t.closest('[data-rms]')) { combo.slots.splice(t.closest('[data-s]').dataset.s, 1); drawSlots(); }
    if (t.id === 'rmImg') { p.image_url = null; $('#pimg', s).src = productImage(p, C.categories.find((c) => c.id === $('#pc', s).value)); }
    if (t.id === 'psave') {
      const name = $('#pn', s).value.trim();
      const priceRaw = $('#pp', s).value.trim(), price = parseMoney(priceRaw);
      const errs = [];
      if (!name) errs.push('Informe o nome.');
      if (priceRaw && (price == null || price < 0)) errs.push('Preço inválido.');
      groups.forEach((G) => { if (!G.name.trim()) errs.push('Dê um nome a cada grupo de opções.'); if (!G.choices.length || G.choices.some((c) => !c.name.trim())) errs.push(`Preencha as opções do grupo "${G.name || 'sem nome'}".`); });
      if ($('#pco', s).checked && combo.slots.some((x) => !x.label.trim())) errs.push('Descreva cada item do combo.');
      if (errs.length) { $('#perr', s).innerHTML = `<div class="alert err">${esc([...new Set(errs)].join('\n'))}</div>`; return; }
      Object.assign(p, { name, price, category_id: $('#pc', s).value, ingredients: $('#pi', s).value.trim(), description: $('#pd', s).value.trim(), sort: Number($('#ps', s).value) || 0,
        available: $('#pav', s).checked, featured: $('#pfe', s).checked, hidden: $('#phi', s).checked, is_combo: $('#pco', s).checked,
        addon_ids: $$('[data-addon]', s).filter((i) => i.checked).map((i) => i.dataset.addon) });
      t.disabled = true;
      try {
        await db.save('products', p);
        for (const gid of removedGroups) await db.remove('product_options', gid);
        for (const [i, G] of groups.entries()) await db.save('product_options', { ...G, product_id: p.id, sort: i + 1, max_select: Number(G.max_select) || 1 });
        if (p.is_combo) await db.save('combos', { ...combo, product_id: p.id });
        else if (C.combos.find((c) => c.product_id === p.id)) await db.remove('combos', combo.id);
        closeModal(); toast('Produto salvo'); await refresh();
      } catch (err) { t.disabled = false; fail(err); }
    }
  };
  $('#pfile', s).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { toast('Enviando foto…'); p.image_url = await db.uploadImage(f); $('#pimg', s).src = p.image_url; toast('Foto pronta. Clique em Salvar.'); } catch (err) { fail(err); }
  };
}

// ---------------- Categorias e adicionais ----------------
function cardapio(el) {
  const cats = C.categories.slice().sort(sortBy('sort'));
  el.innerHTML = `<div class="panel"><h2>Categorias <button class="btn btn-gold btn-sm" id="newCat">+ Nova categoria</button></h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Nome</th><th class="num">Produtos</th><th class="num">Ordem</th><th>Visível</th><th></th></tr></thead><tbody id="ctb">
    ${cats.map((c) => `<tr data-id="${esc(c.id)}"><td><img class="thumb" src="${esc(c.image_url || 'assets/img/pastel.jpg')}" alt=""></td><td><b>${esc(c.name)}</b><br><small style="color:var(--muted)">${esc(c.description || '')}</small></td>
      <td class="num">${C.products.filter((p) => p.category_id === c.id).length}</td><td class="num">${esc(c.sort)}</td>
      <td><label class="switch"><input type="checkbox" data-cvis ${!c.hidden ? 'checked' : ''}><span></span></label></td>
      <td style="white-space:nowrap"><button class="btn btn-ghost btn-xs" data-cedit>Editar</button> <button class="btn btn-ghost btn-xs" data-cdel style="color:var(--danger)">Excluir</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="panel"><h2>Adicionais <small>valem para os produtos que os permitem (Produtos → Editar)</small><button class="btn btn-gold btn-sm" id="newAdd">+ Novo adicional</button></h2>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nome</th><th class="num">Preço (R$)</th><th>Disponível</th><th></th></tr></thead><tbody id="atb">
    ${C.addons.slice().sort(sortBy('sort')).map((a) => `<tr data-id="${esc(a.id)}"><td><input class="price-in" style="width:100%;text-align:left" data-aname value="${esc(a.name)}"></td>
      <td class="num"><input class="price-in ${a.price == null ? 'missing' : ''}" data-aprice inputmode="decimal" placeholder="definir" value="${esc(moneyInput(a.price))}"></td>
      <td><label class="switch"><input type="checkbox" data-aav ${a.available ? 'checked' : ''}><span></span></label></td>
      <td><button class="btn btn-ghost btn-xs" data-adel style="color:var(--danger)">Excluir</button></td></tr>`).join('')}</tbody></table></div>
    <small style="color:var(--muted)">Adicional sem preço não aparece na loja. Use 0,00 para grátis.</small></div>`;
  $('#newCat').onclick = () => editCategory(null);
  $('#ctb').onclick = async (e) => {
    const c = C.categories.find((x) => x.id === e.target.closest('tr')?.dataset.id); if (!c) return;
    if (e.target.closest('[data-cedit]')) editCategory(c.id);
    if (e.target.closest('[data-cdel]')) {
      if (C.products.some((p) => p.category_id === c.id)) return toast('Mova ou exclua os produtos desta categoria antes.');
      if (C.combos.some((cb) => cb.slots.some((s) => s.category_id === c.id))) return toast('Esta categoria é usada em um combo.');
      if (!(await askYes(`Excluir a categoria "${c.name}"?`))) return;
      try { await db.remove('categories', c.id); await refresh(); } catch (err) { fail(err); }
    }
  };
  $('#ctb').onchange = async (e) => { const c = C.categories.find((x) => x.id === e.target.closest('tr')?.dataset.id); if (c && e.target.matches('[data-cvis]')) { c.hidden = !e.target.checked; try { await db.save('categories', c); toast('Salvo'); } catch (err) { fail(err); } } };
  $('#newAdd').onclick = async () => { const name = await ask('Nome do novo adicional:', { input: true, ok: 'Adicionar' }); if (!name?.trim()) return; try { await db.save('addons', { id: uid(), name: name.trim(), price: null, available: true, sort: C.addons.length + 1 }); await refresh(); } catch (err) { fail(err); } };
  $('#atb').onchange = async (e) => {
    const a = C.addons.find((x) => x.id === e.target.closest('tr')?.dataset.id); if (!a) return;
    if (e.target.matches('[data-aprice]')) { const v = parseMoney(e.target.value); if (e.target.value.trim() && (v == null || v < 0)) return toast('Preço inválido'); a.price = v; e.target.classList.toggle('missing', v == null); e.target.value = moneyInput(v); }
    if (e.target.matches('[data-aname]')) { if (!e.target.value.trim()) return toast('Nome obrigatório'); a.name = e.target.value.trim(); }
    if (e.target.matches('[data-aav]')) a.available = e.target.checked;
    try { await db.save('addons', a); toast('Salvo'); } catch (err) { fail(err); }
  };
  $('#atb').onclick = async (e) => {
    const a = C.addons.find((x) => x.id === e.target.closest('tr')?.dataset.id);
    if (a && e.target.closest('[data-adel]') && (await askYes(`Excluir o adicional "${a.name}"?`))) {
      try {
        await db.remove('addons', a.id);
        for (const p of C.products.filter((x) => x.addon_ids?.includes(a.id))) await db.save('products', { ...p, addon_ids: p.addon_ids.filter((i) => i !== a.id) });
        await refresh();
      } catch (err) { fail(err); }
    }
  };
}

function editCategory(id) {
  const c = id ? { ...C.categories.find((x) => x.id === id) } : { id: uid(), name: '', description: '', image_url: null, sort: C.categories.length + 1, hidden: false };
  const s = modal(`<div class="sheet-head"><h3>${id ? 'Editar categoria' : 'Nova categoria'}</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
    <div class="sheet-body"><div class="field"><label>Foto</label><div class="img-pick"><img id="cimg" src="${esc(c.image_url || 'assets/img/pastel.jpg')}" alt=""><input type="file" id="cfile" accept="image/*"></div></div>
    <div class="field"><label for="cn">Nome</label><input id="cn" maxlength="60" value="${esc(c.name)}"></div>
    <div class="field"><label for="cd">Descrição</label><input id="cd" maxlength="200" value="${esc(c.description || '')}"></div>
    <div class="field"><label for="cs">Ordem</label><input id="cs" type="number" value="${esc(c.sort)}"></div></div>
    <div class="sheet-foot"><div class="foot-row"><button class="btn btn-ghost" data-close>Cancelar</button><button class="btn btn-choco" id="csave">Salvar</button></div></div>`);
  $('#cfile', s).onchange = async (e) => { try { c.image_url = await db.uploadImage(e.target.files[0]); $('#cimg', s).src = c.image_url; } catch (err) { fail(err); } };
  $('#csave', s).onclick = async () => {
    c.name = $('#cn', s).value.trim(); c.description = $('#cd', s).value.trim(); c.sort = Number($('#cs', s).value) || 0;
    if (!c.name) return toast('Informe o nome');
    try { await db.save('categories', c); closeModal(); await refresh(); } catch (err) { fail(err); }
  };
}

// ---------------- Clientes ----------------
let cq = '';
function clientes(el) {
  const map = {};
  orders.forEach((o) => {
    const k = o.customer_phone;
    const m = map[k] || (map[k] = { phone: k, name: o.customer_name, n: 0, total: 0, last: o.created_at, orders: [] });
    m.orders.push(o);
    if (o.status !== 'cancelado') { m.n++; m.total += Number(o.total); }
    if (o.created_at > m.last) { m.last = o.created_at; m.name = o.customer_name; }
  });
  const list = Object.values(map).sort((a, b) => b.last.localeCompare(a.last));
  el.innerHTML = `<div class="toolbar"><input type="search" id="cq" placeholder="Buscar por nome ou WhatsApp" value="${esc(cq)}"></div>
    <div class="panel tbl-wrap" style="padding:8px"><table class="tbl"><thead><tr><th>Cliente</th><th>WhatsApp</th><th class="num">Pedidos</th><th class="num">Total comprado</th><th>Último pedido</th><th>Observações</th></tr></thead><tbody id="cltb"></tbody></table></div>`;
  const draw = () => {
    const q = cq.toLowerCase(), qd = digits(cq);
    const rows = list.filter((c) => !q || c.name.toLowerCase().includes(q) || (qd && c.phone.includes(qd)));
    $('#cltb').innerHTML = rows.map((c) => { const cu = customers.find((x) => x.phone === c.phone); return `<tr data-phone="${esc(c.phone)}" style="cursor:pointer"><td><b>${esc(c.name)}</b></td><td><a href="${esc(waLink(c.phone, `Olá, ${c.name.split(' ')[0]}!`))}" target="_blank" rel="noopener">${esc(fmtPhone(c.phone))}</a></td>
      <td class="num">${c.n}</td><td class="num">${brl(c.total)}</td><td>${esc(fmtDate(c.last))}</td><td><small>${esc(cu?.notes || '')}</small></td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Nenhum cliente ainda.</td></tr>';
  };
  draw();
  $('#cq').oninput = debounce((e) => { cq = e.target.value; draw(); }, 150);
  $('#cltb').onclick = (e) => {
    if (e.target.closest('a')) return;
    const c = map[e.target.closest('tr')?.dataset.phone]; if (!c) return;
    const cu = customers.find((x) => x.phone === c.phone);
    const s = modal(`<div class="sheet-head"><h3>${esc(c.name)}</h3><button class="icon-btn" data-close aria-label="Fechar">✕</button></div>
      <div class="sheet-body"><p><b>WhatsApp:</b> ${esc(fmtPhone(c.phone))} · <b>Total comprado:</b> ${brl(c.total)} · <b>Pedidos:</b> ${c.n}</p>
      ${cu ? `<div class="field"><label for="cnote">Observações sobre o cliente</label><textarea id="cnote" rows="2">${esc(cu.notes || '')}</textarea><button class="btn btn-choco btn-sm" id="savecn" style="margin-top:8px">Salvar observações</button></div>` : ''}
      <table class="tbl"><thead><tr><th>Pedido</th><th>Data</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>${c.orders.map((o) => `<tr data-order="${esc(o.id)}" style="cursor:pointer"><td>${esc(o.code)}</td><td>${esc(fmtDateTime(o.created_at))}</td><td><span class="tag-s st-${esc(o.status)}">${esc(statusLabel(o.status))}</span></td><td class="num">${brl(o.total)}</td></tr>`).join('')}</tbody></table></div>`);
    s.onclick = async (ev) => {
      const r = ev.target.closest('[data-order]'); if (r) openOrder(r.dataset.order);
      if (ev.target.id === 'savecn') { try { await db.update('customers', cu.id, { notes: $('#cnote', s).value }); toast('Salvo'); customers = await db.list('customers'); } catch (err) { fail(err); } }
    };
  };
}

// ---------------- Entrega e pagamento ----------------
function entrega(el) {
  const s = C.settings;
  const areas = C.delivery_areas.slice().sort((a, b) => a.name.localeCompare(b.name));
  const pms = C.payment_methods.slice().sort(sortBy('sort'));
  el.innerHTML = `<div class="panel"><h2>Modalidades</h2>
      <label class="check"><span class="switch"><input type="checkbox" id="delOn" ${s.delivery_enabled !== false ? 'checked' : ''}><span></span></span> Aceitar pedidos para entrega</label>
      <label class="check"><span class="switch"><input type="checkbox" id="pickOn" ${s.pickup_enabled !== false ? 'checked' : ''}><span></span></span> Aceitar retirada no local</label></div>
    <div class="panel"><h2>Bairros atendidos e taxas <small>a entrega só aparece com ao menos 1 bairro ativo</small></h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bairro</th><th class="num">Taxa (R$)</th><th class="num">Pedido mínimo (R$)</th><th>Ativo</th><th></th></tr></thead><tbody id="artb">
      ${areas.map((a) => `<tr data-id="${esc(a.id)}"><td><input class="price-in" style="width:100%;text-align:left" data-f="name" value="${esc(a.name)}"></td><td class="num"><input class="price-in" data-f="fee" inputmode="decimal" value="${esc(moneyInput(a.fee))}"></td>
        <td class="num"><input class="price-in" data-f="min_order" inputmode="decimal" placeholder="—" value="${esc(moneyInput(a.min_order))}"></td><td><label class="switch"><input type="checkbox" data-f="active" ${a.active ? 'checked' : ''}><span></span></label></td>
        <td><button class="btn btn-ghost btn-xs" data-rm style="color:var(--danger)">Excluir</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhum bairro cadastrado.</td></tr>'}</tbody></table></div>
      <form id="newArea" class="toolbar" style="margin-top:12px"><input id="naN" placeholder="Nome do bairro" required><input id="naF" placeholder="Taxa (ex.: 5,00)" inputmode="decimal" required style="width:150px"><button class="btn btn-gold btn-sm">+ Adicionar bairro</button></form></div>
    <div class="panel"><h2>Formas de pagamento <small>na entrega ou retirada, sem cobrança no site</small></h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Forma</th><th>Pede troco?</th><th>Ativa</th><th class="num">Ordem</th><th></th></tr></thead><tbody id="pmtb">
      ${pms.map((m) => `<tr data-id="${esc(m.id)}"><td><input class="price-in" style="width:100%;text-align:left" data-f="name" value="${esc(m.name)}"></td><td><label class="switch"><input type="checkbox" data-f="allows_change" ${m.allows_change ? 'checked' : ''}><span></span></label></td>
        <td><label class="switch"><input type="checkbox" data-f="active" ${m.active ? 'checked' : ''}><span></span></label></td><td class="num"><input class="price-in" style="width:60px" type="number" data-f="sort" value="${esc(m.sort || 0)}"></td>
        <td><button class="btn btn-ghost btn-xs" data-rm style="color:var(--danger)">Excluir</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhuma forma cadastrada.</td></tr>'}</tbody></table></div>
      <form id="newPm" class="toolbar" style="margin-top:12px"><input id="npN" placeholder="Ex.: Pix, Dinheiro, Cartão (maquininha)" required><label class="check"><input type="checkbox" id="npC"> Pede troco (dinheiro)</label><button class="btn btn-gold btn-sm">+ Adicionar</button></form></div>`;
  const tog = (id, key) => ($('#' + id).onchange = async (e) => { try { await db.saveSettings({ [key]: e.target.checked }); C.settings[key] = e.target.checked; toast('Salvo'); } catch (err) { fail(err); } });
  tog('delOn', 'delivery_enabled'); tog('pickOn', 'pickup_enabled');
  const tableEdit = (tb, table, list) => {
    $(tb).onchange = async (e) => {
      const r = list.find((x) => x.id === e.target.closest('tr')?.dataset.id); const f = e.target.dataset.f; if (!r || !f) return;
      if (e.target.type === 'checkbox') r[f] = e.target.checked;
      else if (['fee', 'min_order'].includes(f)) { const v = parseMoney(e.target.value); if (e.target.value.trim() && (v == null || v < 0)) return toast('Valor inválido'); r[f] = f === 'fee' ? (v || 0) : v; e.target.value = moneyInput(r[f]); }
      else if (f === 'sort') r[f] = Number(e.target.value) || 0;
      else { if (!e.target.value.trim()) return toast('Nome obrigatório'); r[f] = e.target.value.trim(); }
      try { await db.save(table, r); toast('Salvo'); } catch (err) { fail(err); }
    };
    $(tb).onclick = async (e) => { const r = list.find((x) => x.id === e.target.closest('tr')?.dataset.id); if (r && e.target.closest('[data-rm]') && (await askYes(`Excluir "${r.name}"?`))) { try { await db.remove(table, r.id); await refresh(); } catch (err) { fail(err); } } };
  };
  tableEdit('#artb', 'delivery_areas', C.delivery_areas); tableEdit('#pmtb', 'payment_methods', C.payment_methods);
  $('#newArea').onsubmit = async (e) => { e.preventDefault(); const fee = parseMoney($('#naF').value); if (fee == null || fee < 0) return toast('Taxa inválida'); try { await db.save('delivery_areas', { id: uid(), name: $('#naN').value.trim(), fee, min_order: null, active: true }); await refresh(); } catch (err) { fail(err); } };
  $('#newPm').onsubmit = async (e) => { e.preventDefault(); try { await db.save('payment_methods', { id: uid(), name: $('#npN').value.trim(), allows_change: $('#npC').checked, active: true, sort: C.payment_methods.length + 1 }); await refresh(); } catch (err) { fail(err); } };
}

// ---------------- Funcionamento ----------------
function funcionamento(el) {
  const s = C.settings;
  const st = storeStatus(s);
  const hours = [1, 2, 3, 4, 5, 6, 0].map((d) => (s.hours || []).find((h) => h.dow === d) || { dow: d, enabled: false, open: '', close: '' });
  el.innerHTML = `<div class="panel"><h2>Situação agora: ${esc(st.label)}</h2>
      <div class="mode-btns">${[['open', '🟢', 'Abrir loja'], ['closed', '🔴', 'Fechar loja'], ['paused', '⏸️', 'Pausar pedidos'], ['auto', '🕒', 'Automático pelos horários']].map(([k, ic, n]) => `<button data-mode="${k}" class="${s.store_mode === k ? 'active' : ''}"><span>${ic}</span>${n}</button>`).join('')}</div>
      <p style="color:var(--muted);font-size:.88rem">Com a loja fechada ou pausada, o cardápio continua visível, mas a finalização de pedidos fica bloqueada (também no servidor).</p>
      <div class="field"><label for="smsg">Aviso para os clientes / previsão de atendimento</label><input id="smsg" maxlength="160" placeholder="Ex.: Voltamos às 18h · Previsão de entrega: 40 a 60 min" value="${esc(s.status_message || '')}"></div>
      <button class="btn btn-choco btn-sm" id="saveMsg">Salvar aviso</button></div>
    <div class="panel"><h2>Horários de funcionamento <small>usados no modo automático e exibidos no site · horário de Fortaleza</small></h2>
      <div class="hours-grid"><b>Dia</b><b>Abre?</b><b>Abertura</b><b>Fechamento</b>
      ${hours.map((h) => `<span>${DOW[h.dow]}</span><label class="switch"><input type="checkbox" data-hd="${h.dow}" data-k="enabled" ${h.enabled ? 'checked' : ''}><span></span></label>
        <input type="time" data-hd="${h.dow}" data-k="open" value="${esc(h.open)}"><input type="time" data-hd="${h.dow}" data-k="close" value="${esc(h.close)}">`).join('')}</div>
      <p style="color:var(--muted);font-size:.85rem">Se o fechamento for antes da abertura (ex.: 18:00 às 01:00), o horário atravessa a meia-noite.</p>
      <button class="btn btn-choco btn-sm" id="saveHours">Salvar horários</button></div>`;
  $$('[data-mode]').forEach((b) => (b.onclick = async () => {
    if (b.dataset.mode === 'auto' && !hours.some((h) => h.enabled && h.open && h.close)) return toast('Cadastre os horários antes de usar o modo automático.');
    try { await db.saveSettings({ store_mode: b.dataset.mode }); toast('Situação da loja atualizada'); await refresh(); } catch (err) { fail(err); }
  }));
  $('#saveMsg').onclick = async () => { try { await db.saveSettings({ status_message: $('#smsg').value.trim() }); toast('Aviso salvo'); await refresh(); } catch (err) { fail(err); } };
  $('#saveHours').onclick = async () => {
    const out = hours.map((h) => ({ dow: h.dow, enabled: $(`[data-hd="${h.dow}"][data-k=enabled]`).checked, open: $(`[data-hd="${h.dow}"][data-k=open]`).value, close: $(`[data-hd="${h.dow}"][data-k=close]`).value }));
    const bad = out.find((h) => h.enabled && (!h.open || !h.close));
    if (bad) return toast(`Informe abertura e fechamento de ${DOW[bad.dow]}`);
    try { await db.saveSettings({ hours: out }); toast('Horários salvos'); await refresh(); } catch (err) { fail(err); }
  };
}

// ---------------- Configurações ----------------
function config(el) {
  const s = C.settings;
  const f = (k, label, opts = {}) => `<div class="field ${opts.full ? 'full' : ''}"><label for="s_${k}">${label}</label>${opts.area ? `<textarea id="s_${k}" rows="${opts.rows || 2}" maxlength="${opts.max || 500}">${esc(s[k] || '')}</textarea>` : `<input id="s_${k}" maxlength="${opts.max || 160}" placeholder="${esc(opts.ph || '')}" value="${esc(s[k] || '')}" ${opts.type ? `type="${opts.type}"` : ''}>`}${opts.help ? `<small style="color:var(--muted)">${opts.help}</small>` : ''}</div>`;
  el.innerHTML = `<div class="panel"><h2>Identidade</h2><div class="form-grid">
      <div class="field"><label>Logo</label><div class="img-pick"><img id="lgImg" src="${esc(s.logo_url || 'assets/img/logo.webp')}" alt="" style="background:var(--choco);object-fit:contain"><input type="file" id="lgFile" accept="image/*"></div></div>
      <div class="field"><label>Imagem do banner</label><div class="img-pick"><img id="bnImg" src="${esc(s.banner_image_url || 'assets/img/hero-crepe.jpg')}" alt=""><input type="file" id="bnFile" accept="image/*"></div></div>
      ${f('store_name', 'Nome da loja', { max: 60 })}${f('banner_title', 'Frase principal do banner', { max: 60 })}
      ${f('banner_subtitle', 'Frase complementar', { full: true, max: 140 })}${f('about_text', 'Texto "Sobre nós"', { full: true, area: true })}
      <div class="field"><label>Cores</label><div class="toolbar">${[['gold', 'Dourado'], ['choco', 'Chocolate'], ['caramel', 'Caramelo']].map(([k, n]) => `<label class="check"><input type="color" data-color="${k}" value="${esc(s.colors?.[k] || '#000000')}"> ${n}</label>`).join('')}</div></div></div></div>
    <div class="panel"><h2>Contato e endereço</h2><div class="form-grid">
      ${f('whatsapp', 'WhatsApp da loja (com DDD)', { ph: '(85) 9 0000-0000', type: 'tel', help: 'Recebe as mensagens dos pedidos. Sem ele, o cliente só recebe o código.' })}${f('instagram', 'Instagram', { ph: 'mdcrepes' })}
      ${f('address', 'Endereço (para retirada)', { max: 200 })}${f('city', 'Cidade / UF', { max: 60 })}</div></div>
    <div class="panel"><h2>Mensagens automáticas</h2><div class="form-grid">
      ${f('msg_order_header', 'Início da mensagem do pedido (WhatsApp)', { full: true })}${f('msg_order_footer', 'Final da mensagem do pedido', { full: true })}
      ${f('msg_status_template', 'Mensagem ao contatar o cliente', { full: true, help: 'Use {nome}, {codigo} e {status}.' })}</div></div>
    <div class="toolbar"><button class="btn btn-choco" id="saveCfg">Salvar configurações</button>${db.mode === 'demo' ? '<button class="btn btn-ghost" id="resetDemo" style="color:var(--danger)">Restaurar dados de demonstração</button>' : ''}</div>`;
  const imgs = {};
  const pick = (inp, img, key) => ($(inp).onchange = async (e) => { try { imgs[key] = await db.uploadImage(e.target.files[0]); $(img).src = imgs[key]; toast('Imagem pronta. Clique em Salvar.'); } catch (err) { fail(err); } });
  pick('#lgFile', '#lgImg', 'logo_url'); pick('#bnFile', '#bnImg', 'banner_image_url');
  $('#saveCfg').onclick = async () => {
    const keys = ['store_name', 'banner_title', 'banner_subtitle', 'about_text', 'whatsapp', 'instagram', 'address', 'city', 'msg_order_header', 'msg_order_footer', 'msg_status_template'];
    const patch = Object.fromEntries(keys.map((k) => [k, $('#s_' + k).value.trim()]));
    patch.instagram = patch.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '');
    if (patch.whatsapp && ![10, 11, 12, 13].includes(digits(patch.whatsapp).length)) return toast('WhatsApp inválido: informe DDD + número');
    if (!patch.store_name) return toast('Informe o nome da loja');
    patch.colors = Object.fromEntries($$('[data-color]').map((i) => [i.dataset.color, i.value]));
    Object.assign(patch, imgs);
    try { await db.saveSettings(patch); toast('Configurações salvas'); await refresh(); } catch (err) { fail(err); }
  };
  $('#resetDemo')?.addEventListener('click', async () => { if (await askYes('Apagar todos os dados desta demonstração e voltar ao cardápio inicial?', 'Restaurar')) { await db.resetDemo(); await refresh(); toast('Demonstração restaurada'); } });
}

// ---------------- Início ----------------
async function boot() {
  root.innerHTML = '<div class="empty">Carregando…</div>';
  try {
    const sess = await db.getSession();
    if (!sess) return showLogin();
    if (!(await db.isAdmin())) { await db.signOut(); return showLogin('Este usuário não tem permissão de proprietário.'); }
    await refresh();
    if (db.mode === 'supabase') setInterval(() => refresh().catch(() => {}), 30000);
    else db.onChange(() => { if (!$('#modal').classList.contains('open')) refresh(); });
  } catch (e) { fail(e); showLogin(e.message); }
}
(async () => { db = await getDB(); boot(); })();
