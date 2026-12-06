import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { cleanTickers, parseQuote, quoteUrl, type Quote, type QuotesResponse } from "../_shared/brapi.ts";

// Cotações da B3 via brapi.dev.
//
// A chave (secret BRAPI_TOKEN) fica só aqui, nunca no navegador, e vai no
// cabeçalho Authorization, não na URL (URL vai para log). verify_jwt = true
// (config.toml) e o limite de tickers por chamada impedem o uso como proxy
// aberto. Falha por ticker vira null; nunca devolvemos preço que não veio do
// brapi.

const TIMEOUT_MS = 8000;

async function fetchOne(ticker: string, token: string): Promise<{ quote: Quote | null; badToken: boolean }> {
  try {
    const res = await fetch(quoteUrl(ticker), {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) return { quote: null, badToken: true };
    if (!res.ok) return { quote: null, badToken: false };
    return { quote: parseQuote(await res.json(), ticker), badToken: false };
  } catch {
    return { quote: null, badToken: false };
  }
}

serve(async (req) => {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const token = Deno.env.get("BRAPI_TOKEN");
  if (!token) return json({ error: "BRAPI_TOKEN não configurado neste projeto." }, 500);

  let body: { tickers?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Corpo inválido." }, 400);
  }

  const tickers = cleanTickers(body.tickers);
  if (tickers.length === 0) return json({ error: "Informe ao menos um ticker válido." }, 400);

  const results = await Promise.all(tickers.map((t) => fetchOne(t, token)));

  const response: QuotesResponse = {
    quotes: Object.fromEntries(tickers.map((t, i) => [t, results[i].quote])),
    problem: results.some((r) => r.badToken) ? "token" : null,
    fetchedAt: new Date().toISOString(),
  };
  return json(response);
});
