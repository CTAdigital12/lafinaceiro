# Estado atual

> Atualize em PR. Declare apenas o que foi verificado; não presuma o que está em outra branch.

- **Referência:** `main` em `7aa1414` (merge do PR #143). Kit Dev Memory idêntico a `gestor-de-ia@29f809b`.
- **Última atualização:** 2026-12-06 (branch `feat/motor-investimentos`, sobre `main` em `9ff44ed`).

## Verificado
- Kit Dev Memory instalado (PR #139). Ver [ADR-0001](decisions/ADR-0001-adocao-dev-memory.md). Os arquivos do kit são
  idênticos aos de `gestor-de-ia@29f809b`; a última sincronização trouxe a correção do `close-task` (o caminho sem
  memória também roda `check-staleness` e sugere trailers).
- Instalação sem impacto nos gates (2026-11-09, local): `npm run memory:test` 37/37; vitest 776/776 (76 arquivos;
  nenhum teste do kit incluído); typecheck 0 erros; lint 0 erros e 0 warnings (17 arquivos do kit analisados).
- `.gitignore`: `git check-ignore` confirma `.claude/backups`, `.claude/settings.json` e `.claude/settings.local.json`
  ignorados; só `.claude/skills/close-task/SKILL.md` versionável.
- Hook `Stop` ativo só na máquina de André (`.claude/settings.local.json`, não versionado).
- **Claude Code 2.1.319 carrega `AGENTS.md` via `CLAUDE.md`** neste repositório (2026-11-09): uma sessão sem ferramentas
  de leitura apontou o `AI_CONTEXT.md` como fonte de verdade, os dois lugares de memória e o `/close-task` ao terminar.
- CI dos PRs #139 e #140 e do `main` depois deles: `ci.yml`, `dev-memory.yml` e Vercel verdes.
- `.claude-squad/lessons.md` congelado como registro da migração, com errata de L1, L2 e L4
  ([ADR-0002](decisions/ADR-0002-lessons-md-e-dev-memory.md), aprovado).
- L1, L2 e L4 reproduzidas (PostgreSQL 16.14, `/bin/bash` 3.2.57) e publicadas no `organization-knowledge` como
  ORG-0004, ORG-0003 e ORG-0002 (aprovadas, 2026-11-09).

- Primeira tarefa real com `close-task` (PR #142, merge `c1f055e`): a paginação do "Balanço Mensal" e das Atividades
  gerou a [SOL-0001](solutions/SOL-0001-postgrest-trunca-em-1000-sem-erro.md), **aprovada como regra do projeto em
  2026-11-11** depois de verificação independente (inclusive a prova negativa) e publicada no `organization-knowledge`
  como ORG-0005.
- PR #143 (merge `7aa1414`): gráfico de evolução do Planejamento e exportação de conta paginados; a linha "Gasto" do
  gráfico passa a usar a mesma soma do card "Total Gasto"
  ([SOL-0002](solutions/SOL-0002-soma-de-despesa-com-filtro-inline-diverge.md)); `useCreditCardTransactions`
  (sem chamador) removido.
- **Correção (2026-11-11):** o PR #143 registrou aqui que "nenhuma leitura de `transactions` conhecida que some ou
  exporte o conjunto inteiro fica sem paginação". Uma triagem completa das 22 leituras sem `.range()` mostrou que
  ainda restam **7 de risco** (duas altas, entre elas uma que grava), latentes e não observadas:
  [ISSUE-0001](known-issues/ISSUE-0001-leituras-sem-paginacao.md).

- **Aporte em investimento fora da despesa** (PR #146, merge `fac231a`; PR #147, merge `5231a2b`): migração
  `20261120120000` aplicada e conferida por sonda em 2026-11-20 (7/7); os 11 débitos do título de capitalização
  marcados como aporte; regra "CAP PIC" marcando Aporte; ativo cadastrado como "Título de Capitalização".

- **Motor de investimentos, parte 1** ([ADR-0006](decisions/ADR-0006-motor-de-investimentos-por-classe.md)): aba
  "Motor de investimentos" em `/investments` (divisão por classe contra a meta, aporte do mês, 3 exemplos de ativo por
  classe). Migrações `20261206120000` e `20261206130000` aplicadas e conferidas em 2026-12-06; ativos reclassificados.

## Pendente
- **Compra paga com saldo da corretora** ([ADR-0008](decisions/ADR-0008-compra-paga-com-saldo-da-corretora.md)): aplicar a
  migração `20261228120000` (coluna `funds_operation_id`) antes de usar a opção na tela; converter a baixa já lançada
  como resgate (Saldo Rico, ISAE4, 28/12/2026) para o formato novo.
- **Motor de investimentos:** cotações, indicadores (BCB/Focus) e projeção de rentabilidade ficam para PRs seguintes.
- **Aporte em investimento** ([ADR-0003](decisions/ADR-0003-aporte-em-investimento-nao-e-despesa.md)): validar na
  tela o vínculo da aplicação ao débito do extrato (branch `feat/aplicacao-vincula-debito-existente`).
- [ISSUE-0001](known-issues/ISSUE-0001-leituras-sem-paginacao.md): 7 leituras de `transactions` a paginar ou justificar,
  começando pelas duas de `useCategorizationRules` (alto risco). Antes de priorizar, medir o volume real de cada recorte.
- **Codex CLI:** verificado no kit (`gestor-de-ia`, em cópias descartáveis), **não neste repositório** (opção de não
  enviar conteúdo deste projeto, com dados financeiros, para outro provedor durante testes).
- **Gemini CLI:** não testado; este repositório não tem `GEMINI.md`.

## Decisões abertas
- Nenhuma.
