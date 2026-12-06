import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Currency } from "@/components/ui/currency";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { usePrivacyMode } from "@/contexts/PrivacyContext";
import type { ClassTotals, Targets } from "@/lib/investments/allocation";
import { focusFor, formatRate, type MarketIndicators } from "@/lib/investments/marketIndicators";
import {
  CDI_FRACTION,
  REPORT_YEARS,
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

export function ProjectionCard({ totals, targets, indicators }: Props) {
  const [monthly, setMonthly] = useState<number | undefined>(undefined);
  const fmt = useFormatCurrency();
  const { isHidden } = usePrivacyMode();

  const cdi = indicators?.cdi?.value ?? null;
  const ipca = pickIpca(indicators);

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
    <Card className="border-border/50">
      <CardHeader>
        <CardTitle className="text-lg">Projeção de rentabilidade</CardTitle>
        <p className="text-sm text-muted-foreground">
          Simulação em 3 cenários, com o lucro real (descontado o IPCA). Não é previsão nem recomendação.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="max-w-xs space-y-2">
          <Label htmlFor="aporte-mensal">Aporte mensal</Label>
          <CurrencyInput id="aporte-mensal" value={monthly} onValueChange={setMonthly} placeholder="R$ 0,00" />
        </div>

        {!result ? (
          <p className="text-sm text-muted-foreground">
            {cdi === null || ipca === null
              ? "Precisa do CDI e do IPCA do Banco Central, que estão indisponíveis agora."
              : "Cadastre ativos ou informe um aporte mensal para ver a projeção."}
          </p>
        ) : (
          <>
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

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Cenário</th>
                    <th className="py-2 pr-3 font-medium">Prazo</th>
                    <th className="py-2 pr-3 text-right font-medium">Patrimônio</th>
                    <th className="py-2 pr-3 text-right font-medium">Lucro</th>
                    <th className="py-2 text-right font-medium">Lucro real</th>
                  </tr>
                </thead>
                <tbody>
                  {SCENARIOS.flatMap((s) =>
                    REPORT_YEARS.map((y) => {
                      const p = result[s][y];
                      return (
                        <tr key={`${s}-${y}`} className="border-b border-border/50">
                          <td className="py-2 pr-3 text-foreground">{y === REPORT_YEARS[0] ? SCENARIO_LABELS[s] : ""}</td>
                          <td className="py-2 pr-3 text-muted-foreground">{y} {y === 1 ? "ano" : "anos"}</td>
                          <td className="py-2 pr-3 text-right"><Currency value={p.value} /></td>
                          <td className="py-2 pr-3 text-right"><Currency value={p.profit} /></td>
                          <td className={`py-2 text-right font-semibold ${p.realProfit >= 0 ? "text-[hsl(var(--income))]" : "text-[hsl(var(--expense))]"}`}>
                            <Currency value={p.realProfit} />
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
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
          </>
        )}
      </CardContent>
    </Card>
  );
}
