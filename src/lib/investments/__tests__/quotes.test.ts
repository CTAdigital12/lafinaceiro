import { describe, it, expect } from "vitest";
import { normalizeQuotes, quotableAssets, quoteRows, quoteTickers, type QuotableFields } from "../quotes";

const asset = (o: Partial<QuotableFields>): QuotableFields => ({
  id: "1", name: "Petrobras", ticker: "petr4", asset_type: "renda_variavel", pricing_method: "unit_price",
  quantity: 10, current_price: 40, current_balance: 0, ...o,
});

describe("quotableAssets / quoteTickers", () => {
  it("só ativo de bolsa com ticker da B3 e preço unitário", () => {
    const list = [
      asset({ id: "a" }),
      asset({ id: "b", asset_type: "fiis", ticker: "HGLG11" }),
      asset({ id: "c", asset_type: "crypto", ticker: "BTCB1" }),
      asset({ id: "d", asset_type: "renda_fixa", ticker: "CDB_ITAU" }),
      asset({ id: "e", pricing_method: "total_balance" }),
      asset({ id: "f", ticker: "SEM TICKER" }),
    ];
    expect(quotableAssets(list).map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("tickers únicos, em maiúsculas e ordenados", () => {
    expect(quoteTickers([asset({ id: "1" }), asset({ id: "2", ticker: "PETR4" }), asset({ id: "3", ticker: "VALE3" })])).toEqual(["PETR4", "VALE3"]);
  });
});

describe("quoteRows", () => {
  it("compara a cotação com o preço cadastrado", () => {
    const [r] = quoteRows([asset({})], { PETR4: { price: 44, changePct: 1, time: null } });
    expect(r.gapPct).toBeCloseTo(10);
    expect(r.valueAtQuote).toBe(440);
    expect(r.valueRegistered).toBe(400);
  });

  it("sem cotação: nada é inventado", () => {
    const [r] = quoteRows([asset({})], { PETR4: null });
    expect(r.quote).toBeNull();
    expect(r.gapPct).toBeNull();
    expect(r.valueAtQuote).toBeNull();
  });

  it("sem preço cadastrado não calcula a diferença", () => {
    expect(quoteRows([asset({ current_price: 0 })], { PETR4: { price: 5, changePct: null, time: null } })[0].gapPct).toBeNull();
  });
});

describe("normalizeQuotes", () => {
  it("zera preço inválido e mantém o válido", () => {
    const r = normalizeQuotes({ quotes: { PETR4: { price: 41.78, changePct: 0.9, time: "t" }, VALE3: { price: -1 }, ITUB4: null }, problem: "token", fetchedAt: "x" });
    expect(r?.quotes.PETR4?.price).toBe(41.78);
    expect(r?.quotes.VALE3).toBeNull();
    expect(r?.quotes.ITUB4).toBeNull();
    expect(r?.problem).toBe("token");
  });
  it.each([[null], ["x"], [{}], [{ quotes: 1 }]])("devolve null para %j", (v) => expect(normalizeQuotes(v)).toBeNull());
});
