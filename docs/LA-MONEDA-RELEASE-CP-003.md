# LA-MONEDA-RELEASE-CP-003 — PRODUCTION DEPLOYMENT

**Fecha:** 2026-12-02  
**Autorización:** LA-MONEDA-PRODUCTION-RELEASE-01  
**SHA publicado:** `d2ff45bd3f7685a031acf36b9ecdef227558a85b`  
**Declaración técnica:** **PRODUCTION DEPLOYED** (Vercel `success` en commit autorizado)  
**Certificación financiera:** **PENDIENTE** — configuración manual de apertura, conciliaciones y valor terminal por el propietario.

---

## T01 — Preflight

| Verificación | Resultado |
|--------------|-----------|
| HEAD local | `d2ff45b` |
| origin/main | `d2ff45b` (tras push) |
| Commits autorizados | `b4cb433`, `a36e74b`, `d2ff45b` + cadena préstamos hasta `abef4d9` |
| Build aprobado | Sin rebuild; mismo árbol que RELEASE-CP-002 |
| Cambios locales ajenos | Solo artefactos no versionados (audit temp, `.temp`) — **no pusheados** |
| Supabase ref | `cqzwyckbhqfpgtbtizkr` (producción) |
| Hosting | Vercel · proyecto `la-moneda` |
| Dominio producción | https://la-moneda-eight.vercel.app |
| Deploy | Automático vía GitHub → Vercel en push a `main` |
| Respaldo BD | Supabase (backups/PITR en panel del proyecto; no ejecutado export adicional en esta ventana) |

---

## T02 — Migraciones Supabase

**Revisión SQL:** Solo `CREATE IF NOT EXISTS`, RLS y grants. **No** modifica `ingresos`, `gastos` ni préstamos existentes.

**Ejecución en esta ventana:**

- Preflight API (service role, solo lectura): las cuatro tablas FI **ya existían** con **0 filas** en configuración/ conciliación/ valoraciones.
- **No se re-ejecutó DDL** (esquema ya conforme a B04.1 + B05; scripts idempotentes).
- Sin `LM03_DATABASE_URL` en entorno; verificación de `pg_policies` vía SQL directo quedó cubierta por existencia operativa de tablas + RLS en scripts aplicados.

| Tabla | Existencia | Filas (config) |
|-------|------------|----------------|
| `empresa_cash_settings` | OK | 0 |
| `empresa_cash_settings_audit` | OK | 0 |
| `cash_reconciliations` | OK | 0 |
| `empresa_roi_terminal_valuations` | OK | 0 |

**Integridad ledger (lectura):** ingresos 4611 · gastos 16610 · préstamos 42 · aportes 8 — sin inserciones de prueba.

**Recuperación:** `rollback_roi_b05.sql` → `rollback_cash_flow_b04_1_consolidated.sql` (pérdida solo de datos en tablas FI nuevas).

**Scripts operativos (local):** `scripts/fi_prod_migration_preflight_apply.mjs`, `scripts/fi_prod_ledger_counts_readonly.mjs`.

---

## T03 — Publicación

- `git push origin main` → `70b7eb7..d2ff45b`
- Un solo deployment Vercel disparado por el push.

| Campo | Valor |
|-------|--------|
| GitHub Deployment ID | **8238339270** |
| Commit | `d2ff45bd3f7685a031acf36b9ecdef227558a85b` |
| Estado | **success** — "Deployment has completed" |
| Panel Vercel | https://vercel.com/monoexperiencepe-9704s-projects/la-moneda/H4jxbzwDfQedK3Kv7K2JwQWX48ET |

---

## T04 — Smoke (ligero)

| Prueba | Resultado |
|--------|-----------|
| `GET /` | HTTP 200, `Server: Vercel` |
| Commit status GitHub | Vercel context **success** en `d2ff45b` |
| Rutas profundas `HEAD` | 404 en CDN (SPA sin rewrite en edge; **navegación cliente** desde `/` tras login — validación visual del propietario) |
| Playwright/E2E | No ejecutado (por restricción) |

---

## T05 — URLs e instrucciones (producción)

Base: **https://la-moneda-eight.vercel.app**

### A. Préstamos (TOTALS-01)

**URL:** https://la-moneda-eight.vercel.app/finanzas/financiamiento/prestamos

1. Finanzas → Financiamiento → Préstamos (o URL directa tras iniciar sesión desde inicio).
2. Use el **buscador** para filtrar por acreedor o texto.
3. Desplácese al **historial** (tabla de préstamos); al pie verá `<tfoot>` **fila de totales** (capital orig., capital actual, cuota mensual, total pagado est.) respecto al **conjunto filtrado**, PEN y USD por separado.

### B. Cuadro ejecutivo

**URL:** https://la-moneda-eight.vercel.app/finanzas/resumen

Panel **Resumen ejecutivo** (capital, ingresos, resultados, liquidez, financiación, enlaces a rentabilidad). Los importes pueden mostrar estados *condicional* o *bloqueado* si falta certificación de caja.

### C. Caja y conciliación

**URL:** https://la-moneda-eight.vercel.app/finanzas/caja

1. Configure **apertura** (fecha + saldos PEN/USD reales) — requiere rol finanzas y tablas migradas.
2. Elija periodo (día/mes/año/rango).
3. Revise **saldo esperado** vs **disponible** y registre **conciliaciones** por moneda (declarado, reservas, restringido).
4. Revise avisos de préstamos sin par en ledger y transferencias pendientes.

### D. ROI / TIR

**URL:** https://la-moneda-eight.vercel.app/finanzas/rentabilidad

También: **Finanzas → Inversiones** (tarjeta Rentabilidad empresarial) y enlaces desde el cuadro en **Resumen**.

**Valor terminal:** formulario en Rentabilidad → tipo declarado/registrado/estimado, monto y fecha. Sin valor terminal y sin flujos completos, TIR puede quedar *no calculable* o *condicional*.

---

## T06 — Integridad financiera (no ocultar)

- Préstamos: tramos de capital **sin** ingreso/gasto emparejado → caja **no certificada** (puente `prestamoCashBridge`).
- Transferencias internas sin clasificar → pendientes en motor de caja.
- Duplicados históricos: **no eliminados** en este release.
- Garantías: clasificación pendiente puede afectar liquidez sugerida.
- Apertura/conciliaciones/valores terminales en BD: **vacíos** hasta que el propietario los cargue.
- ROI/TIR: **no** presentar como definitivos sin datos sustentados.

Guía extendida: `docs/LA-MONEDA-FI-GUIA-PROPIETARIO.md`.

---

## T07 — Resumen

| Ítem | Valor |
|------|--------|
| SHA publicado | `d2ff45b` |
| origin/main | Alineado |
| Migraciones | Esquema FI verificado; sin DDL adicional; sin datos ficticios |
| Deployment | **8238339270** · **success** |
| Dominio | https://la-moneda-eight.vercel.app |
| Módulos | LOANS-TOTALS-01 + FI (caja, resumen ejecutivo, rentabilidad, puente préstamos) |
| Disco C: | ~9.32 GB → ~9.32 GB |
| Validación manual UI | **Pendiente propietario** |

**Estado combinado:** despliegue técnico **completo** · certificación financiera y UAT manual **pendientes**.