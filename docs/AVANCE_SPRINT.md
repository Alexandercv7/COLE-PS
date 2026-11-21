# Avance del sprint frente al plan

Fecha de corte: 07/11/2026 (fin de la Semana 3). Referencias: Product Backlog, Scrum Diario, Cronograma v1.4 y EDT.

| ID backlog | Historia | Cronograma | Estado en el código | Dónde está |
|---|---|---|---|---|
| 1 | Acceso por perfil | Semana 4 · M01 | Implementado y probado | `routes/auth.ts`, `Login.tsx` |
| 2 | Auditoría | Semana 4 · M01 | Implementado y probado | `lib/audit.ts`, `routes/auditoria.ts` |
| 3 | Registro de estudiantes | Semana 4 · M02 | Implementado y probado | `routes/estudiantes.ts`, `EstudianteForm.tsx` |
| 4 | Niveles, grados y aulas | Semana 4 · M02 | Implementado (catálogo semilla) | `db/seed.ts`, `routes/catalogo.ts` |
| 23 | Limpieza de datos históricos | 09–11/11 | Implementado y probado | `lib/migracion.ts` (`limpiarFilas`) |
| 24 | Carga histórica | 12–13/11 | Implementado y probado | `routes/migracion.ts`, `Migracion.tsx` |
| 5 | Matrícula con checklist y deuda 2026 | Semana 4 · M02 | Implementado y probado | `routes/matriculas.ts`, `lib/rules.ts` |
| 6 | Vacantes y aforo | Semana 4 · M02 | Implementado y probado (también en la base) | trigger `0001_trigger_aforo.sql` |
| 7 | Estado de cuenta | Semana 4 · M02 | Generación y consulta; sin pagos aún | `generarEstadoCuenta`, bloque E |
| 8–11 | Pagos, vouchers, descuentos | Desde 13/11 – M03 | Implementado para demo | `routes/pagos.ts`, `Pagos.tsx` |
| 12–13 | Deudas y morosidad | Semana 6 – M04 | Implementado para demo | `routes/deudas.ts`, `Deudas.tsx` |
| 14–16 | Business Intelligence | Semanas 5–6 | Implementado para demo | `routes/bi.ts`, `Dashboard.tsx` |
| 17-22 | Asistente de IA | Semanas 6-7 | Modo local y configuración externa con API Key cifrada; conexiones Gemini y DeepSeek verificadas con tool calling | `routes/ia.ts`, `iaExterno.ts`, `Asistente.tsx` |

Este código es la base técnica de los módulos M01 a M06. Cada historia pasa a «Terminada» cuando el equipo la valide con la Institución en la revisión del sprint; las filas marcadas como implementadas indican que el código existe y supera las pruebas automáticas.

## Próximo trabajo
1. Validar el catálogo de aulas y el checklist con la Institución.
2. Monitorear la cuota y disponibilidad de Gemini (puede devolver 503 por alta demanda o 429 por cuota) y documentar el modelo vigente.
3. Despliegue de prueba en Cloudflare Pages, Workers y Neon (ver `DESPLIEGUE.md`).
