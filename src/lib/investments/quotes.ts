/**
 * Cotações da B3 (função `brapi-quotes`) comparadas com o preço cadastrado.
 * Lógica pura: não importa hook nem o cliente do Supabase.
 *
 * Só olha a cotação. Não calcula rentabilidade: a tabela de ativos não guarda a
 * data de cada compra, então não há como descontar o IPCA do período.
 */
import { getAssetPatrimony } from "./assetPatrimony";

export interface Quote {
  price: number;
  changePct: number | null;
  time: string | null;
}
export interface QuotesResponse {
  quotes: Record<string, Quote | null>;
  problem: "token" | null;
  fetchedAt: string;
}

// Mesma regra da função: 4 letras + 1 ou 2 dígitos.
const TICKER = /^[A-Z]{4}\d{1,2}$/;
const QUOTED_TYPES = new Set(["renda_variavel", "acoes", "etfs", "bdrs", "fiis"]);

export interface QuotableFields {
  id: string;
  name: string;
  ticker: string;
  asset_type: string;
  pricing_method: string | null;
  quantity: number;
  current_price: number;
  current_balance: number | null;
}

/** Ativos de bolsa com ticker da B3 e preço unitário: os que têm cotação. */
export function quotableAssets<T extends QuotableFields>(assets: T[]): T[] {
  return assets.filter(
    (a) => QUOTED_TYPES.has(a.asset_type) && a.pricing_method !== "total_balance" && TICKER.test(a.ticker.trim().toUpperCase()),
  );
}

/** Tickers únicos e ordenados, prontos para a função. */
export function quoteTickers(assets: QuotableFields[]): string[] {
  return [...new Set(quotableAssets(assets).map((a) => a.ticker.trim().toUpperCase()))].sort();
}

export interface QuoteRow {
  id: string;
  name: string;
  ticker: string;
  quantity: number;
  /** Preço que está cadastrado no ativo. */
  registered: number;
  /** Cotação do brapi, ou null. */
  quote: Quote | null;
  /** Cotação contra o cadastrado, em % (positivo = cadastro defasado para baixo). */
  gapPct: number | null;
  /** Patrimônio do ativo se usasse a cotação. */
  valueAtQuote: number | null;
  /** Patrimônio hoje, com o preço cadastrado. */
  valueRegistered: number;
}

export function quoteRows(assets: QuotableFields[], quotes: Record<string, Quote | null> | undefined): QuoteRow[] {
  return quotableAssets(assets).map((a) => {
    const quote = quotes?.[a.ticker.trim().toUpperCase()] ?? null;
    const registered = a.current_price;
    return {
      id: a.id,
      name: a.name,
      ticker: a.ticker.trim().toUpperCase(),
      quantity: a.quantity,
      registered,
      quote,
      gapPct: quote && registered > 0 ? ((quote.price - registered) / registered) * 100 : null,
      valueAtQuote: quote ? Math.round(quote.price * a.quantity * 100) / 100 : null,
      valueRegistered: getAssetPatrimony(a),
    };
  });
}

/** Aceita só a forma esperada; o resto vira null (a tela mostra "indisponível"). */
export function normalizeQuotes(raw: unknown): QuotesResponse | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { quotes?: unknown; problem?: unknown; fetchedAt?: unknown };
  if (!r.quotes || typeof r.quotes !== "object") return null;
  const quotes: Record<string, Quote | null> = {};
  for (const [k, v] of Object.entries(r.quotes as Record<string, unknown>)) {
    const q = v as Quote | null;
    quotes[k] = q && Number.isFinite(q.price) && q.price > 0
      ? { price: q.price, changePct: Number.isFinite(q.changePct) ? q.changePct : null, time: typeof q.time === "string" ? q.time : null }
      : null;
  }
  return { quotes, problem: r.problem === "token" ? "token" : null, fetchedAt: typeof r.fetchedAt === "string" ? r.fetchedAt : "" };
}
