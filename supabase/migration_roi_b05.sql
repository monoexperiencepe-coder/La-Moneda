-- B05 — Valoraciones terminales manuales para ROI/TIR (NO producción sin autorización).
-- Compatible con migration_cash_flow_b04_1_consolidated.sql (tablas distintas).

create table if not exists public.empresa_roi_terminal_valuations (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  valuation_date date not null,
  currency text not null check (currency in ('PEN', 'USD')),
  amount numeric(19, 4) not null check (amount is finite and amount >= 0),
  kind text not null check (kind in ('declared', 'registered', 'estimated')),
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists empresa_roi_terminal_valuations_empresa_idx
  on public.empresa_roi_terminal_valuations (empresa_id, valuation_date desc);

comment on table public.empresa_roi_terminal_valuations is
  'Valor terminal declarado/registrado para TIR histórica; no certifica mercado.';

alter table public.empresa_roi_terminal_valuations enable row level security;
alter table public.empresa_roi_terminal_valuations force row level security;

drop policy if exists empresa_roi_terminal_valuations_select on public.empresa_roi_terminal_valuations;
create policy empresa_roi_terminal_valuations_select on public.empresa_roi_terminal_valuations
  for select to authenticated
  using (public.is_active_user() = true and empresa_id = public.current_user_empresa_id());

drop policy if exists empresa_roi_terminal_valuations_insert on public.empresa_roi_terminal_valuations;
create policy empresa_roi_terminal_valuations_insert on public.empresa_roi_terminal_valuations
  for insert to authenticated
  with check (
    public.is_active_user() = true
    and empresa_id = public.current_user_empresa_id()
    and exists (
      select 1 from public.user_profiles p
      where p.id = auth.uid() and coalesce(p.is_active, true)
        and p.empresa_id = public.current_user_empresa_id()
        and p.role in ('admin', 'socio', 'contador')
    )
  );

drop policy if exists empresa_roi_terminal_valuations_update on public.empresa_roi_terminal_valuations;
create policy empresa_roi_terminal_valuations_update on public.empresa_roi_terminal_valuations
  for update to authenticated
  using (
    public.is_active_user() = true and empresa_id = public.current_user_empresa_id()
    and exists (
      select 1 from public.user_profiles p
      where p.id = auth.uid() and coalesce(p.is_active, true)
        and p.empresa_id = public.current_user_empresa_id()
        and p.role in ('admin', 'socio', 'contador')
    )
  )
  with check (empresa_id = public.current_user_empresa_id());

revoke all on public.empresa_roi_terminal_valuations from public, anon;
grant select, insert, update on public.empresa_roi_terminal_valuations to authenticated;