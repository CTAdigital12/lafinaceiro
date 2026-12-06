/**
 * Motor de investimentos — divisão da carteira e aporte do mês.
 *
 * Tudo aqui é puro e determinístico: não lê banco, não chama API e não usa IA.
 * A sugestão é por CLASSE de ativo; os tickers (até 3 por classe) vêm do que o
 * usuário já tem e, para completar, de uma lista curada em `suggestionCatalog`.
 *
 * Dinheiro é calculado em CENTAVOS inteiros, para a soma das sugestões fechar
 * exatamente no valor do aporte (sem sobra de R$ 0,01 por arredondamento).
 */
import { getAssetPatrimony } from "./assetPatrimony";
import type { InvestmentAsset } from "@/hooks/useInvestments";
import { SUGGESTION_CATALOG, type CatalogItem } from "./suggestionCatalog";

export const ALLOCATION_CLASSES = ["acoes", "tesouro_cdb", "lci_lca", "fiis", "fundos", "capitalizacao", "cripto", "saldo"] as const;
export type AllocationClass = (typeof ALLOCATION_CLASSES)[number];

export const ALLOCATION_CLASS_LABELS: Record<AllocationClass, string> = {
  acoes: "Ações de dividendos",
  tesouro_cdb: "Tesouro Direto e CDB",
  lci_lca: "LCI e LCA",
  fiis: "Fundos imobiliários",
  fundos: "Fundos",
  capitalizacao: "Título de capitalização (PIC)",
  cripto: "Cripto",
  saldo: "Saldo em corretora",
};

/** Metas iniciais (estratégia de dividendos e renda). Somam 100. */
export const DEFAULT_TARGETS: Record<AllocationClass, number> = {
  acoes: 35,
  tesouro_cdb: 25,
  lci_lca: 20,
  fiis: 20,
  fundos: 0,
  capitalizacao: 0,
  cripto: 0,
  saldo: 0,
};

/** Subtipos de renda fixa que o cadastro oferece. */
export const FIXED_INCOME_KINDS = ["tesouro", "cdb", "lci", "lca"] as const;
export type FixedIncomeKind = (typeof FIXED_INCOME_KINDS)[number];
export const FIXED_INCOME_KIND_LABELS: Record<FixedIncomeKind, string> = {
  tesouro: "Tesouro Direto",
  cdb: "CDB",
  lci: "LCI",
  lca: "LCA",
};

/**
 * Classe de um ativo. `renda_variavel` é o tipo que o cadastro oferece para
 * ações, ETFs e BDRs (ver assetTypes.ts), então cai em "acoes". `fiis` existe
 * na CHECK do banco mesmo fora da união de tipos; por isso o parâmetro é string.
 *
 * Renda fixa sem subtipo (`null`) conta como Tesouro/CDB: é o que já estava
 * cadastrado antes de o subtipo existir, e só LCI/LCA é a exceção declarada.
 */
export function classOfAssetType(assetType: string, fixedIncomeKind?: string | null): AllocationClass {
  switch (assetType) {
    case "renda_fixa":
      return fixedIncomeKind === "lci" || fixedIncomeKind === "lca" ? "lci_lca" : "tesouro_cdb";
    case "capitalizacao":
      // Título de capitalização não é renda fixa de verdade (parte do pagamento
      // vai para sorteio e custo); fica numa classe própria, sem meta na estratégia.
      return "capitalizacao";
    case "renda_variavel":
    case "acoes":
    case "etfs":
    case "bdrs":
      return "acoes";
    case "fiis":
      return "fiis";
    case "fundos":
      return "fundos";
    case "crypto":
      return "cripto";
    case "saldo_corretora":
      return "saldo";
    default:
      // Tipo desconhecido não pode sumir do total: conta como renda variável.
      return "acoes";
  }
}

const classOf = (a: InvestmentAsset) => classOfAssetType(a.asset_type, a.fixed_income_kind);

export type ClassTotals = Record<AllocationClass, number>;

const zeroTotals = (): ClassTotals =>
  Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c, 0])) as ClassTotals;

/** Patrimônio atual por classe, em reais. */
export function totalsByClass(assets: InvestmentAsset[]): ClassTotals {
  const totals = zeroTotals();
  for (const asset of assets) {
    totals[classOf(asset)] += getAssetPatrimony(asset);
  }
  return totals;
}

/** Metas em %, uma por classe. Devem somar 100. */
export type Targets = Record<AllocationClass, number>;

export const targetsSum = (targets: Targets): number =>
  ALLOCATION_CLASSES.reduce((sum, c) => sum + (targets[c] || 0), 0);

/** Meta válida: nenhuma negativa e soma exatamente 100 (tolerância de 0,001). */
export const targetsAreValid = (targets: Targets): boolean =>
  ALLOCATION_CLASSES.every((c) => (targets[c] || 0) >= 0) && Math.abs(targetsSum(targets) - 100) < 0.001;

export interface ClassPosition {
  cls: AllocationClass;
  current: number; // reais
  currentPct: number;
  targetPct: number;
  /** currentPct - targetPct: positivo = acima da meta. */
  gapPct: number;
}

export function positions(totals: ClassTotals, targets: Targets): ClassPosition[] {
  const total = ALLOCATION_CLASSES.reduce((s, c) => s + totals[c], 0);
  return ALLOCATION_CLASSES.map((cls) => {
    const currentPct = total > 0 ? (totals[cls] / total) * 100 : 0;
    return { cls, current: totals[cls], currentPct, targetPct: targets[cls] || 0, gapPct: currentPct - (targets[cls] || 0) };
  });
}

export interface ContributionLine {
  cls: AllocationClass;
  amount: number; // reais, 2 casas
}

/**
 * Divide o aporte entre as classes para chegar o mais perto possível da meta,
 * SEM vender nada: só as classes abaixo da meta (considerando o patrimônio já
 * somado ao aporte) recebem dinheiro, na proporção do que falta a cada uma.
 * Se o aporte sobrar depois de zerar todas as faltas, o resto vai pelas metas.
 */
export function splitContribution(totals: ClassTotals, targets: Targets, contribution: number): ContributionLine[] {
  const cents = Math.round(contribution * 100);
  if (!targetsAreValid(targets)) throw new Error("As metas precisam somar 100%.");
  if (!(cents > 0)) return ALLOCATION_CLASSES.map((cls) => ({ cls, amount: 0 }));

  const current = ALLOCATION_CLASSES.reduce((s, c) => s + totals[c], 0);
  const newTotal = current + cents / 100;

  const need = ALLOCATION_CLASSES.map((c) => Math.max(0, (targets[c] / 100) * newTotal - totals[c]));
  const needSum = need.reduce((a, b) => a + b, 0);

  // Peso de cada classe: a falta, ou (se o aporte cobre todas as faltas) a falta
  // mais o excedente repartido pela meta.
  let weights: number[];
  if (needSum >= cents / 100) {
    weights = need;
  } else {
    const extra = cents / 100 - needSum;
    weights = ALLOCATION_CLASSES.map((c, i) => need[i] + (extra * targets[c]) / 100);
  }
  const wSum = weights.reduce((a, b) => a + b, 0);

  // Maior resto: piso em centavos e o que sobra vai para quem tem a maior fração.
  const raw = weights.map((w) => (w / wSum) * cents);
  const floors = raw.map(Math.floor);
  let left = cents - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (weights[i] > 0) {
      floors[i] += 1;
      left -= 1;
    }
  }
  return ALLOCATION_CLASSES.map((cls, i) => ({ cls, amount: floors[i] / 100 }));
}

export interface TickerSuggestion extends CatalogItem {
  /** Já está na carteira do usuário. */
  owned: boolean;
}

/**
 * Até 3 sugestões por classe: primeiro o que o usuário JÁ TEM naquela classe
 * (maior posição primeiro), depois a lista curada, sem repetir ticker.
 */
export function suggestTickers(cls: AllocationClass, assets: InvestmentAsset[], limit = 3): TickerSuggestion[] {
  const catalog = SUGGESTION_CATALOG[cls];
  const seen = new Set<string>();
  const out: TickerSuggestion[] = [];
  const owned = assets
    .filter((a) => classOfAssetType(a.asset_type) === cls && a.ticker && getAssetPatrimony(a) > 0)
    .sort((a, b) => getAssetPatrimony(b) - getAssetPatrimony(a));

  // Renda fixa e fundos: o "ticker" do cadastro é nome livre, não código de bolsa.
  // Só classes com código de bolsa listam o que o usuário tem.
  const listsOwned = cls === "acoes" || cls === "fiis";
  if (listsOwned) {
    for (const a of owned) {
      const key = a.ticker.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ticker: key, name: a.name, why: "Você já tem este ativo", tag: "na carteira", owned: true });
      if (out.length >= limit) return out;
    }
  }
  for (const item of catalog) {
    const key = item.ticker.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, owned: false });
    if (out.length >= limit) break;
  }
  return out;
}
