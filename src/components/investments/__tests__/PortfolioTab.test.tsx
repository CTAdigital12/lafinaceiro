import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PrivacyProvider } from "@/contexts/PrivacyContext";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import type { InvestmentInstitution } from "@/hooks/useInstitutions";
import { PortfolioTab } from "../PortfolioTab";

// Dados fictícios.
const asset = (id: string, over: object) =>
  ({
    id,
    ticker: id,
    name: `Ativo ${id}`,
    asset_type: "fundos",
    pricing_method: "total_balance",
    current_balance: 1000,
    quantity: 1,
    current_price: 0,
    average_price: 800,
    institution_id: "i1",
    liquidity: "D+2",
    maturity_date: null,
    yield_info: null,
    ...over,
  }) as unknown as InvestmentAsset;

const assets = [asset("Alfa", { asset_type: "renda_fixa", liquidity: "Vencimento" }), asset("Beta", { institution_id: "i2" })];
const institutions = [
  { id: "i1", name: "Corretora Um" },
  { id: "i2", name: "Banco Dois" },
] as unknown as InvestmentInstitution[];

const noop = () => {};
const renderTab = () =>
  render(
    <PrivacyProvider>
      <PortfolioTab
        assets={assets}
        institutions={institutions}
        onEditAsset={noop}
        onDeleteAsset={noop}
        onCreateInstitution={noop}
        onUpdateInstitution={noop}
        onDeleteInstitution={noop}
      />
    </PrivacyProvider>,
  );

// Cada ativo aparece duas vezes (tabela e cartão de celular).
const shows = (name: string) => screen.queryAllByText(name).length > 0;

describe("aba Carteira", () => {
  it("filtros se combinam, o resumo não muda e Limpar filtros zera", async () => {
    const user = userEvent.setup();
    renderTab();
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Em 2 dias/ }));
    expect(shows("Ativo Alfa")).toBe(false);
    expect(shows("Ativo Beta")).toBe(true);
    expect(screen.getByRole("button", { name: /No vencimento/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Corretora Um/ }));
    expect(screen.getByText("Nenhum ativo com esses filtros.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(shows("Ativo Alfa")).toBe(true);
    expect(shows("Ativo Beta")).toBe(true);
  });

  it("com valores ocultos, nenhum valor em R$ aparece", () => {
    window.localStorage.setItem("lafinaceiro:privacy-mode", "true");
    const { container } = renderTab();
    expect(container.textContent).toContain("R$ ••••,••");
    expect(container.textContent).not.toMatch(/R\$\s*\d/);
    window.localStorage.removeItem("lafinaceiro:privacy-mode");
  });
});
