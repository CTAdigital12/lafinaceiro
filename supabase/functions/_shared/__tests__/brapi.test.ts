import { describe, it, expect } from "vitest";
import { MAX_TICKERS, cleanTickers, normalizeTicker, parseQuote, quoteUrl } from "../brapi.ts";

describe("normalizeTicker", () => {
  it.each([["petr4", "PETR4"], [" HGLG11 ", "HGLG11"], ["AAPL34", "AAPL34"]])("aceita %s", (i, o) =>
    expect(normalizeTicker(i)).toBe(o),
  );
  // Nada que não seja código da B3 pode virar parte de uma URL.
  it.each([["PETR4F"], ["BTC"], ["../x"], ["PETR4?token=1"], [""], [null], [42], ["PETR"], ["PETR444"]])("rejeita %s", (i) =>
    expect(normalizeTicker(i)).toBeNull(),
  );
});

describe("cleanTickers", () => {
  it("tira inválidos e repetidos", () => expect(cleanTickers(["petr4", "PETR4", "x", "VALE3"])).toEqual(["PETR4", "VALE3"]));
  it("não é lista: vazio", () => expect(cleanTickers("PETR4")).toEqual([]));
  it("limita o total", () => {
    const many = Array.from({ length: 50 }, (_, i) => `${String.fromCharCode(65 + (i % 26))}BCD${(i % 9) + 1}`);
    expect(cleanTickers(many)).toHaveLength(MAX_TICKERS);
  });
});

describe("parseQuote", () => {
  const ok = { symbol: "PETR4", currency: "BRL", regularMarketPrice: 41.78, regularMarketChangePercent: 0.94, regularMarketTime: "2026-12-04T21:00:00.000Z" };

  it("lê preço, variação e hora", () =>
    expect(parseQuote({ results: [ok] }, "PETR4")).toEqual({ price: 41.78, changePct: 0.94, time: "2026-12-04T21:00:00.000Z" }));

  it("escolhe o ticker pedido", () =>
    expect(parseQuote({ results: [{ ...ok, symbol: "VALE3", regularMarketPrice: 58.4 }, ok] }, "PETR4")?.price).toBe(41.78));

  it("variação ou hora ausentes viram null, mas o preço fica", () =>
    expect(parseQuote({ results: [{ symbol: "PETR4", regularMarketPrice: 10 }] }, "PETR4")).toEqual({ price: 10, changePct: null, time: null }));

  // Fail-closed: nenhum destes pode virar preço.
  it.each([
    ["sem results", { error: true }],
    ["results vazio", { results: [] }],
    ["ticker ausente", { results: [{ ...ok, symbol: "VALE3" }] }],
    ["preço zero", { results: [{ ...ok, regularMarketPrice: 0 }] }],
    ["preço string", { results: [{ ...ok, regularMarketPrice: "41,78" }] }],
    ["moeda não BRL", { results: [{ ...ok, currency: "USD" }] }],
    ["null", null],
  ])("devolve null: %s", (_n, payload) => expect(parseQuote(payload, "PETR4")).toBeNull());
});

describe("quoteUrl", () => {
  it("não leva a chave na URL", () => expect(quoteUrl("PETR4")).toBe("https://brapi.dev/api/quote/PETR4"));
});
