# Índice de memória técnica

> **Gerado por `node scripts/dev-memory/cli.mjs build-index`. Não edite à mão.**
> Registros `rejected` não são indexados. Registros são evidência histórica:
> confira código, versões e testes antes de aplicar.

Contexto do projeto: [PROJECT.md](PROJECT.md) · Estado atual: [CURRENT_STATE.md](CURRENT_STATE.md)

## Decisões (ADR)

| ID | Título | Status | Arquivos | Revisada |
|---|---|---|---|---|
| [ADR-0001](decisions/ADR-0001-adocao-dev-memory.md) | Adoção do Dev Memory com .claude/skills versionado e hook de lembrete só local | approved | .gitignore | 2026-11-09 |
| [ADR-0002](decisions/ADR-0002-lessons-md-e-dev-memory.md) | Conhecimento novo vai para .ai/memory via close-task; lessons.md congelado como registro da migração | approved | .claude-squad/lessons.md | 2026-11-09 |
| [ADR-0003](decisions/ADR-0003-aporte-em-investimento-nao-e-despesa.md) | Aporte em investimento é despesa com a flag is_investment_contribution, fora da despesa e do orçamento | proposed | src/lib/transactionFilters.ts, supabase/migrations/20261120120000_aporte_em_investimento.sql, src/components/modals/AccountReviewModal.tsx, src/hooks/useCategorizationRules.ts, src/hooks/useInvestments.ts, src/lib/ruleMatch.ts, src/lib/investments/assetTypes.ts, src/lib/investments/linkedTransaction.ts, src/components/investments/LinkToAccountSection.tsx | 2026-11-21 |
| [ADR-0004](decisions/ADR-0004-conta-unica-nas-policies.md) | Conta única nas policies — os dois logins veem, alteram e apagam os mesmos dados | proposed | supabase/migrations/20261121180000_conta_unica_ver_alterar_apagar.sql, supabase/tests/conta_unica.sql, supabase/functions/add-member/index.ts, src/hooks/useBudgets.ts, src/lib/budgetsToCopy.ts, src/hooks/useUnlinkedIncomes.ts, src/hooks/useReimbursementIncomeCandidates.ts | — |
| [ADR-0005](decisions/ADR-0005-backup-local-do-banco.md) | Backup do banco de produção fica só no computador local (pg_dump + launchd) | proposed | scripts/backup/backup-db.sh, scripts/backup/restore-to-local.sh, scripts/backup/setup.sh, scripts/backup/common.sh, scripts/backup/README.md | — |
| [ADR-0006](decisions/ADR-0006-motor-de-investimentos-por-classe.md) | Motor de investimentos sugere por classe de ativo, com regras determinísticas e lista curada de exemplos | proposed | src/lib/investments/allocation.ts, src/lib/investments/suggestionCatalog.ts, src/lib/investments/assetPatrimony.ts, src/hooks/useInvestmentTargets.ts, src/components/investments/InvestmentEngine.tsx, supabase/migrations/20261206120000_motor_de_investimentos.sql, supabase/migrations/20261206130000_meta_para_titulo_de_capitalizacao.sql | — |
| [ADR-0007](decisions/ADR-0007-analise-de-mercado-no-claude-por-texto-copiado.md) | Análise de mercado por IA começa como texto copiado para o Claude, sem API e sem valores da carteira | proposed | src/lib/investments/claudeBrief.ts, src/components/investments/ClaudeBriefCard.tsx | — |
| [ADR-0008](decisions/ADR-0008-compra-paga-com-saldo-da-corretora.md) | Compra paga com o saldo da corretora é compra + baixa de saldo presa por funds_operation_id | proposed | src/lib/investments/saldoFunding.ts, src/hooks/useInvestments.ts, src/components/investments/OperationModal.tsx, src/components/investments/TransactionHistory.tsx, supabase/migrations/20261228120000_compra_com_saldo_da_corretora.sql | — |

## Soluções (SOL)

| ID | Título | Status | Confiança | Stack | Tags | Arquivos | Revisada |
|---|---|---|---|---|---|---|---|
| [SOL-0001](solutions/SOL-0001-postgrest-trunca-em-1000-sem-erro.md) | Leitura de transactions truncada em 1000 linhas pelo PostgREST, sem erro — paginar com fetchAllRows e ordem estável | approved | high | typescript, supabase, postgrest, react-query | paginacao, postgrest, max-rows, truncamento-silencioso, transactions | src/lib/fetchAllRows.ts, src/lib/balanceChartData.ts, src/hooks/useActivities.ts, src/hooks/useCreditCardInvoiceSync.ts, src/lib/accountBalance.ts, src/lib/budgetEvolutionData.ts, src/pages/Accounts.tsx | 2026-11-11 |
| [SOL-0002](solutions/SOL-0002-soma-de-despesa-com-filtro-inline-diverge.md) | Soma de despesa com filtro inline diverge das outras telas — usar os helpers de transactionFilters | verified | high | typescript, react | planejamento, despesa, estorno, competencia, transactionFilters, consistencia-entre-telas | src/lib/transactionFilters.ts, src/lib/budgetEvolutionData.ts, src/pages/Planning.tsx, src/components/dashboard/BudgetEvolutionChart.tsx, src/lib/categorySpending.ts, src/lib/budgetPeriodReport.ts | 2026-11-25 |
| [SOL-0003](solutions/SOL-0003-datas-das-series-do-bcb.md) | Séries do SGS (BCB) com data que não é a da leitura, Selic meta no futuro e IPCA no dia 1º | verified | high | typescript | bcb, sgs, datas | src/lib/investments/marketIndicators.ts, supabase/functions/_shared/bcb.ts | — |
| [SOL-0004](solutions/SOL-0004-extrato-duplica-importado-com-data-alterada.md) | Importação do extrato duplica lançamento importado cuja data foi alterada depois | proposed | high | typescript, supabase | extrato, ofx, deduplicacao, saldo, pagamento-de-fatura | src/lib/deduplication.ts, src/components/modals/AccountReviewModal.tsx, src/lib/__tests__/deduplication.manual.test.ts, src/components/modals/__tests__/AccountReviewModal.dataAlterada.test.tsx | — |

## Problemas conhecidos (ISSUE)

| ID | Título | Status | Sintoma | Arquivos | Revisada |
|---|---|---|---|---|---|
| [ISSUE-0001](known-issues/ISSUE-0001-leituras-sem-paginacao.md) | Leituras de transactions sem paginação que somam ou comparam o conjunto (latentes, não observadas) | open | Quando o recorte passar de 1000 linhas, a leitura volta truncada sem erro (ver SOL-0001) | src/hooks/useCategorizationRules.ts, src/hooks/useCreditCards.ts, src/hooks/usePendingInstallments.ts, src/hooks/useProjects.ts, src/components/accounts/AccountReconciliationModal.tsx, src/hooks/useCreditCardReconciliation.ts, src/hooks/useTransactions.ts | — |
