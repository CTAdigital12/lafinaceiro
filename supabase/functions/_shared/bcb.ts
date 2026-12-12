// Parsing e montagem de URL das APIs públicas do Banco Central.
//
// Lógica pura, sem `Deno` nem `fetch`: o vitest roda este arquivo (ver o glob em
// vitest.config.ts) e a função `bcb-indicators` só orquestra as chamadas.
//
// Fontes:
//  - SGS (api.bcb.gov.br): Selic meta (432), CDI anualizado (4389), IPCA
//    acumulado em 12 meses (13522). Datas em dd/mm/aaaa, valor como string.
//  - Olinda/Focus (ExpectativasMercadoAnuais): mediana das expectativas.

export const SGS_SERIES = { selic: 432, cdi: 4389, ipca12m: 13522 } as const;

const SGS_BASE = "https://api.bcb.gov.br/dados/serie/bcdata.sgs";
const FOCUS_BASE =
  "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais";

// Séries MENSAIS para o histórico dos benchmarks: CDI acumulado no mês (4391) e
// IPCA, variação mensal (433). `ultimos/N` aceita só até 20 pontos, então o
// histórico vai por intervalo de datas. O mês corrente do CDI vem PARCIAL; quem
// usa a série alinha pelos meses que as duas têm (ver benchmarkHistory.ts).
export const SGS_MONTHLY = { cdi: 4391, ipca: 433 } as const;

export function sgsFromYearUrl(serie: number, fromYear: number): string {
  return `${SGS_BASE}.${serie}/dados?formato=json&dataInicial=01/01/${fromYear}`;
}

export function sgsUrl(serie: number): string {
  return `${SGS_BASE}.${serie}/dados/ultimos/1?formato=json`;
}

// A Olinda rejeita o filtro quando `$`/aspas passam por um encoder que troca a
// forma esperada (`Edm.Boolean and Edm.String are not compatible`). Esta forma,
// com %20 e %27, foi validada contra o serviço real.
export function focusUrl(indicador: "IPCA" | "Selic"): string {
  const filter = `Indicador%20eq%20%27${indicador}%27%20and%20baseCalculo%20eq%200`;
  // Os 3 anos seguintes têm, cada um, a leitura mais recente: pedimos folga
  // para o caso de a última reunião trazer menos anos que o normal.
  return `${FOCUS_BASE}?$filter=${filter}&$orderby=Data%20desc&$top=12&$format=json&$select=Data,DataReferencia,Mediana`;
}

export interface Reading {
  /** Data da leitura, ISO (aaaa-mm-dd). */
  date: string;
  /** Percentual ao ano (ou acumulado em 12 meses, no caso do IPCA). */
  value: number;
}

// "08/12/2026" -> "2026-12-08". Devolve null para qualquer outra forma.
export function brDateToIso(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// Última leitura de uma série SGS. Fail-closed: qualquer desvio vira null, e
// nunca um número inventado.
export function parseSgsLatest(payload: unknown): Reading | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  const last = payload[payload.length - 1] as { data?: unknown; valor?: unknown } | null;
  const date = brDateToIso(last?.data);
  // `Number("")` é 0: um valor vazio não pode virar "0% a.a.".
  const raw = typeof last?.valor === "string" ? last.valor.trim() : "";
  const value = raw === "" ? NaN : Number(raw.replace(",", "."));
  return date && Number.isFinite(value) ? { date, value } : null;
}

// Série mensal inteira, em ordem de data. Linha inválida é descartada (nunca
// vira 0%); data repetida fica com a última; sem nenhuma linha válida, null.
export function parseSgsMonthly(payload: unknown): Reading[] | null {
  if (!Array.isArray(payload)) return null;
  const byDate = new Map<string, number>();
  for (const row of payload) {
    const r = row as { data?: unknown; valor?: unknown } | null;
    const date = brDateToIso(r?.data);
    const raw = typeof r?.valor === "string" ? r.valor.trim() : "";
    const value = raw === "" ? NaN : Number(raw.replace(",", "."));
    if (date && Number.isFinite(value)) byDate.set(date, value);
  }
  if (byDate.size === 0) return null;
  return [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, value]) => ({ date, value }));
}

export interface FocusYear {
  year: number;
  /** Mediana da expectativa, % (a.a.). */
  median: number;
}

export interface FocusReading {
  /** Data da pesquisa Focus usada, ISO. */
  date: string;
  years: FocusYear[];
}

// Só os anos da pesquisa mais recente, ordenados. Misturar duas pesquisas daria
// uma curva que nunca existiu.
export function parseFocus(payload: unknown): FocusReading | null {
  const rows = (payload as { value?: unknown } | null)?.value;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const valid = rows.flatMap((r) => {
    const row = r as { Data?: unknown; DataReferencia?: unknown; Mediana?: unknown };
    const year = Number(row.DataReferencia);
    const median = Number(row.Mediana);
    if (typeof row.Data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.Data)) return [];
    if (!Number.isInteger(year) || !Number.isFinite(median)) return [];
    return [{ date: row.Data, year, median }];
  });
  if (valid.length === 0) return null;

  const latest = valid.reduce((d, r) => (r.date > d ? r.date : d), valid[0].date);
  const years = valid
    .filter((r) => r.date === latest)
    .map(({ year, median }) => ({ year, median }))
    .sort((a, b) => a.year - b.year);
  return { date: latest, years };
}

export interface Indicators {
  selic: Reading | null;
  cdi: Reading | null;
  ipca12m: Reading | null;
  focus: { ipca: FocusReading | null; selic: FocusReading | null };
  /** Séries mensais (CDI no mês, IPCA no mês), em %, ordenadas por data. */
  history: { cdi: Reading[] | null; ipca: Reading[] | null };
  /** Quando a função consultou o BCB (ISO com hora). */
  fetchedAt: string;
}
