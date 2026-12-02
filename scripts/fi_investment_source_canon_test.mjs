#!/usr/bin/env node
/** FI-INVESTMENT-SOURCE-01 — lógica mínima de fuente canónica vs CAPEX. */
let passed = 0;
let failed = 0;
function assert(c, m) {
  if (c) passed++;
  else {
    failed++;
    console.error('FAIL:', m);
  }
}

function resolveHist(canon, currency, capex) {
  let value = null;
  let status = 'INSUFFICIENT_DATA';
  if (canon) {
    const direct = currency === 'USD' ? canon.usdSum : canon.penSum;
    if (direct > 0) {
      value = direct;
      status = 'AVAILABLE';
    } else if (currency === 'PEN' && canon.usdSum > 0) status = 'CONDITIONAL';
    else if (currency === 'USD' && canon.penSum > 0) status = 'CONDITIONAL';
  } else if (capex > 0) {
    value = capex;
    status = 'ESTIMATED';
  }
  return { value, status };
}

assert(
  resolveHist({ penSum: 0, usdSum: 1208628 }, 'USD', 1010359).value === 1208628,
  'histórico USD desde cuadro',
);
assert(
  resolveHist({ penSum: 0, usdSum: 1208628 }, 'PEN', 1010359).status === 'CONDITIONAL',
  'PEN sin filas en cuadro pero USD presente',
);
assert(resolveHist(null, 'PEN', 1010359).status === 'ESTIMATED', 'fallback CAPEX');

console.log(`fi_investment_source_canon_test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);