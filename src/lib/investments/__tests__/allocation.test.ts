import { describe, it, expect } from "vitest";
import {
  ALLOCATION_CLASSES,
  DEFAULT_TARGETS,
  classOfAssetType,
  positions,
  splitContribution,
  suggestTickers,
  targetsAreValid,
  totalsByClass,
  type ClassTotals,
  type Targets,
} from "@/lib/investments/allocation";
import type { InvestmentAsset } from "@/hooks/useInvestments";

const targets: Targets = DEFAULT_TARGETS;
// Mesmos números do desenho: patrimônio 25.000.
const totals: ClassTotals = { acoes: 6000, tesouro_cdb: 11000, lci_lca: 3000, fiis: 5000, fundos: 0, capitalizacao: 0, cripto: 0, saldo: 0 };
const sum = (l: { amount: number }[]) => Math.round(l.reduce((s, x) => s + x.amount, 0) * 100) / 100;
const by = (l: { cls: string; amount: number }[], c: string) => l.find((x) => x.cls === c)!.amount;
const asset = (o: Partial<InvestmentAsset>): InvestmentAsset =>
  ({ id: "a", name: "X", ticker: "X", asset_type: "renda_variavel", quantity: 10, current_price: 10, current_balance: 0,
     pricing_method: "unit_price", fixed_income_kind: null, ...o }) as InvestmentAsset;

describe("classOfAssetType", () => {
  it("agrupa os tipos do cadastro", () => {
    expect(classOfAssetType("renda_variavel")).toBe("acoes");
    expect(classOfAssetType("capitalizacao")).toBe("capitalizacao");
    expect(classOfAssetType("crypto")).toBe("cripto");
    expect(classOfAssetType("saldo_corretora")).toBe("saldo");
    expect(classOfAssetType("fiis")).toBe("fiis");
  });
  it("renda fixa: só LCI e LCA vão para a classe isenta; o resto, e o que não foi classificado, é Tesouro/CDB", () => {
    expect(classOfAssetType("renda_fixa", "lci")).toBe("lci_lca");
    expect(classOfAssetType("renda_fixa", "lca")).toBe("lci_lca");
    expect(classOfAssetType("renda_fixa", "cdb")).toBe("tesouro_cdb");
    expect(classOfAssetType("renda_fixa", "tesouro")).toBe("tesouro_cdb");
    expect(classOfAssetType("renda_fixa", null)).toBe("tesouro_cdb");
    expect(classOfAssetType("renda_fixa")).toBe("tesouro_cdb");
  });
  it("tipo desconhecido não some do total", () => {
    expect(classOfAssetType("qualquer_coisa")).toBe("acoes");
  });
});

describe("splitContribution", () => {
  it("a soma fecha exatamente no aporte", () => {
    expect(sum(splitContribution(totals, targets, 1500))).toBe(1500);
    expect(sum(splitContribution(totals, targets, 1000.01))).toBe(1000.01);
    expect(sum(splitContribution(totals, targets, 0.07))).toBe(0.07);
  });
  it("classe acima da meta não recebe nada (não vende, só deixa de comprar)", () => {
    const r = splitContribution(totals, targets, 1500);
    expect(by(r, "tesouro_cdb")).toBe(0);
    expect(by(r, "acoes")).toBeGreaterThan(by(r, "lci_lca"));
    expect(by(r, "lci_lca")).toBeGreaterThan(by(r, "fiis"));
    expect(by(r, "fiis")).toBeGreaterThan(0);
  });
  it("classe com meta zero não recebe aporte", () => {
    const r = splitContribution(totals, targets, 1500);
    expect(by(r, "cripto")).toBe(0);
    expect(by(r, "saldo")).toBe(0);
    expect(by(r, "fundos")).toBe(0);
  });
  it("aporte maior que a soma das faltas: o excedente vai pelas metas e ainda fecha", () => {
    const r = splitContribution(totals, targets, 100000);
    expect(sum(r)).toBe(100000);
    expect(by(r, "tesouro_cdb")).toBeGreaterThan(0);
  });
  it("carteira vazia divide pelas metas", () => {
    const vazio = Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, 0])) as ClassTotals;
    const r = splitContribution(vazio, targets, 1000);
    expect(by(r, "acoes")).toBe(350);
    expect(by(r, "tesouro_cdb")).toBe(250);
    expect(by(r, "cripto")).toBe(0);
  });
  it("aporte zero ou negativo não distribui", () => {
    expect(sum(splitContribution(totals, targets, 0))).toBe(0);
    expect(sum(splitContribution(totals, targets, -5))).toBe(0);
  });
  it("recusa meta que não soma 100", () => {
    expect(() => splitContribution(totals, { ...targets, acoes: 30 }, 100)).toThrow();
  });
});

describe("metas e posições", () => {
  it("as metas iniciais somam 100", () => {
    expect(targetsAreValid(DEFAULT_TARGETS)).toBe(true);
  });
  it("valida a soma de 100 e recusa negativa", () => {
    expect(targetsAreValid({ ...targets, saldo: 1 })).toBe(false);
    expect(targetsAreValid({ ...targets, saldo: -5, acoes: 40 })).toBe(false);
  });
  it("calcula o desvio em pontos percentuais", () => {
    const t = positions(totals, targets).find((p) => p.cls === "tesouro_cdb")!;
    expect(t.currentPct).toBeCloseTo(44);
    expect(t.gapPct).toBeCloseTo(19);
  });
  it("o PIC (capitalização) não entra em Tesouro/CDB", () => {
    const t = totalsByClass([
      asset({ asset_type: "capitalizacao", pricing_method: "total_balance", current_balance: 3893.11 }),
      asset({ asset_type: "renda_fixa", fixed_income_kind: "cdb", pricing_method: "total_balance", current_balance: 1000 }),
    ]);
    expect(t.capitalizacao).toBe(3893.11);
    expect(t.tesouro_cdb).toBe(1000);
  });
  it("totalsByClass separa LCI de CDB e usa saldo na renda fixa", () => {
    const t = totalsByClass([
      asset({ asset_type: "renda_fixa", fixed_income_kind: "lci", pricing_method: "total_balance", current_balance: 1000 }),
      asset({ asset_type: "renda_fixa", fixed_income_kind: "cdb", pricing_method: "total_balance", current_balance: 500 }),
      asset({ asset_type: "renda_variavel", quantity: 3, current_price: 100 }),
    ]);
    expect(t.lci_lca).toBe(1000);
    expect(t.tesouro_cdb).toBe(500);
    expect(t.acoes).toBe(300);
  });
});

describe("suggestTickers", () => {
  it("dá 3 por classe da estratégia", () => {
    for (const c of ["acoes", "tesouro_cdb", "lci_lca", "fiis"] as const) {
      expect(suggestTickers(c, [])).toHaveLength(3);
    }
  });
  it("classes sem lista não sugerem nada", () => {
    for (const c of ["saldo", "fundos", "cripto", "capitalizacao"] as const) expect(suggestTickers(c, [])).toEqual([]);
  });
  it("o que o usuário já tem vem primeiro, sem repetir", () => {
    const r = suggestTickers("acoes", [asset({ ticker: "bbse3", name: "BB Seguridade" }), asset({ ticker: "PETR4", name: "Petro" })]);
    expect(r.map((s) => s.ticker)).toEqual(["BBSE3", "PETR4", "TAEE11"]);
    expect(r.filter((s) => s.owned).length).toBe(2);
  });
  it("ativo zerado não conta como 'já tem'", () => {
    const r = suggestTickers("acoes", [asset({ ticker: "PETR4", quantity: 0 })]);
    expect(r.some((s) => s.owned)).toBe(false);
  });
  it("renda fixa não lista o nome livre do cadastro como se fosse ticker", () => {
    const r = suggestTickers("tesouro_cdb", [asset({ asset_type: "renda_fixa", ticker: "CDB-XYZ", pricing_method: "total_balance", current_balance: 900 })]);
    expect(r.some((s) => s.owned)).toBe(false);
  });
});
