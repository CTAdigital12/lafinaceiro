import { describe, it, expect } from "vitest";
import { positions, DEFAULT_TARGETS, ALLOCATION_CLASSES, type ClassTotals } from "../allocation";
import { buildClaudeBrief } from "../claudeBrief";
import type { MarketIndicators } from "../marketIndicators";

const totals = (over: Partial<ClassTotals> = {}): ClassTotals =>
  ({ ...Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, 0])), ...over }) as ClassTotals;

const indicators: MarketIndicators = {
  selic: { date: "2026-12-08", value: 13.75 },
  cdi: { date: "2026-12-04", value: 13.65 },
  ipca12m: { date: "2026-10-01", value: 4.63 },
  focus: {
    ipca: { date: "2026-11-27", years: [{ year: 2026, median: 5.1715 }, { year: 2027, median: 5.1885 }] },
    selic: null,
  },
  fetchedAt: "",
};

const today = new Date(2026, 11, 7);

describe("buildClaudeBrief", () => {
  const rows = positions(totals({ tesouro_cdb: 98765.43, fundos: 32921.81 }), DEFAULT_TARGETS);
  const text = buildClaudeBrief(rows, indicators, today);

  // O texto sai do app: valor em reais não pode ir junto, em nenhum formato.
  it("não leva valores em reais", () => {
    expect(text).not.toMatch(/R\$|98765|98\.765|32921|32\.921|131687|131\.687/);
  });

  it("leva percentual atual e meta por classe", () => {
    expect(text).toContain("- Tesouro Direto e CDB: atual 75,0%, meta 25,0%");
    expect(text).toContain("- Fundos: atual 25,0%, meta 0,0%");
    expect(text).toContain("- Ações de dividendos: atual 0,0%, meta 35,0%");
  });

  it("omite classe sem posição e sem meta", () => {
    expect(text).not.toContain("Cripto");
  });

  it("mostra os indicadores com data", () => {
    expect(text).toContain("- Selic meta, ao ano: 13,75% (vigente em 07/12/2026)");
    expect(text).toContain("- CDI, ao ano: 13,65% (em 04/12/2026)");
    expect(text).toContain("- IPCA acumulado: 4,63% (12 meses até out/2026)");
    expect(text).toContain("(Focus de 27/11/2026): 2026: 5,17%; 2027: 5,19%");
  });

  it("marca como indisponível o que não veio", () => {
    expect(text).toContain("- Selic esperado pelo mercado (Focus): indisponível");
    const none = buildClaudeBrief(rows, null, today);
    expect(none).toContain("- CDI, ao ano: indisponível");
    expect(none).not.toMatch(/NaN|undefined|null/);
  });

  it("mostra o desvio de cada classe em relação à meta", () => {
    expect(text).toContain("atual 75,0%, meta 25,0% (50,0% acima da meta)");
    expect(text).toContain("atual 0,0%, meta 35,0% (35,0% abaixo da meta)");
  });

  it("pede opções concretas com histórico, comparativo e fonte", () => {
    expect(text).toContain("opções concretas");
    expect(text).toContain("12 meses, 3, 5 e 10 anos");
    expect(text).toContain("comparando as opções dentro de cada classe");
    expect(text).toContain("rentabilidade líquida de imposto e real");
    expect(text).toContain("Cite a fonte de cada número");
    expect(text).toContain("Não use blogs, agregadores");
    expect(text).toContain("Não invente nem estime números");
    expect(text).toContain("Rentabilidade passada não garante a futura");
  });

  it("não manda o modelo evitar ativos específicos nem envia os que o usuário tem", () => {
    expect(text).not.toContain("Não indique ações");
  });

  it("avisa quando a carteira está vazia", () => {
    expect(buildClaudeBrief(positions(totals(), DEFAULT_TARGETS), indicators, today)).toContain(
      "Ainda não tenho nada investido",
    );
  });
});
