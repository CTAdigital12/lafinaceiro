import { describe, it, expect } from "vitest";
import { isInvoicePaymentLine } from "../invoicePaymentLine";

const credito = (description: string) => ({ description, isCredit: true });

describe("isInvoicePaymentLine", () => {
  it("reconhece o pagamento da fatura anterior (a linha real do Itaú)", () => {
    expect(isInvoicePaymentLine(credito("Pagamento Efetuado"))).toBe(true);
    expect(isInvoicePaymentLine(credito("PAGAMENTO EFETUADO"))).toBe(true);
  });

  it("reconhece as variações comuns de outros emissores", () => {
    expect(isInvoicePaymentLine(credito("Pagamento recebido"))).toBe(true);
    expect(isInvoicePaymentLine(credito("PAGTO. EFETUADO"))).toBe(true);
    expect(isInvoicePaymentLine(credito("Pagamento de fatura"))).toBe(true);
  });

  it("reconhece o pagamento com saldo e por boleto (fatura Itaú de 12/2026)", () => {
    expect(isInvoicePaymentLine(credito("Pagamento Com Saldo"))).toBe(true);
    expect(isInvoicePaymentLine(credito("Pagamento Boleto"))).toBe(true);
    // Sendo débito, é compra como outra qualquer.
    expect(isInvoicePaymentLine({ description: "Pagamento Boleto", isCredit: false })).toBe(false);
  });

  it("estorno de verdade continua sendo estorno", () => {
    expect(isInvoicePaymentLine(credito("ESTORNO AMAZON MARKETPLACE"))).toBe(false);
    // O ajuste de arredondamento de parcelamento (achado do PR #66).
    expect(isInvoicePaymentLine(credito("ALIEXPRESS 02/05"))).toBe(false);
  });

  it("compra (débito) com nome parecido continua sendo compra", () => {
    expect(isInvoicePaymentLine({ description: "Pagamento Efetuado", isCredit: false })).toBe(false);
  });

  it("não confunde comerciante cujo nome só começa parecido", () => {
    expect(isInvoicePaymentLine(credito("PAGSEGURO*LOJA"))).toBe(false);
    expect(isInvoicePaymentLine(credito("PAG*JOSEDASILVA"))).toBe(false);
  });
});
