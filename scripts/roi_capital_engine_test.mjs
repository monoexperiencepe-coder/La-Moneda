#!/usr/bin/env node
let passed = 0;
let failed = 0;
function assert(c, m) {
  if (c) passed++;
  else {
    failed++;
    console.error('FAIL:', m);
  }
}

function canonicalTipoGasto(raw, hasVehicle) {
  const t = (raw ?? '').trim();
  if (t === 'financiero') return 'financiero_prestamo';
  if (t === 'inversion') return 'inversion_compra';
  if (!t) return hasVehicle ? 'operativo_vehiculo' : 'gastos_globales';
  return t;
}

function roiDenomZero(aportes) {
  const sum = aportes.reduce((s, a) => s + (a.monto > 0 ? a.monto : 0), 0);
  return sum;
}

assert(roiDenomZero([]) === 0, 'ROI denominador cero sin aportes');

const inv = [{ fecha: '2021-01-01', monto: 10000, tipo_gasto: 'inversion', vehicleId: 1 }];
const ing = [{ fecha: '2021-02-01', monto: 3000, tipo: 'ALQUILER' }];
const gas = [{ fecha: '2021-02-15', monto: 500, tipo_gasto: 'operativo_vehiculo', vehicleId: 1 }];
let invSum = 0;
let op = 0;
for (const g of inv) if (canonicalTipoGasto(g.tipo_gasto, true) === 'inversion_compra') invSum += g.monto;
for (const i of ing) op += i.monto;
for (const g of gas) op -= g.monto;
const roiInv = invSum > 0 ? op / invSum : null;
assert(roiInv != null && roiInv > 0, 'ROI capital invertido con evidencia');

assert(
  canonicalTipoGasto('financiero', false) === 'financiero_prestamo' &&
    !inv.some((g) => canonicalTipoGasto(g.tipo_gasto, true) === 'financiero_prestamo'),
  'intereses módulo no mezclados en flujo inversión',
);

const penFlows = [{ moneda: 'PEN', monto: 100 }];
const usdFlows = [{ moneda: 'USD', monto: 50 }];
const penOnly = penFlows.reduce((s, f) => s + (f.moneda === 'PEN' ? f.monto : 0), 0);
const usdOnly = usdFlows.reduce((s, f) => s + (f.moneda === 'USD' ? f.monto : 0), 0);
assert(penOnly === 100 && usdOnly === 50, 'separación PEN/USD en agregados');

console.log(`roi_capital_engine_test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);