import { useMemo, useState } from "react";
import { Settings2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Currency } from "@/components/ui/currency";
import { useInvestmentTargets } from "@/hooks/useInvestmentTargets";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import {
  ALLOCATION_CLASS_LABELS,
  positions,
  splitContribution,
  suggestTickers,
  targetsAreValid,
  totalsByClass,
} from "@/lib/investments/allocation";
import { useMarketIndicators } from "@/hooks/useMarketIndicators";
import { focusFor, formatIsoDate, formatRate, ipcaPeriod, selicDate } from "@/lib/investments/marketIndicators";
import { QuotesCard } from "./QuotesCard";
import { ProjectionCard } from "./ProjectionCard";
import { ClaudeBriefCard } from "./ClaudeBriefCard";
import { TargetsDialog } from "./TargetsDialog";

interface Props {
  assets: InvestmentAsset[];
  onApplyPrices?: (updates: { id: string; current_price: number }[]) => void;
  applyingPrices?: boolean;
}

const pct = (n: number) => `${n.toFixed(n % 1 === 0 ? 0 : 1)}%`;

export function InvestmentEngine({ assets, onApplyPrices, applyingPrices }: Props) {
  const { targets, saved, isLoading, saveTargets } = useInvestmentTargets();
  const [contribution, setContribution] = useState<number | undefined>(undefined);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const { data: ind, isLoading: indLoading, isError: indError } = useMarketIndicators();
  const nextYear = new Date().getFullYear() + 1;

  const totals = useMemo(() => totalsByClass(assets), [assets]);
  const rows = useMemo(() => positions(totals, targets), [totals, targets]);
  const patrimony = rows.reduce((s, r) => s + r.current, 0);

  const lines = useMemo(() => {
    if (!contribution || contribution <= 0 || !targetsAreValid(targets)) return null;
    return splitContribution(totals, targets, contribution);
  }, [contribution, totals, targets]);

  // Mostra as classes com meta ou com patrimônio; as demais ficam de fora.
  const visible = rows.filter((r) => r.targetPct > 0 || r.current > 0);

  if (isLoading) return null;

  return (
    <div className="space-y-6">
      <p className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Sugestões por classe de ativo, calculadas com as suas metas e o que você já tem. Os exemplos de ativos
        são uma lista fixa, sem análise de mercado. Isto não é recomendação de investimento.
      </p>

      <Card className="border-border/50">
        <CardHeader>
          <CardTitle className="text-lg">Indicadores do Banco Central</CardTitle>
        </CardHeader>
        <CardContent>
          {indLoading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : indError || !ind ? (
            <p className="text-sm text-muted-foreground">Indicadores indisponíveis agora. O motor funciona sem eles.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Selic meta", r: ind.selic, v: ind.selic && formatRate(ind.selic.value), d: ind.selic && `vigente em ${selicDate(ind.selic.date, new Date())}` },
                { label: "CDI", r: ind.cdi, v: ind.cdi && formatRate(ind.cdi.value), d: ind.cdi && `em ${formatIsoDate(ind.cdi.date)}` },
                { label: "IPCA 12 meses", r: ind.ipca12m, v: ind.ipca12m && formatRate(ind.ipca12m.value), d: ind.ipca12m && ipcaPeriod(ind.ipca12m.date) },
                {
                  label: `IPCA esperado ${nextYear} (Focus)`,
                  r: focusFor(ind.focus.ipca, nextYear),
                  v: focusFor(ind.focus.ipca, nextYear) !== null && formatRate(focusFor(ind.focus.ipca, nextYear)!),
                  d: ind.focus.ipca && `em ${formatIsoDate(ind.focus.ipca.date)}`,
                },
              ].map((i) => (
                <div key={i.label} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                  <div className="text-xs text-muted-foreground">{i.label}</div>
                  <div className="text-base font-bold text-foreground">{i.v || "indisponível"}</div>
                  {i.d && <div className="text-[11px] text-muted-foreground">{i.d}</div>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/50">
          <CardHeader>
            <CardTitle className="text-lg">O que comprar este mês</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-w-xs space-y-2">
              <Label htmlFor="aporte-mes">Aporte do mês</Label>
              <CurrencyInput id="aporte-mes" value={contribution} onValueChange={setContribution} placeholder="R$ 0,00" />
            </div>

            {!targetsAreValid(targets) && (
              <p className="text-sm text-destructive">As metas não somam 100%. Ajuste em "Editar metas".</p>
            )}
            {!lines && targetsAreValid(targets) && (
              <p className="text-sm text-muted-foreground">Informe o valor do aporte para ver a divisão.</p>
            )}

            {lines && (
              <div>
                {visible.map((r) => {
                  const amount = lines.find((l) => l.cls === r.cls)?.amount ?? 0;
                  const suggestions = amount > 0 ? suggestTickers(r.cls, assets) : [];
                  return (
                    <div key={r.cls} className="border-t border-border py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-foreground">{ALLOCATION_CLASS_LABELS[r.cls]}</div>
                          <div className="text-xs text-muted-foreground">
                            {amount > 0 ? `${pct(r.currentPct)} atual → meta ${pct(r.targetPct)}` : r.gapPct > 0 ? "Acima da meta: nada este mês" : "Sem meta para esta classe"}
                          </div>
                        </div>
                        <Currency value={amount} className="text-base font-bold text-foreground" />
                      </div>
                      {suggestions.length > 0 && (
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          {suggestions.map((s) => (
                            <div key={s.ticker} className="min-w-0 rounded-md border border-border bg-muted/30 px-3 py-2">
                              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
                                <span className="truncate">{s.ticker}</span>
                                <Badge variant="secondary" className="shrink-0 text-[10px]">{s.tag}</Badge>
                              </div>
                              <div className="mt-1 text-xs text-muted-foreground">{s.why}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex justify-between border-t border-foreground pt-3 text-sm font-semibold text-foreground">
                  <span>Total do aporte</span>
                  <Currency value={lines.reduce((s, l) => s + l.amount, 0)} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-lg">Divisão da carteira</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Atual contra a meta · patrimônio <Currency value={patrimony} />
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setTargetsOpen(true)}>
              <Settings2 className="mr-2 h-4 w-4" />
              Editar metas
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {!saved && (
              <p className="text-xs text-muted-foreground">Usando as metas iniciais da estratégia. Salve em "Editar metas" para fixá-las.</p>
            )}
            {patrimony === 0 && <p className="text-sm text-muted-foreground">Nenhum ativo cadastrado ainda.</p>}
            {visible.map((r) => {
              const scale = Math.max(50, r.currentPct, r.targetPct);
              return (
                <div key={r.cls}>
                  <div className="flex justify-between gap-2 text-sm text-foreground">
                    <span className="font-medium">{ALLOCATION_CLASS_LABELS[r.cls]}</span>
                    <span className="text-muted-foreground">{pct(r.currentPct)} atual · meta {pct(r.targetPct)}</span>
                  </div>
                  <div className="relative mt-1.5 h-3 rounded-full bg-muted">
                    <div className="h-3 rounded-full bg-primary" style={{ width: `${(r.currentPct / scale) * 100}%` }} />
                    <div className="absolute -top-1 h-5 w-0.5 bg-foreground" style={{ left: `${(r.targetPct / scale) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <Currency value={r.current} /> ·{" "}
                    {Math.abs(r.gapPct) < 0.05 ? "na meta" : `${r.gapPct > 0 ? "acima" : "abaixo"} da meta em ${Math.abs(r.gapPct).toFixed(1)} p.p.`}
                  </p>
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground">A barra é a posição atual; o traço escuro é a meta.</p>
          </CardContent>
        </Card>
      </div>

      <QuotesCard assets={assets} onApplyPrices={onApplyPrices} applying={applyingPrices} />

      <ProjectionCard totals={totals} targets={targets} indicators={ind} />

      <ClaudeBriefCard positions={rows} indicators={ind} loading={indLoading} />

      <TargetsDialog
        open={targetsOpen}
        onOpenChange={setTargetsOpen}
        targets={targets}
        saving={saveTargets.isPending}
        onSave={(t) => saveTargets.mutate(t, { onSuccess: () => setTargetsOpen(false) })}
      />
    </div>
  );
}
