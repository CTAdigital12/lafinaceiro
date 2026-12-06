import { describe, it, expect } from "vitest";
import { MAX_QUOTE_AGE_DAYS, priceUpdates, writeFailure } from "../priceUpdates";
import type { QuoteRow } from "../quotes";

const NOW = new Date("2026-12-07T15:00:00Z");
const row = (o: Partial<QuoteRow> & { price?: number; time?: string | null }): QuoteRow => {
  const { price = 44, time = "2026-12-04T21:00:00.000Z", ...rest } = o;
  return {
    id: "1", name: "Petrobras", ticker: "PETR4", quantity: 10, registered: 40,
    quote: { price, changePct: 1, time }, gapPct: 10, valueAtQuote: 440, valueRegistered: 400, ...rest,
  };
};

describe("priceUpdates", () => {
  it("lista o que mudaria, em centavos", () => {
    expect(priceUpdates([row({ price: 41.784 })], NOW)).toEqual([
      { id: "1", ticker: "PETR4", from: 40, to: 41.78, changePct: expect.closeTo(4.45, 2) },
    ]);
  });

  it("não inclui ativo sem cotação", () => {
    expect(priceUpdates([row({ quote: null })], NOW)).toEqual([]);
  });

  it("não inclui o que já está no mesmo preço", () => {
    expect(priceUpdates([row({ registered: 44, price: 44.004 })], NOW)).toEqual([]);
  });

  // Cotação velha ou sem horário não pode sobrescrever o cadastro.
  it("recusa cotação sem horário", () => expect(priceUpdates([row({ time: null })], NOW)).toEqual([]));
  it("recusa cotação mais velha que o limite", () => {
    const old = new Date(NOW.getTime() - (MAX_QUOTE_AGE_DAYS + 1) * 86_400_000).toISOString();
    expect(priceUpdates([row({ time: old })], NOW)).toEqual([]);
  });
  it("aceita cotação de sexta numa segunda", () => expect(priceUpdates([row({})], NOW)).toHaveLength(1));

  it("recusa preço inválido", () => expect(priceUpdates([row({ price: 0 })], NOW)).toEqual([]));
});

describe("writeFailure", () => {
  it("null quando tudo gravou", () => expect(writeFailure([{ error: null, rows: 1 }, { error: null, rows: 1 }])).toBeNull());
  it("devolve o erro do banco", () => expect(writeFailure([{ error: null, rows: 1 }, { error: "permission denied", rows: 0 }])).toBe("permission denied"));
  // O caso que passava batido: sem erro, mas a regra de segurança filtrou a linha.
  it("0 linhas sem erro também é falha", () =>
    expect(writeFailure([{ error: null, rows: 1 }, { error: null, rows: 0 }])).toMatch(/1 de 2/));
});
