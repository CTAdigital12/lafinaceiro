/**
 * Lista curada de exemplos por classe. NÃO é recomendação de investimento e não
 * é ranqueada por dados de mercado (isso vem num PR posterior, com cotações e
 * indicadores): são instrumentos amplos e líquidos, para o usuário pesquisar.
 * Editar esta lista é decisão de produto — confira cada código antes de mudar.
 */
export interface CatalogItem {
  /** Código de bolsa; para renda fixa, o nome do tipo de título. */
  ticker: string;
  name: string;
  why: string;
  /** Etiqueta curta no cartão (setor, tijolo/papel, carência...). */
  tag: string;
}

export const SUGGESTION_CATALOG: Record<
  "acoes" | "tesouro_cdb" | "lci_lca" | "fiis" | "fundos" | "capitalizacao" | "cripto" | "saldo",
  CatalogItem[]
> = {
  acoes: [
    { ticker: "BBSE3", name: "BB Seguridade", why: "Seguros, setor perene de dividendos", tag: "seguros" },
    { ticker: "TAEE11", name: "Taesa", why: "Transmissão de energia, receita previsível", tag: "energia" },
    { ticker: "VALE3", name: "Vale", why: "Commodity: proteção cambial e dividendos extraordinários", tag: "commodity" },
  ],
  tesouro_cdb: [
    { ticker: "Tesouro IPCA+", name: "Tesouro IPCA+", why: "Trava taxa real acima da inflação no longo prazo", tag: "longo prazo" },
    { ticker: "Tesouro IPCA+ com juros semestrais", name: "Tesouro IPCA+ com juros semestrais", why: "Mesma proteção, com renda a cada 6 meses", tag: "longo prazo" },
    { ticker: "CDB pós-fixado", name: "CDB pós-fixado", why: "Caixa de oportunidade para comprar ações ou FIIs em queda", tag: "liquidez" },
  ],
  lci_lca: [
    { ticker: "LCI pós-fixada", name: "LCI pós-fixada", why: "% do CDI, isenta de IR; a carência favorece quem não resgata", tag: "carência" },
    { ticker: "LCA pós-fixada", name: "LCA pós-fixada", why: "% do CDI, isenta de IR; ligada ao agronegócio", tag: "carência" },
    { ticker: "LCI/LCA prefixada", name: "LCI ou LCA prefixada", why: "Trava a taxa, também isenta de IR", tag: "carência" },
  ],
  fiis: [
    { ticker: "HGLG11", name: "CSHG Logística", why: "Galpões logísticos", tag: "tijolo" },
    { ticker: "KNRI11", name: "Kinea Renda Imobiliária", why: "Lajes corporativas e galpões", tag: "tijolo" },
    { ticker: "MXRF11", name: "Maxi Renda", why: "Recebíveis, rende mais com juros altos", tag: "papel" },
  ],
  fundos: [],
  capitalizacao: [],
  cripto: [],
  saldo: [],
};
