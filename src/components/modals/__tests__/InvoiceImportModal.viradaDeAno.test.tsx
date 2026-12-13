import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * A fatura de janeiro é importada em dezembro. O ano do período ficava o do
 * dia em que a página carregou: escolher "Janeiro" dava janeiro do ano que
 * passou, e todas as compras viravam pós-fechamento (desmarcadas na revisão).
 */

const tela = vi.hoisted(() => ({ data: new Date(2026, 11, 13) }));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/contexts/DateContext", () => ({ useDate: () => ({ currentDate: tela.data }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useFormatCurrency", () => ({ useFormatCurrency: () => String }));

import { InvoiceImportModal } from "../InvoiceImportModal";

// O Select do Radix usa APIs de ponteiro que o jsdom não tem.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

const modal = (open: boolean) => (
  <InvoiceImportModal
    open={open}
    onOpenChange={() => {}}
    creditCardId="personnalite"
    creditCardName="Itaú Personnalité Black"
    closingDate={8}
    onImportComplete={() => {}}
  />
);

describe("InvoiceImportModal — virada de ano", () => {
  it("escolher Janeiro em dezembro/2026 é janeiro/2027", async () => {
    tela.data = new Date(2026, 11, 13);
    const user = userEvent.setup();
    render(modal(true));

    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: "Janeiro" }));

    expect(screen.getByText("09/Dez/2026 até 08/Jan/2027")).toBeInTheDocument();
  });

  it("escolher Dezembro com a tela em janeiro/2027 é dezembro/2026", async () => {
    tela.data = new Date(2027, 0, 5);
    const user = userEvent.setup();
    render(modal(true));

    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: "Dezembro" }));

    expect(screen.getByText("09/Nov/2026 até 08/Dez/2026")).toBeInTheDocument();
  });

  it("abre no mês que a tela mostra agora, não no de quando a página carregou", () => {
    tela.data = new Date(2026, 11, 13);
    const { rerender } = render(modal(false));
    tela.data = new Date(2027, 0, 13);
    rerender(modal(true));

    expect(screen.getByText("09/Dez/2026 até 08/Jan/2027")).toBeInTheDocument();
  });
});
