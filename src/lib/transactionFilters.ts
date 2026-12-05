/**
 * A regra ÚNICA de quais lançamentos entram nas contas do mês.
 *
 * Esta é a casa da regra. Antes ela também morava, escrita de novo, em
 * `reportUtils.filterPureExpenses`/`filterPureIncome` e nos dois callbacks do
 * Dashboard — três cópias que precisavam concordar e não concordavam (achado
 * M17). As cópias viraram chamadas daqui; o que sobrou em `reportUtils` é
 * competência e soma, não seleção.
 *
 * A forma do parâmetro é a MÍNIMA que as funções leem, e não `Transaction`,
 * para que telas com um recorte próprio reusem a regra em vez de reescrevê-la.
 */
export type TransactionFlags = {
  type: string;
  is_corporate_expense?: boolean | null;
  is_refund?: boolean | null;
  is_reimbursable?: boolean | null;
  is_reimbursement?: boolean | null;
  is_card_payment?: boolean | null;
  is_investment_contribution?: boolean | null;
  is_provisional?: boolean | null;
  status?: string | null;
  credit_card_id?: string | null;
  refunded_transaction_id?: string | null;
};

/**
 * Aporte em investimento: dinheiro que sai da conta para uma aplicação (o
 * débito mensal do título de capitalização, a compra na corretora).
 *
 * Continua `type='expense'` de propósito, como o pagamento de fatura: o saldo
 * da conta (`accountBalance.ts`) não olha flags e segue debitando. Mas NÃO é
 * despesa — é dinheiro guardado — então `isSettledExpense` e
 * `isForecastExpense` o recusam, e ele é somado à parte como "Aportes".
 *
 * Só o efetivado conta, pela mesma régua da despesa do mês.
 */
export function isInvestmentContribution(t: TransactionFlags): boolean {
  return (
    t.type === 'expense' &&
    t.is_investment_contribution === true &&
    !t.is_provisional &&
    t.status !== 'pending'
  );
}

export function sumInvestmentContributions(
  transactions: readonly (TransactionFlags & { amount: number | string })[],
): number {
  let total = 0;
  for (const t of transactions) {
    if (isInvestmentContribution(t)) total += Number(t.amount);
  }
  return total;
}

/**
 * Estorno de compra no cartão gravado como RECEITA (`type='income'` +
 * `is_refund=true`).
 *
 * É a forma canônica que a importação da fatura (`InvoiceReviewModal`) e a
 * Conciliação de Faturas (`SpreadsheetReconciliationModal`) gravam todo
 * crédito, e a fatura já o subtrai (`invoiceTotal.ts` olha `is_refund` antes
 * de `type`). Os relatórios de despesa, não: `isSettledExpense` exigia
 * `type='expense'`, então esse estorno não abatia a categoria nem o mês — e
 * também não era receita (`isMonthlyIncome` recusa `is_refund`). Ficava
 * invisível, e a compra estornada continuava pesando como gasto.
 *
 * Na CONTA, a mesma forma NÃO quer dizer estorno por si só: a conciliação de
 * conta (`AccountReconciliationModal`) grava como receita+estorno TODA entrada
 * do extrato por padrão — salário e PIX recebido inclusive. Abater isso da
 * despesa seria inventar economia. No cartão, um crédito só pode ser estorno ou
 * pagamento de fatura, e pagamento tem `is_card_payment` (excluído em
 * `isSettledExpense`).
 *
 * Na conta, o que prova que é devolução é o VÍNCULO explícito com a despesa
 * (`refunded_transaction_id`): um PIX enviado e devolvido (R$ 6.000, 11/2026)
 * ficava como despesa cheia + receita falsa. Com o vínculo, abate a despesa e
 * sai da receita; o saldo da conta não muda (continua olhando só o `type`).
 */
export function isIncomeRefund(t: TransactionFlags): boolean {
  return (
    t.type === 'income' &&
    t.is_refund === true &&
    (!!t.credit_card_id || !!t.refunded_transaction_id)
  );
}

/**
 * De qual lista sai a categoria de um lançamento: despesa ou receita.
 *
 * Não é `type`: o estorno de cartão gravado como receita abate a categoria da
 * COMPRA, então escolhe entre as de despesa. Havia dois seletores decidindo
 * isso por `type` — o modal de edição e o seletor da linha em Transações — e
 * corrigir só o modal deixou o da lista oferecendo "Salário" para o estorno do
 * Mercado Livre (03/11/2026). Os dois chamam esta função.
 */
export function categoryKindFor(t: TransactionFlags): 'expense' | 'income' {
  return t.type === 'expense' || isIncomeRefund(t) ? 'expense' : 'income';
}

/**
 * Base de toda despesa que já aconteceu: efetivada (não provisória, não
 * pendente) e que não é transferência interna (pagamento de fatura) nem aporte
 * em investimento (`isInvestmentContribution`).
 *
 * Inclui o estorno de cartão gravado como receita (`isIncomeRefund`):
 * ele é lado-despesa, só que com sinal trocado, e as camadas acima já o
 * separam pelo `is_refund`.
 *
 * NÃO decide sobre estorno nem sobre o recorte (pessoal / corporativa /
 * reembolsável) — isso é de quem chama. Existe para que as camadas acima
 * herdem as três exclusões em vez de repeti-las, que foi exatamente como as
 * cópias divergiram.
 */
export function isSettledExpense(t: TransactionFlags): boolean {
  return (
    (t.type === 'expense' || isIncomeRefund(t)) &&
    !t.is_card_payment &&
    !t.is_investment_contribution &&
    !t.is_provisional &&
    t.status !== 'pending'
  );
}

/**
 * Despesa pessoal efetivada, ESTORNO INCLUÍDO — o conjunto que os relatórios
 * somam pelo líquido (estorno entra subtraindo, ver `calcNetExpense`).
 *
 * `isMonthlyExpense` e `isMonthlyExpenseRefund` são as duas metades disto,
 * partidas por `is_refund`: toda despesa desta base é uma ou a outra, nunca as
 * duas (invariante coberto por teste).
 */
export function isPersonalExpense(t: TransactionFlags): boolean {
  return isSettledExpense(t) && !t.is_corporate_expense && !t.is_reimbursable;
}

export function isMonthlyExpense(t: TransactionFlags): boolean {
  return isPersonalExpense(t) && !t.is_refund;
}

// Despesa "prevista": ainda não efetivada (provisória ou pendente), mas que
// consome orçamento no Planejamento. Complemento de isMonthlyExpense dentro
// da mesma base (pessoal, não-estorno, não-pagamento-de-fatura): toda despesa
// dessa base é paga OU prevista, nunca ambas.
export function isForecastExpense(t: TransactionFlags): boolean {
  return (
    t.type === 'expense' &&
    !t.is_corporate_expense &&
    !t.is_refund &&
    !t.is_reimbursable &&
    !t.is_card_payment &&
    !t.is_investment_contribution &&
    (Boolean(t.is_provisional) || t.status === 'pending')
  );
}

/**
 * Estorno de despesa pessoal — subtrai da despesa do mês.
 *
 * O `!is_card_payment` chegou aqui no M17 e MUDA COMPORTAMENTO: esta cópia era
 * a única das três que aceitava estorno de pagamento de fatura. Como o próprio
 * pagamento nunca é contado (transferência interna), estornar um que nunca
 * entrou subtraía do mês uma despesa que ele não tinha — a despesa do mês saía
 * MENOR que a real. As outras duas cópias (Dashboard e `filterPureExpenses`)
 * já excluíam; é esta que estava incompleta, não elas.
 */
export function isMonthlyExpenseRefund(t: TransactionFlags): boolean {
  return isPersonalExpense(t) && t.is_refund === true;
}

export function isMonthlyIncome(t: TransactionFlags): boolean {
  return (
    t.type === 'income' &&
    !t.is_corporate_expense &&
    !t.is_refund &&
    !t.is_card_payment &&
    !t.is_reimbursement &&
    !t.is_provisional &&
    t.status !== 'pending'
  );
}

/**
 * O que consome orçamento no Planejamento: pagas (despesa do mês menos
 * estornos, o mesmo número das outras telas) e previstas (provisórias ou
 * pendentes). "Total Gasto" = `paid + forecast`.
 *
 * Mora aqui porque são duas telas somando o mesmo: o card "Total Gasto" e a
 * linha "Gasto" do gráfico de evolução. O gráfico tinha filtro inline próprio
 * — contava pagamento de fatura, não abatia estorno, agrupava pela data da
 * compra — e discordava do card logo acima dele.
 */
export function sumBudgetSpending(
  transactions: readonly (TransactionFlags & { amount: number | string })[],
): { paid: number; forecast: number } {
  let paid = 0;
  let forecast = 0;
  for (const t of transactions) {
    if (isMonthlyExpense(t)) paid += Number(t.amount);
    else if (isMonthlyExpenseRefund(t)) paid -= Number(t.amount);
    else if (isForecastExpense(t)) forecast += Number(t.amount);
  }
  return { paid, forecast };
}

/**
 * Versões em lista, para quem filtra um array inteiro. Genéricas na transação
 * para devolver o MESMO tipo que receberam — `Transaction` entra, `Transaction`
 * sai, com todos os campos que o chamador precisa depois.
 *
 * Vieram de `reportUtils`, onde repetiam estas mesmas condições à mão.
 */
/**
 * O recorte que os chips do Dashboard oferecem: pessoal, da empresa,
 * reembolsável. É seleção por FLAG, como o resto deste módulo, e mora aqui
 * porque estava escrito duas vezes — igual, palavra por palavra — dentro de
 * `filterTransactionsByView` e `filterRefundsByView`.
 *
 * Duas cópias idênticas é o estado anterior a todo defeito desta família neste
 * repositório: uma ganha exclusão, a outra não, e as duas metades passam a
 * discordar em silêncio. Aqui elas não têm como divergir.
 *
 * NÃO decide sobre estorno nem sobre a base (`isSettledExpense`): compõe-se
 * com elas, não as substitui.
 */
export type ExpenseViewFilter = 'personal' | 'corporate' | 'reimbursable';

export function matchesExpenseView(
  t: TransactionFlags,
  filters: readonly ExpenseViewFilter[],
): boolean {
  const isPersonal = !t.is_corporate_expense && !t.is_reimbursable;

  return (
    (filters.includes('personal') && isPersonal) ||
    (filters.includes('corporate') && !!t.is_corporate_expense) ||
    (filters.includes('reimbursable') && !!t.is_reimbursable)
  );
}

export function filterPureExpenses<T extends TransactionFlags>(transactions: T[]): T[] {
  return transactions.filter(isPersonalExpense);
}

export function filterPureIncome<T extends TransactionFlags>(transactions: T[]): T[] {
  return transactions.filter(isMonthlyIncome);
}
