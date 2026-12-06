/**
 * Atualizar o preço cadastrado com a cotação da B3.
 * Lógica pura: não importa hook nem o cliente do Supabase.
 *
 * Só o `current_price` muda. O preço médio (`average_price`) é o custo de
 * compra e não pode ser tocado por cotação: mexer nele falsearia o resultado.
 */
import type { QuoteRow } from "./quotes";

/** Cotação mais velha que isto não vira preço cadastrado (fim de semana + feriado cabem). */
export const MAX_QUOTE_AGE_DAYS = 5;

export interface PriceUpdate {
  id: string;
  ticker: string;
  /** Preço cadastrado hoje. */
  from: number;
  /** Cotação, arredondada para centavos. */
  to: number;
  /** Mudança em %, positivo = sobe. */
  changePct: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * O que seria gravado. Fica de fora: ativo sem cotação, cotação sem horário
 * (não dá para saber se é velha) ou mais velha que MAX_QUOTE_AGE_DAYS, e o que
 * já está no mesmo preço.
 */
export function priceUpdates(rows: QuoteRow[], now: Date): PriceUpdate[] {
  const out: PriceUpdate[] = [];
  for (const r of rows) {
    const q = r.quote;
    if (!q || !q.time) continue;
    const ageDays = (now.getTime() - Date.parse(q.time)) / 86_400_000;
    if (!Number.isFinite(ageDays) || ageDays > MAX_QUOTE_AGE_DAYS) continue;

    const to = round2(q.price);
    if (!(to > 0) || to === round2(r.registered)) continue;
    out.push({
      id: r.id,
      ticker: r.ticker,
      from: r.registered,
      to,
      changePct: r.registered > 0 ? ((to - r.registered) / r.registered) * 100 : null,
    });
  }
  return out;
}

export interface WriteResult {
  /** Mensagem de erro do banco, se houve. */
  error: string | null;
  /** Linhas que o banco diz ter alterado. */
  rows: number;
}

/**
 * O Supabase não lança quando recusa: devolve `{ error }`, e uma regra de
 * segurança que filtra a linha devolve sucesso com 0 linhas. Quem só espera as
 * chamadas terminarem mostra "atualizado!" sem ter gravado nada. Devolve a
 * mensagem de falha, ou null se todas as escritas alteraram uma linha.
 */
export function writeFailure(results: WriteResult[]): string | null {
  const withError = results.find((r) => r.error);
  if (withError) return withError.error;
  const untouched = results.filter((r) => r.rows === 0).length;
  if (untouched > 0) {
    return `${untouched} de ${results.length} ativo(s) não foram atualizados (sem permissão ou não encontrados).`;
  }
  return null;
}
