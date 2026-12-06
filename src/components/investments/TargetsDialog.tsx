import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  ALLOCATION_CLASSES,
  ALLOCATION_CLASS_LABELS,
  targetsAreValid,
  targetsSum,
  type Targets,
} from "@/lib/investments/allocation";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: Targets;
  saving: boolean;
  onSave: (targets: Targets) => void;
}

export function TargetsDialog({ open, onOpenChange, targets, saving, onSave }: Props) {
  const [draft, setDraft] = useState<Targets>(targets);

  useEffect(() => {
    if (open) setDraft(targets);
  }, [open, targets]);

  const sum = targetsSum(draft);
  const valid = targetsAreValid(draft);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Metas da carteira</DialogTitle>
          <DialogDescription>Quanto você quer ter em cada classe. A soma precisa dar 100%.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {ALLOCATION_CLASSES.map((cls) => (
            <div key={cls} className="flex items-center justify-between gap-3">
              <Label htmlFor={`meta-${cls}`} className="flex-1">{ALLOCATION_CLASS_LABELS[cls]}</Label>
              <div className="w-28">
                <CurrencyInput
                  id={`meta-${cls}`}
                  withPrefix={false}
                  decimalScale={1}
                  value={draft[cls]}
                  onValueChange={(v) => setDraft((d) => ({ ...d, [cls]: v ?? 0 }))}
                />
              </div>
              <span className="text-sm text-muted-foreground">%</span>
            </div>
          ))}
          <div className={`flex justify-between border-t border-border pt-3 text-sm font-semibold ${valid ? "text-foreground" : "text-destructive"}`}>
            <span>Soma</span>
            <span>{sum.toFixed(1).replace(".", ",")}%</span>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={!valid || saving} onClick={() => onSave(draft)}>Salvar metas</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
