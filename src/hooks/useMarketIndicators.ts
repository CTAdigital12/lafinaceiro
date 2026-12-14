import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { edgeFunctionInvokeError } from "@/lib/edgeFunctionError";
import { normalizeIndicators, parseStored, withLastKnown } from "@/lib/investments/marketIndicators";

// Só números públicos do Banco Central: pode ficar no navegador, sem dono.
const STORAGE_KEY = "bcb_indicators_last";

// O armazenamento pode estar bloqueado ou cheio; sem ele a tela só perde o reaproveitamento.
const readLast = () => {
  try {
    return parseStored(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
};

/**
 * Selic, CDI, IPCA e Focus, via edge function `bcb-indicators`. O que faltar vem
 * do último acesso, marcado em `stale`.
 */
export function useMarketIndicators() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["bcb_indicators"],
    queryFn: async () => {
      const res = await supabase.functions.invoke("bcb-indicators", { method: "POST" });
      const msg = await edgeFunctionInvokeError(res, "Não foi possível carregar os indicadores do Banco Central.");
      const merged = withLastKnown(msg ? null : normalizeIndicators(res.data), readLast(), new Date());
      if (!merged) throw new Error(msg ?? "Não foi possível carregar os indicadores do Banco Central.");
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ver readLast.
      }
      return merged;
    },
    enabled: !!user,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}
