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

function match(desembolso, ingresos, gastos) {
  const unmatched = [];
  for (const m of desembolso) {
    const hit = ingresos.some((i) => i.fecha === m.fecha && Math.abs(i.monto - m.amount) < 0.01);
    if (!hit) unmatched.push(m);
  }
  return unmatched;
}

assert(match([{ fecha: '2024-01-01', amount: 5000 }], [{ fecha: '2024-01-01', monto: 5000 }], []).length === 0, 'desembolso cubierto por ingreso');
assert(match([{ fecha: '2024-01-01', amount: 5000 }], [], []).length === 1, 'desembolso sin ledger');
function matchUnique(desembolso, ingresos, used = new Set()) {
  const m = desembolso[0];
  const c = ingresos.filter(
    (i) => !used.has(i.id) && i.fecha === m.fecha && Math.abs(i.monto - m.amount) < 0.01,
  );
  if (c.length !== 1) return 'ambiguo';
  used.add(c[0].id);
  return 'ok';
}
const used = new Set();
assert(matchUnique([{ fecha: '2024-01-01', amount: 100 }], [{ id: 'a', fecha: '2024-01-01', monto: 100 }], used) === 'ok', 'match único');
assert(
  matchUnique(
    [{ fecha: '2024-01-02', amount: 100 }],
    [
      { id: 'b', fecha: '2024-01-02', monto: 100 },
      { id: 'c', fecha: '2024-01-02', monto: 100 },
    ],
    used,
  ) === 'ambiguo',
  'rechaza coincidencia ambigua',
);
assert(matchUnique([{ fecha: '2024-01-03', amount: 50 }], [{ id: 'd', fecha: '2024-01-03', monto: 50 }], used) === 'ok', 'segundo match usa ledger distinto');

console.log(`prestamo_cash_bridge_test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);