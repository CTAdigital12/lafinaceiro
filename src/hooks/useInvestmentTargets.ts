import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { ALLOCATION_CLASSES, DEFAULT_TARGETS, targetsAreValid, type Targets } from "@/lib/investments/allocation";

const KEY = ["investment_targets"];

interface TargetRow {
  id: string;
  asset_class: string;
  target_pct: number;
}

/**
 * Metas por classe. Conta única: as linhas dos dois logins aparecem, mas há uma
 * por classe — salvar atualiza a linha que já existir (de quem for) e só cria
 * quando a classe ainda não tem nenhuma.
 */
export function useInvestmentTargets() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const query = useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<TargetRow[]> => {
      const { data, error } = await supabase.from("investment_targets").select("id, asset_class, target_pct");
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, target_pct: Number(r.target_pct) }));
    },
    enabled: !!user,
  });

  const rows = query.data ?? [];
  const saved = rows.length > 0;
  // Sem nenhuma meta salva, vale o padrão da estratégia; com meta salva, classe
  // sem linha vale 0 (o usuário não quer essa classe).
  const targets = Object.fromEntries(
    ALLOCATION_CLASSES.map((c) => [
      c,
      saved ? (rows.find((r) => r.asset_class === c)?.target_pct ?? 0) : DEFAULT_TARGETS[c],
    ]),
  ) as Targets;

  const saveTargets = useMutation({
    mutationFn: async (next: Targets) => {
      if (!user?.id) throw new Error("Usuário não autenticado");
      if (!targetsAreValid(next)) throw new Error("As metas precisam somar 100%.");
      for (const cls of ALLOCATION_CLASSES) {
        const existing = rows.find((r) => r.asset_class === cls);
        const pct = next[cls];
        if (existing) {
          if (existing.target_pct === pct) continue;
          const { error } = await supabase
            .from("investment_targets")
            .update({ target_pct: pct, updated_at: new Date().toISOString() })
            .eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("investment_targets")
            .insert({ user_id: user.id, asset_class: cls, target_pct: pct });
          if (error) throw error;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY });
      toast({ title: "Metas salvas!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao salvar metas", description: error.message, variant: "destructive" });
    },
  });

  return { targets, saved, isLoading: query.isLoading, saveTargets };
}
