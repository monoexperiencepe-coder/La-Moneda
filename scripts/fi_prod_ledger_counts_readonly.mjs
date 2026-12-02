import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { createClient } from '@supabase/supabase-js';

const root = resolve(import.meta.dirname, '..');
function loadEnv() {
  const out = {};
  for (const name of ['.env', '.env.local']) {
    const path = resolve(root, name);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

const env = loadEnv();
const sb = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const tables = ['ingresos', 'gastos', 'prestamos_financieros', 'aportes_accionistas'];
const counts = {};
for (const n of tables) {
  const { count, error } = await sb.from(n).select('*', { count: 'exact', head: true });
  counts[n] = error ? { error: error.message } : { rowCount: count };
}
console.log(JSON.stringify({ readOnly: true, counts, timestamp: new Date().toISOString() }, null, 2));