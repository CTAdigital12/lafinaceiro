import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Currency } from "@/components/ui/currency";
import { useQuotes } from "@/hooks/useQuotes";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import { quoteRows, quoteTickers } from "@/lib/investments/quotes";

const pct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2).replace(".", ",")}%`;
const tone = (n: number | null) => (n === null ? "text-muted-foreground" : n >= 0 ? "text-[hsl(var(--income))]" : "text-[hsl(var(--expense))]");

export function QuotesCard({ assets }: { assets: InvestmentAsset[] }) {
  const tickers = useMemo(() => quoteTickers(assets), [assets]);
  const { data, isLoading, isError } = useQuotes(tickers);
  const rows = useMemo(() => quoteRows(assets, data?.quotes), [assets, data]);

  if (tickers.length === 0) return null;

  const when = rows.map((r) => r.quote?.time).filter(Boolean).sort().pop();

  return (
    <Card className="border-border/50">
      <CardHeader>
        <CardTitle className="text-lg">Cotações da B3</CardTitle>
        <p className="text-sm text-muted-foreground">
          Cotação de mercado contra o preço cadastrado em cada ativo. Só consulta: não altera o seu cadastro.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">Cotações indisponíveis agora. O motor funciona sem elas.</p>
        ) : (
          <>
            {data.problem === "token" && (
              <p className="text-sm text-destructive">O brapi recusou a chave (BRAPI_TOKEN). Confira o secret no Supabase.</p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Ativo</th>
                    <th className="py-2 pr-3 text-right font-medium">Cotação</th>
                    <th className="py-2 pr-3 text-right font-medium">Dia</th>
                    <th className="py-2 pr-3 text-right font-medium">Cadastrado</th>
                    <th className="py-2 text-right font-medium">Diferença</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border/50">
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-foreground">{r.ticker}</div>
                        <div className="text-xs text-muted-foreground">{r.quantity} un.</div>
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold">
                        {r.quote ? <Currency value={r.quote.price} /> : <span className="text-muted-foreground">indisponível</span>}
                      </td>
                      <td className={`py-2 pr-3 text-right ${tone(r.quote?.changePct ?? null)}`}>
                        {r.quote?.changePct != null ? pct(r.quote.changePct) : "—"}
                      </td>
                      <td className="py-2 pr-3 text-right"><Currency value={r.registered} /></td>
                      <td className={`py-2 text-right ${tone(r.gapPct)}`}>{r.gapPct !== null ? pct(r.gapPct) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Diferença = cotação contra o preço cadastrado.{when ? ` Última cotação em ${new Date(when).toLocaleString("pt-BR")}.` : ""}{" "}
              Fonte: brapi.dev, pode ter atraso. Não é recomendação de investimento.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
