#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const suites = [
  'cash_flow_engine_test.mjs',
  'xirr_engine_test.mjs',
  'roi_capital_engine_test.mjs',
  'prestamo_cash_bridge_test.mjs',
  'fi_investment_source_canon_test.mjs',
];

let failed = 0;
for (const s of suites) {
  const r = spawnSync(process.execPath, [path.join(dir, s)], { encoding: 'utf8' });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  if (r.status !== 0) failed += 1;
}

const loansFile = path.join(dir, '..', 'src', 'utils', 'prestamosHistorialTableTotals.ts');
const fs = await import('node:fs');
const loansSrc = fs.readFileSync(loansFile, 'utf8');
if (!loansSrc.includes('sumPrestamosHistorialColumnTotals')) {
  console.error('FAIL: loans totals util missing');
  failed += 1;
} else {
  console.log('loans_static: totals util present (CP-003)');
}

console.log(`fi_lite_tests_consolidated: ${failed === 0 ? 'ALL PASS' : `${failed} suite(s) failed`}`);
process.exit(failed > 0 ? 1 : 0);