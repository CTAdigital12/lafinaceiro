-- Compra paga com o saldo que já estava na corretora.
--
-- ANTES DE APLICAR: rode `npm run backup`. A migração só ACRESCENTA uma coluna
-- anulável e um índice em `investment_transactions`; não altera nem apaga dado.
-- Cole ESTE arquivo no SQL Editor (nada de supabase/tests/).
--
-- Quando o dinheiro já está na corretora (ativo "Saldo em Corretora") e vira
-- ação, o app registra a COMPRA do ativo e uma BAIXA no saldo. A baixa é uma
-- operação `sell` comum, só que presa à compra por esta coluna:
--
--   funds_operation_id = id da compra que a baixa pagou
--
-- Assim a tela mostra "Usado na compra de ISAE4" em vez de "Resgate", e editar
-- ou excluir a compra desfaz a baixa junto. Sem a coluna, a baixa seria um
-- resgate solto, sem como saber de qual compra veio.
--
-- ON DELETE SET NULL: se a compra sumir por fora do app, a baixa vira um
-- resgate comum e o saldo continua coerente com o histórico (em vez de a
-- baixa desaparecer em silêncio e o saldo ficar maior do que é).

alter table public.investment_transactions
  add column if not exists funds_operation_id uuid
  references public.investment_transactions(id) on delete set null;

-- Uma compra é paga por no máximo uma baixa.
create unique index if not exists investment_transactions_funds_operation_uniq
  on public.investment_transactions (funds_operation_id)
  where funds_operation_id is not null;

notify pgrst, 'reload schema';

-- VERIFICAÇÃO. Esperado: 1 linha (coluna uuid, anulável) e 1 linha (índice).
--
-- select column_name, data_type, is_nullable from information_schema.columns
--  where table_schema = 'public' and table_name = 'investment_transactions'
--    and column_name = 'funds_operation_id';
-- select indexname from pg_indexes
--  where schemaname = 'public' and indexname = 'investment_transactions_funds_operation_uniq';

-- ROLLBACK (só se nenhuma baixa estiver ligada a uma compra; senão elas voltam a
-- ser resgates comuns, sem perda de saldo):
--
-- drop index if exists public.investment_transactions_funds_operation_uniq;
-- alter table public.investment_transactions drop column if exists funds_operation_id;
