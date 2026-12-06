---
id: ADR-0006
type: decision
title: Motor de investimentos sugere por classe de ativo, com regras determinísticas e lista curada de exemplos
status: proposed
created_at: 2026-12-06
reviewed_at: null
owner: gabriel
scope: project
files:
  - src/lib/investments/allocation.ts
  - src/lib/investments/suggestionCatalog.ts
  - src/lib/investments/assetPatrimony.ts
  - src/hooks/useInvestmentTargets.ts
  - src/components/investments/InvestmentEngine.tsx
  - supabase/migrations/20261206120000_motor_de_investimentos.sql
  - supabase/migrations/20261206130000_meta_para_titulo_de_capitalizacao.sql
deps: []
related_prs: []
supersedes: []
review_required: false
---

## Contexto
Pedido: um "motor de investimentos" que sugerisse o que comprar, a divisão da carteira e a projeção de
rentabilidade. Uma pesquisa inicial (Gemini) apontou servidores MCP, agentes de IA e rebalanceadores em Python. Nada
disso roda dentro do app (React + Supabase + Vercel), e dica de ativo individual por IA se aproxima de recomendação
regulada. A estratégia do usuário tem 4 classes com meta: ações de dividendos 35%, Tesouro/CDB 25%, LCI/LCA 20% e
FIIs 20%.

## Decisão
1. O cálculo é **puro e determinístico**, em TypeScript, sem IA e sem API: `allocation.ts`. A IA, quando entrar, só
   explica números já calculados.
2. A sugestão é **por classe**. Em cada classe com aporte, até 3 exemplos de ativo: primeiro o que o usuário já tem
   (só ações e FIIs, onde o ticker é código de bolsa), depois uma **lista curada fixa** (`suggestionCatalog.ts`), que
   não é ranking de mercado.
3. O aporte só vai para classes **abaixo da meta**, na proporção da falta, sem sugerir venda. Contas em centavos
   inteiros (maior resto), para a soma fechar no aporte.
4. Classes: ações, Tesouro/CDB, LCI/LCA, FIIs, fundos, título de capitalização (PIC), cripto e saldo. O PIC tem
   classe própria porque não é renda fixa de verdade; fundos de renda fixa cadastrados como "Renda Fixa" foram
   reclassificados para `fundos` (dado, em 2026-12-06).
5. Subtipo de renda fixa em `investment_assets.fixed_income_kind` (tesouro, cdb, lci, lca; `null` conta como
   Tesouro/CDB). Metas em `investment_targets`, com as policies de conta única (ADR-0004) e `require_aal2`.

## Alternativas consideradas
- Adotar as ferramentas Python/MCP do Gemini: não rodam no deploy e os dados do Yahoo falham em Renda Fixa e Tesouro.
- Sugestão por ticker ranqueada por IA: risco de recomendação regulada e sem como validar o resultado.
- Guardar as metas só no navegador: não valeria nos dois logins da conta única.

## Consequências
- Funciona sem dados de mercado, mas os exemplos de ativo não refletem preço nem fundamento; a tela avisa que a lista
  é fixa e que não é recomendação.
- Cada classe nova exige migração (a CHECK de `investment_targets.asset_class` lista as classes).
- Subtipo de renda fixa depende de o usuário classificar os ativos; sem isso, LCI/LCA contam como Tesouro/CDB.

## Evidências
- Testes: `src/lib/investments/__tests__/allocation.test.ts` (20 casos, também sem `.env`); suíte completa
  843/843, typecheck e lint limpos em 2026-12-06. Migrações aplicadas e conferidas por consulta em produção (5 policies e a coluna nova).
- Não verificado: a tela com aporte digitado e o salvamento das metas pelo segundo login.

Regra pura vai para `src/lib/`: a primeira versão importava `getAssetPatrimony` do hook, e o teste falhou sem `.env`
(`Configuração ausente`), que é a condição do CI. Por isso o cálculo foi para `assetPatrimony.ts`.

## Revisão / obsolescência
Revisar quando entrarem cotações e indicadores (BCB, brapi), a projeção de rentabilidade, ou o ranking dos
exemplos por dados de mercado.
