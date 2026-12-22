# Testes

- `banco.test.mjs`: roda o `schema.sql` e o `seed.sql` (duas vezes, para provar a idempotência) num PostgreSQL embutido e testa regras de preço, combos, horários, acompanhamento e RLS.
  `npm i @electric-sql/pglite@0.2 && node tests/banco.test.mjs`
- `navegador.test.cjs`: fluxo completo no navegador, em modo demonstração. Requer Playwright e o site em `http://localhost:8080` (`python3 -m http.server 8080`).
  `node tests/navegador.test.cjs`
