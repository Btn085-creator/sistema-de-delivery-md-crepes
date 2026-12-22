# MD Crepes & Pastéis — Loja virtual e painel de gestão

Loja de delivery com cardápio digital, personalização, carrinho, pedido pelo WhatsApp,
acompanhamento de pedidos e **painel do proprietário**, onde ficam o cardápio, os preços e a gestão.

- **Loja:** `index.html`
- **Painel do proprietário:** `admin.html`
- **Tecnologia:** HTML, CSS e JavaScript modular, sem etapa de build. Usa Supabase para banco, login e fotos. É um PWA instalável.
- **Padrões:** português do Brasil, moeda R$, datas DD/MM/AAAA, fuso America/Fortaleza.

---

## 1. Estrutura do projeto

```
md-crepes/
├── index.html              Loja virtual pública
├── admin.html              Painel do proprietário
├── manifest.webmanifest    PWA (app instalável)
├── sw.js                   Service worker (abre rápido, funciona como app)
├── vercel.json             Hospedagem Vercel (cabeçalhos de segurança)
├── netlify.toml            Hospedagem Netlify (alternativa)
├── css/
│   ├── style.css           Identidade visual da loja
│   └── admin.css           Estilo do painel
├── js/
│   ├── config.js           URL e chave PÚBLICA do Supabase (vazio = modo demonstração)
│   ├── db.js               Escolhe Supabase ou demonstração
│   ├── db-supabase.js      Acesso ao Supabase
│   ├── db-demo.js          Modo demonstração (dados no navegador)
│   ├── pricing.js          Regras de preço, disponibilidade e horário
│   ├── seed.js             Cardápio inicial (sem preços)
│   ├── store.js            Loja: cardápio, carrinho, finalização, acompanhamento
│   ├── admin.js            Painel: dashboard, pedidos, produtos, clientes…
│   ├── charts.js           Gráficos do dashboard
│   └── util.js             Moeda, datas, telefone, utilitários
├── supabase/
│   ├── schema.sql          Tabelas, segurança (RLS), funções do servidor
│   └── seed.sql            Cardápio inicial (gerado de js/seed.js)
├── tools/gen-seed-sql.mjs  Regera supabase/seed.sql
└── assets/img/             Logo, ícones e fotos (provisórias, da arte enviada)
```

---

## 2. Testar agora (modo demonstração)

Sem Supabase configurado, tudo funciona com os dados salvos **só no navegador**.

```bash
cd md-crepes
python3 -m http.server 8080
# Loja:   http://localhost:8080/
# Painel: http://localhost:8080/admin.html  → "Entrar na demonstração"
```

> Abra pelo servidor, não clicando duas vezes no arquivo. Os módulos JavaScript não funcionam via `file://`.

Para testar um pedido completo na demonstração:

1. No painel, abra **Produtos e preços** e defina preços.
2. Em **Entrega e pagamento**, cadastre bairros e formas de pagamento.
3. Em **Funcionamento**, clique em **Abrir loja**.
4. Em **Configurações**, informe o WhatsApp da loja.

---

## 3. Configurar o Supabase (produção)

1. Crie um projeto em <https://supabase.com>, na região São Paulo (`sa-east-1`).
2. Abra **SQL Editor**, cole todo o `supabase/schema.sql` e execute.
3. No mesmo editor, cole e execute o `supabase/seed.sql`, que cadastra o cardápio inicial.
   - Os dois arquivos podem ser executados de novo sem apagar dados: o seed não sobrescreve o que o proprietário já alterou.
4. Crie o login do proprietário em **Authentication → Users → Add user**, com e-mail e senha forte. Marque "Auto confirm".
5. Libere esse usuário como proprietário, no SQL Editor:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'EMAIL_DO_PROPRIETARIO'
   on conflict do nothing;
   ```
6. Em **Authentication → Sign In / Providers**, desative "Allow new users to sign up". Assim ninguém cria conta sozinho.
7. Em **Project Settings → API**, copie a **Project URL** e a chave **anon/publishable** para `js/config.js`:
   ```js
   export const CONFIG = { SUPABASE_URL: 'https://xxxx.supabase.co', SUPABASE_ANON_KEY: 'chave-publica', STORAGE_BUCKET: 'produtos' };
   ```
   **Nunca** coloque a chave `service_role` no site.

### Como a segurança funciona

| Ponto | Proteção |
|---|---|
| Preços e totais | O navegador envia só os produtos e as escolhas. A função `create_order` recalcula tudo no servidor: preço, opções, adicionais, combo, taxa, pedido mínimo e troco. Valores enviados pelo navegador são ignorados. |
| Produto indisponível, sem preço ou oculto | Recusado no servidor. |
| Loja fechada ou pausada | `create_order` recusa o pedido, mesmo que alguém tente burlar a tela. |
| Pedidos e clientes | O público **não lê** essas tabelas (RLS). Só o proprietário. |
| Acompanhamento | Exige código **e** WhatsApp do pedido. Não mostra o endereço. |
| Cardápio e configurações | O público só lê. Só quem está na tabela `admins` altera. |
| Fotos | Bucket `produtos`: leitura pública, envio só pelo proprietário. |
| Abuso | Limite de 5 pedidos por telefone a cada 10 minutos. |

Testes executados nesta entrega: 35 no banco (regras, combos, horários, RLS) e 35 de ponta a ponta no navegador (375 px e 1440 px).

---

## 4. Publicar

**Vercel**

1. Coloque esta pasta em um repositório GitHub.
2. Em vercel.com, use **Add New → Project** e importe o repositório. Framework: **Other**. Sem comando de build.
3. Faça o deploy. O `vercel.json` já aplica os cabeçalhos de segurança.

**Netlify (alternativa):** arraste a pasta em app.netlify.com/drop, ou conecte o repositório. O `netlify.toml` já está pronto.

Antes de publicar, confira a lista de pendências (seção 6).

---

## 5. Manual do painel

Acesse `seusite.com/admin.html` e entre com o e-mail e a senha do proprietário.

| Menu | O que faz |
|---|---|
| **Dashboard** | Vendas de hoje, dos últimos 7 dias e do mês; ticket médio; pedidos por etapa; faturamento dos últimos 30 dias; horários de maior movimento; mais vendidos; histórico por dia. *Faturamento não é lucro.* |
| **Pedidos** | Busca por código, cliente ou telefone; filtro por status e período. Ao abrir um pedido: itens e personalizações, troca de status, anotações internas, **Contatar cliente** (WhatsApp), **Imprimir** (cupom 80 mm) e **Exportar CSV**. |
| **Produtos e preços** | Digite o preço direto na lista e saia do campo para salvar. Interruptores: Disponível, Destaque e Visível. Botões: **Editar**, **Duplicar** (a cópia nasce oculta) e **Excluir**. No editor: foto, categoria, ingredientes, descrição, adicionais permitidos, **grupos de opções** (sabor, creme, tamanho, com acréscimo de preço) e **composição do combo**. |
| **Categorias e adicionais** | Cria, edita, ordena e oculta categorias. Cadastra adicionais com preço (0,00 = grátis). Adicional sem preço não aparece na loja. |
| **Clientes** | Nome, WhatsApp, quantidade de pedidos, total comprado, último pedido e observações. |
| **Entrega e pagamento** | Liga e desliga entrega e retirada; cadastra bairros com taxa e pedido mínimo; cadastra formas de pagamento e indica se pedem troco. |
| **Funcionamento** | **Abrir**, **Fechar**, **Pausar** ou **Automático pelos horários**; aviso e previsão de atendimento; horários por dia, inclusive depois da meia-noite. |
| **Configurações** | Logo, banner, nome, frases, texto "Sobre", cores, WhatsApp, Instagram, endereço e mensagens automáticas. |

**Regras importantes**

- Produto **sem preço** aparece como "Preço a definir" e não pode ser comprado.
- Combo só é vendável quando cada vaga de escolha tem ao menos um produto disponível na categoria indicada.
- Com a loja fechada ou pausada, o cardápio continua visível, mas a finalização fica bloqueada.
- O site **não cobra** nada. O pedido é registrado e enviado ao WhatsApp da loja, e o pagamento acontece na entrega ou na retirada.

### Etapas do pedido

Pedido recebido → Em confirmação → Confirmado → Em preparação → Saiu para entrega **ou** Pronto para retirada → Entregue. Também pode ser **Cancelado**.

---

## 6. Pendências antes de publicar

| Item | Situação |
|---|---|
| Preços de produtos, combos, opções e adicionais | **PENDENTE**: definir no painel |
| Sabores de **crepes doces** | **PENDENTE**: sem eles, os 3 combos ficam "Aguardando opções" |
| Composição do "Cremoso simples" | **PENDENTE**: confirmar |
| Relação completa de crepes salgados | Cadastrados 4 sabores; **confirmar** |
| Refrigerante e batatinha dos combos (sabores e se são vendidos avulsos) | **PENDENTE** |
| Churrasco suíno: "maminha suína" | **Confirmar** o corte (maminha costuma ser bovina) |
| WhatsApp da loja | **PENDENTE**: a arte mostra (85) 9XXXX-XXXX |
| Instagram @mdcrepes | Veio da arte; **confirmar** |
| Endereço, horários, bairros e taxas, formas de pagamento | **PENDENTE** |
| Logo em arquivo original (PNG transparente ou SVG) | **Recomendado**: a atual foi recortada da montagem |
| Fotos reais dos produtos | **Recomendado**: as atuais são provisórias, da arte |

Para atualizar o cardápio inicial: edite `js/seed.js`, rode `node tools/gen-seed-sql.mjs` e execute o `supabase/seed.sql` novamente.
