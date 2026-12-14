import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Currency } from "@/components/ui/currency";
import { totalsOf, type PortfolioAsset } from "@/lib/investments/portfolio";
import type { InvestmentInstitution } from "@/hooks/useInstitutions";
import { cn } from "@/lib/utils";

interface Props {
  institutions: InvestmentInstitution[];
  assets: PortfolioAsset[];
  active: string | null;
  onSelect: (id: string | null) => void;
  onManage: () => void;
}

const chip = (active: boolean) =>
  cn(
    "rounded-full border px-3.5 py-1 text-sm transition-colors",
    active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
  );

export function InstitutionFilter({ institutions, assets, active, onSelect, onManage }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold text-muted-foreground">Instituições</span>
      <button type="button" className={chip(!active)} aria-pressed={!active} onClick={() => onSelect(null)}>
        Todas
      </button>
      {institutions.map((i) => {
        const mine = assets.filter((a) => a.institution_id === i.id);
        const pressed = active === i.id;
        return (
          <button
            key={i.id}
            type="button"
            className={chip(pressed)}
            aria-pressed={pressed}
            onClick={() => onSelect(pressed ? null : i.id)}
          >
            {i.name}
            <small className={cn("ml-1.5 text-xs", pressed ? "opacity-80" : "text-muted-foreground")}>
              {mine.length === 0 ? "sem ativos" : <Currency value={totalsOf(mine).balance} />}
            </small>
          </button>
        );
      })}
      <Button variant="outline" size="sm" className="ml-auto" onClick={onManage}>
        <Settings2 className="mr-2 h-4 w-4" />
        Gerenciar
      </Button>
    </div>
  );
}
