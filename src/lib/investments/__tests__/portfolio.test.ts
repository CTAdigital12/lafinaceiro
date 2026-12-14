import { describe, expect, it } from "vitest";
import {
  NO_FILTERS,
  filterAssets,
  formatShare,
  formatYield,
  hasFilters,
  liquidityBuckets,
  liquidityKey,
  nextSort,
  sortAssets,
  totalsOf,
  type PortfolioAsset,
} from "../portfolio";

// Dados fictícios.
const asset = (id: string, over: Partial<PortfolioAsset> = {}): PortfolioAsset => ({
  id,
  asset_type: "fundos",
  ticker: id,
  name: `Ativo ${id}`,
  pricing_method: "total_balance",
  current_balance: 100,
  quantity: 1,
  current_price: 0,
  average_price: 80,
  institution_id: "i1",
  liquidity: null,
  maturity_date: null,
  ...over,
});

const names: Record<string, string> = { i1: "Corretora Um", i2: "Banco Dois" };
const institutionName = (id: string | null) => names[id ?? ""] ?? "";

describe("totais", () => {
  it("resultado e rentabilidade do grupo são saldo ÷ aplicado − 1", () => {
    const t = totalsOf([asset("a"), asset("b", { current_balance: 60 })]);
    expect(t).toMatchObject({ balance: 160, applied: 160, result: 0, yieldPct: 0 });
    expect(totalsOf([asset("a")]).yieldPct).toBeCloseTo(25);
  });

  it("sem valor aplicado, rentabilidade é zero em vez de infinito", () => {
    expect(totalsOf([asset("a", { average_price: 0 })]).yieldPct).toBe(0);
  });
});

describe("formatos", () => {
  it("rentabilidade sempre leva sinal; zero não leva", () => {
    expect(formatYield(29.024)).toBe("+29,02%");
    expect(formatYield(-88.14)).toBe("−88,14%");
    expect(formatYield(-0.001)).toBe("0,00%");
    expect(formatShare(62.55)).toBe("62,6%");
  });
});

describe("quando posso resgatar", () => {
  it("normaliza o texto livre do cadastro", () => {
    expect(liquidityKey(" d + 2 ")).toBe("D+2");
    expect(liquidityKey("vencimento")).toBe("Vencimento");
    expect(liquidityKey("")).toBe("sem");
    expect(liquidityKey(null)).toBe("sem");
  });

  it("agrupa só os prazos existentes, do mais curto ao sem prazo, sem perder saldo", () => {
    const list = [
      asset("a", { liquidity: null }),
      asset("b", { liquidity: "D+30" }),
      asset("c", { liquidity: "Vencimento" }),
      asset("d", { liquidity: "D+2" }),
      asset("e", { liquidity: "d+2" }),
      asset("f", { liquidity: "Carência de 90 dias" }),
    ];
    const buckets = liquidityBuckets(list);
    expect(buckets.map((b) => b.label)).toEqual(["Em 2 dias", "Em 30 dias", "No vencimento", "Carência de 90 dias", "Sem prazo"]);
    expect(buckets[0].balance).toBe(200);
    expect(buckets.reduce((s, b) => s + b.balance, 0)).toBe(totalsOf(list).balance);
  });
});

describe("filtros", () => {
  const list = [
    asset("a", { asset_type: "renda_fixa", liquidity: "Vencimento" }),
    asset("b", { institution_id: "i2", liquidity: "D+2" }),
    asset("c", { liquidity: "D+2" }),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>) =>
    filterAssets(list, { ...NO_FILTERS, ...f }, institutionName).map((a) => a.id);

  it("classe, instituição, prazo e busca se combinam", () => {
    expect(ids({ liquidity: "D+2" })).toEqual(["b", "c"]);
    expect(ids({ liquidity: "D+2", institutionId: "i1" })).toEqual(["c"]);
    expect(ids({ liquidity: "D+2", query: "banco" })).toEqual(["b"]);
    expect(ids({ type: "renda_fixa", liquidity: "D+2" })).toEqual([]);
  });

  it("limpar devolve tudo", () => {
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, query: "a" })).toBe(true);
    expect(ids({})).toEqual(["a", "b", "c"]);
  });
});

describe("ordenação", () => {
  it("alterna crescente, decrescente e sem ordem", () => {
    const first = nextSort(null, "balance");
    const second = nextSort(first, "balance");
    expect(first?.direction).toBe("asc");
    expect(second?.direction).toBe("desc");
    expect(nextSort(second, "balance")).toBeNull();
  });

  it("ordena por saldo sem alterar a lista original", () => {
    const list = [asset("a", { current_balance: 30 }), asset("b", { current_balance: 10 })];
    expect(sortAssets(list, { field: "balance", direction: "asc" }, (a) => a.name).map((a) => a.id)).toEqual(["b", "a"]);
    expect(list.map((a) => a.id)).toEqual(["a", "b"]);
  });
});
