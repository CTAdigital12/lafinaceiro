/** Cor de cada tipo de ativo na aba Carteira (barra, lista e grupos da tabela). */
const COLORS: Record<string, string> = {
  renda_fixa: "bg-blue-500",
  renda_variavel: "bg-violet-500",
  acoes: "bg-violet-500",
  etfs: "bg-fuchsia-500",
  bdrs: "bg-pink-500",
  fundos: "bg-green-600",
  fiis: "bg-teal-500",
  crypto: "bg-amber-500",
  saldo_corretora: "bg-slate-400",
  capitalizacao: "bg-foreground",
};

export const typeColor = (type: string): string => COLORS[type] ?? "bg-muted-foreground";
