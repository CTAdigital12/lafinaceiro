import { useState, useCallback, useEffect } from "react";
import { Upload, FileText, Loader2, X, Check, AlertCircle, Calendar, Settings } from "lucide-react";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { useDate } from "@/contexts/DateContext";
import { parseInvoiceRows, convertToImportedItems } from "@/lib/csvInvoiceParser";
import { isInvoicePaymentLine } from "@/lib/invoicePaymentLine";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { fileToRows } from "@/lib/fileToRows";
import { edgeFunctionAuthHeaders } from "@/lib/edgeFunctionAuth";
import { edgeFunctionErrorMessage } from "@/lib/edgeFunctionError";

interface InvoiceImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creditCardId: string;
  creditCardName: string;
  closingDate: number;
  onImportComplete: (data: ImportCompleteData) => void;
}

export interface ImportedItem {
  purchase_date: string;       // Data da compra (YYYY-MM-DD) - do PDF
  posting_date: string;        // Data do upload (YYYY-MM-DD) - hoje
  due_date: string;            // Data de vencimento (YYYY-MM-DD) - do cabeçalho
  transaction_value: number;   // Valor da linha/parcela
  description: string;
  installment_current?: number;
  installment_total?: number;
  is_post_closing?: boolean;
  card_last_digits?: string;   // 4 últimos dígitos do cartão virtual (quando a fatura informa)
  /**
   * Linha de CRÉDITO da fatura (valor negativo no arquivo): estorno, ajuste de
   * arredondamento de parcelamento, devolução. `transaction_value` continua
   * POSITIVO — o sinal vive aqui, e vira `is_refund` na gravação.
   */
  is_credit?: boolean;
}

export interface ImportCompleteData {
  items: ImportedItem[];
  future_installments: ImportedItem[];
  post_closing_count: number;
  invoice_month: number;
  invoice_year: number;
  closing_day: number;
  due_date: string;
  invoice_total: number | null;
  calculated_total: number;
  validation_warning: string | null;
}

const MONTHS = [
  { value: "1", label: "Janeiro" },
  { value: "2", label: "Fevereiro" },
  { value: "3", label: "Março" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Maio" },
  { value: "6", label: "Junho" },
  { value: "7", label: "Julho" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Setembro" },
  { value: "10", label: "Outubro" },
  { value: "11", label: "Novembro" },
  { value: "12", label: "Dezembro" },
];

const CLOSING_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

export function InvoiceImportModal({
  open,
  onOpenChange,
  creditCardId,
  creditCardName,
  closingDate: defaultClosingDate,
  onImportComplete,
}: InvoiceImportModalProps) {
  const { currentDate } = useDate();
  const { toast } = useToast();
  const fmt = useFormatCurrency();
  const [isDragOver, setIsDragOver] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [invoiceMonth, setInvoiceMonth] = useState<string>(() => String(currentDate.getMonth() + 1));
  const [invoiceYear, setInvoiceYear] = useState<string>(() => String(currentDate.getFullYear()));
  const [closingDay, setClosingDay] = useState<number>(defaultClosingDate);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // O modal fica montado com a página: sem isto o período era o do dia em que
  // ela carregou, mesmo depois de a pessoa navegar para outro mês.
  useEffect(() => {
    if (!open) return;
    setInvoiceMonth(String(currentDate.getMonth() + 1));
    setInvoiceYear(String(currentDate.getFullYear()));
  }, [open, currentDate]);

  // Trocar o mês leva o ano junto, para o que fica mais perto do mês da tela:
  // "Janeiro" escolhido em dezembro é o do ano que vem.
  const handleMonthChange = (value: string) => {
    const distance = Number(value) - (currentDate.getMonth() + 1);
    const shift = distance < -6 ? 1 : distance > 6 ? -1 : 0;
    setInvoiceMonth(value);
    setInvoiceYear(String(currentDate.getFullYear() + shift));
  };

  // Update closingDay when prop changes (e.g., opening modal for different card)
  useEffect(() => {
    setClosingDay(defaultClosingDate);
  }, [defaultClosingDate]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      validateAndSetFile(droppedFile);
    }
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      validateAndSetFile(selectedFile);
    }
  };

  const validateAndSetFile = (file: File) => {
    setError(null);
    
    const validTypes = [
      'application/pdf',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/png',
      'image/jpeg',
      'text/csv',
    ];
    
    // Also accept .csv files by extension since MIME type can vary
    const isCSV = file.name.toLowerCase().endsWith('.csv');
    
    if (!validTypes.includes(file.type) && !isCSV) {
      setError("Formato não suportado. Use PDF, Excel, CSV ou imagem (PNG/JPG).");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Arquivo muito grande. Máximo 10MB.");
      return;
    }

    setFile(file);
  };

  const processSpreadsheetFile = async (file: File): Promise<void> => {
    const month = parseInt(invoiceMonth);
    const year = parseInt(invoiceYear);

    const rows = await fileToRows(file);
    const parsed = parseInvoiceRows(rows, {
      invoiceMonth: month,
      invoiceYear: year,
      closingDay: closingDay,
    });

    // Pagamento, que o banco lista como crédito, não é conteúdo da fatura:
    // importado, viraria estorno e abateria a fatura em dobro.
    const asLine = (t: (typeof parsed)[number]) => ({ description: t.description, isCredit: !!t.is_credit });
    const paymentLines = parsed.filter((t) => isInvoicePaymentLine(asLine(t)));
    const transactions = parsed.filter((t) => !isInvoicePaymentLine(asLine(t)));
    if (paymentLines.length > 0) {
      toast({
        title: "Pagamento deixado de fora",
        description: `${paymentLines.map((t) => `${t.description} (${fmt(t.amount)})`).join(", ")} — não é compra. Confira se já está registrado no sistema.`,
      });
    }

    if (transactions.length === 0) {
      throw new Error("Nenhuma transação encontrada na planilha. Verifique se o formato está correto.");
    }
    
    const { items, post_closing_count } = convertToImportedItems(
      transactions,
      month,
      year,
      closingDay
    );
    
    // Calculate due date (15th of invoice month by default)
    const dueDate = `${year}-${String(month).padStart(2, "0")}-15`;
    
    // Calculate totals
    const calculatedTotal = items.reduce((sum, item) => sum + item.transaction_value, 0);
    
    onImportComplete({
      items,
      future_installments: [],
      post_closing_count,
      invoice_month: month,
      invoice_year: year,
      closing_day: closingDay,
      due_date: dueDate,
      invoice_total: null,
      calculated_total: calculatedTotal,
      validation_warning: null,
    });
    
    onOpenChange(false);
    resetState();
  };

  const processFile = async () => {
    if (!file) return;

    setIsProcessing(true);
    setError(null);

    try {
      // CSV e planilhas Excel (XLS/XLSX) são lidos localmente, de forma
      // determinística. Só PDF/imagens vão para a IA.
      const name = file.name.toLowerCase();
      const isSpreadsheet =
        name.endsWith('.csv') ||
        name.endsWith('.xls') ||
        name.endsWith('.xlsx') ||
        file.type === 'text/csv' ||
        file.type === 'application/vnd.ms-excel' ||
        file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      if (isSpreadsheet) {
        await processSpreadsheetFile(file);
        return;
      }

      // For PDF/Images - call edge function
      const formData = new FormData();
      formData.append('file', file);
      formData.append('credit_card_id', creditCardId);
      formData.append('invoice_month', invoiceMonth);
      formData.append('invoice_year', invoiceYear);
      formData.append('closing_date', String(closingDay));

      // Extended timeout for AI processing (3 minutes)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 180000);

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-invoice`,
        {
          method: 'POST',
          headers: await edgeFunctionAuthHeaders(),
          body: formData,
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      const data = await response.json();

      if (!response.ok) {
        throw new Error(edgeFunctionErrorMessage(data, "Erro ao processar fatura"));
      }

      if (data.items && data.items.length > 0) {
        onImportComplete({
          items: data.items,
          future_installments: data.future_installments || [],
          post_closing_count: data.post_closing_count || 0,
          invoice_month: parseInt(invoiceMonth),
          invoice_year: parseInt(invoiceYear),
          closing_day: closingDay,
          due_date: data.due_date || '',
          invoice_total: data.invoice_total || null,
          calculated_total: data.calculated_total || 0,
          validation_warning: data.validation_warning || null,
        });
        onOpenChange(false);
        resetState();
      } else {
        setError("Nenhuma transação encontrada na fatura. Verifique se o arquivo está correto.");
      }
    } catch (err) {
      console.error("Error processing invoice:", err);
      setError(err instanceof Error ? err.message : "Erro ao processar fatura");
    } finally {
      setIsProcessing(false);
    }
  };

  const resetState = () => {
    setFile(null);
    setError(null);
    setIsProcessing(false);
    setShowAdvanced(false);
  };

  const handleClose = (open: boolean) => {
    if (!isProcessing) {
      onOpenChange(open);
      if (!open) resetState();
    }
  };

  // Generate year options (current year and 2 years before/after)
  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);

  // Calculate billing cycle info
  const month = parseInt(invoiceMonth);
  const year = parseInt(invoiceYear);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const startDay = closingDay + 1;
  const endDay = closingDay;
  const prevMonthName = MONTHS.find(m => m.value === String(prevMonth))?.label || "";
  const currentMonthName = MONTHS.find(m => m.value === String(month))?.label || "";

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={handleClose}
      title="Importar Fatura"
      description={`${creditCardName} - Envie a fatura em PDF, Excel, CSV ou imagem`}
      className="sm:max-w-md"
    >

        <div className="space-y-4">
          {/* Month/Year selector - MANDATORY */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-sm font-medium">
              <Calendar className="h-4 w-4" />
              Período da Fatura *
            </Label>
            <div className="flex gap-2">
              <Select value={invoiceMonth} onValueChange={handleMonthChange}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={invoiceYear} onValueChange={setInvoiceYear}>
                <SelectTrigger className="w-24">
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Advanced settings (closing day) */}
          <Collapsible open={showAdvanced} onOpenChange={setShowAdvanced}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground">
                <Settings className="h-4 w-4" />
                Configurações avançadas
                <span className="ml-auto text-xs">
                  {showAdvanced ? "▲" : "▼"}
                </span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-3 pt-2">
              <div className="space-y-2">
                <Label className="text-sm">Dia de Fechamento</Label>
                <Select value={String(closingDay)} onValueChange={(v) => setClosingDay(parseInt(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Dia" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLOSING_DAYS.map((d) => (
                      <SelectItem key={d} value={String(d)}>
                        Dia {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Compras após o dia {closingDay} entram na próxima fatura
                </p>
              </div>
            </CollapsibleContent>
          </Collapsible>

          {/* Billing cycle info */}
          <div className="p-3 rounded-lg bg-muted/50 border text-sm">
            <p className="font-medium text-foreground mb-1">Ciclo desta fatura:</p>
            <p className="text-muted-foreground">
              {startDay.toString().padStart(2, '0')}/{prevMonthName.slice(0, 3)}/{prevYear} até {endDay.toString().padStart(2, '0')}/{currentMonthName.slice(0, 3)}/{year}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Cartão fecha dia {closingDay}
            </p>
          </div>

          {/* File upload area */}
          {!file ? (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(
                "border-2 border-dashed rounded-xl p-8 text-center transition-all cursor-pointer",
                isDragOver
                  ? "border-primary bg-primary/5"
                  : "border-muted-foreground/25 hover:border-primary/50"
              )}
            >
              <input
                type="file"
                accept=".pdf,.xls,.xlsx,.png,.jpg,.jpeg,.csv"
                onChange={handleFileSelect}
                className="hidden"
                id="invoice-file"
              />
              <label htmlFor="invoice-file" className="cursor-pointer">
                <Upload className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="text-sm font-medium">
                  Arraste o arquivo aqui ou clique para selecionar
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  PDF, Excel, CSV ou imagem (máx. 10MB)
                </p>
              </label>
            </div>
          ) : (
            <div className="border rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <FileText className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                {!isProcessing && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setFile(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {isProcessing && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processando fatura...</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
              <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => handleClose(false)}
              disabled={isProcessing}
            >
              Cancelar
            </Button>
            <Button
              className="flex-1"
              onClick={processFile}
              disabled={!file || isProcessing}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processando...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4 mr-2" />
                  Processar Fatura
                </>
              )}
            </Button>
          </div>
        </div>
    </ResponsiveDialog>
  );
}
