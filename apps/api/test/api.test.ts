import { beforeAll, describe, expect, it } from "vitest";
import { estudianteBase, TODOS_LOS_DOCS, crearEntorno } from "./helpers";

let t: Awaited<ReturnType<typeof crearEntorno>>;
let admin: string;
beforeAll(async () => { t = await crearEntorno(); admin = await t.token("10000003", "ADMINISTRACION"); });

async function matricular(dni: string, aulaId: number, extra: Record<string, unknown> = {}, docs = true) {
  const e = await t.llamar("POST", "/api/estudiantes", admin, estudianteBase(dni, extra));
  expect(e.status).toBe(201);
  const m = await t.llamar("POST", "/api/matriculas", admin, { estudianteId: e.body.id, aulaId });
  expect(m.status).toBe(201);
  if (docs) await t.llamar("PUT", `/api/matriculas/${m.body.id}/documentos`, admin, { documentos: TODOS_LOS_DOCS });
  return { estudianteId: e.body.id as number, matriculaId: m.body.id as number };
}
const confirmar = (id: number) => t.llamar("POST", `/api/matriculas/${id}/confirmar`, admin);

describe("REQ-01 acceso", () => {
  it("inicia sesión con DNI, contraseña y rol", async () => {
    const r = await t.login("10000001", "PROMOTORIA");
    expect(r.status).toBe(200);
    expect(r.body.usuario.rol).toBe("PROMOTORIA");
  });
  it("mensaje genérico ante contraseña o rol incorrectos", async () => {
    const a = await t.login("10000001", "PROMOTORIA", "Incorrecta1");
    const b = await t.login("10000001", "DOCENTE");
    const c = await t.login("99999999", "DOCENTE");
    expect([a.status, b.status, c.status]).toEqual([401, 401, 401]);
    expect(a.body.error).toBe(b.body.error);
    expect(a.body.error).toBe(c.body.error);
  });
  it("bloquea la cuenta tras 5 intentos fallidos", async () => {
    for (let i = 0; i < 5; i++) await t.login("10000005", "SOPORTE", "Mala1234");
    const r = await t.login("10000005", "SOPORTE");
    expect(r.status).toBe(423);
  });
  it("recupera la contraseña con token de un solo uso", async () => {
    const sol = await t.llamar("POST", "/api/auth/recuperar", undefined, { dni: "10000005" });
    const nuevo = await t.llamar("POST", "/api/auth/restablecer", undefined, { token: sol.body.tokenDev, password: "Nueva2027x" });
    expect(nuevo.status).toBe(200);
    expect((await t.login("10000005", "SOPORTE", "Nueva2027x")).status).toBe(200);
    expect((await t.llamar("POST", "/api/auth/restablecer", undefined, { token: sol.body.tokenDev, password: "Otra2027xx" })).status).toBe(400);
  });
  it("exige sesión y respeta los roles", async () => {
    expect((await t.llamar("GET", "/api/estudiantes")).status).toBe(401);
    const docente = await t.token("10000004", "DOCENTE");
    expect((await t.llamar("POST", "/api/estudiantes", docente, estudianteBase("71000001"))).status).toBe(403);
    expect((await t.llamar("GET", "/api/auditoria", admin)).status).toBe(403);
  });
});

describe("REQ-03 estudiantes", () => {
  it("no permite DNI duplicado ni DNI inválido", async () => {
    expect((await t.llamar("POST", "/api/estudiantes", admin, estudianteBase("71000010"))).status).toBe(201);
    const dup = await t.llamar("POST", "/api/estudiantes", admin, estudianteBase("71000010"));
    expect(dup.status).toBe(409);
    expect(dup.body.campo).toBe("dni");
    expect((await t.llamar("POST", "/api/estudiantes", admin, estudianteBase("123"))).status).toBe(400);
  });
  it("busca por nombre y DNI", async () => {
    const r = await t.llamar("GET", "/api/estudiantes?q=71000010", admin);
    expect(r.body.total).toBe(1);
    expect(r.body.filas[0].apellidosNombres).toContain("APELLIDO PRUEBA");
  });
});

describe("REQ-05 matrícula", () => {
  it("bloquea con documentos faltantes", async () => {
    const { matriculaId } = await matricular("72000001", 2, {}, false);
    const r = await confirmar(matriculaId);
    expect(r.status).toBe(409);
    expect(r.body.bloqueos[0].codigo).toBe("DOCUMENTOS_FALTANTES");
  });
  it("confirma y genera el estado de cuenta (12 conceptos)", async () => {
    const { matriculaId } = await matricular("72000002", 2);
    const r = await confirmar(matriculaId);
    expect(r.status).toBe(200);
    expect(r.body.tipo).toBe("REGULAR");
    const ec = await t.llamar("GET", `/api/matriculas/${matriculaId}/estado-cuenta`, admin);
    expect(ec.body.cuotas).toHaveLength(12);
    expect(ec.body.resumen.totalPensiones).toBe(2800);
  });
  it("bloquea al antiguo con deuda 2026", async () => {
    const { matriculaId } = await matricular("72000003", 2, { condicion: "ANTIGUO", deuda2026: 280 });
    const r = await confirmar(matriculaId);
    expect(r.body.bloqueos.map((b: any) => b.codigo)).toContain("DEUDA_2026");
  });
  it("una sola matrícula vigente por estudiante y año", async () => {
    const { estudianteId } = await matricular("72000004", 2);
    expect((await t.llamar("POST", "/api/matriculas", admin, { estudianteId, aulaId: 3 })).status).toBe(409);
  });
  it("registra la denegación en auditoría", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    const a = await t.llamar("GET", "/api/auditoria?accion=MATRICULA_CONFIRMAR&resultado=DENEGADO", dir);
    expect(a.body.total).toBeGreaterThan(0);
    expect(a.body.filas[0]).toMatchObject({ usuarioDni: "10000003", resultado: "DENEGADO" });
  });
});

describe("REQ-05 fuera de plazo", () => {
  it("rechaza confirmar fuera de las fechas de matrícula", async () => {
    const fuera = await crearEntorno({ FECHA_SISTEMA: "2026-11-07" });
    const tok = await fuera.token("10000003", "ADMINISTRACION");
    const e = await fuera.llamar("POST", "/api/estudiantes", tok, estudianteBase("73000001"));
    const m = await fuera.llamar("POST", "/api/matriculas", tok, { estudianteId: e.body.id, aulaId: 1 });
    await fuera.llamar("PUT", `/api/matriculas/${m.body.id}/documentos`, tok, { documentos: TODOS_LOS_DOCS });
    const r = await fuera.llamar("POST", `/api/matriculas/${m.body.id}/confirmar`, tok);
    expect(r.body.bloqueos.map((b: any) => b.codigo)).toContain("FUERA_DE_PLAZO");
  });
  it("matrícula extemporánea entre el 21 y 30/01/2027", async () => {
    const ext = await crearEntorno({ FECHA_SISTEMA: "2027-01-25" });
    const tok = await ext.token("10000003", "ADMINISTRACION");
    const e = await ext.llamar("POST", "/api/estudiantes", tok, estudianteBase("73000002"));
    const m = await ext.llamar("POST", "/api/matriculas", tok, { estudianteId: e.body.id, aulaId: 1 });
    await ext.llamar("PUT", `/api/matriculas/${m.body.id}/documentos`, tok, { documentos: TODOS_LOS_DOCS });
    expect((await ext.llamar("POST", `/api/matriculas/${m.body.id}/confirmar`, tok)).body.tipo).toBe("EXTEMPORANEA");
  });
});

describe("REQ-06 aforo 20 con 2 vacantes reservadas", () => {
  it("18 regulares + 2 reservadas y el 21 se bloquea", async () => {
    const aula = 6; // 203
    for (let i = 0; i < 18; i++) expect((await confirmar((await matricular(`740000${String(i).padStart(2, "0")}`, aula)).matriculaId)).status).toBe(200);
    const regular19 = await matricular("74000050", aula);
    const r19 = await confirmar(regular19.matriculaId);
    expect(r19.status).toBe(409);
    expect(r19.body.bloqueos[0].codigo).toBe("SIN_VACANTES");

    for (const dni of ["74000051", "74000052"]) {
      const m = await matricular(dni, aula, { solicitaVacanteReservada: true });
      const r = await confirmar(m.matriculaId);
      expect(r.status).toBe(200);
      expect(r.body.vacanteReservada).toBe(true);
    }
    const reservada3 = await matricular("74000053", aula, { solicitaVacanteReservada: true });
    expect((await confirmar(reservada3.matriculaId)).status).toBe(409);

    const v = await t.llamar("GET", "/api/catalogo/vacantes", admin);
    const a = v.body.aulas.find((x: any) => x.id === aula);
    expect(a).toMatchObject({ total: 20, vacantesDisponibles: 0, porcentaje: 100 });
  });
  it("el trigger de la base de datos impide el estudiante 21 aunque se salte la API", async () => {
    const { db, schema: s } = t;
    const e = await t.llamar("POST", "/api/estudiantes", admin, estudianteBase("74000099"));
    await expect(db.insert(s.matriculas).values({ estudianteId: e.body.id, anio: 2027, aulaId: 6, estado: "CONFIRMADA", tipo: "REGULAR" })).rejects.toThrow();
  });
});

describe("REQ-23/24 migración histórica", () => {
  const filas = [
    { dni: "80000001", apellidosNombres: "  rojas  luna ana ", fechaNacimiento: "15/03/2018", anio: 2026, grado: "1.° primaria", apoderadoDni: "41000001", apoderadoNombres: "Luna Pérez", apoderadoCelular: "911222333" },
    { dni: "80000001", apellidosNombres: "ROJAS LUNA ANA", fechaNacimiento: "2018-03-15", anio: 2026, grado: "1.° PRIMARIA" },
    { dni: "123", apellidosNombres: "SIN DNI VALIDO", fechaNacimiento: "2018-03-15", anio: 2026, grado: "1.° PRIMARIA" },
    { dni: "80000002", apellidosNombres: "VEGA SOTO LUIS", fechaNacimiento: "no-fecha", anio: 2026, grado: "2.° PRIMARIA" },
    { dni: "80000003", apellidosNombres: "CRUZ MAMANI ELSA", fechaNacimiento: "2017-07-01", anio: 2026, grado: "2.° PRIMARIA" },
  ];
  it("simula sin guardar y reporta rechazos y brechas", async () => {
    const r = await t.llamar("POST", "/api/migracion/estudiantes", await t.token("10000001", "PROMOTORIA"), { fuente: "Excel 2026", filas });
    expect(r.body).toMatchObject({ simulacion: true, leidas: 5, cargadas: 2, rechazadas: 3 });
    expect(r.body.brechas.sinApoderado).toBe(1);
    expect((await t.llamar("GET", "/api/estudiantes?q=80000001", admin)).body.total).toBe(0);
  });
  it("carga como HISTORICO sin mezclarlo con la operación 2027", async () => {
    const prom = await t.token("10000001", "PROMOTORIA");
    const r = await t.llamar("POST", "/api/migracion/estudiantes", prom, { fuente: "Excel 2026", simular: false, filas });
    expect(r.body.simulacion).toBe(false);
    const e = (await t.llamar("GET", "/api/estudiantes?q=80000001", admin)).body.filas[0];
    expect(e).toMatchObject({ origen: "HISTORICO", condicion: "ANTIGUO", apellidosNombres: "ROJAS LUNA ANA" });
    const det = await t.llamar("GET", `/api/estudiantes/${e.id}`, admin);
    expect(det.body.historial).toHaveLength(1);
    expect(det.body.apoderados[0].dni).toBe("41000001");
  });
});
