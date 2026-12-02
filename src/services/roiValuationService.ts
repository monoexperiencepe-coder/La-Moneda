import { supabase } from '../lib/supabase';
import { EMPRESA_ID } from '../config/app';
import type { TerminalValuationInput } from '../utils/roiCapitalIntelligence';

export type RoiTerminalValuationRow = TerminalValuationInput & {
  id: string;
  empresaId: string;
  createdAt: string;
};

const SELECT =
  'id, empresa_id, valuation_date, currency, amount, kind, notes, created_at';

function resolveTenantId(tenantEmpresaId?: string | null): string | null {
  const id = (tenantEmpresaId ?? EMPRESA_ID)?.trim();
  return id || null;
}

function fromDb(row: Record<string, unknown>): RoiTerminalValuationRow {
  return {
    id: String(row.id),
    empresaId: String(row.empresa_id),
    valuationDate: String(row.valuation_date).slice(0, 10),
    currency: row.currency === 'USD' ? 'USD' : 'PEN',
    amount: Number(row.amount),
    kind:
      row.kind === 'estimated' ? 'estimated' : row.kind === 'registered' ? 'registered' : 'declared',
    notes: row.notes == null ? null : String(row.notes),
    createdAt: String(row.created_at ?? ''),
  };
}

export async function fetchLatestRoiTerminalValuation(
  tenantEmpresaId: string,
  currency: 'PEN' | 'USD',
): Promise<{ row: RoiTerminalValuationRow | null; error: string | null; tableMissing: boolean }> {
  const empresaId = resolveTenantId(tenantEmpresaId);
  if (!empresaId) return { row: null, error: 'Falta empresa_id.', tableMissing: false };

  const { data, error } = await supabase
    .from('empresa_roi_terminal_valuations')
    .select(SELECT)
    .eq('empresa_id', empresaId)
    .eq('currency', currency)
    .order('valuation_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    const tableMissing =
      error.code === '42P01' || error.message.includes('does not exist');
    return { row: null, error: error.message, tableMissing };
  }
  if (!data) return { row: null, error: null, tableMissing: false };
  return { row: fromDb(data as Record<string, unknown>), error: null, tableMissing: false };
}

export async function saveRoiTerminalValuation(
  tenantEmpresaId: string,
  userId: string,
  input: TerminalValuationInput,
): Promise<{ row: RoiTerminalValuationRow | null; error: string | null }> {
  const { data, error } = await supabase
    .from('empresa_roi_terminal_valuations')
    .insert({
      empresa_id: tenantEmpresaId,
      valuation_date: input.valuationDate,
      currency: input.currency,
      amount: input.amount,
      kind: input.kind,
      notes: input.notes?.trim() || null,
      created_by: userId,
    })
    .select(SELECT)
    .single();

  if (error) return { row: null, error: error.message };
  return { row: fromDb(data as Record<string, unknown>), error: null };
}