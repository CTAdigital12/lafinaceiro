---
id: ADR-0007
type: decision
title: Análise de mercado por IA começa como texto copiado para o Claude, sem API e sem valores da carteira
status: proposed
created_at: 2026-12-07
reviewed_at: null
owner: gabriel
scope: project
files:
  - src/lib/investments/claudeBrief.ts
  - src/components/investments/ClaudeBriefCard.tsx
deps: []
related_prs: []
supersedes: []
review_required: false
---

## Contexto
Pedido: uma IA que analise o mercado e traga insights de investimento. A ADR-0006 já limitava a IA a explicar
números calculados e descartava indicação de ativo.

## Decisão
1. O app **não chama IA** para isso: monta um texto que o usuário vê, copia e cola no Claude, onde a busca na web é
   feita.
2. O texto leva só indicadores públicos, percentual atual e meta por classe. Nenhum valor em reais, nome de ativo,
   instituição ou dado pessoal; um teste cobre a ausência de valores.
3. O pedido traz fonte e data para cada afirmação e ganho real (descontado o IPCA).
4. **Revisão de 2026-12-11:** o primeiro roteiro pedia análise só por classe e proibia indicar ativo; a resposta veio
   genérica demais. A pedido do usuário, o texto agora pede opções concretas (3 a 5 por classe, priorizando as abaixo
   da meta), com histórico de rentabilidade nominal e real, comparativo com benchmark, custos, liquidez, tributação e
   riscos, em tabelas. A restrição de privacidade vale só para a ENTRADA (continua sem valores, ativos que o usuário
   tem ou dados pessoais). A saída é análise para o usuário decidir, e o motor do app segue sugerindo por classe.
5. **Revisão de 2026-12-11 (regras de qualidade):** comparando a resposta de quatro assistentes ao mesmo texto, o roteiro
   passou a exigir: deflator pelo IPCA esperado (Focus) em taxa futura; IR do horizonte (15% acima de 720 dias), dito na
   resposta; conta à mostra; dado com mais de 90 dias marcado "defasado"; seção de divergências entre fontes; taxa
   mínima de LCI/LCA contra CDB; checklist de saída para classes acima da meta; relatório sempre completo; e desvio
   menor que 2 pontos tratado como "na meta". Nenhum valor em reais de patrimônio ou aporte (um assistente inventou
   valores de exemplo). O histórico de 3, 5 e 10 anos continuou vazio em todos que respeitaram a regra de fontes: o
   caminho previsto é o app calcular esse histórico com dados públicos (brapi, BCB, Tesouro Transparente) e enviar pronto.
6. **Histórico dos benchmarks calculado no app (2026-12-11):** o texto leva o CDI e o IPCA acumulados em 12 meses, 3, 5 e
   10 anos, em nominal e real, calculados em `benchmarkHistory.ts` a partir das séries mensais do BCB (SGS 4391 e 433),
   antes de imposto. A janela termina no último mês que as duas séries têm, porque o CDI do mês corrente vem parcial.
   Histórico por ativo (retorno, dividend yield e pior queda de ações e FIIs) exigiria o plano Pro da brapi (histórico de
   mais de 10 anos e dividendos; o gratuito dá 3 meses e sem dividendos). **Decisão do usuário: não pagar o Pro**, então
   o histórico por ativo continua a cargo do assistente, com a regra de fontes. A função `bcb-indicators` precisa ser
   republicada para as séries chegarem ao app; sem isso o texto mostra "indisponível" nessa seção.
7. **Revisão de 2026-12-12 (1ª resposta com o roteiro completo):** a resposta pôs na prioridade 1 uma taxa de LCI/LCA
   (95% do CDI) que ela mesma marcou como não confirmada, e usou IR de 15% num cálculo de 12 meses. O roteiro passou a tratar
   dado não confirmado como hipótese, separada e fora da ordem de prioridade, e a exigir a alíquota do prazo (17,5% em 12 meses).

## Alternativas consideradas
- API do Claude numa Edge Function, com busca na web: relatório dentro do app, mas exige chave e custo por uso. Fica
  como próximo passo se a análise se mostrar útil; reaproveita o mesmo roteiro.
- Conector (MCP) para o Claude ler os dados do app: abre acesso externo a dados financeiros e precisa respeitar o 2FA.
- Gemini, já usado na leitura de faturas: o usuário preferiu o Claude.

## Consequências
- Sem custo de API, segredo novo ou deploy de função; a qualidade da resposta não é verificada pelo app.
- A qualidade e a exatidão dos números da resposta não são verificadas pelo app; o roteiro exige fonte, data e "não encontrado" no lugar de estimativa.
- Opções concretas de ativo aproximam a resposta de uma recomendação; a tela e o texto avisam que é análise para decidir, não ordem de compra.

## Evidências
- Testes: `src/lib/investments/__tests__/claudeBrief.test.ts`; suíte 958/958, typecheck e lint limpos em 2026-12-07.
- Não verificado: a tela, a cópia no navegador e a qualidade da resposta do Claude.

## Revisão / obsolescência
Revisar se a análise passar a rodar por API ou se o texto passar a levar outros dados.
