# Despliegue

Dos opciones con el mismo código. Ambas usan PostgreSQL.

## Opción A. Cloudflare + Neon (arquitectura acordada)

1. **Base de datos.** Cree un proyecto en Neon y copie la cadena de conexión (`postgresql://...?sslmode=require`).
2. **Migrar y sembrar** desde su computador apuntando a Neon:
   ```bash
   cd apps/api
   DATABASE_URL="postgresql://..." npx tsx src/db/migrate.ts
   DATABASE_URL="postgresql://..." npx tsx src/db/seedcli.ts --produccion
   ```
   `--produccion` deja la aplicación en cero: solo estructura base y los usuarios del equipo, con claves temporales aleatorias que se muestran una vez. No crea usuarios ni datos de demostración.

   Guía detallada para Windows: [MIGRACION_NEON_CLOUDFLARE.md](MIGRACION_NEON_CLOUDFLARE.md).
3. **API (Workers).**
   ```bash
   cd apps/api
   npx wrangler login
   npx wrangler secret put DATABASE_URL
   npx wrangler secret put JWT_SECRET      # cadena aleatoria de 32 caracteres o más
   # edite CORS_ORIGIN en wrangler.toml con el dominio de la web
   npx wrangler deploy
   ```
   `FECHA_SISTEMA` no se define en producción.
4. **Web (Pages).**
   ```bash
   cd apps/web
   VITE_API_URL="https://sgp-mps-2027-api.<subdominio>.workers.dev" npm run build
   npx wrangler pages deploy dist --project-name sgp-mps-2027
   ```
   Para que las rutas como `/estudiantes` funcionen al recargar, agregue `apps/web/public/_redirects` con `/* /index.html 200`.

## Opción B. Servidor propio (VPS)

```bash
npm install && npm run build
cd apps/api
# .env con DATABASE_URL, JWT_SECRET, ENVIRONMENT=production, CORS_ORIGIN
npx tsx src/db/migrate.ts
npx tsx src/node.ts            # API en el puerto PORT (8787 por defecto)
```
Sirva `apps/web/dist` con Nginx o Caddy y reenvíe `/api` a la API. Ejecute la API con systemd o pm2, y active HTTPS.

## Lista de verificación antes de salir a producción
- [ ] `JWT_SECRET` propio, largo y aleatorio.
- [ ] Carga con `--produccion` (sin usuarios demo). Si se cargó antes con la opción de demostración, desactive los usuarios `1000000X`.
- [ ] `ENVIRONMENT=production` (la recuperación de clave deja de devolver el código en la respuesta; falta conectar el envío por correo).
- [ ] `CORS_ORIGIN` limitado al dominio real.
- [ ] Copias de seguridad de Neon activadas.
- [ ] Catálogo de aulas y checklist validados con la Institución.

## Qué no se ha probado todavía
La conexión real a Neon desde Workers (el código compila y empaqueta, pero no se ejecutó contra una base Neon), el envío de correos de recuperación y el rendimiento de PBKDF2 en el plan gratuito de Workers (límite de CPU por solicitud).
