import { Card } from "@/components/ui/card";
import { Currency } from "@/components/ui/currency";
import { assetTypeLabel, listAssetTypes } from "@/lib/investments/assetTypes";
import {
  formatShare,
  formatYield,
  liquidityBuckets,
  shareOf,
  totalsOf,
  type PortfolioAsset,
} from "@/lib/investments/portfolio";
import { cn } from "@/lib/utils";
import { typeColor } from "./typeColors";

interface Props {
  /** Carteira INTEIRA: o resumo não muda com os filtros da tabela. */
  assets: PortfolioAsset[];
  activeType: string | null;
  activeLiquidity: string | null;
  onToggleType: (type: string) => void;
  onToggleLiquidity: (key: string) => void;
}

const rowClass = "w-full rounded-md border px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60";
const rowState = (active: boolean) => (active ? "border-foreground bg-muted/60" : "border-transparent");

export function PortfolioSummary({ assets, activeType, activeLiquidity, onToggleType, onToggleLiquidity }: Props) {
  const total = totalsOf(assets);
  const byType = assets.reduce<Record<string, PortfolioAsset[]>>((acc, a) => {
    (acc[a.asset_type] ||= []).push(a);
    return acc;
  }, {});
  const classes = listAssetTypes(byType).map((type) => ({ type, balance: totalsOf(byType[type]).balance }));
  const tone = total.result >= 0 ? "text-emerald-600 dark:text-emerald-500" : "text-red-600 dark:text-red-500";

  return (
    <div className="grid gap-4 min-[761px]:grid-cols-2 min-[1181px]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,1.25fr)]">
      <Card className="p-5 min-[761px]:col-span-2 min-[1181px]:col-span-1">
        <p className="text-xs font-semibold text-muted-foreground">Patrimônio Total</p>
        <Currency value={total.balance} className="mb-3 mt-0.5 block text-3xl font-bold text-foreground" />
        <div className="flex flex-wrap gap-x-7 gap-y-3 min-[1181px]:flex-col">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Valor aplicado</p>
            <Currency value={total.applied} className="text-base font-bold text-foreground" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Resultado aberto</p>
            <p className={cn("text-base font-bold", tone)}>
              <Currency value={total.result} /> · {formatYield(total.yieldPct)}
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-semibold text-foreground">Alocação por Classe</h2>
        {classes.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum ativo cadastrado.</p>
        ) : (
          <>
            <div className="mb-2.5 mt-3.5 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {classes.map((c) => (
                <span key={c.type} className={typeColor(c.type)} style={{ flexGrow: Math.max(c.balance, 0) }} />
              ))}
            </div>
            {classes.map((c) => (
              <button
                key={c.type}
                type="button"
                aria-pressed={activeType === c.type}
                onClick={() => onToggleType(c.type)}
                className={cn(rowClass, "grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5", rowState(activeType === c.type))}
              >
                <span className={cn("h-2 w-2 rounded-sm", typeColor(c.type))} />
                <span className="text-foreground">{assetTypeLabel(c.type)}</span>
                <b className="tabular-nums text-foreground">{formatShare(shareOf(c.balance, total.balance))}</b>
                <small className="col-start-2 col-end-4 text-xs text-muted-foreground">
                  <Currency value={c.balance} />
                </small>
              </button>
            ))}
          </>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-semibold text-foreground">Quando posso resgatar</h2>
        <p className="mb-2 text-sm text-muted-foreground">Saldo por prazo de liquidez</p>
        {liquidityBuckets(assets).map((b) => (
          <button
            key={b.key}
            type="button"
            aria-pressed={activeLiquidity === b.key}
            onClick={() => onToggleLiquidity(b.key)}
            className={cn(rowClass, "grid grid-cols-[6.5rem_minmax(1.5rem,1fr)_auto] items-center gap-2.5", rowState(activeLiquidity === b.key))}
          >
            <span className="text-foreground">{b.label}</span>
            <span className="h-2 rounded-full bg-muted">
              <span className="block h-full rounded-full bg-blue-600" style={{ width: `${shareOf(b.balance, total.balance)}%` }} />
            </span>
            <Currency value={b.balance} className="whitespace-nowrap font-bold text-foreground" />
          </button>
        ))}
      </Card>
    </div>
  );
}
