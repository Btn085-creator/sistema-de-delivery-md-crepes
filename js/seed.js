// Cardápio inicial (dados da especificação e da arte enviada).
// PREÇOS = null de propósito: o proprietário define no painel. Nada é inventado.
// Este arquivo também gera supabase/seed.sql (node tools/gen-seed-sql.mjs).

const cat = (id, name, sort, image_url, description = '') => ({ id, name, sort, image_url, description, hidden: false });
export const categories = [
  cat('cat-tradicionais', 'Pastéis Tradicionais', 1, 'assets/img/cat-tradicionais.jpg', 'Os clássicos, sequinhos e crocantes.'),
  cat('cat-doces', 'Pastéis Doces', 2, 'assets/img/cat-doces.jpg', 'Para fechar com chave de ouro.'),
  cat('cat-cremosos', 'Pastéis Cremosos', 3, 'assets/img/cat-cremosos.jpg', 'Escolha o recheio e o creme: queijo, catupiry, cream cheese ou cheddar.'),
  cat('cat-especiais', 'Pastéis Especiais', 4, 'assets/img/cat-especiais.jpg', 'Recheio caprichado, com muitos ingredientes.'),
  cat('cat-crepes-salgados', 'Crepes Salgados', 5, 'assets/img/cat-crepes.jpg'),
  cat('cat-crepes-doces', 'Crepes Doces', 6, 'assets/img/hero-crepe.jpg', 'Sabores em definição.'),
  cat('cat-combos', 'Combos', 7, 'assets/img/cat-combos.jpg', 'Monte seu combo escolhendo os sabores.'),
];

const SALGADOS = ['cat-tradicionais', 'cat-cremosos', 'cat-especiais', 'cat-crepes-salgados'];
export const addons = ['Azeitona', 'Tomate', 'Milho', 'Cebola', 'Orégano', 'Cheiro-verde'].map((name, i) => ({
  id: 'add-' + name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '-'),
  name, price: null, available: true, sort: i + 1,
}));

let n = 0;
const prod = (id, category_id, name, ingredients, extra = {}) => ({
  id, category_id, name, ingredients, description: '', price: null, image_url: null,
  available: true, featured: false, hidden: false, is_combo: false, sort: ++n,
  addon_ids: SALGADOS.includes(category_id) ? addons.map((a) => a.id) : [],
  ...extra,
});

export const products = [
  prod('p-trad-queijo', 'cat-tradicionais', 'Pastel de Queijo', 'Queijo coalho'),
  prod('p-trad-misto', 'cat-tradicionais', 'Pastel Misto', 'Queijo coalho e presunto'),
  prod('p-trad-frango', 'cat-tradicionais', 'Pastel de Frango', 'Frango'),
  prod('p-trad-carne', 'cat-tradicionais', 'Pastel de Carne', 'Carne moída'),
  prod('p-trad-pizza', 'cat-tradicionais', 'Pastel de Pizza', 'Queijo coalho, calabresa, tomate e orégano'),

  prod('p-doce-goiabada', 'cat-doces', 'Queijo com Goiabada', 'Queijo e goiabada'),
  prod('p-doce-chocolate', 'cat-doces', 'Pastel de Chocolate', 'Chocolate'),
  prod('p-doce-doce-leite', 'cat-doces', 'Pastel de Doce de Leite', 'Doce de leite'),

  prod('p-crem-simples', 'cat-cremosos', 'Cremoso Simples', 'Composição a confirmar pelo proprietário'),
  prod('p-crem-frango', 'cat-cremosos', 'Cremoso de Frango', 'Frango + creme à escolha'),
  prod('p-crem-carne', 'cat-cremosos', 'Cremoso de Carne', 'Carne + creme à escolha'),
  prod('p-crem-calabresa', 'cat-cremosos', 'Cremoso de Calabresa', 'Calabresa + creme à escolha'),
  prod('p-crem-carne-sol', 'cat-cremosos', 'Cremoso de Carne do Sol', 'Carne do sol + creme à escolha'),

  prod('p-esp-frango', 'cat-especiais', 'Especial de Frango', 'Frango, queijo, presunto, calabresa, tomate, ovos, orégano, azeitona e catupiry'),
  prod('p-esp-carne', 'cat-especiais', 'Especial de Carne', 'Carne, queijo, presunto, calabresa, tomate, ovos, orégano, azeitona e catupiry'),
  prod('p-esp-carne-sol', 'cat-especiais', 'Especial de Carne do Sol', 'Carne do sol, queijo, presunto, calabresa, ovos, tomate, orégano, azeitona e catupiry'),
  prod('p-esp-camarao', 'cat-especiais', 'Camarão Cremoso', 'Camarão cremoso, queijo e cream cheese'),
  prod('p-esp-churras-suino', 'cat-especiais', 'Churrasco Suíno', 'Maminha suína, queijo, vinagrete, catupiry e linguiça suína para churrasco'),
  prod('p-esp-churras-bovino', 'cat-especiais', 'Churrasco Bovino', 'Maminha bovina, queijo, vinagrete, catupiry e linguiça suína para churrasco'),
  prod('p-esp-portuguesa', 'cat-especiais', 'Portuguesa', 'Calabresa, queijo, tomate e cebola'),

  prod('p-crepe-qpc', 'cat-crepes-salgados', 'Crepe Queijo, Presunto e Calabresa', 'Queijo, presunto e calabresa'),
  prod('p-crepe-sol-cal', 'cat-crepes-salgados', 'Crepe Carne do Sol e Calabresa', 'Carne do sol, calabresa e queijo'),
  prod('p-crepe-sol-queijo', 'cat-crepes-salgados', 'Crepe Carne do Sol com Queijo', 'Carne do sol e queijo'),
  prod('p-crepe-frango-queijo', 'cat-crepes-salgados', 'Crepe Frango com Queijo', 'Frango e queijo'),

  prod('p-combo-solteiro', 'cat-combos', 'Combo Solteiro', '1 pastel cremoso, 1 crepe doce, 1 refrigerante 350 ml e 1 batatinha simples P', { is_combo: true, addon_ids: [] }),
  prod('p-combo-casal', 'cat-combos', 'Combo Casal', '2 pastéis cremosos, 2 crepes doces, 1 refrigerante 600 ml e 1 batatinha simples M', { is_combo: true, addon_ids: [] }),
  prod('p-combo-familia', 'cat-combos', 'Combo Família', '1 pastel tradicional, 2 pastéis cremosos, 2 crepes doces, 1 refrigerante 1 litro e 1 batatinha simples G', { is_combo: true, addon_ids: [] }),
];

const CREMES = [['q', 'Queijo'], ['cat', 'Catupiry'], ['cc', 'Cream cheese'], ['ch', 'Cheddar']];
export const product_options = ['p-crem-frango', 'p-crem-carne', 'p-crem-calabresa', 'p-crem-carne-sol'].map((pid) => ({
  id: 'opt-' + pid.slice(2), product_id: pid, name: 'Creme', required: true, max_select: 1, sort: 1,
  choices: CREMES.map(([id, name]) => ({ id, name, price: 0, available: true })),
}));

const slot = (id, label, qty, category_id = null) => ({ id, label, qty, category_id });
export const combos = [
  { id: 'combo-solteiro', product_id: 'p-combo-solteiro', slots: [
    slot('s1', 'Pastel cremoso', 1, 'cat-cremosos'), slot('s2', 'Crepe doce', 1, 'cat-crepes-doces'),
    slot('s3', 'Refrigerante 350 ml', 1), slot('s4', 'Batatinha simples P', 1)] },
  { id: 'combo-casal', product_id: 'p-combo-casal', slots: [
    slot('s1', 'Pastéis cremosos', 2, 'cat-cremosos'), slot('s2', 'Crepes doces', 2, 'cat-crepes-doces'),
    slot('s3', 'Refrigerante 600 ml', 1), slot('s4', 'Batatinha simples M', 1)] },
  { id: 'combo-familia', product_id: 'p-combo-familia', slots: [
    slot('s1', 'Pastel tradicional', 1, 'cat-tradicionais'), slot('s2', 'Pastéis cremosos', 2, 'cat-cremosos'),
    slot('s3', 'Crepes doces', 2, 'cat-crepes-doces'), slot('s4', 'Refrigerante 1 litro', 1), slot('s5', 'Batatinha simples G', 1)] },
];

export const settings = {
  id: 1,
  store_name: 'MD Crepes & Pastéis',
  logo_url: 'assets/img/logo.webp',
  whatsapp: '',               // PENDENTE: número real com DDD
  instagram: 'mdcrepes',      // conforme a arte — confirmar
  address: '',                // PENDENTE
  city: 'Fortaleza - CE',
  hours: [0, 1, 2, 3, 4, 5, 6].map((dow) => ({ dow, enabled: false, open: '', close: '' })), // PENDENTE
  store_mode: 'closed',       // open | closed | paused | auto
  status_message: '',
  delivery_enabled: true,
  pickup_enabled: true,
  banner_title: 'Sabor que conquista!',
  banner_subtitle: 'Crepes, Pastéis e muito mais, feitos com carinho para você!',
  banner_image_url: 'assets/img/hero-crepe.jpg',
  about_text: 'Crepes e pastéis preparados na hora, com recheio caprichado e muito sabor.',
  msg_order_header: 'Olá! Quero fazer um pedido 😋',
  msg_order_footer: 'Aguardo a confirmação. Obrigado!',
  msg_status_template: 'Olá, {nome}! Seu pedido {codigo} está: {status}.',
  colors: { gold: '#FFC21A', choco: '#3B1F0E', caramel: '#C8761E' },
};

export const delivery_areas = [];    // PENDENTE: bairros e taxas
export const payment_methods = [];   // PENDENTE: formas aceitas

export const SEED = { settings, categories, products, product_options, addons, combos, delivery_areas, payment_methods };
