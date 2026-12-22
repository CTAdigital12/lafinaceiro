import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Linha já importada cuja data foi mudada depois, e o extrato traz de novo.
 *
 * Em 13/12/2026 o pagamento da fatura (R$ 8.254,48) foi movido de 14/12 para
 * 13/12 para acompanhar a planilha do cartão. O extrato da conta seguiu
 * dizendo 14/12; a regra exata exige o mesmo dia e, em 21/12, o pagamento
 * entrou de novo: saldo da conta R$ 8.254,48 abaixo do banco e a fatura do
 * cartão zerada. A regra está em `deduplication.manual.test.ts`; aqui se prova
 * a fiação até o que é gravado.
 */

const updates = vi.hoisted(() => [] as Array<{ patch: unknown; ids: string[] }>);
const createTransactionMock = vi.hoisted(() => vi.fn());
const regras = vi.hoisted(() => ({
  findCategoryForDescription: () => null,
  findCorporateForDescription: () => false,
  findInvestmentContributionForDescription: () => false,
  createRule: { mutateAsync: vi.fn() },
}));
const SEM_CARTOES = vi.hoisted(() => [] as unknown[]);

const MANUAL = vi.hoisted(() => [
  {
    id: "pagamento-fatura", date: "2026-12-13", amount: 8254.48, type: "expense",
    description: "FATURA PAGA Personnalite", original_description: "FATURA PAGA Personnalite",
    status: "completed", is_provisional: false, split_group_id: null, split_parent_id: null,
  },
]);

vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const nome of ["select", "eq", "gte", "lte", "order"]) chain[nome] = () => chain;
  // A busca pagina: a 1ª página traz o manual, a 2ª vem vazia.
  chain.range = (from: number) => Promise.resolve({ data: from === 0 ? MANUAL : [], error: null });
  chain.update = (patch: unknown) => ({
    in: (_col: string, ids: string[]) => {
      updates.push({ patch, ids });
      return Promise.resolve({ error: null });
    },
  });
  return { supabase: { from: () => chain } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useCategories", () => ({
  useCategories: () => ({ categories: [], createCategory: { mutateAsync: vi.fn() } }),
  groupCategoriesByParent: () => [],
}));
vi.mock("@/hooks/useCategorizationRules", () => ({ useCategorizationRules: () => regras }));
vi.mock("@/hooks/useTransactions", () => ({
  useTransactions: () => ({ createTransaction: { mutateAsync: createTransactionMock } }),
}));
vi.mock("@/hooks/useAccounts", () => ({
  useAccounts: () => ({ accounts: [], updateAccount: { mutateAsync: vi.fn() } }),
}));
vi.mock("@/hooks/useCreditCards", () => ({ useCreditCards: () => ({ creditCards: SEM_CARTOES }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { AccountReviewModal } from "../AccountReviewModal";

beforeEach(() => {
  updates.length = 0;
  createTransactionMock.mockReset().mockResolvedValue({ id: "nova" });
});

const FATURA = { date: "2026-12-14", description: "FATURA PAGA Personnalite", amount: 8254.48, type: "expense" as const };

const renderReview = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountReviewModal open onOpenChange={() => {}} items={[FATURA]} accountId="conta-itau" accountName="Itaú Conta" />
    </QueryClientProvider>,
  );

const confirmar = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => expect(screen.getByRole("button", { name: /Confirmar Importação/ })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: /Confirmar Importação/ }));
};

describe("AccountReviewModal — importada com a data mudada", () => {
  it("não grava de novo: devolve ao lançamento a data do banco", async () => {
    const user = userEvent.setup();
    renderReview();

    expect(await screen.findByText(/Já importada em 2026-12-13: passa para a data do banco/)).toBeInTheDocument();

    await confirmar(user);

    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toEqual({
      patch: { original_description: "FATURA PAGA Personnalite", date: "2026-12-14" },
      ids: ["pagamento-fatura"],
    });
    expect(createTransactionMock).not.toHaveBeenCalled();
  });
});
