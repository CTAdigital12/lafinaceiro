---
id: SOL-0004
type: solution
title: Importação do extrato duplica lançamento importado cuja data foi alterada depois
status: proposed
created_at: 2026-12-21
reviewed_at: null
scope: project
stack: [typescript, supabase]
tags: [extrato, ofx, deduplicacao, saldo, pagamento-de-fatura]
files:
  - src/lib/deduplication.ts
  - src/components/modals/AccountReviewModal.tsx
  - src/lib/__tests__/deduplication.manual.test.ts
  - src/components/modals/__tests__/AccountReviewModal.dataAlterada.test.tsx
deps: []
related_prs: []
related_commits: []
supersedes: []
review_required: true
confidence: high
---

## Sintoma reproduzível
O saldo da conta corrente ficou abaixo do banco exatamente no valor de um pagamento de fatura de cartão. O
pagamento aparecia duas vezes na conta, em dias vizinhos e com o mesmo texto do banco, e também duas vezes no
cartão (`is_card_payment`), o que zerou o "Saldo em aberto" do cartão.

Condição: um lançamento **importado** (com `original_description`) teve a data mudada depois (à mão ou por SQL)
e, mais tarde, um extrato que cobre a data original foi importado de novo.

## Erro exato
Sem mensagem de erro. A revisão do extrato mostrou a linha como nova.

## Causa raiz confirmada
Duas regras se complementavam e deixavam esse caso de fora:
- `findAccountDuplicates` casa texto + valor + **mesmo dia**. A data alterada não batia.
- `matchManualEntries` aceita até `MANUAL_MATCH_WINDOW_DAYS` de distância, mas descartava todo lançamento com
  `original_description` (para não esconder dois PIX de mesmo valor em dias seguidos).

A data tinha sido alterada para acompanhar a data da **planilha do cartão**, que diverge em um dia da data do
**extrato da conta** quando o pagamento cai em fim de semana. A linha da conta precisa seguir o extrato da conta.

## Diagnóstico executado
- `npm run backup` e `restore-to-local.sh --manter`, e saldo da conta ao fim de cada dia desde a última
  sincronização da âncora: a diferença nasce no dia do segundo lançamento e se mantém até hoje.
- Pares na conta com o mesmo valor e a mesma direção, a até 3 dias de distância: um só par.
- `updated_at` do lançamento original = horário de um SQL de correção que mudou a data dele; `created_at` da cópia =
  horário da importação do extrato.
- Armadilha da própria consulta: `WHERE date >= …` filtra **antes** da janela `sum() over (order by date)`. O
  acumulado tem que ser calculado numa CTE sem o filtro e filtrado depois.

## Correção aplicada
- `matchManualEntries` passa a aceitar também lançamento importado **com o mesmo texto normalizado** da linha
  do extrato (o item agora pode trazer `description`). Importado com outro texto continua fora. O caminho da
  fatura do cartão (`matchManualInvoiceEntries`) não passa o texto, então não muda.
- A revisão (`AccountReviewModal`) já gravava a data e o texto do banco no lançamento reconhecido; agora o
  rótulo diz "Já importada em <data>: passa para a data do banco" (campo `matchedManual.imported`).
- Dados: a cópia foi apagada e o original voltou para a data do extrato da conta, por script com contagem
  obrigatória de linhas, testado antes numa cópia local (saldo e fatura conferidos).

## Validação
- 4 testes novos (3 da regra, 1 da tela) falham sem a correção e passam com ela.
- `npm test`: 1021 passaram; `npm run typecheck` e `npm run lint` sem erro.
- **Não validado na tela** nem na próxima importação real.

## Quando reutilizar
Saldo diferente do banco depois de importar um extrato, com um par de lançamentos de mesmo texto e valor em dias
próximos. Antes de mudar a data de um lançamento importado, lembre que ele deixa de casar pela regra exata.

## Quando NÃO reutilizar
Rendimentos automáticos de centavos repetem o mesmo texto e valor em dias próximos. Se o extrato começar depois de
um rendimento já importado, um rendimento novo de mesmo valor pode ser tomado por ele (efeito de centavos; a
revisão mostra o par e permite "Importar mesmo assim").

## Evidências
Branch `fix/extrato-reconhece-data-alterada`, sem commit ainda. Relacionado: SOL-0001 (paginação da busca).
