import { Card } from "@/components/ui/card";
import {
  focusFor,
  formatIsoDate,
  formatRate,
  ipcaPeriod,
  selicDate,
  type MarketIndicators,
} from "@/lib/investments/marketIndicators";

interface Props {
  indicators: MarketIndicators | null | undefined;
  loading: boolean;
  onRetry: () => void;
}

export function IndicatorsStrip({ indicators: ind, loading, onRetry }: Props) {
  const nextYear = new Date().getFullYear() + 1;
  const focus = ind ? focusFor(ind.focus.ipca, nextYear) : null;
  const items = [
    {
      label: "Selic meta",
      value: ind?.selic && formatRate(ind.selic.value),
      detail: ind?.selic && `vigente em ${selicDate(ind.selic.date, new Date())}`,
    },
    { label: "CDI", value: ind?.cdi && formatRate(ind.cdi.value), detail: ind?.cdi && `em ${formatIsoDate(ind.cdi.date)}` },
    {
      label: "IPCA 12 meses",
      value: ind?.ipca12m && formatRate(ind.ipca12m.value),
      detail: ind?.ipca12m && ipcaPeriod(ind.ipca12m.date),
    },
    {
      label: `IPCA esperado ${nextYear} (Focus)`,
      value: focus !== null ? formatRate(focus) : null,
      detail: focus !== null && ind?.focus.ipca ? `em ${formatIsoDate(ind.focus.ipca.date)}` : null,
    },
  ];

  return (
    <Card className="grid grid-cols-2 min-[821px]:grid-cols-4" aria-label="Indicadores do Banco Central">
      {items.map((i, n) => (
        <div
          key={i.label}
          className={`border-border px-4 py-3 ${n % 2 === 1 ? "border-l" : ""} ${n === 2 ? "min-[821px]:border-l" : ""}`}
        >
          <p className="text-xs font-semibold text-muted-foreground">{i.label}</p>
          {loading ? (
            <p className="text-lg font-bold text-muted-foreground">Carregando…</p>
          ) : i.value ? (
            <>
              <p className="text-lg font-bold tabular-nums text-foreground">{i.value}</p>
              <p className="text-xs text-muted-foreground">{i.detail}</p>
            </>
          ) : (
            <>
              <p className="text-lg font-bold text-amber-700 dark:text-amber-500">Indisponível</p>
              <button type="button" className="text-xs font-semibold text-blue-600 underline" onClick={onRetry}>
                Tentar de novo
              </button>
            </>
          )}
        </div>
      ))}
    </Card>
  );
}
