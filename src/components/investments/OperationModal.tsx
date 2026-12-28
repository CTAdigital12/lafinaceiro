import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logError } from "@/lib/errorHandler";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  InvestmentAsset,
  InvestmentTransaction,
  SELECTABLE_ASSET_TYPES,
  assetTypeLabel,
} from "@/hooks/useInvestments";
import { LinkToAccountSection } from "./LinkToAccountSection";
import { isAutoCreatedLinkedTransaction } from "@/lib/investments/linkedTransaction";
import { motivoDeNaoPagarComSaldo, saldoAssets } from "@/lib/investments/saldoFunding";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import type { NovaOperacao, NovoAtivo } from "@/hooks/useInvestments";
import type { AssetType } from "@/hooks/useInvestments";

const formSchema = z
  .object({
    operationType: z.enum(["buy", "sell", "dividend"]),
    assetId: z.string().optional(),
    newAsset: z.boolean().default(false),
    assetName: z.string().optional(),
    assetTicker: z.string().optional(),
    assetType: z.string().optional(),
    date: z.string().min(1, "Data é obrigatória"),
    quantity: z.number().min(0.00000001, "Quantidade deve ser maior que 0"),
    unitPrice: z.number().min(0, "Preço deve ser maior ou igual a 0"),
    fees: z.number().min(0).default(0),
    createExpense: z.boolean().default(false),
    accountId: z.string().optional(),
    categoryId: z.string().optional(),
    // Compra (aplicação) e venda (resgate): vincular lançamento existente ou criar.
    linkMode: z.enum(["existing", "new"]).optional(),
    existingTransactionId: z.string().optional(),
    // Compra paga com o saldo que já estava na corretora (em vez da conta corrente).
    fundWithSaldo: z.boolean().default(false),
    saldoAssetId: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.operationType === "buy" && data.fundWithSaldo && !data.saldoAssetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["saldoAssetId"],
        message: "Selecione o saldo da corretora",
      });
    }
    if (!data.createExpense) return;

    if (!data.accountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accountId"],
        message: "Selecione a conta",
      });
    }

    if (data.operationType === "buy" || data.operationType === "sell") {
      const linkMode = data.linkMode ?? "existing";
      if (linkMode === "existing" && !data.existingTransactionId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["existingTransactionId"],
          message:
            data.operationType === "buy"
              ? "Selecione o débito a vincular"
              : "Selecione a receita a vincular",
        });
      }
      if (linkMode === "new" && !data.categoryId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categoryId"],
          message: "Selecione a categoria",
        });
      }
    }
  });

type FormValues = z.infer<typeof formSchema>;

interface OperationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assets: InvestmentAsset[];
  operation?: InvestmentTransaction | null;
  onSubmit: (data: NovaOperacao) => void;
  onCreateAsset: (data: NovoAtivo) => Promise<InvestmentAsset>;
}

export function OperationModal({
  open,
  onOpenChange,
  assets,
  operation,
  onSubmit,
  onCreateAsset,
}: OperationModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isEditing = !!operation;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      operationType: "buy",
      newAsset: false,
      date: new Date().toISOString().split("T")[0],
      quantity: 0,
      unitPrice: 0,
      fees: 0,
      createExpense: false,
      linkMode: "existing",
      fundWithSaldo: false,
    },
  });

  const formatCurrency = useFormatCurrency();
  const operationType = form.watch("operationType");
  const isNewAsset = form.watch("newAsset");
  const quantity = form.watch("quantity");
  const unitPrice = form.watch("unitPrice");
  const fees = form.watch("fees");
  const date = form.watch("date");
  const fundWithSaldo = form.watch("fundWithSaldo");
  const saldoAssetId = form.watch("saldoAssetId");
  const watchedAssetId = form.watch("assetId");

  const totalValue = quantity * unitPrice + (operationType === "buy" ? fees : 0);

  // Em edit mode, busca a transação vinculada (se houver) para pré-popular
  // a seção de vinculação. Ela não vem em useUnlinkedTransactions porque está
  // linkada — passamos como `additionalTransaction` ao LinkToAccountSection.
  const { data: linkedTx } = useQuery({
    queryKey: ["investment_linked_tx", operation?.linked_transaction_id],
    enabled: !!(open && isEditing && operation?.linked_transaction_id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("id, account_id, category_id, type, amount, description, date")
        .eq("id", operation!.linked_transaction_id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Em edit mode, a baixa de saldo que pagou esta compra (se houve) pré-popula
  // "Pagar com saldo". Fica fora de `useUnlinkedTransactions`: não é lançamento
  // da conta corrente, é outra operação de investimento.
  const { data: fundingLegs } = useQuery({
    queryKey: ["investment_funding_leg", operation?.id],
    enabled: !!(open && isEditing && operation?.type === "buy"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investment_transactions")
        .select("id, asset_id, total_value")
        .eq("funds_operation_id", operation!.id);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Reset / pré-preenchimento. Roda em mudança de `open` e `operation`.
  useEffect(() => {
    if (!open) {
      form.reset();
      return;
    }
    if (operation) {
      form.reset({
        operationType: operation.type,
        assetId: operation.asset_id,
        newAsset: false,
        date: operation.date,
        quantity: operation.quantity,
        unitPrice: operation.unit_price,
        fees: operation.fees,
        createExpense: false, // será setado abaixo quando linkedTx chegar
        linkMode: "existing",
      });
    }
  }, [open, operation, form]);

  // Quando a transação vinculada chega, marca os campos de link.
  useEffect(() => {
    if (!open || !isEditing || !operation || !linkedTx) return;

    if (operation.type === "buy" || operation.type === "sell") {
      // Criado por nós ("Investimento:" / "Resgate:") → linkMode="new". Senão
      // é lançamento do usuário (o débito do extrato, a receita lançada à
      // mão) referenciado em linkMode="existing".
      const isAutoCreated = isAutoCreatedLinkedTransaction(operation.type, linkedTx.description);
      form.setValue("accountId", linkedTx.account_id ?? undefined);
      if (isAutoCreated) {
        form.setValue("linkMode", "new");
        form.setValue("categoryId", linkedTx.category_id ?? undefined);
      } else {
        form.setValue("linkMode", "existing");
        form.setValue("existingTransactionId", linkedTx.id);
      }
      form.setValue("createExpense", true);
    }
  }, [open, isEditing, operation, linkedTx, form]);

  useEffect(() => {
    if (!open || !isEditing || !fundingLegs?.length) return;
    form.setValue("fundWithSaldo", true);
    form.setValue("saldoAssetId", fundingLegs[0].asset_id ?? undefined);
    form.setValue("createExpense", false);
  }, [open, isEditing, fundingLegs, form]);

  // Saldos que podem pagar esta compra: ativos de saldo, menos o próprio ativo comprado.
  const saldoOptions = saldoAssets(assets).filter((a) => a.id !== watchedAssetId);
  const showSaldoSection = operationType === "buy" && (saldoOptions.length > 0 || fundWithSaldo);
  const selectedSaldo = saldoOptions.find((a) => a.id === saldoAssetId);
  // Ao editar, o saldo da baixa antiga volta antes da nova valer: conta como disponível.
  const devolucao = fundingLegs?.find((l) => l.asset_id === saldoAssetId)?.total_value ?? 0;
  const saldoWarning =
    operationType === "buy" && fundWithSaldo && saldoAssetId && watchedAssetId
      ? motivoDeNaoPagarComSaldo({
          saldoAsset: selectedSaldo,
          compraAssetId: watchedAssetId,
          saldoAssetId,
          valor: totalValue,
          devolucao,
        })
      : null;

  const handleSubmit = async (values: FormValues) => {
    setIsSubmitting(true);
    try {
      let assetId = values.assetId;

      // If creating new asset
      if (values.newAsset && values.assetName && values.assetTicker && values.assetType) {
        const newAsset = await onCreateAsset({
          name: values.assetName,
          ticker: values.assetTicker.toUpperCase(),
          // O campo do formulário é `string` porque o select nasce vazio
          // (""), o que não cabe no enum. A escolha vem de
          // `SELECTABLE_ASSET_TYPES`, então em runtime é sempre um `AssetType`.
          asset_type: values.assetType as AssetType,
          quantity: 0,
          average_price: 0,
          current_price: values.unitPrice,
        });
        assetId = newAsset.id;
      }

      if (!assetId) {
        form.setError("assetId", { message: "Selecione um ativo" });
        setIsSubmitting(false);
        return;
      }

      // Lucro realizado só faz sentido em ativos `unit_price` (ações/ETFs),
      // onde `average_price` é o preço médio POR COTA. Em `total_balance`
      // (renda_fixa, fundos com 1 "cota" = posição inteira), `average_price`
      // guarda o valor inicial aportado e `unit_price` da venda é o valor
      // parcial resgatado — subtrair os dois daria um número sem sentido.
      let realizedProfit = null;
      if (values.operationType === "sell") {
        const asset = assets.find((a) => a.id === assetId);
        if (asset && asset.pricing_method === "unit_price") {
          realizedProfit = (values.unitPrice - asset.average_price) * values.quantity;
        }
      }

      const fundedBySaldo =
        values.operationType === "buy" && values.fundWithSaldo ? values.saldoAssetId : undefined;

      await onSubmit({
        asset_id: assetId,
        type: values.operationType,
        date: values.date,
        quantity: values.quantity,
        unit_price: values.unitPrice,
        fees: values.fees,
        total_value: totalValue,
        realized_profit: realizedProfit,
        // Pagar com saldo e mexer na conta corrente se excluem.
        createExpenseTransaction: fundedBySaldo ? false : values.createExpense,
        fundedBySaldoAssetId: fundedBySaldo,
        accountId: values.accountId,
        categoryId: values.categoryId,
        linkMode:
          values.operationType === "buy" || values.operationType === "sell"
            ? (values.linkMode ?? "existing")
            : undefined,
        existingTransactionId:
          (values.operationType === "buy" || values.operationType === "sell") &&
          (values.linkMode ?? "existing") === "existing"
            ? values.existingTransactionId
            : undefined,
      });

      onOpenChange(false);
    } catch (error) {
      logError(error, "OperationModal");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Editar Operação" : "Nova Operação"}</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            {isEditing ? (
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div>
                      <Tabs value={operationType}>
                        <TabsList className="grid w-full grid-cols-3">
                          <TabsTrigger value="buy" disabled>Compra</TabsTrigger>
                          <TabsTrigger value="sell" disabled>Venda / Resgate</TabsTrigger>
                          <TabsTrigger value="dividend" disabled>Dividendo</TabsTrigger>
                        </TabsList>
                      </Tabs>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    Para mudar o tipo, exclua e crie uma nova operação.
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              <Tabs
                value={operationType}
                onValueChange={(v) => form.setValue("operationType", v as FormValues["operationType"])}
              >
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="buy">Compra</TabsTrigger>
                  <TabsTrigger value="sell">Venda / Resgate</TabsTrigger>
                  <TabsTrigger value="dividend">Dividendo</TabsTrigger>
                </TabsList>
              </Tabs>
            )}

            {!isEditing && (
              <FormField
                control={form.control}
                name="newAsset"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormLabel className="font-normal">Novo ativo (não cadastrado)</FormLabel>
                  </FormItem>
                )}
              />
            )}

            {!isNewAsset ? (
              <FormField
                control={form.control}
                name="assetId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ativo</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione o ativo" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {assets.map((asset) => (
                          <SelectItem key={asset.id} value={asset.id}>
                            {asset.ticker} - {asset.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="assetTicker"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Ticker</FormLabel>
                        <FormControl>
                          <Input placeholder="VALE3" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="assetType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tipo</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Tipo" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {SELECTABLE_ASSET_TYPES.map((value) => (
                              <SelectItem key={value} value={value}>
                                {assetTypeLabel(value)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="assetName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nome do Ativo</FormLabel>
                      <FormControl>
                        <Input placeholder="Vale S.A." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}

            <FormField
              control={form.control}
              name="date"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Data</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quantidade</FormLabel>
                    <FormControl>
                      <CurrencyInput
                        name={field.name}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        value={field.value}
                        onValueChange={field.onChange}
                        withPrefix={false}
                        decimalScale={8}
                        placeholder="0"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="unitPrice"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Preço Unitário</FormLabel>
                    <FormControl>
                      <CurrencyInput
                        name={field.name}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {operationType === "buy" && (
              <FormField
                control={form.control}
                name="fees"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Taxas</FormLabel>
                    <FormControl>
                      <CurrencyInput
                        name={field.name}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <div className="p-3 bg-muted/50 rounded-lg">
              <p className="text-sm text-muted-foreground">Valor Total</p>
              <p className="text-xl font-bold">
                {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(totalValue)}
              </p>
            </div>

            {showSaldoSection && (
              <div className="space-y-3 p-3 border rounded-lg">
                <FormField
                  control={form.control}
                  name="fundWithSaldo"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={!!field.value}
                          onCheckedChange={(checked) => {
                            field.onChange(!!checked);
                            // Um modo exclui o outro: o dinheiro sai do saldo OU da conta.
                            if (checked) form.setValue("createExpense", false);
                          }}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel className="font-normal">Pagar com o saldo da corretora</FormLabel>
                        <p className="text-xs text-muted-foreground">
                          O dinheiro já está na corretora: baixa o saldo e não mexe na conta corrente.
                        </p>
                      </div>
                    </FormItem>
                  )}
                />
                {fundWithSaldo && (
                  <FormField
                    control={form.control}
                    name="saldoAssetId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Saldo</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value ?? ""}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione o saldo" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {saldoOptions.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name} — {formatCurrency(a.current_balance || 0)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {saldoWarning && <p className="text-sm text-destructive">{saldoWarning}</p>}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>
            )}

            {(operationType === "buy" || operationType === "sell") && !(operationType === "buy" && fundWithSaldo) && (
              <LinkToAccountSection
                mode={operationType}
                form={form}
                refDate={date}
                additionalTransaction={
                  isEditing &&
                  (operation?.type === "buy" || operation?.type === "sell") &&
                  linkedTx &&
                  !isAutoCreatedLinkedTransaction(operation.type, linkedTx.description)
                    ? {
                        id: linkedTx.id,
                        date: linkedTx.date,
                        amount: linkedTx.amount,
                        description: linkedTx.description ?? null,
                      }
                    : null
                }
              />
            )}

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? "Salvando..."
                  : isEditing
                    ? "Salvar alterações"
                    : "Salvar Operação"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
