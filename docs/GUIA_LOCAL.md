# Guía de uso y prueba en local

## 1. Qué hace cada parte

| Parte | Carpeta / archivo | Función |
|---|---|---|
| Interfaz web | `apps/web/src` | Pantallas: ingreso, estudiantes, matrícula (bloques A–D), estado de cuenta, vacantes, auditoría, carga histórica |
| API | `apps/api/src/routes` | Endpoints `/api/...` con validación y control de roles |
| Reglas de negocio | `apps/api/src/lib/rules.ts` | Plazos de matrícula, checklist, aforo 20 con 2 reservadas, estado de cuenta. Funciones puras con pruebas |
| Seguridad | `apps/api/src/lib/security.ts`, `middleware/auth.ts` | Contraseñas con PBKDF2, sesión JWT, roles, bloqueo tras 5 intentos |
| Auditoría | `apps/api/src/lib/audit.ts` | Registra usuario, acción, entidad, IP y resultado |
| Base de datos | `apps/api/src/db/schema.ts` y `migrations/` | Esquema PostgreSQL versionado. Un trigger impide el estudiante 21 por aula |
| Carga histórica | `apps/api/src/lib/migracion.ts` | Limpieza (DNI, fechas, duplicados) y carga marcada como histórica |
| Datos iniciales | `apps/api/src/db/seed.ts` | Año 2027, niveles, grados, aulas, 5 usuarios y 6 estudiantes de demostración |

La base local usa **PGlite**, un PostgreSQL embebido que guarda en `apps/api/.data/pglite`. En producción se usa el mismo esquema sobre Neon PostgreSQL.

## 2. Puesta en marcha

```bash
npm run setup
npm run dev
```

Usuarios de demostración (contraseña `Demo2027!`):

| DNI | Perfil | Puede |
|---|---|---|
| 10000001 | Promotoría | Todo, incluida auditoría y carga histórica |
| 10000002 | Dirección | Registrar, matricular, anular matrículas, auditoría y carga histórica |
| 10000003 | Administración | Registrar estudiantes y matricular |
| 10000004 | Docente | Solo consulta de los estudiantes de su aula (101) |
| 10000005 | Soporte | Auditoría y carga histórica |

`FECHA_SISTEMA=2026-12-05` en `apps/api/.env` simula una fecha dentro del plazo regular. Sin esa variable el sistema usa la fecha real: antes del 01/12/2026 la matrícula se rechaza por estar fuera de plazo (comportamiento correcto).

## 3. Cómo probar cada requerimiento

| Req. | Prueba manual |
|---|---|
| REQ-01 Acceso | Ingrese con una clave incorrecta: mensaje genérico. Repita 5 veces: la cuenta se bloquea 15 minutos. «Recuperar clave» muestra el código en desarrollo |
| REQ-02 Auditoría | Ingrese con Promotoría (10000001) → *Auditoría*. Filtre por acción `MATRICULA_CONFIRMAR` o resultado *Denegado* |
| REQ-03 Estudiantes | *Nuevo estudiante* con un DNI ya existente (70000001): error de DNI duplicado. Busque por nombre o DNI en el listado |
| REQ-04 Estructura | En *Nuevo estudiante* elija Nivel → Grado → Aula |
| REQ-05 Matrícula | Guarde un estudiante con aula y pulse *Confirmar matrícula* sin documentos: lista lo que falta. Marque los documentos y confirme. Pruebe a FLORES HUAMAN (antiguo, sin deuda) y a CHOQUE APAZA (antiguo con deuda 2026 S/ 560, queda bloqueada) |
| REQ-06 Vacantes | *Vacantes y Aforo*. Matricule 18 estudiantes en una aula: el 19.° regular se bloquea y quedan 2 vacantes para quien marque «solicita vacante reservada» (TICONA YUCRA) |
| REQ-07 Estado de cuenta | Tras confirmar, el bloque E muestra matrícula, Pack de Módulos y cuotas 01–10 con vencimientos |
| REQ-23/24 Histórico | Promotoría → *Carga histórica*. Suba `docs/ejemplo_historico.csv`, use *Simular* y luego *Cargar* |

Para probar fuera de plazo: quite `FECHA_SISTEMA` del `.env`, reinicie la API y confirme una matrícula.

## 4. Pruebas automáticas

```bash
npm test            # pruebas de regresión: plazos, aforo 18+2, checklist, deuda, estado de cuenta, roles, auditoría, carga histórica, BI, asistente IA y cifrado
npm run typecheck
```

Las pruebas usan una base PGlite en memoria; no tocan sus datos locales.

## 5. Problemas frecuentes

- **Error al iniciar PGlite:** otra instancia de la API usa `.data/pglite`. Detenga `npm run dev` antes de `db:reset`, `db:migrate` o `db:seed`.
- **La web muestra «Error de comunicación»:** la API no está en el puerto 8787. Revise la terminal de `npm run dev`.
- **Usar PostgreSQL propio en local:** defina `DATABASE_URL` en `apps/api/.env` y ejecute `npm run db:migrate && npm run db:seed`.

## Datos de prueba masivos

`npm run db:seed:prueba` carga (sobre la base de demostración) unos 280 estudiantes de Inicial y Primaria con apoderados, hermanos, 18 aulas (secciones A y B), matrículas confirmadas, borradores bloqueados por deuda 2026 o documentos, anuladas, estados de cuenta, pagos con descuentos y morosidad. Es determinista e idempotente (no duplica si se repite) y aparece como el lote `DATOS_PRUEBA_G4`.

- Los nombres de la hoja de Inicial 3 años se mezclaron con listas adicionales; DNI, fechas de nacimiento, apoderados y teléfonos son generados. No hay datos reales de menores.
- Los pagos se simulan hasta el 15/09/2027: use `fechaCorte=2027-09-15` en Deudas, o `FECHA_SISTEMA=2027-09-15`, para ver la morosidad.
- Para volver a empezar: `npm run db:reset` y luego `npm run db:seed:prueba`.
