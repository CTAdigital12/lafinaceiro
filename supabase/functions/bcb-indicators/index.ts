import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { buildCorsHeaders } from "../_shared/cors.ts";
import {
  focusUrl,
  parseFocus,
  parseSgsLatest,
  SGS_SERIES,
  sgsUrl,
  type Indicators,
} from "../_shared/bcb.ts";

// Indicadores públicos do Banco Central (Selic, CDI, IPCA e Focus).
//
// Não toca em dado do usuário: só repassa números públicos. Mesmo assim fica
// com verify_jwt = true (config.toml) para não virar proxy aberto do BCB.
// Falha parcial é esperada — cada fonte cai para null sozinha, e a tela mostra
// "indisponível" só para aquela. Nunca devolvemos um número que não veio do BCB.

const TIMEOUT_MS = 8000;

async function getJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

serve(async (req) => {
  const cors = buildCorsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const [selic, cdi, ipca12m, focusIpca, focusSelic] = await Promise.all([
    getJson(sgsUrl(SGS_SERIES.selic)),
    getJson(sgsUrl(SGS_SERIES.cdi)),
    getJson(sgsUrl(SGS_SERIES.ipca12m)),
    getJson(focusUrl("IPCA")),
    getJson(focusUrl("Selic")),
  ]);

  const body: Indicators = {
    selic: parseSgsLatest(selic),
    cdi: parseSgsLatest(cdi),
    ipca12m: parseSgsLatest(ipca12m),
    focus: { ipca: parseFocus(focusIpca), selic: parseFocus(focusSelic) },
    fetchedAt: new Date().toISOString(),
  };

  return new Response(JSON.stringify(body), {
    headers: {
      ...cors,
      "Content-Type": "application/json",
      // Os dados mudam no máximo uma vez ao dia.
      "Cache-Control": "private, max-age=3600",
    },
  });
});
