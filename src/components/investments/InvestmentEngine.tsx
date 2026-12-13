import { useMemo, useState } from "react";
import { useInvestmentTargets } from "@/hooks/useInvestmentTargets";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import { positions, totalsByClass } from "@/lib/investments/allocation";
import { useMarketIndicators } from "@/hooks/useMarketIndicators";
import { IndicatorsStrip } from "./IndicatorsStrip";
import { ContributionPlan } from "./ContributionPlan";
import { QuotesCard } from "./QuotesCard";
import { ProjectionCard } from "./ProjectionCard";
import { ClaudeBriefCard } from "./ClaudeBriefCard";
import { TargetsDialog } from "./TargetsDialog";

interface Props {
  assets: InvestmentAsset[];
  onApplyPrices?: (updates: { id: string; current_price: number }[]) => void;
  applyingPrices?: boolean;
}

export function InvestmentEngine({ assets, onApplyPrices, applyingPrices }: Props) {
  const { targets, saved, isLoading, saveTargets } = useInvestmentTargets();
  const [targetsOpen, setTargetsOpen] = useState(false);
  const { data: ind, isLoading: indLoading, refetch } = useMarketIndicators();

  const totals = useMemo(() => totalsByClass(assets), [assets]);
  const rows = useMemo(() => positions(totals, targets), [totals, targets]);

  if (isLoading) return null;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Sugestões por classe de ativo, calculadas com as suas metas e o que você já tem. Os exemplos de ativos são uma
        lista fixa, sem análise de mercado. Isto não é recomendação de investimento.
      </p>

      <IndicatorsStrip indicators={ind} loading={indLoading} onRetry={() => void refetch()} />

      <ContributionPlan
        assets={assets}
        totals={totals}
        rows={rows}
        targets={targets}
        saved={saved}
        onEditTargets={() => setTargetsOpen(true)}
      />

      <QuotesCard assets={assets} onApplyPrices={onApplyPrices} applying={applyingPrices} />

      <div className="grid items-start gap-4 min-[1181px]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <ProjectionCard totals={totals} targets={targets} indicators={ind} onRetry={() => void refetch()} />
        <ClaudeBriefCard positions={rows} indicators={ind} loading={indLoading} />
      </div>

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
