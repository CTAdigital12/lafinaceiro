---
name: investimentos
description: Regras e contexto da ferramenta de investimentos do La Financeiro (motor por classe de ativo, aporte do mês, metas, projeção de rentabilidade, indicadores do Banco Central, cotações da brapi, análise de mercado com IA). Use sempre que a tarefa mexer em src/lib/investments, src/components/investments, nas Edge Functions bcb-indicators ou brapi-quotes, ou quando o usuário falar de carteira, aporte, metas por classe, rebalanceamento, Selic, CDI, IPCA, Focus, Tesouro, CDB, LCI/LCA, FIIs, ações de dividendos, PIC, ganho real, "análise com IA" ou "motor de investimentos", mesmo sem citar a ferramenta.
---

# Investimentos — La Financeiro

Esta skill reúne as regras que não estão óbvias no código. Os detalhes de decisão estão nas ADRs em
`.ai/memory/decisions/`; procure no `.ai/memory/INDEX.md` e leia a que for relevante antes de mudar o
comportamento. Os assuntos são: aporte em investimento não é despesa (PIC), motor por classe com regras
determinísticas e lista curada, e análise de mercado por texto copiado para o Claude, sem API.

## Princípios (e o porquê)

1. **Cálculo é determinístico e fica em `src/lib/investments/`, sem IA.** A IA só explica números já
   calculados. Assim o resultado é testável e reproduzível, e o teste roda no CI sem `.env`
   (por isso a lógica pura não importa hook nem o cliente do Supabase).
2. **O motor do app sugere por classe de ativo.** Os exemplos de ticker vêm do que o usuário já tem e de
   uma lista curada fixa (`suggestionCatalog.ts`), e a tela avisa que não é recomendação nem ranking. Já a
   análise feita no Claude (texto copiado) pode pedir opções concretas, com histórico, comparativos e fonte,
   porque o usuário quis assim. O app nunca ranqueia ativo por IA nem aciona compra sozinho.
3. **Rentabilidade sempre em ganho real** (descontado o IPCA), citando imposto e liquidez quando
   comparar produtos. Lucro real = quanto supera o mesmo dinheiro rendendo só o IPCA.
4. **Aporte só vai para classes abaixo da meta**, na proporção da falta. Nunca sugerir venda.
5. **Dinheiro em centavos inteiros** (maior resto), para a soma das sugestões fechar no aporte.
6. **Nada de valor em reais, nome de ativo, instituição ou dado pessoal sai do app** para IA ou serviço
   externo. Para IA, vão só percentuais por classe, metas e indicadores públicos. `claudeBrief.ts` lê
   apenas `cls`, `currentPct` e `targetPct`, e um teste cobre a ausência de valores. Ao criar qualquer
   envio novo, mantenha o mesmo recorte e cubra com teste.

## Classes

`acoes`, `tesouro_cdb`, `lci_lca`, `fiis`, `fundos`, `capitalizacao` (PIC), `cripto`, `saldo`.
Metas iniciais: ações 35, Tesouro/CDB 25, LCI/LCA 20, FIIs 20 (somam 100).

- Renda fixa sem `fixed_income_kind` conta como Tesouro/CDB; só LCI/LCA é exceção declarada.
- O PIC tem classe própria porque não é renda fixa de verdade; o aporte nele não é despesa.
- Classe nova exige migração: a CHECK de `investment_targets.asset_class` lista as classes.
- Tabelas novas seguem as policies de conta única (decisão de conta única no INDEX) e `require_aal2`.

## Fontes de dados

| Dado | Origem | Observação |
|---|---|---|
| Selic, CDI, IPCA, Focus | Edge Function `bcb-indicators` | Selic meta é "vigente em" (data da reunião do Copom), IPCA é acumulado de 12 meses com período; não confundir as datas (PR #163). |
| Cotações B3 | Edge Function `brapi-quotes` | Atualiza o preço do cadastro por botão. |
| Projeção | `projection.ts` | Simulação com premissas, não previsão. Taxas constantes, renda fixa como % do CDI, renda variável com taxa fixa de premissa. PIC, saldo e cripto projetam 0%. |

Yahoo Finance e ferramentas Python/MCP de terceiros já foram descartadas: não rodam no deploy e falham
em renda fixa e Tesouro. Skills de investimento de terceiros são voltadas ao mercado dos EUA (SEC, wash
sale, trading) e não cobrem Tesouro, LCI/LCA, FIIs nem a tributação brasileira.

## Análise de mercado com IA

Hoje: o app monta um texto (`buildClaudeBrief`) que o usuário copia e cola no Claude, onde a busca na
web é feita. Sem API, sem chave, sem custo. Se for evoluir para API do Claude numa Edge Function:

- A chave entra como secret da função, nunca no front. Use a skill `claude-api` para modelo e parâmetros.
- Valide o JWT e o `aal` no código da função (service-role ignora o portão de aal2).
- Reaproveite o roteiro e o recorte de privacidade de `claudeBrief.ts`; a saída da IA é texto de apoio,
  nunca grava meta nem dispara aporte sozinha.
- Mantenha as regras do roteiro: deflator pelo IPCA esperado e IR do horizonte, nada de valores em reais, opções com histórico e comparativo, fonte oficial ou grande veículo de economia com link e
  data, fato separado de opinião, aviso quando não achar informação confiável, e apontar divergência de
  indicador.
- Registre a mudança em ADR (ou atualize a da análise por texto copiado) e rode `/close-task`.

## Ao mexer nesta área

- Teste a regra em `src/lib/investments/__tests__/`; rode `npm test`, `npm run typecheck` e `npm run lint`.
- Dados reais da carteira estão no banco de produção: SQL de escrita começa com "rode `npm run backup`
  antes". Não coloque valores reais, ativos ou corretoras em testes, ADRs ou memória.
- Não afirme que a tela funciona sem tê-la visto; diga o que foi validado (testes) e o que não foi.
