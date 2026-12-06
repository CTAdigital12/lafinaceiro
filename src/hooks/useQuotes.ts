import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { edgeFunctionInvokeError } from "@/lib/edgeFunctionError";
import { normalizeQuotes } from "@/lib/investments/quotes";

/** Cotações da B3 dos tickers dados, via edge function `brapi-quotes`. */
export function useQuotes(tickers: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["brapi_quotes", tickers.join(",")],
    queryFn: async () => {
      const res = await supabase.functions.invoke("brapi-quotes", { method: "POST", body: { tickers } });
      const msg = await edgeFunctionInvokeError(res, "Não foi possível carregar as cotações da B3.");
      if (msg) throw new Error(msg);
      return normalizeQuotes(res.data);
    },
    enabled: !!user && tickers.length > 0,
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });
}
