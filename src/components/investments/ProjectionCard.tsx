import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Currency } from "@/components/ui/currency";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { usePrivacyMode } from "@/contexts/PrivacyContext";
import type { ClassTotals, Targets } from "@/lib/investments/allocation";
import { focusFor, formatRate, obtainedOn, type MarketIndicators } from "@/lib/investments/marketIndicators";
import {
  CDI_FRACTION,
  SCENARIOS,
  SCENARIO_LABELS,
  SCENARIO_SPREAD_PP,
  VARIABLE_RATES,
  projectAll,
} from "@/lib/investments/projection";

interface Props {
  totals: ClassTotals;
  targets: Targets;
  indicators: MarketIndicators | null | undefined;
  onRetry: () => void;
}

const COLORS = {
  conservador: "hsl(var(--muted-foreground))",
  base: "hsl(var(--primary))",
  otimista: "hsl(var(--income))",
  ipca: "hsl(var(--expense))",
} as const;

/** IPCA esperado: Focus do próximo ano; se faltar, o acumulado em 12 meses. */
function pickIpca(ind: MarketIndicators | null | undefined): number | null {
  if (!ind) return null;
  return focusFor(ind.focus.ipca, new Date().getFullYear() + 1) ?? ind.ipca12m?.value ?? null;
}

const YEAR_OPTIONS = [1, 3, 5, 10] as const;

export function ProjectionCard({ totals, targets, indicators, onRetry }: Props) {
  const [monthly, setMonthly] = useState<number | undefined>(undefined);
  const [years, setYears] = useState<(typeof YEAR_OPTIONS)[number]>(5);
  const fmt = useFormatCurrency();
  const { isHidden } = usePrivacyMode();

  const cdi = indicators?.cdi?.value ?? null;
  const ipca = pickIpca(indicators);
  const usesFocus = focusFor(indicators?.focus.ipca ?? null, new Date().getFullYear() + 1) !== null;
  const staleSince = [indicators?.stale?.cdi, indicators?.stale?.[usesFocus ? "focusIpca" : "ipca12m"]]
    .filter((s): s is string => !!s)
    .sort()[0];

  const result = useMemo(
    () => (cdi === null || ipca === null ? null : projectAll({ totals, targets, monthly: monthly ?? 0, cdi, ipca })),
    [totals, targets, monthly, cdi, ipca],
  );

  const chartData = useMemo(
    () =>
      result
        ? result.base.map((p, i) => ({
            ano: p.year,
            conservador: result.conservador[i].value,
            base: p.value,
            otimista: result.otimista[i].value,
            ipca: p.ipcaLine,
          }))
        : [],
    [result],
  );

  return (
    <Card>
      <CardHeader className="p-5 pb-4">
        <CardTitle className="text-base">Projeção de rentabilidade</CardTitle>
        <p className="text-sm text-muted-foreground">
          Simulação em 3 cenários, com o lucro real (descontado o IPCA). Não é previsão nem recomendação.
        </p>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="aporte-mensal" className="text-xs font-semibold text-muted-foreground">
              Aporte mensal
            </Label>
            <CurrencyInput id="aporte-mensal" value={monthly} onValueChange={setMonthly} className="w-52 text-lg font-bold" />
          </div>
          <div className="inline-flex gap-0.5 rounded-lg bg-muted p-1" role="group" aria-label="Prazo">
            {YEAR_OPTIONS.map((y) => (
              <button
                key={y}
                type="button"
                aria-pressed={years === y}
                onClick={() => setYears(y)}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${years === y ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
              >
                {y} {y === 1 ? "ano" : "anos"}
              </button>
            ))}
          </div>
        </div>

        {cdi === null || ipca === null ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm" role="status">
            <p className="font-semibold text-foreground">Projeção indisponível agora.</p>
            <p className="text-muted-foreground">
              Falta {[cdi === null && "o CDI", ipca === null && "o IPCA"].filter(Boolean).join(" e ")} do Banco Central.
            </p>
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Tentar de novo
            </Button>
          </div>
        ) : !result ? (
          <p className="text-sm text-muted-foreground">
            Cadastre ativos ou informe um aporte mensal para ver a projeção.
          </p>
        ) : (
          <>
            {staleSince && (
              <p className="text-xs text-amber-700 dark:text-amber-500">
                O Banco Central não respondeu: a simulação usa CDI ou IPCA obtidos em {obtainedOn(staleSince)}.
              </p>
            )}
            <div className="grid gap-2.5 min-[821px]:grid-cols-3">
              {SCENARIOS.map((s) => {
                const p = result[s][years];
                const spread = SCENARIO_SPREAD_PP[s];
                return (
                  <div key={s} className="rounded-lg border border-border p-3">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {SCENARIO_LABELS[s]}
                      {spread !== 0 && ` · ${spread > 0 ? "+" : "−"}${Math.abs(spread)} p.p.`}
                    </p>
                    <Currency value={p.value} className="mb-2 block text-lg font-bold text-foreground" />
                    <p className="text-xs text-muted-foreground">Você terá colocado</p>
                    <Currency value={p.invested} className="text-sm" />
                    <p className="mt-1.5 text-xs text-muted-foreground">Lucro real, em valor de hoje</p>
                    <Currency
                      value={p.realProfit}
                      className={`text-sm font-bold ${p.realProfit >= 0 ? "text-emerald-600 dark:text-emerald-500" : "text-red-600 dark:text-red-500"}`}
                    />
                  </div>
                );
              })}
            </div>

            <details className="group">
              <summary className="cursor-pointer text-sm font-semibold text-blue-600">Ver gráfico e premissas</summary>
              <div className="mt-3 space-y-4">
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="ano" axisLine={false} tickLine={false} tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} tickFormatter={(v) => `${v}a`} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    tickFormatter={(v) => (isHidden ? "R$ ••" : `R$ ${(v / 1000).toFixed(0)}k`)}
                  />
                  <Tooltip
                    formatter={(v: number, name: string) => [fmt(v), name]}
                    labelFormatter={(l) => `Ano ${l}`}
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }}
                  />
                  <Legend iconType="plainline" />
                  {SCENARIOS.map((s) => (
                    <Line key={s} type="monotone" dataKey={s} name={SCENARIO_LABELS[s]} stroke={COLORS[s]} strokeWidth={s === "base" ? 2.5 : 1.5} dot={false} />
                  ))}
                  <Line type="monotone" dataKey="ipca" name="Só o IPCA" stroke={COLORS.ipca} strokeWidth={1.5} strokeDasharray="5 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>
                <strong>Lucro real</strong> = quanto o patrimônio supera o mesmo dinheiro rendendo só o IPCA, em reais de hoje.
                Negativo = perdeu para a inflação. A linha tracejada do gráfico é esse "só o IPCA".
              </p>
              <p>
                Premissas: CDI {formatRate(cdi!)} e IPCA {formatRate(ipca!)} constantes; renda fixa a {Object.values(CDI_FRACTION).map((f) => `${Math.round(f! * 100)}%`).join("/")} do CDI
                (Tesouro/CDB, LCI/LCA, fundos); ações {VARIABLE_RATES.acoes}% e FIIs {VARIABLE_RATES.fiis}% ao ano; PIC, cripto e saldo a 0%.
                Cenários: {SCENARIOS.map((s) => `${SCENARIO_LABELS[s].toLowerCase()} ${SCENARIO_SPREAD_PP[s] > 0 ? "+" : ""}${SCENARIO_SPREAD_PP[s]} p.p.`).join(", ")}.
                O aporte segue as metas. Sem imposto sobre ganho de capital.
              </p>
            </div>
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
