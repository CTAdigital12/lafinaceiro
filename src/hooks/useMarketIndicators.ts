import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { edgeFunctionInvokeError } from "@/lib/edgeFunctionError";
import { normalizeIndicators } from "@/lib/investments/marketIndicators";

/** Selic, CDI, IPCA e Focus, via edge function `bcb-indicators`. */
export function useMarketIndicators() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["bcb_indicators"],
    queryFn: async () => {
      const res = await supabase.functions.invoke("bcb-indicators", { method: "POST" });
      const msg = await edgeFunctionInvokeError(res, "Não foi possível carregar os indicadores do Banco Central.");
      if (msg) throw new Error(msg);
      return normalizeIndicators(res.data);
    },
    enabled: !!user,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}
