import { crearApp } from "../src/app";
import { schema } from "../src/db/client";
import { conectarNode, migrar } from "../src/db/node-client";
import { CARPETA_MIGRACIONES } from "../src/db/ruta";
import { PASSWORD_DEMO, sembrar } from "../src/db/seed";
import type { Env } from "../src/lib/env";

export async function crearEntorno(extra: Partial<Env> = {}) {
  const conexion = await conectarNode(); // PGlite en memoria
  await migrar(conexion, CARPETA_MIGRACIONES);
  await sembrar(conexion.db, { demo: false });
  const env: Env = { JWT_SECRET: "clave-de-pruebas-0123456789", ENVIRONMENT: "test", FECHA_SISTEMA: "2026-12-05", ...extra };
  const app = crearApp(async () => conexion, { compartida: true });
  const llamar = async (metodo: string, ruta: string, token?: string, cuerpo?: unknown) => {
    const res = await app.fetch(new Request(`http://x${ruta}`, {
      method: metodo,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    }), env);
    return { status: res.status, body: (await res.json()) as any };
  };
  const login = async (dni: string, rol: string, password = PASSWORD_DEMO) => llamar("POST", "/api/auth/login", undefined, { dni, password, rol });
  const token = async (dni: string, rol: string) => (await login(dni, rol)).body.token as string;
  return { conexion, db: conexion.db, schema, env, llamar, login, token };
}

export const apoderado = { dni: "40111222", nombres: "Pérez Soto María", celular: "987654321", parentesco: "Madre" };
export const estudianteBase = (dni: string, extra: Record<string, unknown> = {}) => ({
  dni, apellidosNombres: `Apellido Prueba ${dni}`, fechaNacimiento: "2019-05-10", condicion: "NUEVO",
  solicitaVacanteReservada: false, deuda2026: 0, apoderado: { ...apoderado, dni: `4${dni.slice(1)}` }, ...extra,
});
export const TODOS_LOS_DOCS = Object.fromEntries(
  ["DNI", "PARTIDA_NACIMIENTO", "FICHA_SIAGIE", "CERTIFICADO_ESTUDIOS", "RESOLUCION_TRASLADO", "CONSTANCIA_NO_ADEUDO", "INFORME_MEDICO_PSICOPEDAGOGICO"].map((d) => [d, true]),
);
