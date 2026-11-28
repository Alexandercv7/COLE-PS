# Migración paso a paso: Neon + Cloudflare Workers + Pages

Guía para publicar SGP-MPS 2027 desde un computador con Windows (PowerShell). La aplicación sale **en cero**: sin estudiantes, matrículas, pagos ni usuarios de demostración. Solo se cargan la estructura académica base y los 4 usuarios del equipo, cada uno con una clave temporal aleatoria.

Tiempo estimado: 30 a 40 minutos.

## Antes de empezar
- [ ] Node 20 o superior (`node -v`) y Git instalados.
- [ ] Cuenta en https://neon.tech y en https://dash.cloudflare.com (ambas gratuitas sirven para empezar).
- [ ] **DNI reales del equipo.** Los usuarios del equipo se crean con DNI provisionales `2000000X`. Si ya tiene los reales, edite `USUARIOS_EQUIPO` en `apps/api/src/db/seed.ts` **antes del paso 5**.
- [ ] Respaldo hecho (rama `respaldo-final-antes-de-produccion` en GitHub).

## Paso 1. Traer el código
```powershell
git fetch origin
git checkout main        # o la rama produccion-limpia si aún no se unió a main
git pull
npm install
```
Compruebe que todo está bien: `npm run typecheck` y `npm test` (deben pasar).

## Paso 2. Crear la base en Neon
1. Entre a Neon y cree un proyecto: nombre `sgp-mps-2027`, PostgreSQL 16 o superior. Región: la más cercana a Lima (por ejemplo AWS São Paulo).
2. En el panel, botón **Connect** y copie la cadena de conexión. Se ve así:
   `postgresql://usuario:clave@ep-xxxx.sa-east-1.aws.neon.tech/neondb?sslmode=require`
3. Guárdela en un lugar seguro (es una contraseña). No la suba a GitHub ni la pegue en chats.

## Paso 3. Apuntar su terminal a Neon (solo en esa ventana)
```powershell
cd apps\api
$env:DATABASE_URL = "PEGUE_AQUI_LA_CADENA_DE_NEON"
```
Esta variable solo vive en esa ventana de PowerShell. Al cerrarla desaparece.

## Paso 4. Crear las tablas
```powershell
npx tsx src/db/migrate.ts
```
Debe mostrar: `✔ Migraciones aplicadas (postgres).` Si dice `pglite`, la variable no quedó puesta: repita el paso 3.

## Paso 5. Cargar la aplicación en cero
```powershell
npx tsx src/db/seedcli.ts --produccion
```
Muestra la **tabla de claves temporales** de los 4 usuarios. Aparece **una sola vez**: cópiela ya. Cada persona debe cambiar su clave al ingresar por primera vez.

Verificación opcional en Neon, pestaña **SQL Editor**:
```sql
select dni, nombres, rol from usuarios;      -- 4 filas
select count(*) from estudiantes;             -- 0
select codigo from aulas order by codigo;     -- 101 a 109
```

## Alternativa: cargar la base desde la consola de Neon (sin terminal)

Sirve en lugar de los pasos 3, 4 y 5. En su computadora, dentro de `apps/api`:

```powershell
npm run db:sql-neon
```

Genera la carpeta `neon-sql/` con dos archivos y muestra **una sola vez** las claves temporales de cada usuario (la carpeta no se sube a GitHub):

1. `1_estructura.sql`: tablas, tipos, triggers y el registro de migraciones.
2. `2_datos_iniciales.sql`: año lectivo, niveles, grados, aulas 101–109 y los usuarios (incluida la promotora).

En Neon: **SQL Editor** → abra `1_estructura.sql`, copie todo, péguelo y pulse **Run**. Repita con `2_datos_iniciales.sql`. Al final debe ver la lista de 5 usuarios. Ejecute cada archivo una sola vez; si necesita repetir, cree una base nueva.

Cada usuario cambia su clave temporal al primer ingreso. Los DNI `2000000X` y `30000001` son provisionales hasta contar con los reales.

## Datos ficticios de prueba (150 alumnos, 2025 y 2026)

Sirven para probar la aplicación con información abundante **sin ensuciar la base de producción**, que queda en cero. Todo es inventado: DNI con prefijos 97, 98 y 99, nombres y correos de ejemplo.

1. En su computadora, dentro de `apps/api`: `npm run db:sql-neon-prueba`. Crea en `neon-sql/` los archivos `3_prueba_01_de_04.sql` a `3_prueba_04_de_04.sql` (unos 300 KB cada uno) y `4_complemento_01_de_01.sql`.
2. En Neon: **Branches → Create branch** (por ejemplo `prueba`), copiada de `main`. La rama hereda las tablas y los usuarios.
3. En el **SQL Editor**, con la rama `prueba` seleccionada, ejecute los 4 archivos **en orden**, uno por uno.
4. Para probar, cambie el secreto `DATABASE_URL` del Worker a la cadena de conexión de la rama `prueba` (`npx wrangler secret put DATABASE_URL`). Para volver a producción, cargue de nuevo la cadena de `main`.

Después de los 4 archivos `3_prueba_*`, ejecute también `4_complemento_01_de_01.sql`: matricula en 2027 (grado siguiente) a los alumnos de 2026 sin deuda y crea un usuario Docente por cada docente de prueba. `npm run db:sql-neon-prueba` imprime una sola vez sus claves temporales. Quien ya cargó los `3_prueba_*` ejecuta solo el complemento.

Contenido: 10 docentes nuevos (Willy Soto tutorea 1.° Primaria), 150 alumnos, 247 matrículas (117 en 2025 y 130 en 2026), cuotas, pagos y descuentos, y algunas deudas 2026. La matrícula 2027 queda vacía para operarla. Los datos se marcan con el lote `DATOS_PRUEBA_2025_2026`.

## Paso 6. Entrar a Cloudflare
```powershell
npx wrangler login
```
Se abre el navegador: autorice. Para comprobar: `npx wrangler whoami`.

## Paso 7. Cargar los secretos de la API
Genere una clave larga para firmar las sesiones:
```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})
```
Copie el resultado y guárdelo. Luego:
```powershell
npx wrangler secret put JWT_SECRET       # pegue la clave generada
npx wrangler secret put DATABASE_URL     # pegue la cadena de Neon
```
Si Wrangler pregunta si crea el Worker `sgp-mps-2027-api`, responda que sí.
Opcional: `npx wrangler secret put IA_ENCRYPTION_KEY` (otra cadena larga) para cifrar las API Key de IA.

## Paso 8. Publicar la API
```powershell
npx wrangler deploy
```
Al terminar muestra la dirección, por ejemplo `https://sgp-mps-2027-api.SUBDOMINIO.workers.dev`. Anótela.

Pruebe en el navegador `https://sgp-mps-2027-api.SUBDOMINIO.workers.dev/api/salud`. Debe responder:
`{"ok":true,"servicio":"sgp-mps-2027","entorno":"production"}`

## Paso 9. Publicar la web
```powershell
cd ..\web
$env:VITE_API_URL = "https://sgp-mps-2027-api.SUBDOMINIO.workers.dev"
npm run build
npx wrangler pages deploy dist --project-name sgp-mps
```
La primera vez pregunta si crea el proyecto: acepte y use `main` como rama de producción. La web queda en `https://sgp-mps.pages.dev`.

## Paso 10. Permitir que la web hable con la API (CORS)
Abra `apps/api/wrangler.toml` y confirme que `CORS_ORIGIN` es la dirección real de la web (si Pages le dio otra, use esa). Luego:
```powershell
cd ..\api
npx wrangler deploy
```

## Paso 11. Prueba final
1. Abra la web, elija el perfil, ingrese el DNI de Ronaldo (`20000001`, Promotoría) y su clave temporal.
2. El sistema obliga a crear una clave nueva. Créela y entre.
3. Revise: Dashboard en cero, Estudiantes vacío, Vacantes con 9 aulas sin matrículas, Usuarios con los 4 del equipo.
4. Cree un estudiante de prueba real, confirme matrícula y registre un pago. Después anule o elimine lo de prueba.
5. Entre con cada uno de los otros 3 usuarios para que cambien su clave.

## Después de publicar
- [ ] Neon: active la retención de historial (restauración a un punto en el tiempo) y cree una rama de respaldo antes de cargar datos reales.
- [ ] Cambie los DNI provisionales por los reales si no lo hizo antes del paso 5.
- [ ] Cree los usuarios definitivos de la Institución desde **Administración › Usuarios y roles** (la clave temporal se muestra una vez).
- [ ] Revise `docs/DESPLIEGUE.md`, lista de verificación de producción.

## Si algo falla
| Síntoma | Causa probable y solución |
|---|---|
| Paso 4 dice `pglite` | Falta la variable `DATABASE_URL`: repita el paso 3 en la misma ventana. |
| `password authentication failed` | La cadena de Neon está incompleta o con la clave vieja: cópiela de nuevo. |
| La web dice "Error de comunicación" | Falta `VITE_API_URL` al compilar (paso 9) o `CORS_ORIGIN` no coincide (paso 10). |
| `/api/salud` da error 500 o `Falta el secreto DATABASE_URL` | Repita `npx wrangler secret put DATABASE_URL` y `npx wrangler deploy`. |
| Al recargar `/estudiantes` sale 404 | Falta `apps/web/public/_redirects` (ya existe); recompile y vuelva a publicar la web. |
| Iniciar sesión falla con error de CPU (`Exceeded CPU limit`, código 1102) | El plan gratuito de Workers limita el tiempo de CPU y el cálculo de claves es costoso. Pase a Workers Paid o use el servidor propio (`docs/DESPLIEGUE.md`, opción B). |

## Volver atrás
- **Web o API:** en Cloudflare, sección Deployments, restaure la versión anterior.
- **Base de datos:** en Neon, restaure al punto anterior o a la rama de respaldo.
- **Código:** el estado previo a esta publicación está en la rama `respaldo-final-antes-de-produccion`.
