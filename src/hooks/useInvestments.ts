import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  computeAssetUpdateOnBuy,
  computeAssetUpdateOnSell,
  computeAssetUpdateOnBuyReverse,
  computeAssetUpdateOnSellReverse,
  type AssetUpdatePayload,
} from "@/lib/investments/assetMutation";
import { validateLinkCandidate } from "@/lib/investments/linkCandidate";
import { AUTO_CREATED_PREFIX, isAutoCreatedLinkedTransaction } from "@/lib/investments/linkedTransaction";
import { UNLINKED_TRANSACTIONS_KEY } from "@/hooks/useUnlinkedIncomes";
import { type AssetType } from "@/lib/investments/assetTypes";
import { writeFailure } from "@/lib/investments/priceUpdates";
import { baixaDoSaldo, isBaixaDeSaldo, motivoDeNaoPagarComSaldo } from "@/lib/investments/saldoFunding";

export type PricingMethod = "unit_price" | "total_balance";

// A união, os rótulos e a ordem de exibição vivem em `@/lib/investments/assetTypes`
// para serem testáveis sem o cliente Supabase. Re-exportados aqui porque as telas
// de investimentos já importavam tudo deste hook.
export {
  ASSET_TYPES,
  ASSET_TYPE_LABELS,
  SELECTABLE_ASSET_TYPES,
  assetTypeLabel,
  listAssetTypes,
  selectableTypesFor,
  usesTotalBalancePricing,
} from "@/lib/investments/assetTypes";
export type { AssetType } from "@/lib/investments/assetTypes";

export interface InvestmentAsset {
  id: string;
  user_id: string;
  name: string;
  ticker: string;
  asset_type: AssetType;
  quantity: number;
  average_price: number;
  current_price: number;
  institution_id: string | null;
  maturity_date: string | null;
  pricing_method: PricingMethod;
  current_balance: number;
  yield_info: string | null;
  liquidity: string | null;
  /** Subtipo de renda fixa (tesouro, cdb, lci, lca). null = não classificado. */
  fixed_income_kind: string | null;
  created_at: string;
  updated_at: string;
}

// Valor atual do ativo: a regra mora em lib/ (ver assetPatrimony.ts); re-exportada porque as telas já a importam daqui.
import { getAssetPatrimony } from "@/lib/investments/assetPatrimony";
import { appliedValue } from "@/lib/investments/portfolio";
export { getAssetPatrimony };

// Helper to get the applied value of an asset
export const getAssetAppliedValue = (asset: InvestmentAsset): number => appliedValue(asset);

export interface InvestmentTransaction {
  id: string;
  user_id: string;
  asset_id: string;
  type: "buy" | "sell" | "dividend";
  quantity: number;
  unit_price: number;
  fees: number;
  total_value: number;
  date: string;
  realized_profit: number | null;
  linked_transaction_id: string | null;
  /**
   * Só nas baixas de saldo: id da compra que elas pagaram (ver `saldoFunding`).
   * Opcional porque só essas linhas a têm; as demais vêm null do banco.
   */
  funds_operation_id?: string | null;
  notes: string | null;
  created_at: string;
  asset?: InvestmentAsset;
}

/**
 * Payload de criação de ativo.
 *
 * Fora do obrigatório: chave, dono e carimbos (o banco preenche), mais os
 * campos que só fazem sentido em parte dos tipos de ativo — instituição,
 * vencimento, taxa e liquidez são de renda fixa; `pricing_method` e
 * `current_balance` têm DEFAULT. Quem cria um ativo pela operação de compra
 * informa só nome, ticker, tipo e preço.
 */
export type NovoAtivo = Omit<
  InvestmentAsset,
  | "id"
  | "user_id"
  | "created_at"
  | "updated_at"
  | "institution_id"
  | "maturity_date"
  | "pricing_method"
  | "current_balance"
  | "yield_info"
  | "liquidity"
  | "fixed_income_kind"
> & {
  institution_id?: string | null;
  maturity_date?: string | null;
  pricing_method?: PricingMethod;
  current_balance?: number;
  yield_info?: string | null;
  liquidity?: string | null;
  fixed_income_kind?: string | null;
};

/**
 * Payload de criação de operação.
 *
 * Além das colunas, carrega os campos que só existem para orquestrar o efeito
 * colateral no extrato — criar a despesa da compra, ou vincular a receita do
 * resgate. Eles são retirados antes do insert.
 */
export type NovaOperacao = Omit<
  InvestmentTransaction,
  "id" | "user_id" | "created_at" | "asset" | "linked_transaction_id" | "notes" | "funds_operation_id"
> & {
  // Colunas nulas por natureza: nenhum ponto de criação as informa.
  linked_transaction_id?: string | null;
  notes?: string | null;
  createExpenseTransaction?: boolean;
  accountId?: string;
  categoryId?: string;
  linkMode?: "existing" | "new";
  existingTransactionId?: string;
  /**
   * Compra paga com o saldo da corretora: id do ativo "Saldo em Corretora".
   * Em vez de mexer na conta corrente, o app dá baixa no saldo (ver
   * `saldoFunding`). Exclui `createExpenseTransaction`.
   */
  fundedBySaldoAssetId?: string;
};

export function useInvestments() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch all assets
  const { data: assets = [], isLoading: isLoadingAssets } = useQuery({
    queryKey: ["investment_assets", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investment_assets")
        .select("*")
        .order("asset_type", { ascending: true })
        .order("ticker", { ascending: true });

      if (error) throw error;
      return data as InvestmentAsset[];
    },
    enabled: !!user,
  });

  // Fetch all transactions
  const { data: transactions = [], isLoading: isLoadingTransactions } = useQuery({
    queryKey: ["investment_transactions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investment_transactions")
        .select("*, asset:investment_assets(*)")
        .order("date", { ascending: false });

      if (error) throw error;
      return data as (InvestmentTransaction & { asset: InvestmentAsset })[];
    },
    enabled: !!user,
  });

  // Create asset
  const createAsset = useMutation({
    mutationFn: async (asset: NovoAtivo) => {
      if (!user?.id) {
        throw new Error("Usuário não autenticado");
      }
      
      const { data, error } = await supabase
        .from("investment_assets")
        .insert([{ ...asset, user_id: user.id }])
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      toast({ title: "Ativo criado com sucesso!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao criar ativo", description: error.message, variant: "destructive" });
    },
  });

  // Update asset
  const updateAsset = useMutation({
    mutationFn: async ({ id, ...asset }: Partial<InvestmentAsset> & { id: string }) => {
      const { data, error } = await supabase
        .from("investment_assets")
        .update(asset)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      toast({ title: "Ativo atualizado!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao atualizar ativo", description: error.message, variant: "destructive" });
    },
  });

  // Delete asset
  const deleteAsset = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("investment_assets").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      queryClient.invalidateQueries({ queryKey: ["investment_transactions"] });
      toast({ title: "Ativo excluído!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao excluir ativo", description: error.message, variant: "destructive" });
    },
  });

  // ============================================================
  // Helpers privados compartilhados entre create/update/delete.
  // Fechamento sobre `supabase` e `user`; não exportar.
  // ============================================================

  type TxMutationFields = {
    type: "buy" | "sell" | "dividend";
    quantity: number;
    unit_price: number;
    fees: number;
    total_value: number;
  };

  /**
   * Aplica a mutação ao ativo (compra incrementa, venda decrementa). Espera
   * que o caller forneça o estado atual *fresco* do ativo — em update flow,
   * isso significa re-buscar do DB após o reverse.
   */
  async function applyAssetMutationForTx(
    asset: InvestmentAsset,
    tx: TxMutationFields,
  ) {
    let payload: AssetUpdatePayload | null = null;
    if (tx.type === "buy") {
      payload = computeAssetUpdateOnBuy(asset, {
        quantity: tx.quantity,
        unit_price: tx.unit_price,
        fees: tx.fees,
      });
    } else if (tx.type === "sell") {
      payload = computeAssetUpdateOnSell(asset, {
        quantity: tx.quantity,
        total_value: tx.total_value,
      });
    }
    if (payload) {
      const { error } = await supabase
        .from("investment_assets")
        .update(payload)
        .eq("id", asset.id);
      if (error) throw error;
    }
  }

  /**
   * Reverte a mutação previamente aplicada ao ativo. Usado em edit/delete.
   * Para o caveat sobre preço médio em compras antigas, ver
   * `computeAssetUpdateOnBuyReverse`.
   */
  async function reverseAssetMutationForTx(
    asset: InvestmentAsset,
    tx: TxMutationFields,
  ) {
    let payload: AssetUpdatePayload | null = null;
    if (tx.type === "buy") {
      payload = computeAssetUpdateOnBuyReverse(asset, {
        quantity: tx.quantity,
        unit_price: tx.unit_price,
        fees: tx.fees,
      });
    } else if (tx.type === "sell") {
      payload = computeAssetUpdateOnSellReverse(asset, {
        quantity: tx.quantity,
        total_value: tx.total_value,
      });
    }
    if (payload) {
      const { error } = await supabase
        .from("investment_assets")
        .update(payload)
        .eq("id", asset.id);
      if (error) throw error;
    }
  }

  /**
   * Cria/linka a `transactions` na conta corrente e amarra no
   * `investment_transactions.linked_transaction_id`.
   *
   * - `linkMode="existing"` → valida o candidato (DESPESA para aplicação,
   *   RECEITA para resgate), checa se já não está vinculado a OUTRA operação,
   *   e linka. Na aplicação, liga também `is_investment_contribution`: o débito
   *   do extrato vinculado é aporte, não despesa do mês.
   * - BUY `linkMode="new"` (padrão da aplicação) → cria expense
   *   "Investimento: TICKER" marcada como aporte.
   * - SELL `linkMode="new"` → cria income "Resgate: TICKER".
   *
   * Chamada pelo create (com row recém-inserida) e pelo update (após o
   * passo que limpou `linked_transaction_id` para NULL).
   */
  async function createOrLinkTransactionForOp(
    investmentTxId: string,
    tx: TxMutationFields & { date: string },
    opts: {
      accountId: string;
      categoryId?: string;
      linkMode?: "existing" | "new";
      existingTransactionId?: string;
      assetTicker?: string;
    },
  ) {
    if (!user?.id) throw new Error("Usuário não autenticado");
    if (tx.type !== "buy" && tx.type !== "sell") return;

    const kind = tx.type === "buy" ? "expense" : "income";
    const noun = kind === "expense" ? "despesa" : "receita";
    // Padrão de antes para cada lado: a aplicação criava, o resgate vinculava.
    const effectiveLinkMode = opts.linkMode ?? (tx.type === "buy" ? "new" : "existing");

    let linkedTxId: string;

    if (effectiveLinkMode === "existing") {
      if (!opts.existingTransactionId) {
        throw new Error(`Selecione a ${noun} a vincular`);
      }
      // Defesa em profundidade contra RLS cross-tenant via shared_access.
      const { data: candidate, error: candErr } = await supabase
        .from("transactions")
        .select("id, type, account_id, user_id, is_card_payment")
        .eq("id", opts.existingTransactionId)
        .maybeSingle();
      if (candErr) throw candErr;
      const validation = validateLinkCandidate(candidate, user.id, opts.accountId, kind);
      if (!validation.ok) {
        throw new Error(validation.message);
      }

      // Exclui a própria investment_transaction da checagem — relevante
      // no update flow caso o usuário re-selecione o mesmo lançamento.
      const { count: linkedCount, error: countErr } = await supabase
        .from("investment_transactions")
        .select("id", { count: "exact", head: true })
        .eq("linked_transaction_id", opts.existingTransactionId)
        .neq("id", investmentTxId);
      if (countErr) throw countErr;
      if ((linkedCount ?? 0) > 0) {
        throw new Error(`Esta ${noun} já está vinculada a outra operação`);
      }

      if (kind === "expense") {
        const { error: flagErr } = await supabase
          .from("transactions")
          .update({ is_investment_contribution: true })
          .eq("id", opts.existingTransactionId);
        if (flagErr) throw flagErr;
      }

      linkedTxId = opts.existingTransactionId;
    } else if (tx.type === "buy") {
      const { data: linkedTx, error: linkedError } = await supabase
        .from("transactions")
        .insert([
          {
            user_id: user.id,
            account_id: opts.accountId,
            category_id: opts.categoryId || null,
            description: `${AUTO_CREATED_PREFIX.buy} ${opts.assetTicker || "Ativo"}`,
            amount: tx.total_value,
            type: "expense",
            date: tx.date,
            status: "completed",
            is_corporate_expense: false,
            // Aplicação é dinheiro guardado: debita a conta, mas não é
            // despesa do mês (ver isInvestmentContribution).
            is_investment_contribution: true,
          },
        ])
        .select()
        .single();
      if (linkedError) throw linkedError;
      linkedTxId = linkedTx.id;
    } else {
      if (!opts.categoryId) {
        throw new Error("Selecione a categoria da receita");
      }
      const { data: newTx, error: newErr } = await supabase
        .from("transactions")
        .insert([
          {
            user_id: user.id,
            account_id: opts.accountId,
            category_id: opts.categoryId,
            description: `${AUTO_CREATED_PREFIX.sell} ${opts.assetTicker || "Ativo"}`,
            amount: tx.total_value,
            type: "income",
            date: tx.date,
            status: "completed",
            is_corporate_expense: false,
          },
        ])
        .select()
        .single();
      if (newErr) throw newErr;
      linkedTxId = newTx.id;
    }

    const { error: linkErr } = await supabase
      .from("investment_transactions")
      .update({ linked_transaction_id: linkedTxId })
      .eq("id", investmentTxId);
    if (linkErr) {
      if ((linkErr as { code?: string }).code === "23505") {
        throw new Error(
          `Esta ${noun} já está vinculada a outra operação (conflito).`
        );
      }
      throw linkErr;
    }
  }

  /**
   * Apaga a transação vinculada APENAS se foi auto-criada por nós
   * (`isAutoCreatedLinkedTransaction`). O lançamento que o usuário já tinha —
   * a receita do resgate, o débito do extrato da aplicação — permanece: só
   * perde o vínculo, que o chamador limpa ou apaga junto com a operação.
   *
   * Antes, toda aplicação apagava o vínculo sem olhar: correto enquanto a
   * aplicação só sabia CRIAR a despesa, destrutivo agora que ela vincula o
   * débito do extrato.
   *
   * Na dúvida, não apaga: se a leitura falhar, o erro sobe e nada é removido.
   * A flag de aporte do débito vinculado também fica: ele continua sendo
   * dinheiro que foi para um investimento.
   */
  async function deleteOwnedLinkedTransaction(
    linkedTransactionId: string,
    txType: "buy" | "sell" | "dividend",
  ) {
    if (txType === "dividend") return;

    const { data: linkedRow, error: readErr } = await supabase
      .from("transactions")
      .select("description")
      .eq("id", linkedTransactionId)
      .maybeSingle();
    if (readErr) throw readErr;

    if (isAutoCreatedLinkedTransaction(txType, linkedRow?.description)) {
      const { error } = await supabase
        .from("transactions")
        .delete()
        .eq("id", linkedTransactionId);
      if (error) throw error;
    }
  }

  // ============================================================
  // Compra paga com o saldo da corretora (ver lib/investments/saldoFunding).
  // ============================================================

  /** Lê o ativo no banco: o cache pode estar defasado depois de um reverse. */
  async function fetchAsset(id: string): Promise<InvestmentAsset | null> {
    const { data, error } = await supabase
      .from("investment_assets")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return (data as InvestmentAsset | null) ?? null;
  }

  /** Baixas de saldo que pagaram a compra `buyId` (no máximo uma, pelo índice único). */
  async function fetchFundingLegs(buyId: string): Promise<InvestmentTransaction[]> {
    const { data, error } = await supabase
      .from("investment_transactions")
      .select("*")
      .eq("funds_operation_id", buyId);
    if (error) throw error;
    return (data ?? []) as InvestmentTransaction[];
  }

  /**
   * Valida, ANTES de gravar qualquer coisa, que o saldo escolhido cobre a
   * compra. `devolucao` é o que a baixa antiga (edição) devolve ao saldo.
   */
  async function assertCanFundWithSaldo(
    saldoAssetId: string,
    compraAssetId: string,
    valor: number,
    devolucao = 0,
  ) {
    const saldoAsset = await fetchAsset(saldoAssetId);
    const motivo = motivoDeNaoPagarComSaldo({
      saldoAsset,
      compraAssetId,
      saldoAssetId,
      valor,
      devolucao,
    });
    if (motivo) throw new Error(motivo);
  }

  /** Grava a baixa do saldo e aplica o efeito no ativo de saldo. */
  async function createFundingLeg(
    buyId: string,
    buy: { total_value: number; date: string },
    saldoAssetId: string,
    buyTicker?: string,
  ) {
    if (!user?.id) throw new Error("Usuário não autenticado");
    const saldoAsset = await fetchAsset(saldoAssetId);
    if (!saldoAsset) throw new Error("Ativo de saldo não encontrado");

    const row = baixaDoSaldo({
      userId: user.id,
      saldoAssetId,
      compraId: buyId,
      compraTicker: buyTicker,
      valor: buy.total_value,
      date: buy.date,
    });
    const { data: leg, error: legErr } = await supabase
      .from("investment_transactions")
      .insert([row])
      .select()
      .single();
    if (legErr) throw legErr;

    try {
      await applyAssetMutationForTx(saldoAsset, row);
    } catch (err) {
      await supabase.from("investment_transactions").delete().eq("id", leg.id);
      throw err;
    }
  }

  /** Desfaz as baixas de saldo de uma compra: devolve o saldo e apaga a linha. */
  async function undoFundingLegs(buyId: string) {
    const legs = await fetchFundingLegs(buyId);
    for (const leg of legs) {
      const saldoAsset = await fetchAsset(leg.asset_id);
      if (saldoAsset) {
        await reverseAssetMutationForTx(saldoAsset, {
          type: leg.type,
          quantity: leg.quantity,
          unit_price: leg.unit_price,
          fees: leg.fees,
          total_value: leg.total_value,
        });
      }
      const { error } = await supabase.from("investment_transactions").delete().eq("id", leg.id);
      if (error) throw error;
    }
    return legs;
  }

  /** A baixa é parte de uma compra: mexer nela sozinha deixaria a compra "paga com saldo" sem baixa. */
  function assertNotFundingLeg(tx: InvestmentTransaction) {
    if (isBaixaDeSaldo(tx)) {
      throw new Error("Esta baixa de saldo pertence a uma compra. Edite ou exclua a compra.");
    }
  }

  // ============================================================
  // Create transaction (buy/sell/dividend)
  // ============================================================
  const createTransaction = useMutation({
    mutationFn: async (transaction: NovaOperacao) => {
      if (!user?.id) {
        throw new Error("Usuário não autenticado");
      }

      const {
        createExpenseTransaction,
        accountId,
        categoryId,
        linkMode,
        existingTransactionId,
        fundedBySaldoAssetId,
        ...txData
      } = transaction;

      // Pagar com o saldo é incompatível com mexer na conta corrente, e só
      // faz sentido numa compra. Valida antes de gravar qualquer linha.
      const fundWithSaldo = txData.type === "buy" ? fundedBySaldoAssetId : undefined;
      if (fundWithSaldo) {
        await assertCanFundWithSaldo(fundWithSaldo, txData.asset_id, txData.total_value);
      }

      // Insert investment transaction
      const { data: investmentTx, error: txError } = await supabase
        .from("investment_transactions")
        .insert([{ ...txData, user_id: user.id }])
        .select()
        .single();

      if (txError) throw txError;

      // Compensação simples sem RPC: se as etapas seguintes falharem,
      // deleta a investment_transaction recém-criada pra evitar "fantasma".
      const rollbackInvestmentTx = async () => {
        await supabase
          .from("investment_transactions")
          .delete()
          .eq("id", investmentTx.id);
      };

      try {
        const asset = assets.find((a) => a.id === txData.asset_id);
        if (asset) {
          await applyAssetMutationForTx(asset, txData);
        }

        if (fundWithSaldo) {
          await createFundingLeg(investmentTx.id, txData, fundWithSaldo, asset?.ticker);
        } else if (createExpenseTransaction && accountId) {
          await createOrLinkTransactionForOp(investmentTx.id, txData, {
            accountId,
            categoryId,
            linkMode,
            existingTransactionId,
            assetTicker: asset?.ticker,
          });
        }

        return investmentTx;
      } catch (err) {
        await rollbackInvestmentTx();
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      queryClient.invalidateQueries({ queryKey: ["investment_transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: [UNLINKED_TRANSACTIONS_KEY] });
      toast({ title: "Operação registrada com sucesso!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao registrar operação", description: error.message, variant: "destructive" });
    },
  });

  // ============================================================
  // Update transaction — reverse + reapply.
  //
  // Não-atômico (sem RPC). Em caso de falha pós-reverse, tenta restaurar
  // best-effort. TODO: futura RPC `update_investment_transaction_atomic`.
  // ============================================================
  const updateTransaction = useMutation({
    // Mesmo payload da criação, mais o id. Antes era a união inteira escrita
    // de novo aqui, com uma diferença silenciosa: exigia
    // `linked_transaction_id` e `notes`, que a tela nunca informa.
    mutationFn: async (input: NovaOperacao & { id: string }) => {
      if (!user?.id) {
        throw new Error("Usuário não autenticado");
      }

      const {
        id,
        createExpenseTransaction,
        accountId,
        categoryId,
        linkMode,
        existingTransactionId,
        fundedBySaldoAssetId,
        ...txData
      } = input;

      const fundWithSaldo = txData.type === "buy" ? fundedBySaldoAssetId : undefined;

      // 1. Snapshot da row antiga (com asset). Fresco do DB, não do cache.
      const { data: oldTxRaw, error: oldErr } = await supabase
        .from("investment_transactions")
        .select("*, asset:investment_assets(*)")
        .eq("id", id)
        .single();
      if (oldErr) throw oldErr;
      const oldTx = oldTxRaw as InvestmentTransaction & { asset: InvestmentAsset };
      const oldAsset = oldTx.asset;
      assertNotFundingLeg(oldTx);

      // 1b. Valida o saldo ANTES de reverter qualquer coisa: a baixa antiga
      //     desta compra devolve o dinheiro ao saldo, então conta como
      //     disponível se for o mesmo ativo de saldo.
      if (fundWithSaldo) {
        const oldLegs = await fetchFundingLegs(id);
        const devolucao = oldLegs
          .filter((l) => l.asset_id === fundWithSaldo)
          .reduce((sum, l) => sum + l.total_value, 0);
        await assertCanFundWithSaldo(fundWithSaldo, txData.asset_id, txData.total_value, devolucao);
      }

      // 2. Reverter efeito no ativo antigo.
      if (oldAsset) {
        await reverseAssetMutationForTx(oldAsset, {
          type: oldTx.type,
          quantity: oldTx.quantity,
          unit_price: oldTx.unit_price,
          fees: oldTx.fees,
          total_value: oldTx.total_value,
        });
      }

      // 3. Lidar com transação vinculada antiga (e com a baixa de saldo antiga).
      if (oldTx.linked_transaction_id) {
        await deleteOwnedLinkedTransaction(oldTx.linked_transaction_id, oldTx.type);
      }
      await undoFundingLegs(id);

      // 4. Atualizar a row e zerar o link (passo 6 vai re-setar se aplicável).
      const { error: updErr } = await supabase
        .from("investment_transactions")
        .update({
          asset_id: txData.asset_id,
          type: txData.type,
          quantity: txData.quantity,
          unit_price: txData.unit_price,
          fees: txData.fees,
          total_value: txData.total_value,
          date: txData.date,
          realized_profit: txData.realized_profit,
          linked_transaction_id: null,
          notes: txData.notes,
        })
        .eq("id", id);
      if (updErr) throw updErr;

      // 5. Re-buscar o ativo destino (pode ter mudado, ou ter sido afetado
      //    pelo reverse acima). Cache não é confiável aqui.
      const { data: freshAsset, error: freshErr } = await supabase
        .from("investment_assets")
        .select("*")
        .eq("id", txData.asset_id)
        .single();
      if (freshErr) throw freshErr;

      // 6. Aplicar nova mutação no ativo.
      await applyAssetMutationForTx(freshAsset as InvestmentAsset, txData);

      // 7. Re-criar/linkar transação na conta corrente, ou dar baixa no saldo.
      if (fundWithSaldo) {
        await createFundingLeg(id, txData, fundWithSaldo, (freshAsset as InvestmentAsset).ticker);
      } else if (createExpenseTransaction && accountId) {
        await createOrLinkTransactionForOp(id, txData, {
          accountId,
          categoryId,
          linkMode,
          existingTransactionId,
          assetTicker: (freshAsset as InvestmentAsset).ticker,
        });
      }

      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      queryClient.invalidateQueries({ queryKey: ["investment_transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: [UNLINKED_TRANSACTIONS_KEY] });
      toast({ title: "Operação atualizada!" });
    },
    onError: (error: Error) => {
      toast({
        title: "Erro ao atualizar operação",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // ============================================================
  // Delete transaction — reverte efeito no ativo + remove link.
  // ============================================================
  const deleteTransaction = useMutation({
    mutationFn: async (id: string) => {
      if (!user?.id) throw new Error("Usuário não autenticado");

      const { data: oldTxRaw, error: fetchErr } = await supabase
        .from("investment_transactions")
        .select("*, asset:investment_assets(*)")
        .eq("id", id)
        .single();
      if (fetchErr) throw fetchErr;
      const oldTx = oldTxRaw as InvestmentTransaction & { asset: InvestmentAsset };
      assertNotFundingLeg(oldTx);

      if (oldTx.asset) {
        await reverseAssetMutationForTx(oldTx.asset, {
          type: oldTx.type,
          quantity: oldTx.quantity,
          unit_price: oldTx.unit_price,
          fees: oldTx.fees,
          total_value: oldTx.total_value,
        });
      }

      if (oldTx.linked_transaction_id) {
        await deleteOwnedLinkedTransaction(oldTx.linked_transaction_id, oldTx.type);
      }
      await undoFundingLegs(id);

      const { error: delErr } = await supabase
        .from("investment_transactions")
        .delete()
        .eq("id", id);
      if (delErr) throw delErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      queryClient.invalidateQueries({ queryKey: ["investment_transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: [UNLINKED_TRANSACTIONS_KEY] });
      toast({ title: "Operação excluída!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao excluir operação", description: error.message, variant: "destructive" });
    },
  });

  // Bulk update prices (supports both unit_price and total_balance)
  const updatePrices = useMutation({
    mutationFn: async (updates: { id: string; current_price?: number; current_balance?: number }[]) => {
      const results = await Promise.all(
        updates.map(async (update) => {
          const updateData: { current_price?: number; current_balance?: number } = {};
          if (update.current_price !== undefined) {
            updateData.current_price = update.current_price;
          }
          if (update.current_balance !== undefined) {
            updateData.current_balance = update.current_balance;
          }
          // `.select("id")` devolve as linhas alteradas: sem ele, uma regra de
          // segurança que filtra a linha parece sucesso.
          const { data, error } = await supabase
            .from("investment_assets")
            .update(updateData)
            .eq("id", update.id)
            .select("id");
          return { error: error?.message ?? null, rows: data?.length ?? 0 };
        }),
      );
      const failure = writeFailure(results);
      if (failure) throw new Error(failure);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investment_assets"] });
      toast({ title: "Cotações atualizadas!" });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao atualizar cotações", description: error.message, variant: "destructive" });
    },
  });

  // Usado também pelo relatório de patrimônio líquido.
  const totalPatrimony = assets.reduce((sum, a) => sum + getAssetPatrimony(a), 0);

  return {
    assets,
    transactions,
    isLoading: isLoadingAssets || isLoadingTransactions,
    totalPatrimony,
    createAsset,
    updateAsset,
    deleteAsset,
    createTransaction,
    updateTransaction,
    deleteTransaction,
    updatePrices,
  };
}
