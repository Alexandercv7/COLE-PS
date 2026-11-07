# Notas de diseño y puntos por validar

## Decisiones técnicas
- **Un solo código para Node y Workers.** `apps/api/src/app.ts` crea la aplicación; `node.ts` la sirve en local o en un VPS e `index.ts` la expone como Cloudflare Worker.
- **PGlite en local, Neon en producción.** El esquema y las migraciones son los mismos (PostgreSQL). El trigger de aforo vive en la base de datos (RNF-05) y bloquea la fila del aula para evitar que dos matrículas simultáneas superen el aforo.
- **Contraseñas con PBKDF2-SHA256 (100 000 iteraciones).** RNF-01 menciona Argon2 o bcrypt. Cloudflare Workers no ofrece Argon2 ni bcrypt nativos y limita PBKDF2 a 100 000 iteraciones. Si se despliega en un VPS puede cambiarse a Argon2 sin afectar el resto. Debe quedar anotado como desviación en el SRS.
- **Auditoría que no interrumpe.** Si el registro de auditoría falla, la operación principal continúa y el error queda en el log del servidor.
- **Baja lógica.** Los estudiantes no se eliminan; se desactivan.

## Puntos que la Institución debe validar
1. **Catálogo de aulas.** Aulas 101–103 (Primaria 1.°) y 201–206 (Secundaria 1.° a 5.°) son datos semilla. Deben reemplazarse por el catálogo real (la maqueta menciona la corrección del aula 101 duplicada).
2. **Checklist obligatorio.** La matriz de documentos por condición (Nuevo, Antiguo, Reingresante) está en `rules.ts` (`documentosObligatorios`) y es configurable.
3. **Monto anual.** La documentación indica «S/ 2,800 anuales que incluye matrícula de S/ 280» y a la vez 10 cuotas de S/ 280. Diez cuotas suman S/ 2,800 sin la matrícula; con matrícula serían S/ 3,080. Mientras se define, el sistema trata la matrícula como concepto aparte (matrícula 280, 10 cuotas de 280, Pack de Módulos 450). Cambiarlo requiere ajustar `MONTO_MATRICULA` y `NUM_CUOTAS` en `rules.ts`.
4. **Vencimiento de la matrícula.** Se asume el último día del plazo (20/01/2027 regular, 30/01/2027 extemporánea).
5. **Vacante reservada.** La familia la solicita y el sistema no determina discapacidad (Ley N.° 32289); el informe médico o psicopedagógico queda como documento obligatorio solo en ese caso.
