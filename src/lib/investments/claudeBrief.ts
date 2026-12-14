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
import { benchmarkWindows, type BenchmarkWindow } from "./benchmarkHistory";
import {
  focusFor,
  formatIsoDate,
  ipcaPeriod,
  monthLabel,
  obtainedOn,
  selicDate,
  type MarketIndicators,
  type Reading,
} from "./marketIndicators";

export type BriefPosition = Pick<ClassPosition, "cls" | "currentPct" | "targetPct">;

/** Desvio abaixo do qual a classe é tratada como "na meta". */
const NEAR_TARGET_PP = 2;

const pct = (n: number, digits = 1) => `${n.toFixed(digits).replace(".", ",")}%`;

const staleNote = (since: string | undefined) =>
  since ? ` [desatualizado: obtido em ${obtainedOn(since)}; o Banco Central não respondeu agora]` : "";

const reading = (label: string, r: Reading | null | undefined, when: (iso: string) => string, since?: string) =>
  r ? `- ${label}: ${pct(r.value, 2)} (${when(r.date)})${staleNote(since)}` : `- ${label}: indisponível`;

function focusLines(ind: MarketIndicators | null | undefined, year: number): string[] {
  return (["ipca", "selic"] as const).map((key) => {
    const label = key === "ipca" ? "IPCA" : "Selic";
    const f = ind?.focus[key] ?? null;
    const parts = [year, year + 1].flatMap((y) => {
      const median = focusFor(f, y);
      return median === null ? [] : [`${y}: ${pct(median, 2)}`];
    });
    const since = ind?.stale?.[key === "ipca" ? "focusIpca" : "focusSelic"];
    return f && parts.length
      ? `- ${label} esperado pelo mercado (Focus de ${formatIsoDate(f.date)}): ${parts.join("; ")}${staleNote(since)}`
      : `- ${label} esperado pelo mercado (Focus): indisponível`;
  });
}

const windowName = (months: number) => (months === 12 ? "12 meses" : `${months / 12} anos`);

function historyLines(ind: MarketIndicators | null | undefined): string[] {
  const rows = benchmarkWindows(ind?.history);
  if (rows.length === 0) return ["- indisponível"];
  const line = (w: BenchmarkWindow) =>
    w.months === 12
      ? `- ${windowName(w.months)} (${monthLabel(w.from)} a ${monthLabel(w.to)}): CDI ${pct(w.cdi, 2)}, IPCA ${pct(w.ipca, 2)}, CDI real ${pct(w.cdiReal, 2)}`
      : `- ${windowName(w.months)} (${monthLabel(w.from)} a ${monthLabel(w.to)}): CDI acumulado ${pct(w.cdi, 1)} (${pct(w.cdiYearly, 2)} a.a.), IPCA acumulado ${pct(w.ipca, 1)} (${pct(w.ipcaYearly, 2)} a.a.), CDI real ${pct(w.cdiRealYearly, 2)} a.a.`;
  const since = [ind?.stale?.historyCdi, ind?.stale?.historyIpca].filter((s): s is string => !!s).sort()[0];
  return [...rows.map(line), ...(since ? [`- Séries${staleNote(since)}`] : [])];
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
    // Abaixo de 2 pontos não vale uma análise própria: conta como "na meta".
    if (Math.abs(d) < NEAR_TARGET_PP) return "praticamente na meta";
    return d > 0 ? `${pct(d)} abaixo da meta` : `${pct(-d)} acima da meta`;
  };

  return [
    `Hoje é ${date}. Sou investidor pessoa física no Brasil, com foco em renda passiva e dividendos e horizonte de 10 anos ou mais. Quero opções concretas de investimento, com histórico de rentabilidade e comparativos, para as classes da minha carteira.`,
    "",
    "## Indicadores (Banco Central)",
    reading("Selic meta, ao ano", indicators?.selic, (d) => `vigente em ${selicDate(d, new Date(indicators?.stale?.selic ?? today))}`, indicators?.stale?.selic),
    reading("CDI, ao ano", indicators?.cdi, (d) => `em ${formatIsoDate(d)}`, indicators?.stale?.cdi),
    reading("IPCA acumulado", indicators?.ipca12m, ipcaPeriod, indicators?.stale?.ipca12m),
    ...focusLines(indicators, today.getFullYear()),
    "",
    "## Histórico dos benchmarks (calculado por mim com as séries mensais do Banco Central, antes de imposto)",
    ...historyLines(indicators),
    "Use estes números como benchmark de CDI e IPCA e não os refaça. O histórico de cada ativo você busca.",
    "",
    "## Minha carteira (percentual atual e meta por classe)",
    ...(empty ? ["Ainda não tenho nada investido; considere só as metas."] : []),
    ...relevant.map(
      (p) => `- ${ALLOCATION_CLASS_LABELS[p.cls]}: atual ${pct(p.currentPct)}, meta ${pct(p.targetPct)} (${gap(p)})`,
    ),
    "",
    "## O que eu quero",
    "1. Pesquise na web o cenário atual de cada classe acima: o que mudou recentemente, o que isso significa e os riscos.",
    "2. Priorize as classes abaixo da meta por 2 pontos ou mais; as \"praticamente na meta\" só precisam de uma linha. Para cada uma das priorizadas, liste de 3 a 5 opções concretas (ações, FIIs, títulos públicos, CDB, LCI/LCA ou fundos, conforme a classe), com nome ou código e emissor.",
    "3. Para cada opção, traga: rentabilidade nominal e real (descontado o IPCA) em 12 meses, 3, 5 e 10 anos, quando existir histórico; comparação com o benchmark da classe (CDI, IPCA, Ibovespa, IFIX ou IMA-B); dividend yield e regularidade dos proventos, se houver; pior queda histórica; custos (taxa de administração, performance, custódia); liquidez e carência; tributação; e os principais riscos.",
    "4. Monte uma tabela comparando as opções dentro de cada classe e outra comparando as classes entre si, sempre pela rentabilidade líquida de imposto e real. Ao comparar isentas com tributadas, converta para a mesma base.",
    "5. Compare LCI/LCA com CDB: diga a partir de quantos % do CDI uma LCI/LCA compensa contra um CDB de 100% e de 105% do CDI, hoje (isenta) e para emissões de 2027 em diante (com 5% de IR), se a regra estiver vigente ou sancionada.",
    "6. Para as classes acima da meta, não suponha qual produto eu tenho. Liste o que eu devo conferir antes de sair: imposto no resgate, come-cotas, carência, prazo de cotização, multa e custos.",
    "7. Ao final, diga o que você priorizaria para um aporte novo e por quê, mostrando o critério usado e o que eu devo conferir antes de comprar. Deixe claro que é análise para eu decidir, não ordem de compra.",
    "8. Escreva o resumo por último, depois das tabelas, e confira cada número dele com elas. Mostre o resumo no topo do relatório.",
    "",
    "## Regras de cálculo",
    "- Para taxa futura (renda fixa, projeção), deflacione pelo IPCA esperado do Focus para o próximo ano, e diga qual usou. O IPCA de 12 meses serve só para retorno que já aconteceu.",
    "- Use a alíquota de IR do meu horizonte (renda fixa acima de 720 dias: 15%) e diga qual usou. Se comparar outro prazo, mostre à parte e use a alíquota daquele prazo: 12 meses (361 a 720 dias) paga 17,5%, não 15%.",
    "- Taxa ou dado que você não confirmou em fonte permitida é hipótese, não fato. Mostre-o à parte, num cenário rotulado como hipotético, e não o use como critério da ordem de prioridade nem o chame de \"taxa contratada\". A prioridade só pode se apoiar em dado confirmado e datado.",
    "- Não use valor em reais de patrimônio ou aporte, nem invente um. Se quiser simular, use percentuais.",
    "- Mostre a conta (fórmula e entradas) das taxas líquidas e reais, para eu conferir.",
    "",
    "## Regras de fonte",
    "- Use como fonte só órgãos oficiais (Banco Central, IBGE, Tesouro Nacional, Receita Federal, CVM, Anbima, Susep, B3) ou grandes veículos de economia. Para histórico de preço e proventos, prefira B3, Tesouro Transparente, CVM e o site de relações com investidores ou da gestora. Não use blogs, agregadores nem sites que você não reconheça.",
    "- Cite a fonte de cada número, com link e data de referência. Separe fato de opinião.",
    "- Marque como \"defasado\" qualquer dado com mais de 90 dias e diga a data.",
    "- Não invente nem estime números. Se não achar um dado confiável, escreva \"não encontrado\" na célula e siga.",
    "- Nunca abandone o relatório por falta de dados: preencha o que achar, marque o resto como \"não encontrado\" e entregue todas as seções.",
    "- Rentabilidade passada não garante a futura: diga isso, e mostre também o período ruim, não só o melhor.",
    "- Não use \"melhor\" sem dizer segundo qual critério. Mostre os prós e os contras de cada opção.",
    "- Se algum indicador acima estiver diferente do que você encontrar, aponte a diferença.",
    "- Inclua uma seção \"Divergências e incertezas\": o que as fontes contradizem entre si (taxas, regras de imposto, datas) e o que ainda depende de sanção ou regulamentação.",
  ].join("\n");
}
