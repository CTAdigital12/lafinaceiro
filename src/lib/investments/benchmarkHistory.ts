/**
 * Histórico dos benchmarks (CDI e IPCA) em 12 meses, 3, 5 e 10 anos, calculado
 * a partir das séries mensais do Banco Central. Lógica pura e determinística:
 * não lê banco nem API, só recebe as séries.
 *
 * Por que aqui e não pela IA: as respostas dos assistentes deixavam este
 * histórico vazio ("não encontrado") ou o buscavam em agregadores. O cálculo é
 * aritmética sobre dado público, então o app entrega pronto.
 *
 * Cuidados:
 *  - O mês corrente do CDI vem PARCIAL (acumulado até o dia). A janela termina
 *    no último mês que as DUAS séries têm, e esse é o mês mais recente fechado.
 *  - A janela precisa de N meses CONSECUTIVOS. Falta de mês, ou série curta,
 *    deixa a janela de fora; nunca se completa com estimativa.
 *  - Real = (1 + CDI) / (1 + IPCA) - 1, sobre o mesmo período. É retorno bruto de
 *    imposto: CDB, LCI e Tesouro pagam IR por cima, o CDI de referência não.
 */
import type { MarketIndicators, Reading } from "./marketIndicators";

export const BENCHMARK_WINDOWS = [12, 36, 60, 120] as const;
export type BenchmarkMonths = (typeof BENCHMARK_WINDOWS)[number];

export interface BenchmarkWindow {
  months: BenchmarkMonths;
  /** Primeiro e último mês da janela, "aaaa-mm". */
  from: string;
  to: string;
  /** Acumulado no período, em %. */
  cdi: number;
  ipca: number;
  cdiReal: number;
  /** Equivalente anual (CAGR), em %. Igual ao acumulado em 12 meses. */
  cdiYearly: number;
  ipcaYearly: number;
  cdiRealYearly: number;
}

const monthKey = (iso: string) => iso.slice(0, 7);
const monthIndex = (key: string) => Number(key.slice(0, 4)) * 12 + (Number(key.slice(5, 7)) - 1);

const accumulate = (rates: number[]) => (rates.reduce((acc, r) => acc * (1 + r / 100), 1) - 1) * 100;
const yearly = (accPct: number, months: number) => ((1 + accPct / 100) ** (12 / months) - 1) * 100;

/** Janelas que a base de dados completa; as demais não aparecem. */
export function benchmarkWindows(history: MarketIndicators["history"] | null | undefined): BenchmarkWindow[] {
  if (!history?.cdi || !history.ipca) return [];

  const toMap = (rows: Reading[]) => new Map(rows.map((r) => [monthKey(r.date), r.value]));
  const cdi = toMap(history.cdi);
  const ipca = toMap(history.ipca);
  const common = [...cdi.keys()].filter((k) => ipca.has(k)).sort();
  if (common.length === 0) return [];

  const out: BenchmarkWindow[] = [];
  for (const months of BENCHMARK_WINDOWS) {
    if (common.length < months) continue;
    const slice = common.slice(-months);
    // Consecutivos: o último menos o primeiro tem de dar exatamente months - 1.
    if (monthIndex(slice[months - 1]) - monthIndex(slice[0]) !== months - 1) continue;

    const cdiAcc = accumulate(slice.map((k) => cdi.get(k) as number));
    const ipcaAcc = accumulate(slice.map((k) => ipca.get(k) as number));
    const realAcc = ((1 + cdiAcc / 100) / (1 + ipcaAcc / 100) - 1) * 100;
    out.push({
      months,
      from: slice[0],
      to: slice[months - 1],
      cdi: cdiAcc,
      ipca: ipcaAcc,
      cdiReal: realAcc,
      cdiYearly: yearly(cdiAcc, months),
      ipcaYearly: yearly(ipcaAcc, months),
      cdiRealYearly: yearly(realAcc, months),
    });
  }
  return out;
}
