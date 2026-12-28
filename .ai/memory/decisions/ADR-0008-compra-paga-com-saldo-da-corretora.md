---
id: ADR-0008
type: decision
title: Compra paga com o saldo da corretora é compra + baixa de saldo presa por funds_operation_id
status: proposed
created_at: 2026-12-28
reviewed_at: null
owner: lafinaceiro
scope: project
files:
  - src/lib/investments/saldoFunding.ts
  - src/hooks/useInvestments.ts
  - src/components/investments/OperationModal.tsx
  - src/components/investments/TransactionHistory.tsx
  - supabase/migrations/20261228120000_compra_com_saldo_da_corretora.sql
deps: []
related_prs: []
supersedes: []
review_required: false
---

## Contexto
O dinheiro vai da conta corrente para a corretora (PIX, que é o aporte da ADR-0003) e fica parado como ativo
`saldo_corretora` até virar ação, fundo ou título. Comprar o ativo com esse saldo move dinheiro dentro da corretora:
a conta corrente não muda e o patrimônio total também não. O app só sabia comprar com saída da conta corrente; para
baixar o saldo só havia o "Resgate" (`sell`), com o nome errado e sem ligação com a compra.

## Decisão
Em Nova Operação → Compra, "Pagar com o saldo da corretora" grava a compra e uma baixa: uma operação `sell` no ativo
de saldo, com `investment_transactions.funds_operation_id` apontando para a compra (coluna anulável, índice único
parcial, `ON DELETE SET NULL`). A tela mostra a baixa como "Uso de saldo / usado na compra de X". O modo exclui o
vínculo com a conta corrente. Saldo insuficiente é recusado antes de gravar. Editar ou excluir a compra desfaz a baixa;
editar ou excluir só a baixa é recusado.

## Alternativas consideradas
- **Novo `type = 'transfer'`:** descartada. Exige trocar a CHECK de `type` e todo consumidor que hoje só conhece
  `buy`/`sell`/`dividend` passaria a tratar um quarto caso.
- **Registrar só o ativo final e deixar o aporte sem vínculo:** descartada. O patrimônio fica subestimado enquanto o
  dinheiro está parado e não há trilha do aporte até o ativo.
- **Chamar a baixa de resgate:** descartada. É o nome errado: ninguém resgatou nada, e o histórico engana.
- **`ON DELETE CASCADE` na baixa:** descartada. Apagar a compra por fora do app sumiria com a baixa em silêncio e o
  saldo ficaria maior do que é; com `SET NULL` ela vira um resgate comum e o saldo continua coerente.

## Consequências
Cada compra com saldo gera duas linhas (compra e baixa). Uma baixa de saldo não entra em lucro realizado
(`realized_profit` nulo) e não cria receita na conta. Editar a compra refaz a baixa: não é atômico (sem RPC), como o
restante do hook; a checagem de saldo roda antes de mexer em qualquer linha para reduzir esse risco.

## Evidências
Testes `useInvestments.compraComSaldo.test.tsx` (10) e `saldoFunding.test.ts` (10). Revertida a correção
(`undoFundingLegs` sem efeito), 4 testes de editar/excluir falham. Migração ainda não aplicada na produção.

## Revisão / obsolescência
Revisar se surgir transferência entre ativos fora do saldo (por exemplo, trocar um fundo por outro) ou se
`investment_transactions.type` ganhar um valor novo.
