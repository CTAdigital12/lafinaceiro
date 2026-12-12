/**
 * Texto que o usuário copia e cola no Claude para analisar o mercado.
 * Lógica pura: não importa hook nem o cliente do Supabase.
 *
 * Privacidade: o texto sai do app, então leva SÓ percentuais por classe, metas
 * e indicadores públicos. Nada de valor em reais, nome de ativo, banco ou dado
 * pessoal — por isso a função lê apenas `cls`, `currentPct` e `targetPct`.
 * A SAÍDA pedida ao Claude pode trazer opções concretas de ativo; a restrição
 * vale para o que SAI do app, não para o que o Claude responde.
 */
import { ALLOCATION_CLASS_LABELS, type ClassPosition } from "./allocation";
import {
  focusFor,
  formatIsoDate,
  ipcaPeriod,
  selicDate,
  type MarketIndicators,
  type Reading,
} from "./marketIndicators";

export type BriefPosition = Pick<ClassPosition, "cls" | "currentPct" | "targetPct">;

const pct = (n: number, digits = 1) => `${n.toFixed(digits).replace(".", ",")}%`;

const reading = (label: string, r: Reading | null | undefined, when: (iso: string) => string) =>
  r ? `- ${label}: ${pct(r.value, 2)} (${when(r.date)})` : `- ${label}: indisponível`;

function focusLines(ind: MarketIndicators | null | undefined, year: number): string[] {
  return (["ipca", "selic"] as const).map((key) => {
    const label = key === "ipca" ? "IPCA" : "Selic";
    const f = ind?.focus[key] ?? null;
    const parts = [year, year + 1].flatMap((y) => {
      const median = focusFor(f, y);
      return median === null ? [] : [`${y}: ${pct(median, 2)}`];
    });
    return f && parts.length
      ? `- ${label} esperado pelo mercado (Focus de ${formatIsoDate(f.date)}): ${parts.join("; ")}`
      : `- ${label} esperado pelo mercado (Focus): indisponível`;
  });
}

export function buildClaudeBrief(
  positions: BriefPosition[],
  indicators: MarketIndicators | null | undefined,
  today: Date,
): string {
  const relevant = positions.filter((p) => p.currentPct > 0 || p.targetPct > 0);
  const empty = !positions.some((p) => p.currentPct > 0);
  const date = today.toLocaleDateString("pt-BR");

  const gap = (p: BriefPosition) => {
    const d = p.targetPct - p.currentPct;
    if (Math.abs(d) < 0.05) return "na meta";
    return d > 0 ? `${pct(d)} abaixo da meta` : `${pct(-d)} acima da meta`;
  };

  return [
    `Hoje é ${date}. Sou investidor pessoa física no Brasil, com foco em renda passiva e dividendos e horizonte de 10 anos ou mais. Quero opções concretas de investimento, com histórico de rentabilidade e comparativos, para as classes da minha carteira.`,
    "",
    "## Indicadores (Banco Central)",
    reading("Selic meta, ao ano", indicators?.selic, (d) => `vigente em ${selicDate(d, today)}`),
    reading("CDI, ao ano", indicators?.cdi, (d) => `em ${formatIsoDate(d)}`),
    reading("IPCA acumulado", indicators?.ipca12m, ipcaPeriod),
    ...focusLines(indicators, today.getFullYear()),
    "",
    "## Minha carteira (percentual atual e meta por classe)",
    ...(empty ? ["Ainda não tenho nada investido; considere só as metas."] : []),
    ...relevant.map(
      (p) => `- ${ALLOCATION_CLASS_LABELS[p.cls]}: atual ${pct(p.currentPct)}, meta ${pct(p.targetPct)} (${gap(p)})`,
    ),
    "",
    "## O que eu quero",
    "1. Pesquise na web o cenário atual de cada classe acima: o que mudou recentemente, o que isso significa e os riscos.",
    "2. Priorize as classes abaixo da meta. Para cada uma, liste de 3 a 5 opções concretas (ações, FIIs, títulos públicos, CDB, LCI/LCA ou fundos, conforme a classe), com nome ou código e emissor.",
    "3. Para cada opção, traga: rentabilidade nominal e real (descontado o IPCA) em 12 meses, 3, 5 e 10 anos, quando existir histórico; comparação com o benchmark da classe (CDI, IPCA, Ibovespa, IFIX ou IMA-B); dividend yield e regularidade dos proventos, se houver; pior queda histórica; custos (taxa de administração, performance, custódia); liquidez e carência; tributação; e os principais riscos.",
    "4. Monte uma tabela comparando as opções dentro de cada classe e outra comparando as classes entre si, sempre pela rentabilidade líquida de imposto e real. Ao comparar isentas com tributadas (LCI/LCA com CDB, por exemplo), converta para a mesma base.",
    "5. Ao final, diga o que você priorizaria para um aporte novo e por quê, mostrando o critério usado e o que eu devo conferir antes de comprar. Deixe claro que é análise para eu decidir, não ordem de compra.",
    "",
    "## Regras",
    "- Use como fonte só órgãos oficiais (Banco Central, IBGE, Tesouro Nacional, Receita Federal, CVM, Anbima, Susep, B3) ou grandes veículos de economia. Para histórico de preço e proventos, prefira B3, Tesouro Transparente, CVM e o site de relações com investidores ou da gestora. Não use blogs, agregadores nem sites que você não reconheça.",
    "- Cite a fonte de cada número, com link e data de referência. Separe fato de opinião.",
    "- Não invente nem estime números. Se não achar um dado confiável, escreva \"não encontrado\" na célula e siga.",
    "- Rentabilidade passada não garante a futura: diga isso, e mostre também o período ruim, não só o melhor.",
    "- Não use \"melhor\" sem dizer segundo qual critério. Mostre os prós e os contras de cada opção.",
    "- Se algum indicador acima estiver diferente do que você encontrar, aponte a diferença.",
  ].join("\n");
}
