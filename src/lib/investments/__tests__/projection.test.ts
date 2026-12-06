import { describe, it, expect } from "vitest";
import { ALLOCATION_CLASSES, DEFAULT_TARGETS, type ClassTotals } from "../allocation";
import { classRate, contributionWeights, projectAll, projectScenario } from "../projection";

const zero = () => Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, 0])) as ClassTotals;
const only = (cls: keyof ClassTotals, v: number): ClassTotals => ({ ...zero(), [cls]: v });
const base = { targets: DEFAULT_TARGETS, monthly: 0, cdi: 13.65, ipca: 5 };

describe("classRate", () => {
  it("renda fixa = fração do CDI, com o deslocamento do cenário", () => {
    expect(classRate("tesouro_cdb", "base", 10)).toBeCloseTo(8.5);
    expect(classRate("tesouro_cdb", "conservador", 10)).toBeCloseTo(6.5);
    expect(classRate("tesouro_cdb", "otimista", 10)).toBeCloseTo(10.5);
  });
  it("classes sem taxa ficam em 0 em todos os cenários", () => {
    for (const s of ["conservador", "base", "otimista"] as const) expect(classRate("capitalizacao", s, 13)).toBe(0);
  });
  it("nunca fica negativa", () => expect(classRate("tesouro_cdb", "conservador", 1)).toBe(0));
});

describe("contributionWeights", () => {
  it("usa as metas quando somam 100", () => expect(contributionWeights(zero(), DEFAULT_TARGETS)?.acoes).toBeCloseTo(0.35));
  it("cai para o peso atual quando as metas não fecham", () => {
    const w = contributionWeights({ ...zero(), acoes: 300, fiis: 100 }, { ...DEFAULT_TARGETS, acoes: 50 });
    expect(w?.acoes).toBeCloseTo(0.75);
  });
  it("null sem base nenhuma", () => expect(contributionWeights(zero(), { ...DEFAULT_TARGETS, acoes: 0, tesouro_cdb: 0, lci_lca: 0, fiis: 0 })).toBeNull());
});

describe("projectScenario", () => {
  it("1 ano de R$ 1.000 a 8,5% a.a. rende 8,5%", () => {
    const p = projectScenario({ ...base, cdi: 10, totals: only("tesouro_cdb", 1000) }, "base");
    expect(p[1].value).toBeCloseTo(1085, 1);
    expect(p[1].profit).toBeCloseTo(85, 1);
  });

  it("dinheiro parado perde para a inflação: lucro real negativo", () => {
    const p = projectScenario({ ...base, totals: only("capitalizacao", 1000) }, "base");
    expect(p[1].profit).toBe(0);
    expect(p[1].realProfit).toBeLessThan(0);
    expect(p[1].ipcaLine).toBeCloseTo(1050, 1);
  });

  it("rendendo exatamente o IPCA, o lucro real é zero", () => {
    // 100% do CDI não existe aqui; usa CDI tal que 85% = IPCA.
    const cdi = 5 / 0.85;
    const p = projectScenario({ ...base, cdi, totals: only("tesouro_cdb", 1000) }, "base");
    expect(Math.abs(p[5].realProfit)).toBeLessThan(0.05);
  });

  it("aporte mensal entra no investido e na linha do IPCA", () => {
    const p = projectScenario({ ...base, totals: zero(), monthly: 500 }, "base");
    expect(p[1].invested).toBe(6000);
    expect(p[1].ipcaLine).toBeGreaterThan(6000);
  });

  it("conservador < base < otimista", () => {
    const r = projectAll({ ...base, monthly: 1000, totals: only("acoes", 10000) })!;
    expect(r.conservador[10].value).toBeLessThan(r.base[10].value);
    expect(r.base[10].value).toBeLessThan(r.otimista[10].value);
  });

  it("devolve ano 0 a 10", () => {
    const p = projectScenario({ ...base, totals: only("acoes", 1) }, "base");
    expect(p.map((x) => x.year)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe("projectAll", () => {
  it("null sem dinheiro", () => expect(projectAll({ ...base, totals: zero() })).toBeNull());
  it("null sem CDI ou IPCA", () => {
    expect(projectAll({ ...base, cdi: NaN, totals: only("acoes", 1) })).toBeNull();
    expect(projectAll({ ...base, ipca: NaN, totals: only("acoes", 1) })).toBeNull();
  });
});
