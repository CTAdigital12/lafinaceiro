import { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { buildClaudeBrief, type BriefPosition } from "@/lib/investments/claudeBrief";
import type { MarketIndicators } from "@/lib/investments/marketIndicators";

interface Props {
  positions: BriefPosition[];
  indicators: MarketIndicators | null | undefined;
  loading?: boolean;
}

export function ClaudeBriefCard({ positions, indicators, loading }: Props) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const text = open ? buildClaudeBrief(positions, indicators, new Date()) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Texto copiado", description: "Cole numa conversa nova do Claude, com a busca na web ligada." });
    } catch {
      toast({
        title: "Não foi possível copiar",
        description: "Selecione o texto na caixa e copie manualmente.",
        variant: "destructive",
      });
    }
  };

  return (
    <Card>
      <CardHeader className="p-5 pb-3">
        <CardTitle className="text-base">Análise de mercado no Claude</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-5 pt-0">
        <p className="text-sm text-muted-foreground">
          Gera um texto com os indicadores, os percentuais da carteira e o pedido de análise, para você colar no
          Claude. Não leva valores em reais nem nomes de ativos. Nada é enviado pelo app.
        </p>
        <Button variant="outline" onClick={() => setOpen(true)} disabled={loading}>
          {loading ? "Carregando indicadores…" : "Ver texto para copiar"}
        </Button>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Texto para o Claude</DialogTitle>
            <DialogDescription>
              Confira antes de colar. A resposta pode ter erros: abra as fontes antes de decidir. Não é recomendação de
              investimento.
            </DialogDescription>
          </DialogHeader>
          <Textarea readOnly value={text} aria-label="Texto para o Claude" className="h-72 font-mono text-xs" />
          <DialogFooter className="gap-2">
            <Button variant="outline" asChild>
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" />
                Abrir o Claude
              </a>
            </Button>
            <Button onClick={copy}>
              <Copy className="mr-2 h-4 w-4" />
              Copiar texto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
