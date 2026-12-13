import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Currency } from "@/components/ui/currency";
import { CurrencyInput } from "@/components/ui/currency-input";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import {
  ALLOCATION_CLASS_LABELS,
  splitContribution,
  suggestTickers,
  targetsAreValid,
  type ClassPosition,
  type ClassTotals,
  type Targets,
} from "@/lib/investments/allocation";
import { formatShare } from "@/lib/investments/portfolio";
import { cn } from "@/lib/utils";

interface Props {
  assets: InvestmentAsset[];
  totals: ClassTotals;
  rows: ClassPosition[];
  targets: Targets;
  /** As metas já foram salvas pelo usuário? */
  saved: boolean;
  onEditTargets: () => void;
}

const QUICK_AMOUNTS = [500, 1000, 5000];
const targetLabel = (n: number) => (n % 1 === 0 ? `${n}%` : formatShare(n));

/** "O que comprar este mês" e a divisão da carteira, numa tabela só. */
export function ContributionPlan({ assets, totals, rows, targets, saved, onEditTargets }: Props) {
  const [contribution, setContribution] = useState<number | undefined>(undefined);
  const patrimony = rows.reduce((s, r) => s + r.current, 0);
  const valid = targetsAreValid(targets);
  const lines = contribution && contribution > 0 && valid ? splitContribution(totals, targets, contribution) : null;

  // Só classes com meta ou com patrimônio, da mais abaixo da meta para a mais acima.
  const visible = rows.filter((r) => r.targetPct > 0 || r.current > 0).sort((a, b) => a.gapPct - b.gapPct);

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">O que comprar este mês</h2>
          <p className="text-sm text-muted-foreground">
            Carteira atual contra a meta · patrimônio <Currency value={patrimony} />
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onEditTargets}>
          <Settings2 className="mr-2 h-4 w-4" />
          Editar metas
        </Button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 px-5 pb-4">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="space-y-1">
            <Label htmlFor="aporte-mes" className="text-xs font-semibold text-muted-foreground">
              Aporte do mês
            </Label>
            <CurrencyInput
              id="aporte-mes"
              value={contribution}
              onValueChange={setContribution}
              className="w-52 text-lg font-bold"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_AMOUNTS.map((v) => (
              <Button key={v} variant="outline" size="sm" className="rounded-full" onClick={() => setContribution(v)}>
                R$ {v.toLocaleString("pt-BR")}
              </Button>
            ))}
          </div>
        </div>
        <p className={cn("text-sm", valid ? "text-muted-foreground" : "text-destructive")} role="status">
          {!valid
            ? 'As metas não somam 100%. Ajuste em "Editar metas".'
            : lines
              ? "O aporte vai só para as classes abaixo da meta, na proporção do que falta."
              : "Informe o valor do aporte para ver quanto comprar de cada classe."}
        </p>
      </div>

      {patrimony === 0 && <p className="px-5 pb-3 text-sm text-muted-foreground">Nenhum ativo cadastrado ainda.</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-border text-xs text-muted-foreground">
              <th className="py-2 pl-5 pr-2 text-left font-semibold">Classe</th>
              <th className="hidden w-[30%] px-2 py-2 text-left font-semibold md:table-cell">
                Atual (barra) e meta (traço), de 0 a 100%
              </th>
              <th className="px-2 py-2 text-right font-semibold">Atual</th>
              <th className="px-2 py-2 text-right font-semibold">Meta</th>
              <th className="px-2 py-2 text-right font-semibold">Diferença</th>
              <th className="hidden px-2 py-2 text-right font-semibold min-[1181px]:table-cell">Em reais</th>
              <th className="whitespace-nowrap bg-blue-500/10 py-2 pl-2 pr-5 text-right text-sm font-bold">Comprar este mês</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const amount = lines?.find((l) => l.cls === r.cls)?.amount ?? 0;
              const below = r.gapPct <= -0.05;
              const above = r.gapPct >= 0.05;
              const gapValue = Math.round((r.current - (patrimony * r.targetPct) / 100) * 100) / 100;
              const examples = amount > 0 ? suggestTickers(r.cls, assets) : [];
              return (
                <tr key={r.cls} className="border-b border-border/50">
                  <td className="py-2.5 pl-5 pr-2">
                    <span className="block font-semibold text-foreground">{ALLOCATION_CLASS_LABELS[r.cls]}</span>
                    {examples.length > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        Exemplos:{" "}
                        {examples.map((s, i) => (
                          <span key={s.ticker} title={s.why}>
                            {i > 0 && " · "}
                            {s.ticker} ({s.tag})
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="hidden px-2 md:table-cell">
                    <div
                      className="relative h-2.5 min-w-36 rounded-full bg-muted"
                      role="img"
                      aria-label={`${formatShare(r.currentPct)} atual, meta ${targetLabel(r.targetPct)}`}
                    >
                      <div
                        className={cn("absolute inset-y-0 left-0 rounded-full", below ? "bg-blue-600" : "bg-slate-400")}
                        style={{ width: `${Math.min(r.currentPct, 100)}%` }}
                      />
                      <div
                        className="absolute -inset-y-1 -ml-px w-0.5 bg-foreground"
                        style={{ left: `${Math.min(r.targetPct, 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-2 text-right tabular-nums">{formatShare(r.currentPct)}</td>
                  <td className="px-2 text-right tabular-nums">{targetLabel(r.targetPct)}</td>
                  <td className="whitespace-nowrap px-2 text-right tabular-nums">
                    {formatShare(Math.abs(r.gapPct)).replace("%", " p.p.")}
                    <span className="block text-xs text-muted-foreground">
                      {below ? "abaixo" : above ? "acima" : "na meta"}
                    </span>
                  </td>
                  <td className="hidden whitespace-nowrap px-2 text-right min-[1181px]:table-cell">
                    <Currency value={Math.abs(gapValue)} />
                    <span className="block text-xs text-muted-foreground">
                      {gapValue < 0 ? "faltam" : gapValue > 0 ? "sobram" : "na meta"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap bg-blue-500/10 py-2 pl-2 pr-5 text-right font-bold text-foreground">
                    {!lines ? (
                      "—"
                    ) : amount > 0 ? (
                      <Currency value={amount} />
                    ) : (
                      <span className="text-xs font-semibold text-muted-foreground">sem aporte</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {lines && (
            <tfoot>
              <tr className="font-bold text-foreground">
                <td className="py-3 pl-5 pr-2">Total do aporte</td>
                <td className="hidden md:table-cell" />
                <td />
                <td />
                <td />
                <td className="hidden min-[1181px]:table-cell" />
                <td className="whitespace-nowrap bg-blue-500/10 py-3 pl-2 pr-5 text-right">
                  <Currency value={lines.reduce((s, l) => s + Math.round(l.amount * 100), 0) / 100} />
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {!saved && (
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          Usando as metas iniciais da estratégia. Salve em "Editar metas" para fixá-las.
        </p>
      )}
    </Card>
  );
}
