import { Card } from "@/components/ui/card";
import {
  focusFor,
  formatIsoDate,
  formatRate,
  ipcaPeriod,
  obtainedOn,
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
  const stale = ind?.stale ?? {};
  const items = [
    {
      label: "Selic meta",
      value: ind?.selic && formatRate(ind.selic.value),
      // Valor guardado só vale até o dia em que foi obtido.
      detail: ind?.selic && `vigente em ${selicDate(ind.selic.date, new Date(stale.selic ?? Date.now()))}`,
      since: stale.selic,
    },
    {
      label: "CDI",
      value: ind?.cdi && formatRate(ind.cdi.value),
      detail: ind?.cdi && `em ${formatIsoDate(ind.cdi.date)}`,
      since: stale.cdi,
    },
    {
      label: "IPCA 12 meses",
      value: ind?.ipca12m && formatRate(ind.ipca12m.value),
      detail: ind?.ipca12m && ipcaPeriod(ind.ipca12m.date),
      since: stale.ipca12m,
    },
    {
      label: `IPCA esperado ${nextYear} (Focus)`,
      value: focus !== null ? formatRate(focus) : null,
      detail: focus !== null && ind?.focus.ipca ? `em ${formatIsoDate(ind.focus.ipca.date)}` : null,
      since: stale.focusIpca,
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
              {i.since && (
                <p className="text-xs text-amber-700 dark:text-amber-500">
                  Desatualizado: obtido em {obtainedOn(i.since)}.{" "}
                  <button type="button" className="font-semibold text-blue-600 underline" onClick={onRetry}>
                    Tentar de novo
                  </button>
                </p>
              )}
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
