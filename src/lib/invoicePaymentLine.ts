/**
 * Linha de fatura de cartão que é um PAGAMENTO — não é conteúdo da fatura.
 *
 * O Itaú lista como crédito o pagamento da fatura anterior ("Pagamento
 * Efetuado", "Pagamento Com Saldo") e também o que foi pago adiantado no
 * próprio ciclo ("Pagamento Boleto", ex.: a empresa quitando as corporativas).
 * Sem separar, a linha cai em "Apenas Banco" já marcada como estorno, a um
 * clique de "Incluir" — que criaria crédito falso e contaria o pagamento duas
 * vezes. Na importação da fatura entraria do mesmo jeito.
 *
 * O app registra pagamento por outro caminho (débito da conta ligado ao
 * cartão, ou reembolso), nunca pela linha da planilha.
 *
 * Só para FATURA DE CARTÃO: o leitor da conciliação também serve à conta
 * bancária, onde "pagamento boleto" é um lançamento legítimo — por isso a
 * regra é aplicada por quem chama, não dentro do leitor.
 *
 * Exige CRÉDITO: compra cujo nome começa com "Pagamento" (débito) continua
 * sendo compra.
 */

const PAYMENT_LINE = /^(pagamento|pagto|pgto)\s+(efetuado|recebido|de fatura|fatura|com saldo|boleto)\b/;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isInvoicePaymentLine(line: { description: string; isCredit: boolean }): boolean {
  return line.isCredit && PAYMENT_LINE.test(normalize(line.description));
}
