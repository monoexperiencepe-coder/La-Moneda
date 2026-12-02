import { supabase } from '../lib/supabase';
import { EMPRESA_ID } from '../config/app';
import type { CashCurrency } from '../utils/cashFlowEngine';

export type CashReconciliationRow = {
  id: string;
  empresaId: string;
  periodFrom: string;
  periodTo: string;
  currency: CashCurrency;
  expectedBalance: number;
  declaredBalance: number;
  difference: number;
  reservesAmount: number;
  restrictedAmount: number;
  availableBalance: number;
  notes: string | null;
  createdAt: string;
};

const SELECT =
  'id, empresa_id, period_from, period_to, currency, expected_balance, declared_balance, difference, reserves_amount, restricted_amount, available_balance, notes, created_at';

function fromDb(row: Record<string, unknown>): CashReconciliationRow {
  return {
    id: String(row.id),
    empresaId: String(row.empresa_id),
    periodFrom: String(row.period_from).slice(0, 10),
    periodTo: String(row.period_to).slice(0, 10),
    currency: row.currency === 'USD' ? 'USD' : 'PEN',
    expectedBalance: Number(row.expected_balance),
    declaredBalance: Number(row.declared_balance),
    difference: Number(row.difference),
    reservesAmount: Number(row.reserves_amount ?? 0),
    restrictedAmount: Number(row.restricted_amount ?? 0),
    availableBalance: Number(row.available_balance),
    notes: row.notes == null ? null : String(row.notes),
    createdAt: String(row.created_at ?? ''),
  };
}

function resolveTenantId(tenantEmpresaId?: string | null): string | null {
  const id = (tenantEmpresaId ?? EMPRESA_ID)?.trim();
  return id || null;
}

export async function fetchCashReconciliations(
  tenantEmpresaId?: string | null,
  limit = 40,
): Promise<{ rows: CashReconciliationRow[]; error: string | null }> {
  const empresaId = resolveTenantId(tenantEmpresaId);
  if (!empresaId) return { rows: [], error: 'Falta empresa_id.' };

  const { data, error } = await supabase
    .from('cash_reconciliations')
    .select(SELECT)
    .eq('empresa_id', empresaId)
    .order('period_to', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { rows: [], error: error.message };
  return { rows: ((data ?? []) as Record<string, unknown>[]).map(fromDb), error: null };
}

export type CashReconciliationInput = {
  periodFrom: string;
  periodTo: string;
  currency: CashCurrency;
  expectedBalance: number;
  declaredBalance: number;
  reservesAmount?: number;
  restrictedAmount?: number;
  notes?: string | null;
};

export async function fetchLatestCashReconciliationForCurrency(
  tenantEmpresaId: string,
  currency: CashCurrency,
): Promise<{ row: CashReconciliationRow | null; error: string | null }> {
  const { rows, error } = await fetchCashReconciliations(tenantEmpresaId, 80);
  if (error) return { row: null, error };
  const row = rows.find((r) => r.currency === currency) ?? null;
  return { row, error: null };
}

export async function insertCashReconciliation(
  tenantEmpresaId: string,
  userId: string,
  input: CashReconciliationInput,
): Promise<{ row: CashReconciliationRow | null; error: string | null }> {
  const { data, error } = await supabase
    .from('cash_reconciliations')
    .insert({
      empresa_id: tenantEmpresaId,
      period_from: input.periodFrom,
      period_to: input.periodTo,
      currency: input.currency,
      expected_balance: input.expectedBalance,
      declared_balance: input.declaredBalance,
      reserves_amount: input.reservesAmount ?? 0,
      restricted_amount: input.restrictedAmount ?? 0,
      notes: input.notes?.trim() || null,
      created_by: userId,
    })
    .select(SELECT)
    .single();

  if (error) return { row: null, error: error.message };
  return { row: fromDb(data as Record<string, unknown>), error: null };
}