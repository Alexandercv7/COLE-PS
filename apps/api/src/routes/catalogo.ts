import { Hono } from "hono";
import { asc, eq } from "drizzle-orm";
import { schema } from "../db/client";
import { vacantesPorAula } from "../lib/ocupacion";
import { ANIO_LECTIVO, AFORO, RESERVA_LEY_32289, VENTANA_EXTEMPORANEA, VENTANA_REGULAR, NOMBRE_DOCUMENTO } from "../lib/rules";
import { fechaSistema } from "../lib/env";
import { tipoMatriculaPorFecha } from "../lib/rules";
import { LECTURA, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const catalogo = new Hono<AppEnv>();
catalogo.use("*", requiereSesion, requiereRol(...LECTURA));

/** REQ-04: niveles, grados y aulas con ocupación; parámetros del año lectivo. */
catalogo.get("/", async (c) => {
  const db = c.get("db");
  const gradosAct = await db.select().from(schema.grados).where(eq(schema.grados.activo, true)).orderBy(asc(schema.grados.nivelId), asc(schema.grados.orden));
  const grados = gradosAct;
  const orden = (n: string) => (n === "Inicial" ? 0 : n === "Primaria" ? 1 : 2);
  const niveles = (await db.select().from(schema.niveles)).filter((n) => grados.some((g) => g.nivelId === n.id)).sort((a, b) => orden(a.nombre) - orden(b.nombre));
  const docentes = await db.select().from(schema.docentes).orderBy(asc(schema.docentes.nombres));
  const fecha = fechaSistema(c.env);
  return c.json({
    anio: ANIO_LECTIVO, niveles, grados, docentes,
    aulas: await vacantesPorAula(db, ANIO_LECTIVO),
    parametros: {
      aforo: AFORO, reserva: RESERVA_LEY_32289, fechaSistema: fecha,
      tipoMatriculaHoy: tipoMatriculaPorFecha(fecha),
      ventanaRegular: VENTANA_REGULAR, ventanaExtemporanea: VENTANA_EXTEMPORANEA,
    },
    documentos: Object.entries(NOMBRE_DOCUMENTO).map(([codigo, nombre]) => ({ codigo, nombre })),
  });
});

/** REQ-06: vacantes disponibles por aula. */
catalogo.get("/vacantes", async (c) => c.json({ anio: ANIO_LECTIVO, aulas: await vacantesPorAula(c.get("db"), ANIO_LECTIVO) }));

catalogo.get("/aulas/:id", async (c) => {
  const [a] = await c.get("db").select().from(schema.aulas).where(eq(schema.aulas.id, Number(c.req.param("id"))));
  return a ? c.json(a) : c.json({ error: "Aula no encontrada." }, 404);
});
