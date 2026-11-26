# Demo T1 — cobertura del 50 %

Tag: `demo-t1-50` - repositorio: <https://github.com/Alexandercv7/COLE-PS>

## Alcance demostrable

La línea base del EDT pondera los bloques 3.2 (módulos transaccionales), 4.1 (Business Intelligence) y 4.2 (asistente de IA) con 148 HH. Para esta demo se implementaron y se pueden recorrer:

| Bloque | Entregable | Horas | Estado |
|---|---|---:|---|
| 3.1 | Migración histórica | 8 | Implementado |
| 3.2.1 | M01 Gestión de estudiantes | 8 | Implementado |
| 3.2.2 | M02 Gestión de matrículas | 8 | Implementado |
| 3.2.3 | M03 Gestión de pagos y descuentos | 32 | Implementado para demo |
| 3.2.4 | M04 Deudas y morosidad | 32 | Implementado para demo |
| 4.1.1 | M05 Dashboard BI | 10 | Implementado para demo |
| 4.1.2 | Indicadores y filtros | 6 | Implementado para demo |
| 4.2 | M06 Asistente de IA | 52 | Modo local + configuración externa con API Key cifrada; conexiones Gemini y DeepSeek verificadas |

La suma demostrable es **24 + 64 + 10 + 6 = 104 HH**, equivalente al **70,3 %** de los 148 HH de los bloques 3.2, 4.1 y 4.2. Si se toma solo el corte mínimo de M03 + M04 + M05 (74 HH), la cobertura es **50 %**. El asistente en modo local se incluye como extra; la configuración externa está implementada y las conexiones con Gemini 3.8 Flash y DeepSeek Flash quedaron verificadas con tool calling.

## Datos de demostración

`npm run db:reset` crea:

- 6 estudiantes (Nuevo, Antiguo y Reingresante), 6 matrículas confirmadas y 6 estados de cuenta.
- Pagos de matrícula y pensiones con descuentos de pronto pago y hermanos.
- Cuotas pendientes y vencidas para alimentar M04 y M05.
- Usuarios: `10000001` a `10000005`, contraseña `Demo2027!`.
- Fecha operativa simulada: `2026-12-05` (matrícula regular).
- Fecha de corte sugerida para morosidad: `2027-06-15`.

## Guion de demostración

1. **Login** con `10000003` / `Demo2027!` / Administración.
2. **Dashboard BI** (`/dashboard`):
   - Mostrar KPI de recaudación, deuda pendiente, deuda vencida, tasa de morosidad, cumplimiento y alumnos.
   - Cambiar la fecha de corte a `2027-06-15`.
   - Mostrar recaudación mensual, recaudación por grado, morosidad por tramo, pagos puntuales/tardíos y top de deudores.
3. **Pagos y Descuentos** (`/pagos`):
   - Seleccionar una matrícula confirmada.
   - Mostrar el estado de cuenta con matrícula, 10 cuotas y Pack de Módulos.
   - Seleccionar una cuota pendiente y una fecha dentro de los primeros 10 días del mes.
   - Mostrar el cálculo del mayor beneficio: pronto pago vs. hermanos.
   - Registrar un pago con banco, número de operación y monto; mostrar el comprobante y el historial.
   - Intentar un número de operación duplicado o un monto distinto para mostrar el bloqueo.
4. **Deudas y Morosidad** (`/deudas`):
   - Fecha de corte `2027-06-15`.
   - Mostrar deuda vencida, cuotas, estudiantes, antigüedad promedio, tramos y deuda por grado.
   - Filtrar por grado, aula o tramo.
5. **Asistente IA** (`/asistente`):
   - Consultar alumnos registrados/matriculados y matrícula por aula, deudores, recaudación, morosidad, comparación de periodos y reporte.
   - Mostrar las siete herramientas autorizadas y el modo local sin API key.
   - Consultar un alumno por DNI o código exacto con perfil autorizado; la respuesta se genera en local y no se envía al proveedor externo. Docente solo su aula.
   - Ver la fuente y el corte en cada respuesta, y calificarla con 👍/👎 y comentario opcional en 👎.
   - Abrir el menú del avatar (AD) y entrar a **Configuración de IA**; el avatar ya no cierra la sesión.
   - Con perfil Dirección/Promotoría, guardar un proveedor externo y su API Key cifrada. Con Administración se muestra el aviso de restricción.
6. **Estudiantes y Matrícula** (`/estudiantes`):
   - Mostrar el flujo M01/M02 que ya existía: alta, checklist, confirmación, vacantes y estado de cuenta.

## Evidencia

- `npm test`: 52 pruebas automáticas (reglas, API, pagos, descuentos, deudas, BI, asistente y cifrado de claves).
- `results_demo50.json`: reporte de Vitest con 52 pruebas aprobadas.
- `asistente-consulta.json`, `asistente-config.json`, `asistente-fallback.json` y `asistente-gemini.json`: evidencia del asistente, la configuración externa, el fallback y la conexión real con Gemini.
- `npm run typecheck`: API y web sin errores.
- `npm run build`: compilación de producción de la web.
- Capturas de Playwright en `Entregables_T1/03_Demostracion/Evidencia_Playwright`.

## Límites

- La demo corre en local con PGlite; no se desplegó a Cloudflare/Neon.
- El asistente de IA (M06) no forma parte de esta demo.
- Los datos son ficticios y no sustituyen la validación institucional.
