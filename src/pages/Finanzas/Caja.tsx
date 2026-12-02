import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, Info, PiggyBank, Save } from 'lucide-react';
import Card from '../../components/Common/Card';
import Input from '../../components/Common/Input';
import Select from '../../components/Common/Select';
import { useRegistrosContext } from '../../context/RegistrosContext';
import { useAuth } from '../../context/AuthContext';
import { useAmountDisplay } from '../../hooks/useAmountDisplay';
import { formatDateLong, todayStr } from '../../utils/formatting';
import { fetchAportesAccionistas } from '../../services/aportesAccionistasService';
import { fetchPrestamosFinancierosDetalle } from '../../services/prestamosFinancierosService';
import type { AporteAccionista, PrestamoFinancieroDetalle } from '../../data/types';
import {
  computeCashFlowStatement,
  resolveCashPeriod,
  suggestedDisponibleLibre,
  type CashFlowTotals,
  type CashPeriod,
} from '../../utils/cashFlowEngine';
import {
  fetchEmpresaCashSettings,
  saveEmpresaCashSettings,
  type EmpresaCashSettingsRow,
} from '../../services/cashSettingsService';
import {
  fetchCashReconciliations,
  insertCashReconciliation,
  type CashReconciliationRow,
} from '../../services/cashReconciliationService';

type PeriodMode = 'day' | 'month' | 'year' | 'custom';

function FlowLine({
  label,
  value,
  format,
  currency,
  emphasis,
}: {
  label: string;
  value: number;
  format: (n: number, cur: 'PEN' | 'USD') => string;
  currency: 'PEN' | 'USD';
  emphasis?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 py-1.5 text-sm ${emphasis ? 'font-bold text-slate-900' : 'text-slate-700'}`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{format(value, currency)}</span>
    </div>
  );
}

function CurrencyPanel({
  title,
  totals,
  format,
}: {
  title: string;
  totals: CashFlowTotals;
  format: (n: number, cur: 'PEN' | 'USD') => string;
}) {
  const cur = totals.currency;
  return (
    <Card className="border border-slate-200/80">
      <h3 className="text-sm font-bold text-slate-800 mb-3">{title}</h3>
      <FlowLine label="Saldo de apertura del periodo" value={totals.openingBalance} format={format} currency={cur} />
      <FlowLine label="(+) Cobros operativos" value={totals.cobrosOperativos} format={format} currency={cur} />
      <FlowLine label="(−) Pagos operativos" value={-totals.pagosOperativos} format={format} currency={cur} />
      <FlowLine label="(+) Cobros extraordinarios" value={totals.cobrosExtraordinarios} format={format} currency={cur} />
      {totals.garantiasRecibidas > 0 || totals.garantiasDevueltas > 0 ? (
        <>
          <FlowLine label="(+) Garantías recibidas (restringido)" value={totals.garantiasRecibidas} format={format} currency={cur} />
          <FlowLine label="(−) Garantías devueltas" value={-totals.garantiasDevueltas} format={format} currency={cur} />
        </>
      ) : null}
      <FlowLine label="(−) Otros pagos efectivos" value={-totals.otrosPagosEfectivos} format={format} currency={cur} />
      <FlowLine label="Flujo neto inversión" value={totals.flujoNetoInversion} format={format} currency={cur} />
      <FlowLine label="Flujo neto financiación" value={totals.flujoNetoFinanciacion} format={format} currency={cur} />
      <div className="my-2 border-t border-slate-200" />
      <FlowLine label="Variación neta" value={totals.variacionNeta} format={format} currency={cur} />
      <FlowLine label="Saldo final esperado" value={totals.saldoFinalEsperado} format={format} currency={cur} emphasis />
      <p className="mt-2 text-[10px] text-slate-500">
        Moneda: {cur}. Los importes en {cur === 'PEN' ? 'USD' : 'PEN'} se calculan por separado.
      </p>
    </Card>
  );
}

const Caja: React.FC = () => {
  const { ingresos, gastos } = useRegistrosContext();
  const { profile, user, canEditFinances } = useAuth();
  const { formatGlobalAmount } = useAmountDisplay();
  const tenantId = profile?.empresa_id ?? '';

  const fmtPen = useCallback((n: number) => formatGlobalAmount(n, 'PEN'), [formatGlobalAmount]);
  const fmtUsd = useCallback((n: number) => formatGlobalAmount(n, 'USD'), [formatGlobalAmount]);
  const fmt = useCallback(
    (n: number, cur: 'PEN' | 'USD') => (cur === 'USD' ? fmtUsd(n) : fmtPen(n)),
    [fmtPen, fmtUsd],
  );

  const t = todayStr();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [periodValue, setPeriodValue] = useState(() => t.slice(0, 7));
  const [customDesde, setCustomDesde] = useState(() => t.slice(0, 7) + '-01');
  const [customHasta, setCustomHasta] = useState(t);

  const [settings, setSettings] = useState<EmpresaCashSettingsRow | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);

  const [formDate, setFormDate] = useState(t);
  const [formPen, setFormPen] = useState('');
  const [formUsd, setFormUsd] = useState('0');
  const [formNotes, setFormNotes] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [aportes, setAportes] = useState<AporteAccionista[]>([]);
  const [prestamosDetalle, setPrestamosDetalle] = useState<PrestamoFinancieroDetalle[]>([]);
  const [reconciliations, setReconciliations] = useState<CashReconciliationRow[]>([]);

  const [declaredPen, setDeclaredPen] = useState('');
  const [reservesPen, setReservesPen] = useState('0');
  const [restrictedPen, setRestrictedPen] = useState('0');
  const [declaredUsd, setDeclaredUsd] = useState('');
  const [reservesUsd, setReservesUsd] = useState('0');
  const [restrictedUsd, setRestrictedUsd] = useState('0');
  const [reconNotes, setReconNotes] = useState('');
  const [savingRecon, setSavingRecon] = useState(false);
  const [reconMessage, setReconMessage] = useState<string | null>(null);

  const period: CashPeriod = useMemo(() => {
    if (periodMode === 'custom') return { desde: customDesde, hasta: customHasta };
    return resolveCashPeriod(periodMode, periodValue);
  }, [periodMode, periodValue, customDesde, customHasta]);

  const cashSettings = useMemo(() => {
    if (!settings) return null;
    return {
      effectiveOpeningDate: settings.effectiveOpeningDate,
      openingBalancePen: settings.openingBalancePen,
      openingBalanceUsd: settings.openingBalanceUsd,
      balanceTiming: settings.balanceTiming,
    };
  }, [settings]);

  const statement = useMemo(
    () =>
      computeCashFlowStatement({
        settings: cashSettings,
        ingresos,
        gastos,
        aportes,
        period,
        prestamosDetalle,
      }),
    [cashSettings, ingresos, gastos, aportes, period, prestamosDetalle],
  );

  const reloadSettings = useCallback(async () => {
    if (!tenantId) {
      setSettingsLoading(false);
      return;
    }
    setSettingsLoading(true);
    const { settings: row, error, tableMissing: missing } = await fetchEmpresaCashSettings(tenantId);
    setSettings(row);
    setSettingsError(error);
    setTableMissing(missing);
    setSettingsLoading(false);
    if (row) {
      setFormDate(row.effectiveOpeningDate);
      setFormPen(String(row.openingBalancePen));
      setFormUsd(String(row.openingBalanceUsd));
      setFormNotes(row.notes ?? '');
    }
  }, [tenantId]);

  useEffect(() => {
    void reloadSettings();
  }, [reloadSettings]);

  useEffect(() => {
    if (!tenantId) return;
    void (async () => {
      const { rows } = await fetchAportesAccionistas(tenantId);
      setAportes(rows);
      const prest = await fetchPrestamosFinancierosDetalle(tenantId);
      setPrestamosDetalle(prest.detalle);
    })();
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId) return;
    void (async () => {
      const { rows } = await fetchCashReconciliations(tenantId);
      setReconciliations(rows);
    })();
  }, [tenantId]);

  const handleSaveSettings = async () => {
    if (!tenantId || !user?.id || !canEditFinances) return;
    const pen = Number(formPen.replace(/,/g, ''));
    const usd = Number(formUsd.replace(/,/g, ''));
    if (!formDate.trim()) {
      setSettingsError('Seleccione la fecha de apertura.');
      return;
    }
    if (!Number.isFinite(pen)) {
      setSettingsError('Saldo inicial PEN inválido.');
      return;
    }
    setSavingSettings(true);
    setSettingsError(null);
    const { settings: saved, error } = await saveEmpresaCashSettings(tenantId, user.id, {
      effectiveOpeningDate: formDate,
      openingBalancePen: pen,
      openingBalanceUsd: Number.isFinite(usd) ? usd : 0,
      balanceTiming: 'start_of_day',
      notes: formNotes,
    }, settings);
    setSavingSettings(false);
    if (error) {
      setSettingsError(error);
      return;
    }
    if (saved && settings && saved.effectiveOpeningDate !== settings.effectiveOpeningDate) {
      setSettingsError(
        'Apertura actualizada. Si el cambio es retroactivo, revise periodos ya conciliados.',
      );
    }
    setSettings(saved);
  };

  const handleSaveReconciliation = async () => {
    if (!tenantId || !user?.id || !canEditFinances || !statement.configured) return;
    const declared = Number(declaredPen.replace(/,/g, ''));
    const reserves = Number(reservesPen.replace(/,/g, '')) || 0;
    const restricted = Number(restrictedPen.replace(/,/g, '')) || 0;
    if (!Number.isFinite(declared)) {
      setReconMessage('Indique el saldo real declarado.');
      return;
    }
    setSavingRecon(true);
    setReconMessage(null);
    const rowsToInsert: Array<Parameters<typeof insertCashReconciliation>[2]> = [
      {
        periodFrom: period.desde,
        periodTo: period.hasta,
        currency: 'PEN',
        expectedBalance: statement.pen.saldoFinalEsperado,
        declaredBalance: declared,
        reservesAmount: reserves,
        restrictedAmount: restricted,
        notes: reconNotes,
      },
    ];
    const declaredU = declaredUsd.trim() ? Number(declaredUsd.replace(/,/g, '')) : NaN;
    if (Number.isFinite(declaredU)) {
      rowsToInsert.push({
        periodFrom: period.desde,
        periodTo: period.hasta,
        currency: 'USD',
        expectedBalance: statement.usd.saldoFinalEsperado,
        declaredBalance: declaredU,
        reservesAmount: Number(reservesUsd.replace(/,/g, '')) || 0,
        restrictedAmount: Number(restrictedUsd.replace(/,/g, '')) || 0,
        notes: reconNotes,
      });
    }
    const inserted: typeof reconciliations = [];
    const failures: string[] = [];
    for (const payload of rowsToInsert) {
      const { row, error } = await insertCashReconciliation(tenantId, user.id, payload);
      if (error) failures.push(`${payload.currency}: ${error}`);
      else if (row) inserted.push(row);
    }
    setSavingRecon(false);
    if (inserted.length) setReconciliations((prev) => [...inserted, ...prev]);
    if (failures.length > 0 && inserted.length > 0) {
      setReconMessage(
        `Guardado parcial: ${inserted.map((r) => r.currency).join(', ')} OK. Falló: ${failures.join('; ')}.`,
      );
    } else if (failures.length > 0) {
      setReconMessage(failures.join('; '));
      return;
    } else {
      setReconMessage(
        inserted.length > 1
          ? 'Conciliaciones PEN y USD registradas. Las diferencias se conservan sin ajustar movimientos.'
          : 'Conciliación PEN registrada. La diferencia se conserva sin ajustar movimientos.',
      );
    }
    setDeclaredPen('');
    setDeclaredUsd('');
    setReconNotes('');
  };

  const disponiblePreview = useMemo(() => {
    const d = Number(declaredPen.replace(/,/g, ''));
    if (!Number.isFinite(d)) return null;
    const r = Number(reservesPen.replace(/,/g, '')) || 0;
    const z = Number(restrictedPen.replace(/,/g, '')) || 0;
    return d - r - z;
  }, [declaredPen, reservesPen, restrictedPen]);

  const expectedDiff = useMemo(() => {
    const d = Number(declaredPen.replace(/,/g, ''));
    if (!Number.isFinite(d) || !statement.configured) return null;
    return d - statement.pen.saldoFinalEsperado;
  }, [declaredPen, statement]);

  const expectedDiffUsd = useMemo(() => {
    const d = Number(declaredUsd.replace(/,/g, ''));
    if (!Number.isFinite(d) || !statement.configured) return null;
    return d - statement.usd.saldoFinalEsperado;
  }, [declaredUsd, statement]);

  const sugeridoLibrePen = useMemo(
    () => (statement.configured ? suggestedDisponibleLibre(statement.pen) : null),
    [statement],
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 animate-fade-in">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/finanzas"
          className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-800"
        >
          <ChevronLeft className="h-4 w-4" />
          Finanzas
        </Link>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <PiggyBank className="h-6 w-6 text-emerald-600" />
          Caja y conciliación
        </h1>
      </div>

      <p className="text-sm text-slate-600">
        Flujo de efectivo empresarial consolidado. Fuentes: ingresos y gastos registrados, aportes de accionistas.
        No incluye tablas paralelas gastos_caja / caja_negocio_vehiculo (B02).
      </p>

      {tableMissing && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Las tablas de caja aún no existen en esta base de datos. Aplique localmente{' '}
          <code className="text-xs">supabase/migration_cash_flow_b04_1_consolidated.sql</code> antes de guardar apertura o
          conciliaciones.
        </div>
      )}

      {settingsLoading ? (
        <Card className="p-6 text-center text-slate-500 text-sm">Cargando configuración…</Card>
      ) : !settings ? (
        <Card className="p-6 border-amber-200 bg-amber-50/40">
          <h2 className="text-base font-bold text-slate-900 mb-2">Configuración pendiente (DEC-008)</h2>
          <p className="text-sm text-slate-600 mb-4">
            Defina la fecha de apertura y el saldo inicial real. Hasta entonces no se muestra un saldo cero como
            efectivo.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Fecha de apertura
              <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="mt-1" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Saldo inicial PEN
              <Input value={formPen} onChange={(e) => setFormPen(e.target.value)} placeholder="Ej. 15000" className="mt-1" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Saldo inicial USD
              <Input value={formUsd} onChange={(e) => setFormUsd(e.target.value)} className="mt-1" />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Observación
              <Input value={formNotes} onChange={(e) => setFormNotes(e.target.value)} className="mt-1" />
            </label>
          </div>
          {settingsError && <p className="mt-2 text-sm text-red-600">{settingsError}</p>}
          <button
            type="button"
            disabled={!canEditFinances || savingSettings}
            onClick={() => void handleSaveSettings()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            Guardar apertura
          </button>
        </Card>
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Apertura vigente</p>
                <p className="text-sm text-slate-800">
                  {formatDateLong(settings.effectiveOpeningDate)} · PEN {fmtPen(settings.openingBalancePen)}
                  {settings.openingBalanceUsd > 0 ? ` · USD ${fmtUsd(settings.openingBalanceUsd)}` : ''}
                </p>
              </div>
              {canEditFinances && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-indigo-600 font-medium">Editar apertura</summary>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} />
                    <Input value={formPen} onChange={(e) => setFormPen(e.target.value)} />
                    <Input value={formUsd} onChange={(e) => setFormUsd(e.target.value)} />
                    <Input value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Observación" />
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleSaveSettings()}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Actualizar (queda en historial)
                    </button>
                  </div>
                </details>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Periodo</p>
            <div className="flex flex-wrap gap-3 items-end">
              <Select
                value={periodMode}
                onChange={(v) => setPeriodMode(v as PeriodMode)}
                options={[
                  { value: 'day', label: 'Día' },
                  { value: 'month', label: 'Mes' },
                  { value: 'year', label: 'Año' },
                  { value: 'custom', label: 'Rango' },
                ]}
              />
              {periodMode === 'day' && (
                <Input type="date" value={periodValue} onChange={(e) => setPeriodValue(e.target.value)} />
              )}
              {periodMode === 'month' && (
                <Input type="month" value={periodValue} onChange={(e) => setPeriodValue(e.target.value)} />
              )}
              {periodMode === 'year' && (
                <Input
                  type="number"
                  min={2000}
                  max={2100}
                  value={periodValue.slice(0, 4)}
                  onChange={(e) => setPeriodValue(e.target.value)}
                />
              )}
              {periodMode === 'custom' && (
                <>
                  <Input type="date" value={customDesde} onChange={(e) => setCustomDesde(e.target.value)} />
                  <Input type="date" value={customHasta} onChange={(e) => setCustomHasta(e.target.value)} />
                </>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Consulta: {formatDateLong(period.desde)} — {formatDateLong(period.hasta)}
            </p>
          </Card>

          {statement.prestamoBridge && statement.prestamoBridge.unmatched.length > 0 ? (
            <div className="flex gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <div>
                <p>{statement.prestamoBridge.message}</p>
                <p className="mt-1 text-xs">
                  Acción: registre el desembolso en <strong>Ingresos</strong> (misma fecha/monto) o la devolución de
                  capital en <strong>Gastos → financiero</strong>. No se duplica en caja si ya está en el ledger.
                </p>
                <Link to="/finanzas/prestamos" className="text-xs font-medium text-indigo-700 underline">
                  Ver préstamos
                </Link>
              </div>
            </div>
          ) : null}

          {statement.prestamoBridge?.matched.length ? (
            <p className="text-xs text-emerald-800">
              {statement.prestamoBridge.matched.length} movimiento(s) de capital de préstamos vinculados a
              ingresos/gastos (sin doble conteo).
            </p>
          ) : null}

          {statement.duplicateWarnings.some((w) => w.groupCount > 0) ? (
            <div className="flex flex-col gap-2">
              {statement.duplicateWarnings
                .filter((w) => w.groupCount > 0)
                .map((w) => (
                  <div
                    key={w.rule}
                    className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                  >
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>{w.message}</span>
                  </div>
                ))}
            </div>
          ) : null}

          {statement.garantias.message ? (
            <div className="flex gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800">
              <Info className="h-5 w-5 shrink-0" />
              <span>{statement.garantias.message}</span>
            </div>
          ) : null}

          {statement.garantias.disponibleNoCertificado ? (
            <p className="text-xs font-medium text-amber-800">
              Saldo disponible no certificado como definitivo mientras existan garantías pendientes de clasificación.
            </p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <CurrencyPanel title="Soles (PEN)" totals={statement.pen} format={fmt} />
            <CurrencyPanel title="Dólares (USD)" totals={statement.usd} format={fmt} />
          </div>

          <Card className="p-5 border-emerald-200/60">
            <h2 className="text-base font-bold text-slate-900 mb-3">Conciliación manual (DEC-013)</h2>
            <p className="text-xs text-slate-600 mb-4">
              Compare el saldo esperado con el efectivo o saldo bancario contado. La diferencia no ajusta movimientos
              históricos.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-slate-100 px-3 py-2">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Saldo esperado (PEN)</p>
                <p className="text-lg font-bold tabular-nums">{fmtPen(statement.pen.saldoFinalEsperado)}</p>
              </div>
              <label className="text-xs font-semibold text-slate-600">
                Saldo real declarado (PEN)
                <Input value={declaredPen} onChange={(e) => setDeclaredPen(e.target.value)} className="mt-1" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Reservas
                <Input value={reservesPen} onChange={(e) => setReservesPen(e.target.value)} className="mt-1" />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Fondos restringidos
                <Input value={restrictedPen} onChange={(e) => setRestrictedPen(e.target.value)} className="mt-1" />
              </label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                Observaciones
                <Input value={reconNotes} onChange={(e) => setReconNotes(e.target.value)} className="mt-1" />
              </label>
            </div>
            {expectedDiff != null && (
              <p className="mt-3 text-sm font-semibold tabular-nums text-slate-800">
                Diferencia (declarado − esperado): {fmtPen(expectedDiff)}
              </p>
            )}
            {disponiblePreview != null && (
              <p className="mt-1 text-sm text-emerald-800">
                Disponible tras reservas: {fmtPen(disponiblePreview)}
              </p>
            )}
            {reconMessage && <p className="mt-2 text-sm text-slate-700">{reconMessage}</p>}
            {sugeridoLibrePen != null && (
              <p className="mt-2 text-xs text-slate-600">
                Sugerencia disponible libre (PEN, tras garantías retenidas): {fmtPen(sugeridoLibrePen)}
              </p>
            )}
            <div className="mt-6 border-t border-slate-200 pt-4">
              <h3 className="text-sm font-bold text-slate-800 mb-2">Conciliación USD (opcional)</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-slate-100 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Saldo esperado (USD)</p>
                  <p className="text-lg font-bold tabular-nums">{fmtUsd(statement.usd.saldoFinalEsperado)}</p>
                </div>
                <label className="text-xs font-semibold text-slate-600">
                  Saldo real declarado (USD)
                  <Input value={declaredUsd} onChange={(e) => setDeclaredUsd(e.target.value)} className="mt-1" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Reservas USD
                  <Input value={reservesUsd} onChange={(e) => setReservesUsd(e.target.value)} className="mt-1" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Restringidos USD
                  <Input value={restrictedUsd} onChange={(e) => setRestrictedUsd(e.target.value)} className="mt-1" />
                </label>
              </div>
              {expectedDiffUsd != null && (
                <p className="mt-3 text-sm font-semibold tabular-nums text-slate-800">
                  Diferencia USD (declarado − esperado): {fmtUsd(expectedDiffUsd)}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!canEditFinances || savingRecon}
              onClick={() => void handleSaveReconciliation()}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Registrar cierre de conciliación
            </button>
          </Card>

          {reconciliations.length > 0 && (
            <Card className="p-4 overflow-x-auto">
              <h3 className="text-sm font-bold text-slate-800 mb-3">Historial de conciliaciones</h3>
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="py-1 pr-3">Periodo</th>
                    <th className="py-1 pr-3">Moneda</th>
                    <th className="py-1 pr-3">Esperado</th>
                    <th className="py-1 pr-3">Declarado</th>
                    <th className="py-1 pr-3">Diferencia</th>
                    <th className="py-1">Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {reconciliations.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {formatDateLong(r.periodFrom)} — {formatDateLong(r.periodTo)}
                      </td>
                      <td className="py-2 pr-3">{r.currency}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {r.currency === 'USD' ? fmtUsd(r.expectedBalance) : fmtPen(r.expectedBalance)}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {r.currency === 'USD' ? fmtUsd(r.declaredBalance) : fmtPen(r.declaredBalance)}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {r.currency === 'USD' ? fmtUsd(r.difference) : fmtPen(r.difference)}
                      </td>
                      <td className="py-2 tabular-nums">
                        {r.currency === 'USD' ? fmtUsd(r.availableBalance) : fmtPen(r.availableBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default Caja;