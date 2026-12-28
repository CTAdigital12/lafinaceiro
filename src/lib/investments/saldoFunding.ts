/**
 * Compra paga com o saldo que já estava na corretora.
 *
 * O dinheiro chega à corretora (PIX da conta corrente) e fica parado como
 * "Saldo em Corretora" até virar ação, fundo, título. Comprar o ativo com esse
 * saldo move dinheiro DENTRO da corretora: a conta corrente não é tocada, e o
 * patrimônio total não muda.
 *
 * O app registra isso como duas operações presas uma à outra:
 *   1. a COMPRA do ativo;
 *   2. a BAIXA do saldo — uma operação `sell` no ativo de saldo, com
 *      `funds_operation_id` apontando para a compra.
 *
 * A baixa é `sell` porque é a única operação que reduz o saldo de um ativo
 * por saldo total, mas a tela a chama de "Usado na compra de X", não de
 * resgate: ninguém resgatou nada. Sem vincular receita, ela não cria entrada
 * na conta corrente.
 *
 * Nada aqui faz I/O: o hook chama o banco com o que estas funções devolvem.
 */

import type { InvestmentAsset } from "@/hooks/useInvestments";

/** Tipo do ativo que guarda o dinheiro parado na corretora. */
export const SALDO_ASSET_TYPE = "saldo_corretora";

/** Sobra de centavos aceita ao comparar saldo e valor (ponto flutuante). */
const TOLERANCIA = 0.005;

export const isSaldoAsset = (a: Pick<InvestmentAsset, "asset_type">): boolean =>
  a.asset_type === SALDO_ASSET_TYPE;

/** Ativos de saldo, para o seletor "Pagar com saldo". */
export function saldoAssets<T extends Pick<InvestmentAsset, "asset_type">>(assets: T[]): T[] {
  return assets.filter(isSaldoAsset);
}

/**
 * Confere se a compra pode ser paga pelo saldo escolhido. Devolve a mensagem de
 * erro, ou `null` quando está tudo certo.
 *
 * Bloqueia em vez de deixar o saldo ir a zero em silêncio: a baixa clampa em 0,
 * então uma compra maior que o saldo sumiria com a diferença do patrimônio.
 */
export function motivoDeNaoPagarComSaldo(args: {
  saldoAsset: Pick<InvestmentAsset, "asset_type" | "current_balance" | "name"> | null | undefined;
  compraAssetId: string;
  saldoAssetId: string;
  valor: number;
  /** Quanto o saldo ganha de volta se uma baixa antiga dessa compra for desfeita (edição). */
  devolucao?: number;
}): string | null {
  const { saldoAsset, compraAssetId, saldoAssetId, valor, devolucao = 0 } = args;
  if (!saldoAsset) return "Ativo de saldo não encontrado";
  if (!isSaldoAsset(saldoAsset)) return "Só é possível pagar com um ativo do tipo Saldo em Corretora";
  if (compraAssetId === saldoAssetId) return "A compra não pode ser paga com o próprio saldo do ativo comprado";
  if (!(valor > 0)) return "Informe o valor da compra antes de pagar com o saldo";
  const disponivel = (saldoAsset.current_balance || 0) + devolucao;
  if (valor > disponivel + TOLERANCIA) {
    return `Saldo insuficiente em ${saldoAsset.name}: disponível ${formatBRL(disponivel)}, compra de ${formatBRL(valor)}`;
  }
  return null;
}

/**
 * Linha de `investment_transactions` da baixa do saldo. Em ativo por saldo
 * total a posição inteira é "1 unidade", então a baixa leva quantidade 1 e o
 * valor no preço unitário, como um resgate digitado na tela.
 */
export function baixaDoSaldo(args: {
  userId: string;
  saldoAssetId: string;
  compraId: string;
  compraTicker?: string | null;
  valor: number;
  date: string;
}) {
  return {
    user_id: args.userId,
    asset_id: args.saldoAssetId,
    type: "sell" as const,
    quantity: 1,
    unit_price: args.valor,
    fees: 0,
    total_value: args.valor,
    date: args.date,
    realized_profit: null,
    funds_operation_id: args.compraId,
    notes: `Usado na compra de ${args.compraTicker || "ativo"}`,
  };
}

/** A operação é a baixa de uma compra paga com saldo (e não um resgate comum)? */
export const isBaixaDeSaldo = (tx: { funds_operation_id?: string | null }): boolean =>
  !!tx.funds_operation_id;

function formatBRL(v: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}
