import { describe, it, expect } from "vitest";
import {
  baixaDoSaldo,
  isBaixaDeSaldo,
  isSaldoAsset,
  motivoDeNaoPagarComSaldo,
  saldoAssets,
} from "../saldoFunding";

const saldo = { asset_type: "saldo_corretora" as const, current_balance: 6260, name: "Saldo Rico" };

describe("motivoDeNaoPagarComSaldo", () => {
  const base = { saldoAsset: saldo, compraAssetId: "isae4", saldoAssetId: "saldo", valor: 1022.4 };

  it("aceita compra que cabe no saldo", () => {
    expect(motivoDeNaoPagarComSaldo(base)).toBeNull();
  });

  it("aceita compra igual ao saldo, mesmo com sobra de centavos de ponto flutuante", () => {
    expect(motivoDeNaoPagarComSaldo({ ...base, valor: 6260.004 })).toBeNull();
  });

  it("recusa compra maior que o saldo, dizendo quanto há", () => {
    const motivo = motivoDeNaoPagarComSaldo({ ...base, valor: 6260.01 });
    expect(motivo).toContain("Saldo insuficiente");
    expect(motivo).toContain("Saldo Rico");
  });

  it("a devolução da baixa antiga conta como saldo disponível (edição)", () => {
    expect(motivoDeNaoPagarComSaldo({ ...base, valor: 7000 })).not.toBeNull();
    expect(motivoDeNaoPagarComSaldo({ ...base, valor: 7000, devolucao: 1000 })).toBeNull();
  });

  it("recusa ativo que não é saldo de corretora", () => {
    expect(
      motivoDeNaoPagarComSaldo({ ...base, saldoAsset: { ...saldo, asset_type: "renda_fixa" as never } }),
    ).toContain("Saldo em Corretora");
  });

  it("recusa o próprio ativo comprado, saldo inexistente e valor zero", () => {
    expect(motivoDeNaoPagarComSaldo({ ...base, compraAssetId: "saldo" })).toContain("próprio saldo");
    expect(motivoDeNaoPagarComSaldo({ ...base, saldoAsset: null })).toContain("não encontrado");
    expect(motivoDeNaoPagarComSaldo({ ...base, valor: 0 })).toContain("valor da compra");
  });
});

describe("baixaDoSaldo", () => {
  it("é um sell de 1 unidade com o valor no preço, preso à compra, sem lucro nem taxa", () => {
    expect(
      baixaDoSaldo({ userId: "u", saldoAssetId: "s", compraId: "c", compraTicker: "ISAE4", valor: 1022.4, date: "2026-12-28" }),
    ).toEqual({
      user_id: "u",
      asset_id: "s",
      type: "sell",
      quantity: 1,
      unit_price: 1022.4,
      fees: 0,
      total_value: 1022.4,
      date: "2026-12-28",
      realized_profit: null,
      funds_operation_id: "c",
      notes: "Usado na compra de ISAE4",
    });
  });

  it("sem ticker, a nota não vira 'undefined'", () => {
    const row = baixaDoSaldo({ userId: "u", saldoAssetId: "s", compraId: "c", valor: 1, date: "2026-12-28" });
    expect(row.notes).toBe("Usado na compra de ativo");
  });
});

describe("classificação", () => {
  it("só o tipo saldo_corretora é saldo", () => {
    expect(isSaldoAsset({ asset_type: "saldo_corretora" })).toBe(true);
    expect(isSaldoAsset({ asset_type: "renda_fixa" })).toBe(false);
    expect(saldoAssets([{ asset_type: "saldo_corretora" }, { asset_type: "acoes" }])).toHaveLength(1);
  });

  it("baixa de saldo é a operação com funds_operation_id", () => {
    expect(isBaixaDeSaldo({ funds_operation_id: "c" })).toBe(true);
    expect(isBaixaDeSaldo({ funds_operation_id: null })).toBe(false);
    expect(isBaixaDeSaldo({})).toBe(false);
  });
});
