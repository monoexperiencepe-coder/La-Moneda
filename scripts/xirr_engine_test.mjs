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

function parseYmd(ymd) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function yearFraction(later, base) {
  return (later - base) / (365 * 86400000);
}
function xnpv(rate, flows) {
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = parseYmd(sorted[0].date).getTime();
  let sum = 0;
  for (const f of sorted) {
    const t = yearFraction(parseYmd(f.date).getTime(), t0);
    sum += f.amount / (1 + rate) ** t;
  }
  return sum;
}
function computeXirr(flows) {
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  let pos = false, neg = false;
  for (const f of sorted) {
    if (f.amount > 0) pos = true;
    if (f.amount < 0) neg = true;
  }
  if (!pos || !neg) return { ok: false };
  let lo = -0.999, hi = 10;
  let npvLo = xnpv(lo, sorted);
  let npvHi = xnpv(hi, sorted);
  if (npvLo * npvHi > 0) return { ok: false };
  for (let i = 0; i < 128; i++) {
    const mid = (lo + hi) / 2;
    const n = xnpv(mid, sorted);
    if (Math.abs(n) < 1e-7) return { ok: true, rate: mid };
    if (npvLo * n <= 0) hi = mid;
    else {
      lo = mid;
      npvLo = n;
    }
  }
  return { ok: false };
}

const classic = computeXirr([
  { date: '2020-01-01', amount: -10000 },
  { date: '2021-01-01', amount: 11000 },
]);
assert(classic.ok && Math.abs(classic.rate - 0.1) < 0.002, 'XIRR ~10% anual');

const irregular = computeXirr([
  { date: '2020-01-15', amount: -5000 },
  { date: '2020-06-30', amount: 1200 },
  { date: '2021-01-15', amount: 4500 },
]);
assert(irregular.ok, 'XIRR fechas irregulares');

const neg = computeXirr([
  { date: '2020-01-01', amount: -10000 },
  { date: '2022-01-01', amount: 8000 },
]);
assert(neg.ok && neg.rate < 0, 'TIR negativa');

const nosign = computeXirr([
  { date: '2020-01-01', amount: -100 },
  { date: '2021-01-01', amount: -50 },
]);
assert(!nosign.ok, 'sin cambio de signo');

const owner = computeXirr([
  { date: '2020-01-01', amount: -100000 },
  { date: '2023-01-01', amount: 5000 },
  { date: '2024-01-01', amount: 120000 },
]);
assert(owner.ok, 'aportes + retiros + terminal');

const npv010 = xnpv(0.1, [
  { date: '2020-01-01', amount: -10000 },
  { date: '2021-01-01', amount: 11000 },
]);
assert(Math.abs(npv010) < 5, 'XNPV ≈ 0 en tasa 10% conocida');

console.log(`xirr_engine_test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);