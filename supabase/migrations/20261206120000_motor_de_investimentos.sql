-- Motor de investimentos, parte 1: subtipo de renda fixa e metas por classe.
--
-- ANTES DE APLICAR: rode `npm run backup` (scripts/backup/README.md). Esta
-- migração só ADICIONA coluna e tabela; não altera nem apaga dado existente,
-- mas o backup é a regra para qualquer SQL em produção.
--
-- Cole ESTE arquivo no SQL Editor (nada de supabase/tests/).
--
-- 1) investment_assets.fixed_income_kind
--    O cadastro só tinha "Renda Fixa", e a estratégia separa Tesouro/CDB de
--    LCI/LCA (isentas de IR, com carência). NULL = ainda não classificado; o
--    motor trata NULL como Tesouro/CDB até o usuário escolher o subtipo.
--
-- 2) investment_targets
--    Meta (em %) por classe de alocação. Conta única: a linha é de quem
--    digitou (`user_id`), mas os dois logins veem e alteram as mesmas linhas,
--    como nas demais tabelas (20261121180000). A soma das metas ser 100 é
--    validada no app, não aqui: o usuário edita uma classe por vez.

alter table public.investment_assets
  add column if not exists fixed_income_kind text;

alter table public.investment_assets
  drop constraint if exists investment_assets_fixed_income_kind_check;

alter table public.investment_assets
  add constraint investment_assets_fixed_income_kind_check
  check (fixed_income_kind is null or fixed_income_kind in ('tesouro', 'cdb', 'lci', 'lca'));

create table if not exists public.investment_targets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  asset_class text not null
    check (asset_class in ('acoes', 'tesouro_cdb', 'lci_lca', 'fiis', 'fundos', 'cripto', 'saldo')),
  target_pct  numeric not null check (target_pct >= 0 and target_pct <= 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, asset_class)
);

alter table public.investment_targets enable row level security;

-- INSERT: sempre no nome de quem digitou.
create policy investment_targets_insert on public.investment_targets
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- SELECT/UPDATE/DELETE: próprio OU de quem compartilha comigo (conta única).
create policy conta_unica_select on public.investment_targets
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.shared_access s
       where s.owner_id = investment_targets.user_id
         and s.shared_with_user_id = (select auth.uid())
    )
  );

create policy conta_unica_update on public.investment_targets
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.shared_access s
       where s.owner_id = investment_targets.user_id
         and s.shared_with_user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.shared_access s
       where s.owner_id = investment_targets.user_id
         and s.shared_with_user_id = (select auth.uid())
    )
  );

create policy conta_unica_delete on public.investment_targets
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.shared_access s
       where s.owner_id = investment_targets.user_id
         and s.shared_with_user_id = (select auth.uid())
    )
  );

-- A1: nada é alcançável sem MFA (AAL2), como nas demais tabelas.
create policy require_aal2 on public.investment_targets
  as restrictive
  for all
  to authenticated
  using      ((select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.jwt() ->> 'aal') = 'aal2');

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- VERIFICAÇÃO (rodar depois de aplicar). Esperado: 5 policies em
-- investment_targets (insert, 3 conta_unica_*, require_aal2) e a coluna nova.
-- ---------------------------------------------------------------------------
--
-- select policyname, permissive, cmd from pg_policies
--  where schemaname = 'public' and tablename = 'investment_targets' order by 1;
--
-- select column_name from information_schema.columns
--  where table_name = 'investment_assets' and column_name = 'fixed_income_kind';

-- ---------------------------------------------------------------------------
-- ROLLBACK — remove só o que esta migração criou (a coluna perde o subtipo
-- escolhido; os ativos em si não são tocados).
-- ---------------------------------------------------------------------------
--
-- drop table if exists public.investment_targets;
-- alter table public.investment_assets drop constraint if exists investment_assets_fixed_income_kind_check;
-- alter table public.investment_assets drop column if exists fixed_income_kind;
-- notify pgrst, 'reload schema';
