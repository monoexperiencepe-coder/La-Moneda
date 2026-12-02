import { supabase } from '../lib/supabase';
import { EMPRESA_ID } from '../config/app';
import type { CashOpeningSettings } from '../utils/cashFlowEngine';

export type EmpresaCashSettingsRow = CashOpeningSettings & {
  id: string;
  empresaId: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

function resolveTenantId(tenantEmpresaId?: string | null): string | null {
  const id = (tenantEmpresaId ?? EMPRESA_ID)?.trim();
  return id || null;
}

const SELECT =
  'id, empresa_id, effective_opening_date, opening_balance_pen, opening_balance_usd, balance_timing, notes, created_at, updated_at';

function fromDb(row: Record<string, unknown>): EmpresaCashSettingsRow {
  return {
    id: String(row.id),
    empresaId: String(row.empresa_id),
    effectiveOpeningDate: String(row.effective_opening_date).slice(0, 10),
    openingBalancePen: Number(row.opening_balance_pen ?? 0),
    openingBalanceUsd: Number(row.opening_balance_usd ?? 0),
    balanceTiming:
      String(row.balance_timing ?? 'start_of_day') === 'end_of_day' ? 'end_of_day' : 'start_of_day',
    notes: row.notes == null ? null : String(row.notes),
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export type CashSettingsFetchResult = {
  settings: EmpresaCashSettingsRow | null;
  error: string | null;
  tableMissing: boolean;
};

export async function fetchEmpresaCashSettings(
  tenantEmpresaId?: string | null,
): Promise<CashSettingsFetchResult> {
  const empresaId = resolveTenantId(tenantEmpresaId);
  if (!empresaId) return { settings: null, error: 'Falta empresa_id.', tableMissing: false };

  const { data, error } = await supabase
    .from('empresa_cash_settings')
    .select(SELECT)
    .eq('empresa_id', empresaId)
    .maybeSingle();

  if (error) {
    const tableMissing =
      error.code === '42P01' ||
      error.message.includes('does not exist') ||
      error.message.includes('empresa_cash_settings');
    return { settings: null, error: error.message, tableMissing };
  }
  if (!data) return { settings: null, error: null, tableMissing: false };
  return { settings: fromDb(data as Record<string, unknown>), error: null, tableMissing: false };
}

export type CashSettingsSaveInput = CashOpeningSettings & { notes?: string | null };

export async function saveEmpresaCashSettings(
  tenantEmpresaId: string,
  userId: string,
  input: CashSettingsSaveInput,
  previous: EmpresaCashSettingsRow | null,
): Promise<{ settings: EmpresaCashSettingsRow | null; error: string | null }> {
  const fields = {
    empresa_id: tenantEmpresaId,
    effective_opening_date: input.effectiveOpeningDate,
    opening_balance_pen: input.openingBalancePen,
    opening_balance_usd: input.openingBalanceUsd,
    balance_timing: input.balanceTiming,
    notes: input.notes?.trim() || null,
    updated_by: userId,
  };

  const query = previous
    ? supabase
        .from('empresa_cash_settings')
        .update(fields)
        .eq('id', previous.id)
        .eq('empresa_id', tenantEmpresaId)
        .select(SELECT)
        .single()
    : supabase
        .from('empresa_cash_settings')
        .insert({ ...fields, created_by: userId })
        .select(SELECT)
        .single();

  const { data, error } = await query;
  if (error) return { settings: null, error: error.message };

  if (previous) {
    await supabase.from('empresa_cash_settings_audit').insert({
      empresa_id: tenantEmpresaId,
      settings_snapshot: {
        before: {
          effectiveOpeningDate: previous.effectiveOpeningDate,
          openingBalancePen: previous.openingBalancePen,
          openingBalanceUsd: previous.openingBalanceUsd,
          balanceTiming: previous.balanceTiming,
          notes: previous.notes,
        },
        after: {
          effectiveOpeningDate: input.effectiveOpeningDate,
          openingBalancePen: input.openingBalancePen,
          openingBalanceUsd: input.openingBalanceUsd,
          balanceTiming: input.balanceTiming,
          notes: input.notes ?? null,
        },
      },
      change_reason: input.notes?.trim() || 'Actualización de apertura desde Finanzas → Caja',
      changed_by: userId,
    });
  }

  return { settings: fromDb(data as Record<string, unknown>), error: null };
}