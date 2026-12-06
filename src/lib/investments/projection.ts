/**
 * Projeção de rentabilidade em 3 cenários, com o lucro REAL (descontado o IPCA).
 *
 * Pura e determinística: não lê banco nem API. Quem chama passa o patrimônio
 * por classe, o aporte mensal e CDI/IPCA (vindos de `bcb-indicators`).
 *
 * Isto é uma SIMULAÇÃO com premissas simples, não uma previsão:
 *  - taxas constantes no horizonte inteiro (CDI e IPCA de hoje);
 *  - renda fixa = % do CDI, já líquida de IR de forma aproximada;
 *  - renda variável com taxa nominal fixa de premissa (não há série pública);
 *  - título de capitalização, saldo em corretora e cripto: 0% (não projetamos);
 *  - aporte no fim de cada mês, dividido pelas metas (ou pelo peso atual).
 *
 * Lucro real = quanto o patrimônio supera o MESMO dinheiro rendendo só o IPCA,
 * em reais de hoje. Positivo = ganhou da inflação.
 */
import { ALLOCATION_CLASSES, targetsAreValid, type AllocationClass, type ClassTotals, type Targets } from "./allocation";

export const SCENARIOS = ["conservador", "base", "otimista"] as const;
export type Scenario = (typeof SCENARIOS)[number];
export const SCENARIO_LABELS: Record<Scenario, string> = { conservador: "Conservador", base: "Base", otimista: "Otimista" };

/** Deslocamento da taxa nominal (p.p. ao ano) em cada cenário. */
export const SCENARIO_SPREAD_PP: Record<Scenario, number> = { conservador: -2, base: 0, otimista: 2 };

/** Renda fixa: fração do CDI (líquida de IR, aproximada). */
export const CDI_FRACTION: Partial<Record<AllocationClass, number>> = {
  tesouro_cdb: 0.85,
  lci_lca: 0.9,
  fundos: 0.8,
};

/** Renda variável: taxa nominal ao ano (%), premissa fixa. */
export const VARIABLE_RATES: Partial<Record<AllocationClass, number>> = { acoes: 11, fiis: 9 };

export const HORIZON_YEARS = 10;
export const REPORT_YEARS = [1, 5, 10] as const;

export interface ProjectionInput {
  totals: ClassTotals;
  targets: Targets;
  /** Aporte mensal em reais. */
  monthly: number;
  /** CDI atual, % a.a. */
  cdi: number;
  /** IPCA esperado, % a.a. */
  ipca: number;
}

export interface YearPoint {
  year: number;
  /** Patrimônio nominal, em reais (2 casas). */
  value: number;
  /** Total que saiu do bolso: patrimônio inicial + aportes. */
  invested: number;
  /** O mesmo dinheiro rendendo só o IPCA (a linha do IPCA no gráfico). */
  ipcaLine: number;
  /** Lucro nominal: value − invested. */
  profit: number;
  /** Lucro real, em reais de hoje: (value − ipcaLine) / (1+IPCA)^ano. */
  realProfit: number;
}

export type ProjectionResult = Record<Scenario, YearPoint[]>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const monthlyRate = (annualPct: number) => Math.pow(1 + annualPct / 100, 1 / 12) - 1;

/** Taxa nominal anual (%) de uma classe num cenário. Classe sem taxa fica em 0 em todos. */
export function classRate(cls: AllocationClass, scenario: Scenario, cdi: number): number {
  const frac = CDI_FRACTION[cls];
  const base = frac !== undefined ? cdi * frac : VARIABLE_RATES[cls] ?? 0;
  return base > 0 ? Math.max(0, base + SCENARIO_SPREAD_PP[scenario]) : 0;
}

/** Como o aporte mensal se reparte entre as classes (soma 1), ou null se não há base. */
export function contributionWeights(totals: ClassTotals, targets: Targets): Record<AllocationClass, number> | null {
  const sum = (w: Record<AllocationClass, number>) => ALLOCATION_CLASSES.reduce((s, c) => s + w[c], 0);
  const raw = targetsAreValid(targets) ? targets : totals;
  const total = sum(raw);
  if (total <= 0) return null;
  return Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, raw[c] / total])) as Record<AllocationClass, number>;
}

export function projectScenario(input: ProjectionInput, scenario: Scenario): YearPoint[] {
  const { totals, targets, monthly, cdi, ipca } = input;
  const weights = contributionWeights(totals, targets);
  const rates = Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, monthlyRate(classRate(c, scenario, cdi))])) as Record<AllocationClass, number>;
  const balances = { ...totals };
  const initial = ALLOCATION_CLASSES.reduce((s, c) => s + totals[c], 0);
  const mIpca = monthlyRate(ipca);

  let ipcaLine = initial;
  let invested = initial;
  const points: YearPoint[] = [
    { year: 0, value: round2(initial), invested: round2(initial), ipcaLine: round2(initial), profit: 0, realProfit: 0 },
  ];

  for (let m = 1; m <= HORIZON_YEARS * 12; m++) {
    for (const c of ALLOCATION_CLASSES) {
      balances[c] = balances[c] * (1 + rates[c]) + (weights ? monthly * weights[c] : 0);
    }
    ipcaLine = ipcaLine * (1 + mIpca) + monthly;
    invested += monthly;

    if (m % 12 === 0) {
      const year = m / 12;
      const value = ALLOCATION_CLASSES.reduce((s, c) => s + balances[c], 0);
      points.push({
        year,
        value: round2(value),
        invested: round2(invested),
        ipcaLine: round2(ipcaLine),
        profit: round2(value - invested),
        realProfit: round2((value - ipcaLine) / Math.pow(1 + ipca / 100, year)),
      });
    }
  }
  return points;
}

/** `null` quando não há patrimônio nem aporte para projetar. */
export function projectAll(input: ProjectionInput): ProjectionResult | null {
  const hasMoney = ALLOCATION_CLASSES.some((c) => input.totals[c] > 0) || input.monthly > 0;
  if (!hasMoney || !Number.isFinite(input.cdi) || !Number.isFinite(input.ipca)) return null;
  return Object.fromEntries(SCENARIOS.map((s) => [s, projectScenario(input, s)])) as ProjectionResult;
}
