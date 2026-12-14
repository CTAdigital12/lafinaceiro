import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { InvestmentInstitution } from "@/hooks/useInstitutions";
import { InstitutionModal } from "./InstitutionModal";
import type { InstitutionFormData } from "./InstitutionModal";

interface InstitutionsListProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  institutions: InvestmentInstitution[];
  onCreateInstitution: (data: InstitutionFormData) => void;
  onUpdateInstitution: (data: InstitutionFormData & { id: string }) => void;
  onDeleteInstitution: (id: string) => void;
}

export function InstitutionsList({
  open,
  onOpenChange,
  institutions,
  onCreateInstitution,
  onUpdateInstitution,
  onDeleteInstitution,
}: InstitutionsListProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInstitution, setEditingInstitution] = useState<InvestmentInstitution | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const handleEdit = (institution: InvestmentInstitution) => {
    setEditingInstitution(institution);
    setModalOpen(true);
  };

  const handleSubmit = (data: InstitutionFormData) => {
    if (editingInstitution) {
      onUpdateInstitution({ id: editingInstitution.id, ...data });
    } else {
      onCreateInstitution(data);
    }
    setEditingInstitution(null);
  };

  const handleCloseModal = (open: boolean) => {
    setModalOpen(open);
    if (!open) setEditingInstitution(null);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Instituições</DialogTitle>
            <DialogDescription>Editar, excluir ou cadastrar uma instituição.</DialogDescription>
          </DialogHeader>
          {institutions.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Nenhuma instituição cadastrada
            </p>
          ) : (
            <div>
              {institutions.map((institution) => (
                <div key={institution.id} className="flex items-center gap-3 border-b border-border/50 py-2">
                  <span
                    className="text-lg w-8 h-8 flex items-center justify-center rounded-lg"
                    style={{ backgroundColor: `${institution.color}20` }}
                  >
                    {institution.icon}
                  </span>
                  <span className="font-medium">{institution.name}</span>
                  <div className="ml-auto flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Editar ${institution.name}`}
                      onClick={() => handleEdit(institution)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Excluir ${institution.name}`}
                      onClick={() => setDeleteId(institution.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Button className="justify-self-start" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4 mr-1" />
            Nova
          </Button>
        </DialogContent>
      </Dialog>

      <InstitutionModal
        open={modalOpen}
        onOpenChange={handleCloseModal}
        institution={editingInstitution}
        onSubmit={handleSubmit}
      />

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir instituição?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Os ativos vinculados a esta instituição ficarão sem instituição.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteId) onDeleteInstitution(deleteId);
                setDeleteId(null);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
