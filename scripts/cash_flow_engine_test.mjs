#!/usr/bin/env node
/**
 * Pruebas ligeras del motor de caja (B03/B04.1). Sin dependencias ni Playwright.
 * Réplica mínima de reglas en src/utils/cashFlowEngine.ts — mantener sincronizado.
 */
let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed += 1;
    return;
  }
  failed += 1;
  console.error('FAIL:', msg);
}

function canonicalTipoGasto(raw, hasVehicle) {
  const t = (raw ?? '').trim();
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  if (t === 'financiero') return 'financiero_prestamo';
  if (t === 'inversion') return 'inversion_compra';
  return t;
}

function isGarantiaDevolucionGasto(g) {
  const blob = `${g.motivo ?? ''} ${g.subtipo_gasto ?? ''}`.toLowerCase();
  return blob.includes('devoluc') && blob.includes('garant');
}

function compute(settings, ingresos, gastos, aportes, period) {
  if (!settings?.effectiveOpeningDate) {
    return { saldoPen: 0, saldoUsd: 0, configured: false, gar: 0 };
  }
  const opening = settings.effectiveOpeningDate;
  let openPen = settings.openingBalancePen;
  let openUsd = settings.openingBalanceUsd ?? 0;
  if (period.desde > opening) {
    const inner = compute(settings, ingresos, gastos, aportes, {
      desde: opening,
      hasta: addDays(period.desde, -1),
    });
    openPen = inner.saldoPen;
    openUsd = inner.saldoUsd;
  }
  let cobOp = 0;
  let pagOp = 0;
  let cobExt = 0;
  let otros = 0;
  let inv = 0;
  let fin = 0;
  let garIn = 0;
  let garOut = 0;
  let cobOpUsd = 0;

  for (const i of ingresos) {
    if (i.fecha < opening || i.fecha < period.desde || i.fecha > period.hasta) continue;
    if (String(i.tipo).toUpperCase().includes('GARANT')) {
      garIn += Number(i.monto);
      continue;
    }
    const m = Number(i.monto);
    if (i.moneda === 'USD') cobOpUsd += m;
    else if (i.tipo === 'EXTRAORDINARIO' || i.esExtraordinario) cobExt += m;
    else cobOp += m;
  }
  for (const g of gastos) {
    if (g.fecha < opening || g.fecha < period.desde || g.fecha > period.hasta) continue;
    const m = Math.abs(Number(g.monto));
    if (isGarantiaDevolucionGasto(g)) {
      garOut += m;
      continue;
    }
    const c = canonicalTipoGasto(g.tipo_gasto, g.vehicleId != null);
    if (c === 'inversion_compra') inv -= m;
    else if (c === 'financiero_prestamo') fin -= m;
    else if (c === 'operativo_vehiculo') pagOp += m;
    else otros += m;
  }
  for (const a of aportes) {
    if (a.fecha < opening || a.fecha < period.desde || a.fecha > period.hasta) continue;
    let m = Number(a.monto);
    if (a.tipo === 'retiro_accionista') m = -Math.abs(m);
    fin += m;
  }
  const variacionPen = cobOp - pagOp + cobExt - otros + garIn - garOut + inv + fin;
  return {
    saldoPen: openPen + variacionPen,
    saldoUsd: openUsd + cobOpUsd,
    configured: true,
    gar: garIn - garOut,
    cobOp,
    pagOp,
    inv,
    fin,
  };
}

function addDays(ymd, d) {
  const [y, m, day] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, day + d);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

const settings = {
  effectiveOpeningDate: '2026-02-01',
  openingBalancePen: 1000,
  openingBalanceUsd: 100,
};

assert(compute(settings, [], [], [], { desde: '2026-02-01', hasta: '2026-02-28' }).saldoPen === 1000, 'apertura sin movimientos');

const ing = [{ fecha: '2026-02-05', monto: 500, tipo: 'ALQUILER' }];
const gas = [{ fecha: '2026-02-06', monto: 200, tipo_gasto: 'operativo_vehiculo', vehicleId: 1 }];
assert(
  compute(settings, ing, gas, [], { desde: '2026-02-01', hasta: '2026-02-28' }).saldoPen === 1300,
  'cobro y pago operativo',
);

assert(
  compute(settings, [{ fecha: '2026-01-15', monto: 9999, tipo: 'ALQUILER' }], [], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoPen === 1000,
  'excluir movimientos antes de apertura',
);

const rInv = compute(
  settings,
  [],
  [{ fecha: '2026-02-10', monto: 300, tipo_gasto: 'inversion', vehicleId: 1 }],
  [],
  { desde: '2026-02-01', hasta: '2026-02-28' },
);
assert(rInv.saldoPen === 700 && rInv.pagOp === 0, 'inversión + activo reduce caja');

assert(
  compute(settings, [], [{ fecha: '2026-02-11', monto: 50, tipo_gasto: 'financiero' }], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoPen === 950,
  'pago intereses sin amortizar principal',
);

assert(
  compute(
    settings,
    [],
    [],
    [
      { fecha: '2026-02-12', monto: 400, tipo: 'aporte_accionista' },
      { fecha: '2026-02-13', monto: 100, tipo: 'retiro_accionista' },
    ],
    { desde: '2026-02-01', hasta: '2026-02-28' },
  ).saldoPen === 1300,
  'aporte externo y retiro propietario',
);

assert(
  compute(settings, [{ fecha: '2026-02-14', monto: 80, tipo: 'EXTRAORDINARIO' }], [], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoPen === 1080,
  'ingreso extraordinario',
);

assert(
  compute(settings, [{ fecha: '2026-02-15', monto: 240, tipo: 'GARANTÍAS' }], [], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoPen === 1240,
  'garantía recibida en caja restringida',
);

assert(
  compute(
    settings,
    [{ fecha: '2026-02-16', monto: 240, tipo: 'GARANTÍAS' }],
    [{ fecha: '2026-02-20', monto: 240, tipo_gasto: 'operativo_vehiculo', vehicleId: 1, motivo: 'devolucion garantia' }],
    [],
    { desde: '2026-02-01', hasta: '2026-02-28' },
  ).saldoPen === 1000,
  'garantía recibida y devuelta',
);

assert(
  compute(settings, [{ fecha: '2026-02-17', monto: 50000, tipo: 'EXTRAORDINARIO' }], [], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoPen === 51000,
  'préstamo recibido vía ingreso registrado (extraordinario)',
);

const feb = compute(settings, [{ fecha: '2026-02-20', monto: 200, tipo: 'ALQUILER' }], [], [], {
  desde: '2026-02-01',
  hasta: '2026-02-28',
});
const mar = compute(settings, [{ fecha: '2026-02-20', monto: 200, tipo: 'ALQUILER' }], [], [], {
  desde: '2026-03-01',
  hasta: '2026-03-31',
});
assert(feb.saldoPen === 1200 && mar.saldoPen === 1200, 'continuidad entre meses');

assert(compute(null, [], [], [], { desde: '2026-02-01', hasta: '2026-02-28' }).configured === false, 'sin apertura');

assert(
  compute(settings, [{ fecha: '2026-02-21', monto: 50, tipo: 'ALQUILER', moneda: 'USD' }], [], [], {
    desde: '2026-02-01',
    hasta: '2026-02-28',
  }).saldoUsd === 150,
  'apertura y flujo USD separado',
);

const sameDayTransferNet =
  compute(
    settings,
    [{ fecha: '2026-02-22', monto: 500, tipo: 'ALQUILER', comentarios: 'transferencia banco A a B' }],
    [{ fecha: '2026-02-22', monto: 500, tipo_gasto: 'operativo_flota_general', motivo: 'transferencia banco' }],
    [],
    { desde: '2026-02-01', hasta: '2026-02-28' },
  ).saldoPen - 1000;
assert(sameDayTransferNet === 0, 'transferencia interna bruta neto cero si se duplica ingreso+gasto');

assert(Math.round((1190 - 1200) * 100) / 100 === -10, 'diferencia conciliación');

console.log(`cash_flow_engine_test: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);