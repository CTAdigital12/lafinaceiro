import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Currency } from "@/components/ui/currency";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useQuotes } from "@/hooks/useQuotes";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import { quoteRows, quoteTickers } from "@/lib/investments/quotes";
import { priceUpdates } from "@/lib/investments/priceUpdates";

const pct = (n: number) =>
  `${n > 0 ? "+" : ""}${n.toFixed(2).replace(".", ",")}%`;
const tone = (n: number | null) =>
  n === null
    ? "text-muted-foreground"
    : n >= 0
      ? "text-[hsl(var(--income))]"
      : "text-[hsl(var(--expense))]";

interface Props {
  assets: InvestmentAsset[];
  /** Grava o preço cadastrado. Sem esta função, o botão não aparece. */
  onApplyPrices?: (updates: { id: string; current_price: number }[]) => void;
  applying?: boolean;
}

export function QuotesCard({ assets, onApplyPrices, applying }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const tickers = useMemo(() => quoteTickers(assets), [assets]);
  const { data, isLoading, isError } = useQuotes(tickers);
  const rows = useMemo(() => quoteRows(assets, data?.quotes), [assets, data]);

  // A janela de confirmação e o botão usam esta mesma lista: o que se confirma é o que está na tela.
  const updates = useMemo(() => priceUpdates(rows, new Date()), [rows]);

  if (tickers.length === 0) return null;

  const when = rows
    .map((r) => r.quote?.time)
    .filter(Boolean)
    .sort()
    .pop();

  return (
    <>
      <Card>
        <CardHeader className="p-5 pb-3">
          <CardTitle className="text-base">Cotações da B3</CardTitle>
          <p className="text-sm text-muted-foreground">
            Cotação de mercado contra o preço cadastrado em cada ativo. Só muda
            o cadastro se você confirmar.
          </p>
        </CardHeader>
        <CardContent className="space-y-3 p-5 pt-0">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : isError || !data ? (
            <p className="text-sm text-muted-foreground">
              Cotações indisponíveis agora. O motor funciona sem elas.
            </p>
          ) : (
            <>
              {data.problem === "token" && (
                <p className="text-sm text-destructive">
                  O brapi recusou a chave (BRAPI_TOKEN). Confira o secret no
                  Supabase.
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Ativo</th>
                      <th className="py-2 pr-3 text-right font-medium">
                        Cotação
                      </th>
                      <th className="py-2 pr-3 text-right font-medium">Dia</th>
                      <th className="py-2 pr-3 text-right font-medium">
                        Cadastrado
                      </th>
                      <th className="py-2 text-right font-medium">Diferença</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-border/50">
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-foreground">
                            {r.ticker}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {r.quantity} un.
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold">
                          {r.quote ? (
                            <Currency value={r.quote.price} />
                          ) : (
                            <span className="text-muted-foreground">
                              indisponível
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-2 pr-3 text-right ${tone(r.quote?.changePct ?? null)}`}
                        >
                          {r.quote?.changePct != null
                            ? pct(r.quote.changePct)
                            : "—"}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          <Currency value={r.registered} />
                        </td>
                        <td className={`py-2 text-right ${tone(r.gapPct)}`}>
                          {r.gapPct !== null ? pct(r.gapPct) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {onApplyPrices && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={updates.length === 0 || applying}
                    onClick={() => setConfirmOpen(true)}
                  >
                    <RefreshCw
                      className={`mr-2 h-4 w-4 ${applying ? "animate-spin" : ""}`}
                    />
                    Atualizar preço do cadastro
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {updates.length === 0
                      ? "Nada para atualizar: os preços já estão iguais à cotação."
                      : `${updates.length} ativo(s) com preço diferente da cotação.`}
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Diferença = cotação contra o preço cadastrado.
                {when
                  ? ` Última cotação em ${new Date(when).toLocaleString("pt-BR")}.`
                  : ""}{" "}
                Fonte: brapi.dev, pode ter atraso. Não é recomendação de
                investimento.
              </p>
            </>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Atualizar o preço cadastrado?</AlertDialogTitle>
            <AlertDialogDescription>
              Troca o preço atual destes ativos pela cotação. O patrimônio e os
              totais mudam. O preço médio (o que você pagou) não é alterado.
              Anote os valores antigos se quiser poder voltar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-64 overflow-y-auto text-sm">
            {updates.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 border-b border-border/50 py-1.5"
              >
                <span className="font-semibold text-foreground">
                  {u.ticker}
                </span>
                <span className="text-muted-foreground">
                  <Currency value={u.from} /> → <Currency value={u.to} />
                  {u.changePct !== null && (
                    <span className={`ml-2 ${tone(u.changePct)}`}>
                      {pct(u.changePct)}
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                onApplyPrices?.(
                  updates.map((u) => ({ id: u.id, current_price: u.to })),
                )
              }
            >
              Atualizar {updates.length} ativo(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
