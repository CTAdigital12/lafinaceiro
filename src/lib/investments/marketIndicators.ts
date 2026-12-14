/**
 * Indicadores do Banco Central devolvidos pela edge function `bcb-indicators`.
 * Lógica pura: não importa hook nem o cliente do Supabase.
 *
 * O contrato espelha `supabase/functions/_shared/bcb.ts`; a edge function é o
 * lado que valida, aqui só se confere a forma de novo antes de mostrar.
 */
export interface Reading {
  date: string;
  value: number;
}
export interface FocusYear {
  year: number;
  median: number;
}
export interface FocusReading {
  date: string;
  years: FocusYear[];
}
export interface MarketIndicators {
  selic: Reading | null;
  cdi: Reading | null;
  ipca12m: Reading | null;
  focus: { ipca: FocusReading | null; selic: FocusReading | null };
  /** Séries mensais (% no mês), em ordem de data; o mês corrente do CDI pode ser parcial. */
  history: { cdi: Reading[] | null; ipca: Reading[] | null };
  fetchedAt: string;
  /**
   * Campos que o Banco Central não devolveu agora e vieram do último acesso:
   * campo -> quando aquele número foi obtido (ISO com hora).
   */
  stale?: Partial<Record<IndicatorKey, string>>;
}

export type IndicatorKey = "selic" | "cdi" | "ipca12m" | "focusIpca" | "focusSelic" | "historyCdi" | "historyIpca";

const isReading = (r: unknown): r is Reading =>
  !!r && typeof (r as Reading).date === "string" && Number.isFinite((r as Reading).value);

const asFocus = (f: unknown): FocusReading | null => {
  const x = f as FocusReading | null;
  if (!x || typeof x.date !== "string" || !Array.isArray(x.years)) return null;
  const years = x.years.filter((y) => Number.isInteger(y?.year) && Number.isFinite(y?.median));
  return years.length ? { date: x.date, years } : null;
};

const asSeries = (v: unknown): Reading[] | null => {
  if (!Array.isArray(v)) return null;
  const rows = v.filter(isReading).sort((a, b) => (a.date < b.date ? -1 : 1));
  return rows.length ? rows : null;
};

/** Aceita só o que tem a forma esperada; o resto vira null (a tela mostra "indisponível"). */
export function normalizeIndicators(raw: unknown): MarketIndicators | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const focus = (r.focus ?? {}) as Record<string, unknown>;
  return {
    selic: isReading(r.selic) ? r.selic : null,
    cdi: isReading(r.cdi) ? r.cdi : null,
    ipca12m: isReading(r.ipca12m) ? r.ipca12m : null,
    focus: { ipca: asFocus(focus.ipca), selic: asFocus(focus.selic) },
    // Função ainda não publicada com as séries: `history` ausente vira null, sem quebrar.
    history: {
      cdi: asSeries((r.history as Record<string, unknown> | undefined)?.cdi),
      ipca: asSeries((r.history as Record<string, unknown> | undefined)?.ipca),
    },
    fetchedAt: typeof r.fetchedAt === "string" ? r.fetchedAt : "",
  };
}

/** Depois disso o número guardado deixa de ser mostrado. */
export const MAX_STALE_DAYS = 90;

/**
 * Completa o que faltou na consulta de agora com o último valor obtido.
 * `fresh` null = a consulta inteira falhou. O número guardado mantém a data em
 * que foi obtido, mesmo que sobreviva a várias falhas seguidas.
 */
export function withLastKnown(
  fresh: MarketIndicators | null,
  last: MarketIndicators | null,
  now: Date,
): MarketIndicators | null {
  if (!last) return fresh;
  const stale: NonNullable<MarketIndicators["stale"]> = {};
  const pick = <T>(key: IndicatorKey, current: T | null | undefined, previous: T | null): T | null => {
    if (current) return current;
    const since = last.stale?.[key] ?? last.fetchedAt;
    const age = now.getTime() - Date.parse(since);
    // `!(<=)` também descarta data inválida (NaN).
    if (!previous || !(age <= MAX_STALE_DAYS * 86_400_000)) return null;
    stale[key] = since;
    return previous;
  };
  const merged: MarketIndicators = {
    selic: pick("selic", fresh?.selic, last.selic),
    cdi: pick("cdi", fresh?.cdi, last.cdi),
    ipca12m: pick("ipca12m", fresh?.ipca12m, last.ipca12m),
    focus: {
      ipca: pick("focusIpca", fresh?.focus.ipca, last.focus.ipca),
      selic: pick("focusSelic", fresh?.focus.selic, last.focus.selic),
    },
    history: {
      cdi: pick("historyCdi", fresh?.history.cdi, last.history.cdi),
      ipca: pick("historyIpca", fresh?.history.ipca, last.history.ipca),
    },
    fetchedAt: fresh?.fetchedAt || now.toISOString(),
  };
  return Object.keys(stale).length ? { ...merged, stale } : merged;
}

/** Lê o que foi guardado no navegador; conteúdo estragado vira null. */
export function parseStored(text: string | null): MarketIndicators | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as { stale?: MarketIndicators["stale"] };
    const ind = normalizeIndicators(raw);
    return ind && raw.stale ? { ...ind, stale: raw.stale } : ind;
  } catch {
    return null;
  }
}

/** Data local (dd/mm/aaaa) em que um número guardado foi obtido. */
export const obtainedOn = (since: string) => new Date(since).toLocaleDateString("pt-BR");

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "13,75% a.a." — pt-BR, 2 casas. */
export const formatRate = (v: number) => `${v.toFixed(2).replace(".", ",")}% a.a.`;

/** "2026-11" ou "2026-11-01" -> "nov/2026". */
export const monthLabel = (iso: string) => {
  const [year, month] = iso.split("-");
  return `${MONTHS[Number(month) - 1]}/${year}`;
};

/** "2026-12-08" -> "08/12/2026". */
export const formatIsoDate = (iso: string) => iso.split("-").reverse().join("/");

/**
 * IPCA em 12 meses: o BC data a leitura no dia 1º do mês de referência, então
 * "2026-10-01" é o acumulado até outubro, não um número daquele dia.
 */
export const ipcaPeriod = (iso: string) => {
  const [year, month] = iso.split("-");
  return `12 meses até ${MONTHS[Number(month) - 1]}/${year}`;
};

/**
 * Selic meta: o BC preenche a série até a próxima reunião do Copom, então a
 * última leitura pode ter data futura. A taxa mostrada é a que vale hoje.
 */
export const selicDate = (iso: string, today: Date) => {
  const local = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  return formatIsoDate(iso < local ? iso : local);
};

/** Mediana do Focus de um ano, ou null se a pesquisa não trouxe esse ano. */
export const focusFor = (f: FocusReading | null, year: number): number | null =>
  f?.years.find((y) => y.year === year)?.median ?? null;
