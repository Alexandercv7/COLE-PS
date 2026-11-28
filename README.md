# SGP-MPS 2027

Sistema de Gestión de Pagos de la I.E.P. «María del Perpetuo Socorro» (Grupo 4, UPN). Aplicación web para controlar matrículas y pagos 2027 por grado.

**Estado:** Demo T1 con M01 estudiantes, M02 matrículas, M03 pagos/descuentos, M04 deudas/morosidad, M05 dashboard BI y M06 asistente en modo local con herramientas autorizadas y configuración de proveedores externos mediante API Key cifrada. Las conexiones con Gemini 3.8 Flash y DeepSeek Flash quedaron verificadas con tool calling; si el proveedor devuelve 503 por alta demanda o 429 por cuota, el asistente responde en modo local. Incluye acceso, auditoría, vacantes, estado de cuenta y carga histórica.

## Estructura

```
apps/api    API (Hono + TypeScript + Drizzle ORM). Corre en Node  (local/VPS) y en Cloudflare Workers.
apps/web    Interfaz (React + TypeScript + Vite). Se publica en Cloudflare Pages.
docs        Guías: uso local, despliegue, avance del sprint, notas de diseño.
```

## Inicio rápido

Requisitos: Node 20 o superior. No requiere instalar base de datos.

```bash
npm run setup     # instala dependencias, crea apps/api/.env, migra y carga datos iniciales
npm run dev       # API en :8787 y web en :5173
```

Abra http://localhost:5173 e ingrese con el DNI `10000003`, perfil *Administración*, contraseña `Demo2027!`.

Más detalle en [docs/GUIA_LOCAL.md](docs/GUIA_LOCAL.md). Despliegue en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

## Demo T1 (50 %)

`npm run db:reset` carga seis estudiantes y seis matrículas de demostración con pagos, descuentos y deudas. El recorrido disponible es:

| Ruta | Módulo | Qué muestra |
|---|---|---|
| `/dashboard` | M05 BI | Recaudación, deuda, morosidad, cumplimiento, series por mes y grado, top de deudores. |
| `/pagos` | M03 Pagos | Estado de cuenta, cálculo del mayor descuento, registro y conciliación de vouchers, historial. |
| `/deudas` | M04 Deudas | Cuotas vencidas, antigüedad, tramos, deuda por grado y detalle por estudiante. |
| `/asistente` | M06 IA | Consultas con siete herramientas autorizadas; cada respuesta muestra fuente, corte y modo de IA, con feedback 👍/👎 y comentario opcional cuando es 👎. La consulta individual por DNI/código se responde en local; Docente solo su aula. Conexiones Gemini y DeepSeek verificadas. |
| `/estudiantes` | M01/M02 | Estudiantes, matrícula, checklist, vacantes y estado de cuenta. |

Para ver morosidad con datos de demostración, use la fecha de corte **15/06/2027** en el dashboard o en deudas. La fecha operativa del sistema está simulada al **05/12/2026** para permitir la matrícula regular.

El detalle del guion y la cobertura está en [docs/DEMO_50.md](docs/DEMO_50.md).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run setup` | Primera instalación completa |
| `npm run dev` | API y web con recarga automática |
| `npm test` | 52 pruebas automáticas (reglas, API, pagos, descuentos, deudas, BI, asistente y cifrado de claves) |
| `npm run typecheck` | Verificación de tipos de API y web |
| `npm run build` | Compila la web (`apps/web/dist`) |
| `npm run db:reset` | Reinicia la base local con datos de demostración (detenga `npm run dev` antes) |
| `npm run db:migrate` | Aplica migraciones pendientes |
