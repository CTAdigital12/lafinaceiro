import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

/**
 * Compra paga com o saldo que já estava na corretora.
 *
 * O PIX de R$ 6.260 foi para a Rico e ficou como "Saldo Rico". Comprar 40 ISAE4
 * a R$ 25,56 com esse saldo não toca a conta corrente: registra a compra e dá
 * baixa de R$ 1.022,40 no saldo, presa à compra por `funds_operation_id`. Editar
 * ou excluir a compra desfaz a baixa junto; mexer só na baixa é recusado.
 *
 * Banco falso em memória, com o mínimo do query builder que o hook usa.
 */

type Row = Record<string, unknown>;
type Filter = { col: string; op: "eq" | "neq" | "not_null"; val?: unknown };

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  seq: 0,
}));

vi.mock("@/integrations/supabase/client", () => {
  const matches = (row: Row, filters: Filter[]) =>
    filters.every((f) =>
      f.op === "eq" ? row[f.col] === f.val : f.op === "neq" ? row[f.col] !== f.val : row[f.col] != null,
    );

  const from = (table: string) => {
    const state: {
      op: "select" | "insert" | "update" | "delete";
      filters: Filter[];
      payload?: Row | Row[];
      cols?: string;
      head?: boolean;
      single?: "single" | "maybe";
    } = { op: "select", filters: [] };

    const rows = () => (db.tables[table] ??= []);

    const run = () => {
      if (state.op === "insert") {
        const inserted = (state.payload as Row[]).map((r) => ({ id: `${table}-${++db.seq}`, ...r }));
        rows().push(...inserted);
        return { data: state.single ? inserted[0] : inserted, error: null };
      }
      const hit = rows().filter((r) => matches(r, state.filters));
      if (state.op === "update") {
        hit.forEach((r) => Object.assign(r, state.payload));
        return { data: state.single ? hit[0] ?? null : hit, error: null };
      }
      if (state.op === "delete") {
        db.tables[table] = rows().filter((r) => !hit.includes(r));
        return { data: null, error: null };
      }
      if (state.head) return { data: null, count: hit.length, error: null };
      const shaped = state.cols?.includes("asset:investment_assets")
        ? hit.map((r) => ({ ...r, asset: (db.tables.investment_assets ?? []).find((a) => a.id === r.asset_id) }))
        : hit;
      if (state.single) return { data: shaped[0] ?? null, error: null };
      return { data: shaped, error: null };
    };

    const builder = {
      select(cols?: string, opts?: { head?: boolean }) {
        if (state.op === "select") {
          state.cols = cols;
          state.head = opts?.head;
        }
        return builder;
      },
      insert(payload: Row[]) {
        state.op = "insert";
        state.payload = payload;
        return builder;
      },
      update(payload: Row) {
        state.op = "update";
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = "delete";
        return builder;
      },
      eq(col: string, val: unknown) {
        state.filters.push({ col, op: "eq", val });
        return builder;
      },
      neq(col: string, val: unknown) {
        state.filters.push({ col, op: "neq", val });
        return builder;
      },
      not(col: string) {
        state.filters.push({ col, op: "not_null" });
        return builder;
      },
      order() {
        return builder;
      },
      single() {
        state.single = "single";
        return builder;
      },
      maybeSingle() {
        state.single = "maybe";
        return builder;
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return Promise.resolve().then(run).then(resolve, reject);
      },
    };
    return builder;
  };

  return { supabase: { from } };
});

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "eu" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { useInvestments } from "@/hooks/useInvestments";

const SALDO = {
  id: "saldo-rico",
  user_id: "eu",
  ticker: "SALDO_RICO",
  name: "Saldo Rico",
  asset_type: "saldo_corretora",
  pricing_method: "total_balance",
  quantity: 1,
  average_price: 6260,
  current_price: 0,
  current_balance: 6260,
};

const ISAE = {
  id: "isae4",
  user_id: "eu",
  ticker: "ISAE4",
  name: "ISA Energia PN",
  asset_type: "renda_variavel",
  pricing_method: "unit_price",
  quantity: 0,
  average_price: 0,
  current_price: 25.56,
  current_balance: 0,
};

const compra = (quantity = 40) => ({
  asset_id: "isae4",
  type: "buy" as const,
  date: "2026-12-28",
  quantity,
  unit_price: 25.56,
  fees: 0,
  total_value: Math.round(quantity * 25.56 * 100) / 100,
  realized_profit: null,
});

function renderInvestments() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useInvestments(), { wrapper });
}

const asset = (id: string) => db.tables.investment_assets.find((a) => a.id === id) as Row;
const ops = () => db.tables.investment_transactions;
const baixas = () => ops().filter((o) => o.funds_operation_id);

async function pronto() {
  const hook = renderInvestments();
  await waitFor(() => expect(hook.result.current.assets).toHaveLength(2));
  return hook.result;
}

beforeEach(() => {
  db.seq = 0;
  db.tables = {
    investment_assets: [{ ...SALDO }, { ...ISAE }],
    investment_transactions: [],
    transactions: [],
  };
});

describe("compra paga com o saldo da corretora", () => {
  it("registra a compra, dá baixa no saldo e não toca a conta corrente", async () => {
    const result = await pronto();

    await result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "saldo-rico" });

    expect(asset("isae4")).toMatchObject({ quantity: 40, average_price: 25.56 });
    expect(asset("saldo-rico").current_balance).toBeCloseTo(5237.6, 2);
    expect(asset("saldo-rico").average_price).toBeCloseTo(5237.6, 2); // aplicado acompanha o saldo
    expect(db.tables.transactions).toHaveLength(0); // nenhuma saída na conta

    const [buy] = ops().filter((o) => !o.funds_operation_id);
    expect(baixas()).toEqual([
      expect.objectContaining({
        asset_id: "saldo-rico",
        type: "sell",
        total_value: 1022.4,
        funds_operation_id: buy.id,
        notes: "Usado na compra de ISAE4",
      }),
    ]);
    expect(buy.linked_transaction_id).toBeUndefined(); // compra sem vínculo com a conta
  });

  it("recusa compra maior que o saldo, sem gravar nada", async () => {
    const result = await pronto();

    await expect(
      result.current.createTransaction.mutateAsync({ ...compra(300), fundedBySaldoAssetId: "saldo-rico" }),
    ).rejects.toThrow("Saldo insuficiente");

    expect(ops()).toHaveLength(0);
    expect(asset("saldo-rico").current_balance).toBe(6260);
    expect(asset("isae4").quantity).toBe(0);
  });

  it("recusa pagar a compra com o saldo do próprio ativo comprado", async () => {
    const result = await pronto();

    await expect(
      result.current.createTransaction.mutateAsync({
        ...compra(),
        asset_id: "saldo-rico",
        fundedBySaldoAssetId: "saldo-rico",
      }),
    ).rejects.toThrow("próprio saldo");

    expect(ops()).toHaveLength(0);
  });

  it("recusa pagar com um ativo que não é saldo de corretora", async () => {
    const result = await pronto();

    await expect(
      result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "isae4" }),
    ).rejects.toThrow();

    expect(ops()).toHaveLength(0);
  });

  it("editar a compra refaz a baixa com o valor novo, sem deixar baixa duplicada", async () => {
    const result = await pronto();
    await result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "saldo-rico" });
    const [buy] = ops().filter((o) => !o.funds_operation_id);

    await result.current.updateTransaction.mutateAsync({
      id: buy.id as string,
      ...compra(30),
      fundedBySaldoAssetId: "saldo-rico",
    });

    expect(baixas()).toHaveLength(1);
    expect(baixas()[0]).toMatchObject({ total_value: 766.8, funds_operation_id: buy.id });
    expect(asset("saldo-rico").current_balance).toBeCloseTo(6260 - 766.8, 2);
    expect(asset("isae4").quantity).toBe(30);
  });

  it("editar para uma compra que só cabe porque a baixa antiga volta ao saldo é aceito", async () => {
    const result = await pronto();
    // Compra de 240 ISAE4 = 6.134,40: cabe nos 6.260.
    await result.current.createTransaction.mutateAsync({ ...compra(240), fundedBySaldoAssetId: "saldo-rico" });
    const [buy] = ops().filter((o) => !o.funds_operation_id);
    expect(asset("saldo-rico").current_balance).toBeCloseTo(125.6, 2);

    // 245 = 6.262,20 > 6.260: não cabe nem com a devolução.
    await expect(
      result.current.updateTransaction.mutateAsync({
        id: buy.id as string,
        ...compra(245),
        fundedBySaldoAssetId: "saldo-rico",
      }),
    ).rejects.toThrow("Saldo insuficiente");
    // Falhou antes de mexer em qualquer coisa.
    expect(asset("saldo-rico").current_balance).toBeCloseTo(125.6, 2);
    expect(asset("isae4").quantity).toBe(240);

    // 244 = 6.236,64: só cabe porque os 6.134,40 antigos voltam ao saldo.
    await result.current.updateTransaction.mutateAsync({
      id: buy.id as string,
      ...compra(244),
      fundedBySaldoAssetId: "saldo-rico",
    });
    expect(asset("saldo-rico").current_balance).toBeCloseTo(6260 - 6236.64, 2);
  });

  it("editar a compra tirando o 'pagar com saldo' devolve o dinheiro ao saldo", async () => {
    const result = await pronto();
    await result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "saldo-rico" });
    const [buy] = ops().filter((o) => !o.funds_operation_id);

    await result.current.updateTransaction.mutateAsync({ id: buy.id as string, ...compra() });

    expect(baixas()).toHaveLength(0);
    expect(asset("saldo-rico").current_balance).toBeCloseTo(6260, 2);
  });

  it("excluir a compra devolve o saldo e apaga a baixa junto", async () => {
    const result = await pronto();
    await result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "saldo-rico" });
    const [buy] = ops().filter((o) => !o.funds_operation_id);

    await result.current.deleteTransaction.mutateAsync(buy.id as string);

    expect(ops()).toHaveLength(0);
    expect(asset("saldo-rico").current_balance).toBeCloseTo(6260, 2);
    expect(asset("saldo-rico").average_price).toBeCloseTo(6260, 2);
    expect(asset("isae4")).toMatchObject({ quantity: 0, average_price: 0 });
  });

  it("a baixa de saldo não pode ser editada nem excluída sozinha", async () => {
    const result = await pronto();
    await result.current.createTransaction.mutateAsync({ ...compra(), fundedBySaldoAssetId: "saldo-rico" });
    const [leg] = baixas();

    await expect(result.current.deleteTransaction.mutateAsync(leg.id as string)).rejects.toThrow("pertence a uma compra");
    await expect(
      result.current.updateTransaction.mutateAsync({
        id: leg.id as string,
        asset_id: "saldo-rico",
        type: "sell",
        date: "2026-12-28",
        quantity: 1,
        unit_price: 10,
        fees: 0,
        total_value: 10,
        realized_profit: null,
      }),
    ).rejects.toThrow("pertence a uma compra");

    expect(baixas()).toHaveLength(1);
    expect(asset("saldo-rico").current_balance).toBeCloseTo(5237.6, 2);
  });

  it("um resgate comum de saldo (sem compra) continua editável e excluível", async () => {
    db.tables.investment_transactions = [
      {
        id: "resgate",
        user_id: "eu",
        asset_id: "saldo-rico",
        type: "sell",
        date: "2026-12-20",
        quantity: 1,
        unit_price: 100,
        fees: 0,
        total_value: 100,
        funds_operation_id: null,
      },
    ];
    asset("saldo-rico").current_balance = 6160;
    const result = await pronto();

    await result.current.deleteTransaction.mutateAsync("resgate");

    expect(ops()).toHaveLength(0);
    expect(asset("saldo-rico").current_balance).toBeCloseTo(6260, 2);
  });
});
