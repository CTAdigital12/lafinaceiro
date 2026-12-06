-- Motor de investimentos: classe própria para o título de capitalização (PIC).
--
-- ANTES DE APLICAR: rode `npm run backup`. Só troca uma CHECK de
-- `investment_targets` (tabela criada em 20261206120000); não toca em dado.
-- Cole ESTE arquivo no SQL Editor (nada de supabase/tests/).
--
-- O PIC deixou de contar como Tesouro/CDB: virou a classe `capitalizacao`, e a
-- tabela de metas precisa aceitar esse valor. Aplique ANTES de salvar metas na
-- tela, senão o salvamento falha na CHECK.

alter table public.investment_targets
  drop constraint if exists investment_targets_asset_class_check;

alter table public.investment_targets
  add constraint investment_targets_asset_class_check
  check (asset_class in ('acoes', 'tesouro_cdb', 'lci_lca', 'fiis', 'fundos', 'capitalizacao', 'cripto', 'saldo'));

notify pgrst, 'reload schema';

-- VERIFICAÇÃO. Esperado: 1 linha, com 'capitalizacao' na definição.
--
-- select pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.investment_targets'::regclass and contype = 'c' and conname like '%asset_class%';

-- ROLLBACK (só se nenhuma meta de 'capitalizacao' tiver sido salva):
--
-- delete from public.investment_targets where asset_class = 'capitalizacao';
-- alter table public.investment_targets drop constraint if exists investment_targets_asset_class_check;
-- alter table public.investment_targets add constraint investment_targets_asset_class_check
--   check (asset_class in ('acoes','tesouro_cdb','lci_lca','fiis','fundos','cripto','saldo'));
-- notify pgrst, 'reload schema';
