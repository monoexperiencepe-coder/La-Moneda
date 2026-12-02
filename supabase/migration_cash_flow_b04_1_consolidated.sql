-- B03/B04.1 — Flujo de caja y conciliación multimoneda (CONSOLIDADO para autorización futura).
-- Sustituye propuesta inicial migration_cash_flow_b03.sql (misma semántica + precisión monetaria).
-- NO ejecutar en producción sin revisión explícita. Idempotente: CREATE IF NOT EXISTS.

create table if not exists public.empresa_cash_settings (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  effective_opening_date date not null,
  opening_balance_pen numeric(19, 4) not null,
  opening_balance_usd numeric(19, 4) not null default 0,
  balance_timing text not null default 'start_of_day'
    check (balance_timing in ('start_of_day', 'end_of_day')),
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint empresa_cash_settings_opening_pen_finite check (opening_balance_pen is finite),
  constraint empresa_cash_settings_opening_usd_finite check (opening_balance_usd is finite)
);

create unique index if not exists empresa_cash_settings_empresa_uidx
  on public.empresa_cash_settings (empresa_id);

comment on table public.empresa_cash_settings is
  'Apertura PEN/USD por empresa (DEC-008). Un registro vigente; historial en empresa_cash_settings_audit.';

create table if not exists public.empresa_cash_settings_audit (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  settings_snapshot jsonb not null,
  change_reason text,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists empresa_cash_settings_audit_empresa_idx
  on public.empresa_cash_settings_audit (empresa_id, changed_at desc);

create table if not exists public.cash_reconciliations (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  period_from date not null,
  period_to date not null,
  currency text not null check (currency in ('PEN', 'USD')),
  expected_balance numeric(19, 4) not null,
  declared_balance numeric(19, 4) not null,
  difference numeric(19, 4) generated always as (declared_balance - expected_balance) stored,
  reserves_amount numeric(19, 4) not null default 0,
  restricted_amount numeric(19, 4) not null default 0,
  available_balance numeric(19, 4) generated always as (
    declared_balance - coalesce(reserves_amount, 0) - coalesce(restricted_amount, 0)
  ) stored,
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cash_reconciliations_period_check check (period_from <= period_to),
  constraint cash_reconciliations_expected_finite check (expected_balance is finite),
  constraint cash_reconciliations_declared_finite check (declared_balance is finite)
);

create index if not exists cash_reconciliations_empresa_period_idx
  on public.cash_reconciliations (empresa_id, period_to desc, currency);

create index if not exists cash_reconciliations_empresa_currency_idx
  on public.cash_reconciliations (empresa_id, currency, created_at desc);

comment on table public.cash_reconciliations is
  'Cierres manuales por moneda (DEC-013). Varios cierres por periodo permitidos (historial). Sin ajuste automático de movimientos.';

create or replace function public.touch_empresa_cash_settings()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists empresa_cash_settings_touch on public.empresa_cash_settings;
create trigger empresa_cash_settings_touch
  before update on public.empresa_cash_settings
  for each row execute function public.touch_empresa_cash_settings();

alter table public.empresa_cash_settings enable row level security;
alter table public.empresa_cash_settings force row level security;
alter table public.empresa_cash_settings_audit enable row level security;
alter table public.empresa_cash_settings_audit force row level security;
alter table public.cash_reconciliations enable row level security;
alter table public.cash_reconciliations force row level security;

drop policy if exists empresa_cash_settings_select_tenant on public.empresa_cash_settings;
create policy empresa_cash_settings_select_tenant on public.empresa_cash_settings
  for select to authenticated
  using (public.is_active_user() = true and empresa_id = public.current_user_empresa_id());

drop policy if exists empresa_cash_settings_insert_finance on public.empresa_cash_settings;
create policy empresa_cash_settings_insert_finance on public.empresa_cash_settings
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

drop policy if exists empresa_cash_settings_update_finance on public.empresa_cash_settings;
create policy empresa_cash_settings_update_finance on public.empresa_cash_settings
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

drop policy if exists empresa_cash_settings_audit_select_tenant on public.empresa_cash_settings_audit;
create policy empresa_cash_settings_audit_select_tenant on public.empresa_cash_settings_audit
  for select to authenticated
  using (public.is_active_user() = true and empresa_id = public.current_user_empresa_id());

drop policy if exists empresa_cash_settings_audit_insert_finance on public.empresa_cash_settings_audit;
create policy empresa_cash_settings_audit_insert_finance on public.empresa_cash_settings_audit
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

drop policy if exists cash_reconciliations_select_tenant on public.cash_reconciliations;
create policy cash_reconciliations_select_tenant on public.cash_reconciliations
  for select to authenticated
  using (public.is_active_user() = true and empresa_id = public.current_user_empresa_id());

drop policy if exists cash_reconciliations_insert_finance on public.cash_reconciliations;
create policy cash_reconciliations_insert_finance on public.cash_reconciliations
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

revoke all on public.empresa_cash_settings from public, anon;
revoke all on public.empresa_cash_settings_audit from public, anon;
revoke all on public.cash_reconciliations from public, anon;
grant select, insert, update on public.empresa_cash_settings to authenticated;
grant select, insert on public.empresa_cash_settings_audit to authenticated;
grant select, insert on public.cash_reconciliations to authenticated;