// Cotações da B3 via brapi.dev: ticker, URL e parsing.
//
// Lógica pura, sem `Deno` nem `fetch`: o vitest roda este arquivo (glob em
// vitest.config.ts) e a função `brapi-quotes` só orquestra as chamadas.

const BASE = "https://brapi.dev/api/quote";

/** Máximo de tickers por chamada: a função não pode virar proxy aberto do brapi. */
export const MAX_TICKERS = 20;

// Código de negociação da B3: 4 letras + 1 ou 2 dígitos (PETR4, HGLG11, AAPL34).
// Fracionário (sufixo F) e cripto ficam de fora de propósito.
const TICKER = /^[A-Z]{4}\d{1,2}$/;

/** Ticker em maiúsculas e sem espaços, ou null se não for um código da B3. */
export function normalizeTicker(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().toUpperCase();
  return TICKER.test(t) ? t : null;
}

/** Lista limpa: só tickers válidos, sem repetição, no máximo MAX_TICKERS. */
export function cleanTickers(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const r of raw) {
    const t = normalizeTicker(r);
    if (t) out.add(t);
    if (out.size >= MAX_TICKERS) break;
  }
  return [...out];
}

// Uma chamada por ticker: o limite de ativos por requisição varia por plano do
// brapi, e uma chamada só falha inteira quando um ticker é desconhecido.
export function quoteUrl(ticker: string): string {
  return `${BASE}/${ticker}`;
}

export interface Quote {
  /** Cotação, em reais. */
  price: number;
  /** Variação do dia, em %. */
  changePct: number | null;
  /** Momento da cotação (ISO). */
  time: string | null;
}

/** Cotação de `ticker` dentro da resposta do brapi, ou null. Fail-closed. */
export function parseQuote(payload: unknown, ticker: string): Quote | null {
  const results = (payload as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return null;
  const row = results.find((r) => (r as { symbol?: unknown })?.symbol === ticker) as
    | { regularMarketPrice?: unknown; regularMarketChangePercent?: unknown; regularMarketTime?: unknown; currency?: unknown }
    | undefined;
  if (!row) return null;
  if (row.currency !== undefined && row.currency !== "BRL") return null;

  const price = row.regularMarketPrice;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  const change = row.regularMarketChangePercent;
  const time = row.regularMarketTime;
  return {
    price,
    changePct: typeof change === "number" && Number.isFinite(change) ? change : null,
    time: typeof time === "string" && !Number.isNaN(Date.parse(time)) ? time : null,
  };
}

/** Resposta da função `brapi-quotes`. */
export interface QuotesResponse {
  /** Um item por ticker pedido; null quando o brapi não trouxe cotação. */
  quotes: Record<string, Quote | null>;
  /** "token" quando o brapi recusou a chave (401/403): a tela avisa. */
  problem: "token" | null;
  fetchedAt: string;
}
