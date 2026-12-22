// Utilitários comuns: moeda, datas (America/Fortaleza), escape de HTML, telefone.
export const TZ = 'America/Fortaleza';

/** localStorage que nunca quebra a página (navegação privada, frames restritos). */
const mem = {};
export const kv = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return k in mem ? mem[k] : d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { mem[k] = v; } },
};
const OFFSET_MS = -3 * 3600e3; // Fortaleza: UTC-3, sem horário de verão

const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (v) => (v == null || v === '' || isNaN(v) ? '—' : brlFmt.format(Number(v)));
export const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

export const fmtDate = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
export const fmtTime = (d) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(d));
export const fmtDateTime = (d) => `${fmtDate(d)} ${fmtTime(d)}`;

/** Partes da data no fuso de Fortaleza. key = AAAA-MM-DD */
export function fz(date = new Date()) {
  const d = new Date(new Date(date).getTime() + OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes(), key: d.toISOString().slice(0, 10) };
}
/** Converte AAAA-MM-DD (Fortaleza) para DD/MM/AAAA */
export const keyToBR = (k) => k.split('-').reverse().join('/');
/** Início do dia (Fortaleza) N dias atrás, como Date UTC */
export function fzDayStart(daysAgo = 0, now = new Date()) {
  const p = fz(now);
  return new Date(Date.UTC(p.y, p.m, p.day - daysAgo) - OFFSET_MS);
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const digits = (s) => String(s ?? '').replace(/\D/g, '');
export function fmtPhone(s) {
  const d = digits(s).replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s || '';
}
/** Número para wa.me, com DDI 55 */
export function waNumber(s) {
  const d = digits(s);
  if (!d) return '';
  return d.length <= 11 ? '55' + d : d;
}
export const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

export function parseMoney(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isNaN(n) ? null : round2(n);
}
export const moneyInput = (v) => (v == null ? '' : Number(v).toFixed(2).replace('.', ','));

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
export const shortId = () => Math.random().toString(36).slice(2, 8);

export const STATUSES = [
  { key: 'recebido', label: 'Pedido recebido', icon: '📥' },
  { key: 'em_confirmacao', label: 'Em confirmação', icon: '📞' },
  { key: 'confirmado', label: 'Confirmado', icon: '✅' },
  { key: 'em_preparo', label: 'Em preparação', icon: '👩‍🍳' },
  { key: 'saiu_entrega', label: 'Saiu para entrega', icon: '🛵' },
  { key: 'pronto_retirada', label: 'Pronto para retirada', icon: '🛍️' },
  { key: 'entregue', label: 'Entregue', icon: '🎉' },
  { key: 'cancelado', label: 'Cancelado', icon: '✖️' },
];
export const statusLabel = (k) => STATUSES.find((s) => s.key === k)?.label || k;
/** Etapas mostradas na linha do tempo, conforme o tipo de recebimento */
export function timelineFor(fulfillment) {
  const keys = ['recebido', 'em_confirmacao', 'confirmado', 'em_preparo', fulfillment === 'retirada' ? 'pronto_retirada' : 'saiu_entrega', 'entregue'];
  return keys.map((k) => STATUSES.find((s) => s.key === k));
}

export const DOW = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function debounce(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Redimensiona uma imagem enviada para JPEG (máx. `max` px). */
export function resizeImage(file, max = 900, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao processar imagem'))), 'image/jpeg', quality);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Arquivo de imagem inválido'));
    img.src = URL.createObjectURL(file);
  });
}
export const blobToDataURL = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
