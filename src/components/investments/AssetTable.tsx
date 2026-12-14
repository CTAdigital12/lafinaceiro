import { useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Clock, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { differenceInDays, format, parseISO } from "date-fns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Currency } from "@/components/ui/currency";
import { ListSearchInput } from "@/components/ui/list-search-input";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import type { InvestmentInstitution } from "@/hooks/useInstitutions";
import { assetTypeLabel, listAssetTypes, usesTotalBalancePricing } from "@/lib/investments/assetTypes";
import { getAssetPatrimony } from "@/lib/investments/assetPatrimony";
import {
  appliedValue,
  assetCountLabel,
  formatShare,
  formatYield,
  liquidityKey,
  liquidityLabel,
  nextSort,
  shareOf,
  sortAssets,
  totalsOf,
  NO_LIQUIDITY,
  type Sort,
  type SortField,
} from "@/lib/investments/portfolio";
import { cn } from "@/lib/utils";
import { typeColor } from "./typeColors";

interface Props {
  /** Ativos já filtrados. */
  assets: InvestmentAsset[];
  /** Saldo da carteira inteira: "% carteira" não muda com o filtro. */
  portfolioBalance: number;
  institutions: InvestmentInstitution[];
  query: string;
  onQueryChange: (q: string) => void;
  filtered: boolean;
  onClearFilters: () => void;
  onEditAsset: (asset: InvestmentAsset) => void;
  onDeleteAsset: (id: string) => void;
}

// Colunas que somem em telas estreitas (larguras da entrega de layout).
const COL_INSTITUTION = "hidden min-[1321px]:table-cell";
const COL_EXTRA = "hidden min-[1101px]:table-cell";

const yieldTone = (n: number) =>
  n > 0 ? "text-emerald-600 dark:text-emerald-500" : n < 0 ? "text-red-600 dark:text-red-500" : "text-foreground";

const title = (a: InvestmentAsset) => (usesTotalBalancePricing(a.asset_type) ? a.name : a.ticker);
const subtitle = (a: InvestmentAsset) => (usesTotalBalancePricing(a.asset_type) ? a.ticker : a.name);

const number = (n: number, max: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: max }).format(n);

/** Vencimento (com alerta perto do fim) ou, sem vencimento, o prazo de liquidez. */
function Maturity({ asset }: { asset: InvestmentAsset }) {
  const key = liquidityKey(asset.liquidity);
  const liquidity = key === NO_LIQUIDITY ? null : key;
  if (!asset.maturity_date) return <span>{liquidity ?? "—"}</span>;

  const date = parseISO(asset.maturity_date);
  const days = differenceInDays(date, new Date());
  return (
    <>
      <span className="flex flex-wrap items-center gap-1.5">
        {format(date, "dd/MM/yyyy")}
        {days < 0 ? (
          <Badge variant="destructive" className="text-[10px]">
            <AlertTriangle className="mr-1 h-3 w-3" />
            Vencido
          </Badge>
        ) : days <= 30 ? (
          <Badge
            variant={days <= 7 ? "destructive" : "secondary"}
            className={cn("text-[10px]", days > 7 && "bg-amber-500/20 text-amber-600")}
          >
            <Clock className="mr-1 h-3 w-3" />
            {days}d
          </Badge>
        ) : null}
      </span>
      {liquidity && <span className="block text-xs text-muted-foreground">{liquidityLabel(liquidity).toLowerCase()}</span>}
    </>
  );
}

/** Ações, cripto etc. acompanham quantidade e preço; aparecem sob o nome. */
function UnitPosition({ asset }: { asset: InvestmentAsset }) {
  if (usesTotalBalancePricing(asset.asset_type)) return null;
  return (
    <span className="block text-xs text-muted-foreground">
      {number(asset.quantity, asset.asset_type === "crypto" ? 8 : 4)} un. · PM <Currency value={asset.average_price} /> ·
      cotação <Currency value={asset.current_price} />
    </span>
  );
}

export function AssetTable({
  assets,
  portfolioBalance,
  institutions,
  query,
  onQueryChange,
  filtered,
  onClearFilters,
  onEditAsset,
  onDeleteAsset,
}: Props) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<Sort | null>(null);
  const [deleting, setDeleting] = useState<InvestmentAsset | null>(null);

  const byType = assets.reduce<Record<string, InvestmentAsset[]>>((acc, a) => {
    (acc[a.asset_type] ||= []).push(a);
    return acc;
  }, {});
  const groups = listAssetTypes(byType).map((type) => ({
    type,
    assets: sortAssets(byType[type], sort, title),
    totals: totalsOf(byType[type]),
  }));

  // "XP Investimentos" → "XP": a coluna já diz que é uma instituição.
  const institutionName = (id: string | null) =>
    (institutions.find((i) => i.id === id)?.name ?? "").replace(/ Investimentos$/i, "") || "—";

  const toggle = (type: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(type)) next.add(type);
      return next;
    });

  const head = (field: SortField, label: string, right?: boolean) => {
    const active = sort?.field === field;
    const Icon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        className={cn("px-2 py-2 font-semibold", right ? "text-right" : "text-left", field === "name" && "pl-5")}
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
      >
        <button
          type="button"
          className={cn("inline-flex items-center gap-1 whitespace-nowrap font-semibold", active && "text-foreground")}
          onClick={() => setSort((s) => nextSort(s, field))}
        >
          {label}
          <Icon className="h-3 w-3" aria-hidden />
        </button>
      </th>
    );
  };

  const menu = (asset: InvestmentAsset) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Ações de ${title(asset)}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem onClick={() => onEditAsset(asset)}>
          <Pencil className="mr-2 h-4 w-4" />
          Editar
        </DropdownMenuItem>
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleting(asset)}>
          <Trash2 className="mr-2 h-4 w-4" />
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const rate = (asset: InvestmentAsset) =>
    asset.yield_info ? (
      <span className="inline-block whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold">{asset.yield_info}</span>
    ) : (
      "—"
    );

  const empty = filtered ? "Nenhum ativo com esses filtros." : 'Nenhum ativo cadastrado. Clique em "Nova Operação" para começar.';

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-base font-semibold text-foreground">Meus Investimentos</h2>
        <div className="flex flex-wrap items-center gap-2">
          {filtered && (
            <Button variant="outline" size="sm" onClick={onClearFilters}>
              Limpar filtros
            </Button>
          )}
          <ListSearchInput
            value={query}
            onChange={onQueryChange}
            placeholder="Buscar por ativo ou instituição..."
            className="w-full sm:w-72"
          />
        </div>
      </div>

      {groups.length === 0 && <p className="border-t border-border px-5 py-8 text-center text-muted-foreground">{empty}</p>}

      {/* Telas médias e largas: uma tabela só, agrupada por classe. */}
      {groups.length > 0 && (
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border text-xs text-muted-foreground">
                {head("name", "Ativo")}
                <th className={cn(COL_INSTITUTION, "px-2 py-2 text-left font-semibold")}>Instituição</th>
                {head("maturity", "Venc. / Liq.")}
                <th className={cn(COL_EXTRA, "px-2 py-2 text-left font-semibold")}>Taxa</th>
                {head("applied", "Aplicado", true)}
                {head("balance", "Saldo atual", true)}
                <th className={cn(COL_EXTRA, "whitespace-nowrap px-2 py-2 text-right font-semibold")}>% carteira</th>
                {head("yield", "Rent.", true)}
                <th className="pr-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.type}>
                <tr className="border-b border-border/60 bg-muted/50 font-bold text-foreground">
                  <td className="py-2 pl-5 pr-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-2 text-left font-bold"
                      aria-expanded={!closed.has(g.type)}
                      onClick={() => toggle(g.type)}
                    >
                      {closed.has(g.type) ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      <span className={cn("h-2 w-2 shrink-0 rounded-sm", typeColor(g.type))} />
                      {assetTypeLabel(g.type)}
                      <small className="whitespace-nowrap font-medium text-muted-foreground">{assetCountLabel(g.assets.length)}</small>
                    </button>
                  </td>
                  <td className={COL_INSTITUTION} />
                  <td />
                  <td className={COL_EXTRA} />
                  <td className="whitespace-nowrap px-2 text-right">
                    <Currency value={g.totals.applied} />
                  </td>
                  <td className="whitespace-nowrap px-2 text-right">
                    <Currency value={g.totals.balance} />
                  </td>
                  <td className={cn(COL_EXTRA, "px-2 text-right tabular-nums")}>
                    {formatShare(shareOf(g.totals.balance, portfolioBalance))}
                  </td>
                  <td className={cn("whitespace-nowrap px-2 text-right tabular-nums", yieldTone(g.totals.yieldPct))}>
                    {formatYield(g.totals.yieldPct)}
                  </td>
                  <td />
                </tr>
                {!closed.has(g.type) &&
                  g.assets.map((a) => {
                    const balance = getAssetPatrimony(a);
                    const yieldPct = totalsOf([a]).yieldPct;
                    return (
                      <tr key={a.id} className="border-b border-border/50 hover:bg-muted/30">
                        <td className="py-2.5 pl-5 pr-2">
                          <span className="block font-semibold text-foreground">{title(a)}</span>
                          <span className="block text-xs text-muted-foreground">{subtitle(a)}</span>
                          <UnitPosition asset={a} />
                        </td>
                        <td className={cn(COL_INSTITUTION, "px-2")}>{institutionName(a.institution_id)}</td>
                        <td className="px-2 tabular-nums">
                          <Maturity asset={a} />
                        </td>
                        <td className={cn(COL_EXTRA, "px-2")}>{rate(a)}</td>
                        <td className="whitespace-nowrap px-2 text-right">
                          <Currency value={appliedValue(a)} />
                        </td>
                        <td className="whitespace-nowrap px-2 text-right font-bold text-foreground">
                          <Currency value={balance} />
                        </td>
                        <td className={cn(COL_EXTRA, "px-2 text-right tabular-nums text-muted-foreground")}>
                          {formatShare(shareOf(balance, portfolioBalance))}
                        </td>
                        <td className={cn("whitespace-nowrap px-2 text-right font-bold tabular-nums", yieldTone(yieldPct))}>
                          {formatYield(yieldPct)}
                        </td>
                        <td className="pr-3 text-right">{menu(a)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {/* Celular: cartões (fora do protótipo; mantido do layout anterior). */}
      <div className="space-y-4 px-4 pb-4 md:hidden">
        {groups.map((g) => (
          <section key={g.type}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-md bg-muted/50 p-3 text-left text-sm font-semibold"
              aria-expanded={!closed.has(g.type)}
              onClick={() => toggle(g.type)}
            >
              <span className="flex items-center gap-2">
                {closed.has(g.type) ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                <span className={cn("h-2 w-2 shrink-0 rounded-sm", typeColor(g.type))} />
                {assetTypeLabel(g.type)}
              </span>
              <Currency value={g.totals.balance} />
            </button>
            {!closed.has(g.type) &&
              g.assets.map((a) => {
                const yieldPct = totalsOf([a]).yieldPct;
                return (
                  <div key={a.id} className="mt-2 rounded-lg border border-border/60 p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{title(a)}</p>
                        <p className="text-xs text-muted-foreground">{institutionName(a.institution_id)}</p>
                        <UnitPosition asset={a} />
                      </div>
                      {menu(a)}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Aplicado</p>
                        <Currency value={appliedValue(a)} />
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">Saldo atual</p>
                        <Currency value={getAssetPatrimony(a)} className="font-bold" />
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Maturity asset={a} />
                        {a.yield_info && rate(a)}
                      </div>
                      <span className={cn("font-bold tabular-nums", yieldTone(yieldPct))}>{formatYield(yieldPct)}</span>
                    </div>
                  </div>
                );
              })}
          </section>
        ))}
      </div>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Ativo</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir {deleting && title(deleting)}? Esta ação não pode ser desfeita e também
              excluirá o histórico de operações.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) onDeleteAsset(deleting.id);
                setDeleting(null);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
