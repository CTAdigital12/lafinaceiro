/**
 * Valor atual de um ativo. Mora em `lib/` (e não no hook) para a lógica pura do
 * motor de investimentos poder usá-lo sem carregar o cliente Supabase, que
 * estoura nos testes do CI, onde não existe `.env`.
 */
export interface PatrimonyFields {
  pricing_method: string | null;
  current_balance: number | null;
  quantity: number;
  current_price: number;
}

export const getAssetPatrimony = (asset: PatrimonyFields): number => {
  if (asset.pricing_method === "total_balance") {
    return asset.current_balance || 0;
  }
  return asset.quantity * asset.current_price;
};
