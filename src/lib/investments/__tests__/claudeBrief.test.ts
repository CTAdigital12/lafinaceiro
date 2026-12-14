import { describe, it, expect } from "vitest";
import { positions, DEFAULT_TARGETS, ALLOCATION_CLASSES, type ClassTotals } from "../allocation";
import { buildClaudeBrief } from "../claudeBrief";
import type { MarketIndicators } from "../marketIndicators";
import { months } from "./monthsFixture";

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
  history: { cdi: months("2016-12", "2026-12", 1), ipca: months("2016-12", "2026-11", 0.5) },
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

  it("traz o histórico dos benchmarks calculado, sem usar o mês parcial", () => {
    expect(text).toContain("## Histórico dos benchmarks");
    expect(text).toContain("- 12 meses (dez/2025 a nov/2026): CDI 12,68%, IPCA 6,17%, CDI real 6,14%");
    expect(text).toContain(
      "- 3 anos (dez/2023 a nov/2026): CDI acumulado 43,1% (12,68% a.a.), IPCA acumulado 19,7% (6,17% a.a.), CDI real 6,14% a.a.",
    );
    expect(text).toContain("- 10 anos (dez/2016 a nov/2026)");
    expect(text).toContain("não os refaça");
  });

  it("marca o histórico como indisponível quando a função não o trouxe", () => {
    const none = buildClaudeBrief(rows, { ...indicators, history: { cdi: null, ipca: null } }, today);
    expect(none).toContain("## Histórico dos benchmarks");
    expect(none).toMatch(/Histórico dos benchmarks[^\n]*\n- indisponível/);
    expect(none).not.toMatch(/NaN|undefined/);
  });

  it("trata desvio menor que 2 pontos como na meta", () => {
    const near = buildClaudeBrief(
      [{ cls: "tesouro_cdb", currentPct: 23.7, targetPct: 25 }],
      indicators,
      today,
    );
    expect(near).toContain("atual 23,7%, meta 25,0% (praticamente na meta)");
    expect(near).not.toContain("1,3% abaixo da meta");
  });

  it("pede regras de cálculo: IPCA esperado, IR do horizonte e conta à mostra", () => {
    expect(text).toContain("deflacione pelo IPCA esperado do Focus");
    expect(text).toContain("acima de 720 dias: 15%");
    expect(text).toContain("12 meses (361 a 720 dias) paga 17,5%, não 15%");
    expect(text).toContain("Mostre a conta");
    expect(text).toContain("nem invente um");
  });

  it("pede comparação LCI/LCA × CDB, saída das classes acima da meta e divergências", () => {
    expect(text).toContain("a partir de quantos % do CDI uma LCI/LCA compensa");
    expect(text).toContain("não suponha qual produto eu tenho");
    expect(text).toContain("Divergências e incertezas");
  });

  it("trata dado não confirmado como hipótese, fora da ordem de prioridade", () => {
    expect(text).toContain("é hipótese, não fato");
    expect(text).toContain("cenário rotulado como hipotético");
    expect(text).toContain("não o use como critério da ordem de prioridade");
    expect(text).toContain("A prioridade só pode se apoiar em dado confirmado e datado");
  });

  it("marca dado defasado, exige relatório completo e resumo conferido", () => {
    expect(text).toContain("\"defasado\" qualquer dado com mais de 90 dias");
    expect(text).toContain("Nunca abandone o relatório");
    expect(text).toContain("confira cada número dele com elas");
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

describe("indicador guardado do último acesso", () => {
  it("sai marcado como desatualizado no texto", () => {
    const rows = positions(totals(), DEFAULT_TARGETS);
    const text = buildClaudeBrief(rows, { ...indicators, stale: { cdi: "2026-12-04T15:00:00Z" } }, today);
    expect(text).toMatch(/CDI, ao ano: .*\[desatualizado: obtido em 04\/12\/2026/);
    expect(text.match(/desatualizado: obtido/g)).toHaveLength(1);
  });
});
