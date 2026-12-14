/**
 * Aba Carteira: prazos de resgate, filtros, ordenação e percentuais.
 * Puro (sem banco e sem React), para rodar nos testes do CI.
 */
import { getAssetPatrimony, type PatrimonyFields } from "./assetPatrimony";

/** Custo de aquisição de um ativo. */
export const appliedValue = (a: { quantity: number; average_price: number }): number =>
  a.quantity * a.average_price;

export interface PortfolioAsset extends PatrimonyFields {
  id: string;
  asset_type: string;
  ticker: string;
  name: string;
  average_price: number;
  institution_id: string | null;
  liquidity: string | null;
  maturity_date: string | null;
}

export interface Totals {
  balance: number;
  applied: number;
  result: number;
  /** saldo ÷ aplicado − 1, em %. 0 quando não há aplicado. */
  yieldPct: number;
}

export function totalsOf(assets: PortfolioAsset[]): Totals {
  const balance = assets.reduce((s, a) => s + getAssetPatrimony(a), 0);
  const applied = assets.reduce((s, a) => s + appliedValue(a), 0);
  const result = balance - applied;
  return { balance, applied, result, yieldPct: applied > 0 ? (result / applied) * 100 : 0 };
}

export const shareOf = (value: number, total: number): number => (total > 0 ? (value / total) * 100 : 0);

const decimal = (n: number, digits: number) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Participação: "23,6%". */
export const formatShare = (n: number): string => `${decimal(n, 1)}%`;

/** Rentabilidade, sempre com sinal além da cor: "+29,02%", "−88,14%", "0,00%". */
export function formatYield(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${decimal(Math.abs(rounded), 2)}%`;
}

export const assetCountLabel = (n: number): string => `${n} ${n === 1 ? "ativo" : "ativos"}`;

export const NO_LIQUIDITY = "sem";

/** Chave do prazo de resgate: "D+2", "Vencimento", texto livre do cadastro ou "sem". */
export function liquidityKey(liquidity: string | null | undefined): string {
  const text = (liquidity ?? "").trim();
  if (!text) return NO_LIQUIDITY;
  const days = /^d\s*\+\s*(\d+)$/i.exec(text);
  if (days) return `D+${Number(days[1])}`;
  if (/^(no )?vencimento$/i.test(text)) return "Vencimento";
  return text;
}

export function liquidityLabel(key: string): string {
  if (key === NO_LIQUIDITY) return "Sem prazo";
  if (key === "Vencimento") return "No vencimento";
  const days = /^D\+(\d+)$/.exec(key);
  if (!days) return key;
  const n = Number(days[1]);
  if (n === 0) return "No mesmo dia";
  return n === 1 ? "Em 1 dia" : `Em ${n} dias`;
}

/** D+n em ordem crescente, depois vencimento, textos livres e, por último, sem prazo. */
function liquidityRank(key: string): number {
  const days = /^D\+(\d+)$/.exec(key);
  if (days) return Number(days[1]);
  if (key === "Vencimento") return 1e6;
  return key === NO_LIQUIDITY ? 3e6 : 2e6;
}

export interface LiquidityBucket {
  key: string;
  label: string;
  balance: number;
}

/** Só os prazos que existem na carteira: o cadastro aceita qualquer texto. */
export function liquidityBuckets(assets: PortfolioAsset[]): LiquidityBucket[] {
  const sums = new Map<string, number>();
  for (const a of assets) {
    const key = liquidityKey(a.liquidity);
    sums.set(key, (sums.get(key) ?? 0) + getAssetPatrimony(a));
  }
  return [...sums]
    .map(([key, balance]) => ({ key, label: liquidityLabel(key), balance }))
    .sort((a, b) => liquidityRank(a.key) - liquidityRank(b.key) || a.key.localeCompare(b.key, "pt-BR"));
}

export interface PortfolioFilters {
  type: string | null;
  institutionId: string | null;
  liquidity: string | null;
  query: string;
}

export const NO_FILTERS: PortfolioFilters = { type: null, institutionId: null, liquidity: null, query: "" };

export const hasFilters = (f: PortfolioFilters): boolean =>
  !!(f.type || f.institutionId || f.liquidity || f.query.trim());

/** Os quatro filtros se combinam (E). A busca olha ativo, nome e instituição. */
export function filterAssets<T extends PortfolioAsset>(
  assets: T[],
  filters: PortfolioFilters,
  institutionName: (id: string | null) => string,
): T[] {
  const q = filters.query.trim().toLowerCase();
  return assets.filter(
    (a) =>
      (!filters.type || a.asset_type === filters.type) &&
      (!filters.institutionId || a.institution_id === filters.institutionId) &&
      (!filters.liquidity || liquidityKey(a.liquidity) === filters.liquidity) &&
      (!q || [a.ticker, a.name, institutionName(a.institution_id)].some((v) => (v ?? "").toLowerCase().includes(q))),
  );
}

export type SortField = "name" | "maturity" | "applied" | "balance" | "yield";
export interface Sort {
  field: SortField;
  direction: "asc" | "desc";
}

/** Crescente → decrescente → sem ordem. */
export function nextSort(current: Sort | null, field: SortField): Sort | null {
  if (current?.field !== field) return { field, direction: "asc" };
  return current.direction === "asc" ? { field, direction: "desc" } : null;
}

export function sortAssets<T extends PortfolioAsset>(assets: T[], sort: Sort | null, title: (a: T) => string): T[] {
  if (!sort) return assets;
  const value: Record<SortField, (a: T) => string | number> = {
    name: title,
    maturity: (a) => a.maturity_date ?? "",
    applied: appliedValue,
    balance: getAssetPatrimony,
    yield: (a) => totalsOf([a]).yieldPct,
  };
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...assets].sort((x, y) => {
    const a = value[sort.field](x);
    const b = value[sort.field](y);
    const cmp = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR");
    return cmp * sign;
  });
}
