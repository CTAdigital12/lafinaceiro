import { useState } from "react";
import { AssetTable } from "./AssetTable";
import { InstitutionFilter } from "./InstitutionFilter";
import { InstitutionsList } from "./InstitutionsList";
import { PortfolioSummary } from "./PortfolioSummary";
import type { InstitutionFormData } from "./InstitutionModal";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import type { InvestmentInstitution } from "@/hooks/useInstitutions";
import { NO_FILTERS, filterAssets, hasFilters, totalsOf, type PortfolioFilters } from "@/lib/investments/portfolio";

interface Props {
  assets: InvestmentAsset[];
  institutions: InvestmentInstitution[];
  onEditAsset: (asset: InvestmentAsset) => void;
  onDeleteAsset: (id: string) => void;
  onCreateInstitution: (data: InstitutionFormData) => void;
  onUpdateInstitution: (data: InstitutionFormData & { id: string }) => void;
  onDeleteInstitution: (id: string) => void;
}

/** Resumo, filtro por instituição e a tabela. Os filtros valem só para a tabela. */
export function PortfolioTab({ assets, institutions, onEditAsset, onDeleteAsset, ...institutionActions }: Props) {
  const [filters, setFilters] = useState<PortfolioFilters>(NO_FILTERS);
  const [managing, setManaging] = useState(false);
  const set = (patch: Partial<PortfolioFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const institutionName = (id: string | null) => institutions.find((i) => i.id === id)?.name ?? "";
  // Instituição excluída deixa de valer como filtro, senão a tabela ficaria vazia sem motivo visível.
  const active = institutions.some((i) => i.id === filters.institutionId) ? filters : { ...filters, institutionId: null };

  return (
    <>
      <PortfolioSummary
        assets={assets}
        activeType={filters.type}
        activeLiquidity={filters.liquidity}
        onToggleType={(type) => set({ type: filters.type === type ? null : type })}
        onToggleLiquidity={(key) => set({ liquidity: filters.liquidity === key ? null : key })}
      />
      <InstitutionFilter
        institutions={institutions}
        assets={assets}
        active={active.institutionId}
        onSelect={(institutionId) => set({ institutionId })}
        onManage={() => setManaging(true)}
      />
      <AssetTable
        assets={filterAssets(assets, active, institutionName)}
        portfolioBalance={totalsOf(assets).balance}
        institutions={institutions}
        query={filters.query}
        onQueryChange={(query) => set({ query })}
        filtered={hasFilters(active)}
        onClearFilters={() => setFilters(NO_FILTERS)}
        onEditAsset={onEditAsset}
        onDeleteAsset={onDeleteAsset}
      />
      <InstitutionsList open={managing} onOpenChange={setManaging} institutions={institutions} {...institutionActions} />
    </>
  );
}
