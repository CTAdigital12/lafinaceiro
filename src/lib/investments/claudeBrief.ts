/**
 * Texto que o usuário copia e cola no Claude para analisar o mercado.
 * Lógica pura: não importa hook nem o cliente do Supabase.
 *
 * Privacidade: o texto sai do app, então leva SÓ percentuais por classe, metas
 * e indicadores públicos. Nada de valor em reais, nome de ativo, banco ou dado
 * pessoal — por isso a função lê apenas `cls`, `currentPct` e `targetPct`.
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

  return [
    `Hoje é ${date}. Sou investidor pessoa física no Brasil e quero uma análise do mercado para as classes da minha carteira.`,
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
      (p) => `- ${ALLOCATION_CLASS_LABELS[p.cls]}: atual ${pct(p.currentPct)}, meta ${pct(p.targetPct)}`,
    ),
    "",
    "## O que eu quero",
    "1. Pesquise na web as notícias e decisões recentes que afetam essas classes.",
    "2. Para cada classe, diga o que mudou, o que isso significa e quais são os riscos.",
    "3. Compare o cenário com as minhas metas e diga se há motivo para revê-las, com argumentos a favor e contra.",
    "4. Ao falar de rentabilidade, mostre sempre o ganho real, descontado o IPCA, e considere impostos e liquidez.",
    "",
    "## Regras",
    "- Analise por classe de ativo. Não indique ações, fundos, títulos ou emissores específicos.",
    "- Use como fonte só órgãos oficiais (Banco Central, IBGE, Tesouro Nacional, Receita Federal, CVM, Susep, B3, Câmara, Senado) ou grandes veículos de economia. Não use blogs, agregadores nem sites que você não reconheça.",
    "- Cite a fonte de cada afirmação, com link e data. Separe fato de opinião.",
    "- Se uma informação só aparecer fora dessas fontes, deixe-a de fora ou avise que não foi confirmada.",
    "- Se não encontrar informação confiável ou recente, diga isso. Não estime números sem avisar.",
    "- Se algum indicador acima estiver diferente do que você encontrar, aponte a diferença.",
  ].join("\n");
}
