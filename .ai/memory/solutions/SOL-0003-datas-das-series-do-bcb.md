---
id: SOL-0003
type: solution
title: Séries do SGS (BCB) com data que não é a da leitura, Selic meta no futuro e IPCA no dia 1º
status: verified
created_at: 2026-12-07
reviewed_at: null
scope: project
stack: [typescript]
tags: [bcb, sgs, datas]
files:
  - src/lib/investments/marketIndicators.ts
  - supabase/functions/_shared/bcb.ts
deps: []
related_prs: []
related_commits: []
supersedes: []
review_required: false
confidence: high
---

## Sintoma reproduzível
Em 07/12/2026 o app mostrava a Selic meta "em 09/12/2026" e o IPCA de 12 meses "em 01/10/2026".

## Erro exato
Sem mensagem de erro: só as datas enganosas na tela.

## Causa raiz confirmada
A série 432 (Selic meta) já vem preenchida até dias futuros, até a próxima reunião do Copom. A série 13522 (IPCA em
12 meses) data cada leitura no dia 1º do mês de referência. O app exibia a data crua como data da leitura.

## Diagnóstico executado
`GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/3?formato=json` em 07/12/2026 devolveu 07, 08 e
09/12; a 13522 devolveu 01/08, 01/09 e 01/10. Na mesma consulta, a 4389 veio em ordem decrescente com 3 itens: não
assumir a ordem ao pedir mais de uma leitura.

## Correção aplicada
`selicDate` limita a data a hoje e `ipcaPeriod` mostra o mês de referência, na exibição (sem novo deploy de função).

## Validação
Testes em `src/lib/investments/__tests__/marketIndicators.test.ts`. Não verificado na tela.

## Quando reutilizar
Ao exibir ou comparar datas de séries do SGS.

## Quando NÃO reutilizar
Séries diárias de taxa observada (ex.: CDI 4389), em que a data é a da leitura.

## Evidências
Consulta à API pública do SGS em 07/12/2026.
