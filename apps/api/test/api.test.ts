import { beforeAll, describe, expect, it, vi } from "vitest";
import { estudianteBase, TODOS_LOS_DOCS, crearEntorno } from "./helpers";

let t: Awaited<ReturnType<typeof crearEntorno>>;
let direccion: string;
let admin: string;
beforeAll(async () => { t = await crearEntorno(); admin = await t.token("10000003", "ADMINISTRACION"); direccion = await t.token("10000002", "DIRECCION"); });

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

describe("REQ-08/09/11 pagos y descuentos", () => {
  it("registra la matrícula con 50 % de pronto pago y concilia la cuota", async () => {
    const { matriculaId } = await matricular("75000001", 7);
    expect((await confirmar(matriculaId)).status).toBe(200);
    const ec = await t.llamar("GET", `/api/matriculas/${matriculaId}/estado-cuenta`, admin);
    const matricula = ec.body.cuotas.find((c: any) => c.concepto === "MATRICULA");
    const r = await t.llamar("POST", "/api/pagos", admin, {
      cuotaId: matricula.id, fechaOperacion: "2026-12-05", banco: "BCP",
      nroOperacion: "OP-75000001", monto: 140, hermanos: 1,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ montoBase: 280, descuento: 140, montoNeto: 140, tipoDescuento: "PRONTO_PAGO_MATRICULA" });
    const ec2 = await t.llamar("GET", `/api/matriculas/${matriculaId}/estado-cuenta`, admin);
    const c2 = ec2.body.cuotas.find((c: any) => c.concepto === "MATRICULA");
    expect(c2).toMatchObject({ estado: "PAGADA", descuento: "140.00", montoPagado: "140.00" });
  });

  it("rechaza número de operación duplicado y monto distinto al neto", async () => {
    const { matriculaId } = await matricular("75000002", 7);
    expect((await confirmar(matriculaId)).status).toBe(200);
    const ec = await t.llamar("GET", `/api/matriculas/${matriculaId}/estado-cuenta`, admin);
    const cuota = ec.body.cuotas.find((c: any) => c.concepto === "CUOTA" && c.numero === 1);
    const dup = await t.llamar("POST", "/api/pagos", admin, {
      cuotaId: cuota.id, fechaOperacion: "2027-03-05", banco: "BBVA",
      nroOperacion: "OP-75000001", monto: 260, hermanos: 1,
    });
    expect(dup.status).toBe(409);
    const malo = await t.llamar("POST", "/api/pagos", admin, {
      cuotaId: cuota.id, fechaOperacion: "2027-03-05", banco: "BBVA",
      nroOperacion: "OP-75000002", monto: 100, hermanos: 1,
    });
    expect(malo.status).toBe(409);
    expect(malo.body.montoNeto).toBe(270);
  });

  it("aplica el mayor beneficio: hermanos 50 % vence al pronto pago de S/ 20", async () => {
    const { matriculaId } = await matricular("75000003", 8);
    expect((await confirmar(matriculaId)).status).toBe(200);
    const ec = await t.llamar("GET", `/api/matriculas/${matriculaId}/estado-cuenta`, admin);
    const cuota = ec.body.cuotas.find((c: any) => c.concepto === "CUOTA" && c.numero === 1);
    const r = await t.llamar("POST", "/api/pagos", admin, {
      cuotaId: cuota.id, fechaOperacion: "2027-03-05", banco: "BCP",
      nroOperacion: "OP-75000003", monto: 140, hermanos: 3,
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ descuento: 140, tipoDescuento: "HERMANOS", montoNeto: 140 });
  });

  it("expone deudas vencidas y indicadores BI con fecha de corte simulada", async () => {
    const d = await t.llamar("GET", "/api/deudas?fechaCorte=2027-06-15", admin);
    expect(d.status).toBe(200);
    expect(d.body.resumen.cuotasVencidas).toBeGreaterThan(0);
    expect(d.body.resumen.totalVencido).toBeGreaterThan(0);
    const b = await t.llamar("GET", "/api/bi/resumen?fechaCorte=2027-06-15", direccion);
    expect(b.status).toBe(200);
    expect(b.body.kpi.recaudacionTotal).toBeGreaterThan(0);
    expect(b.body.kpi.tasaMorosidad).toBeGreaterThan(0);
    expect(b.body.recaudacionMensual.length).toBeGreaterThan(0);
    expect(b.body.porGrado.length).toBeGreaterThan(0);
  });
});

describe("Consultas por rango de fechas (Dashboard y Deudas)", () => {
  it("Deudas: el inicio acota las cuotas vencidas por fecha de vencimiento", async () => {
    const todo = (await t.llamar("GET", "/api/deudas?fechaFin=2027-06-15", admin)).body;
    const rango = (await t.llamar("GET", "/api/deudas?fechaInicio=2027-04-01&fechaFin=2027-06-15", admin)).body;
    expect(rango.fechaInicio).toBe("2027-04-01");
    expect(rango.resumen.cuotasVencidas).toBeLessThan(todo.resumen.cuotasVencidas);
    expect(rango.filas.every((f: { vencimiento: string }) => f.vencimiento >= "2027-04-01" && f.vencimiento < "2027-06-15")).toBe(true);
    // fechaCorte sigue funcionando como fecha final
    expect((await t.llamar("GET", "/api/deudas?fechaCorte=2027-06-15", admin)).body.resumen.cuotasVencidas).toBe(todo.resumen.cuotasVencidas);
  });
  it("Dashboard: pagos por fecha de operación dentro del periodo", async () => {
    const todo = (await t.llamar("GET", "/api/bi/resumen?fechaFin=2027-06-15", direccion)).body;
    const marzo = (await t.llamar("GET", "/api/bi/resumen?fechaInicio=2027-03-01&fechaFin=2027-03-31", direccion)).body;
    expect(marzo.kpi.recaudacionTotal).toBeGreaterThan(0);
    expect(marzo.kpi.recaudacionTotal).toBeLessThan(todo.kpi.recaudacionTotal);
    expect(marzo.recaudacionMensual.every((m: { mes: string }) => m.mes === "2027-03")).toBe(true);
    const antes = (await t.llamar("GET", "/api/bi/resumen?fechaInicio=2026-01-01&fechaFin=2026-01-31", direccion)).body;
    expect(antes.kpi.recaudacionTotal).toBe(0);
  });
  it("rechaza inicio posterior al fin y fechas mal formadas", async () => {
    expect((await t.llamar("GET", "/api/deudas?fechaInicio=2027-07-01&fechaFin=2027-06-15", admin)).status).toBe(400);
    expect((await t.llamar("GET", "/api/bi/resumen?fechaInicio=2027-07-01&fechaFin=2027-06-15", direccion)).status).toBe(400);
    expect((await t.llamar("GET", "/api/bi/resumen?fechaInicio=ayer", direccion)).status).toBe(400);
  });
});

describe("REQ-17 a REQ-22 asistente de IA", () => {
  it("expone el modo local y las siete herramientas autorizadas", async () => {
    const r = await t.llamar("GET", "/api/ia/estado", direccion);
    expect(r.status).toBe(200);
    expect(r.body.modo).toBe("LOCAL");
    expect(r.body.herramientas).toHaveLength(7);
    expect(r.body.proveedores.find((p: any) => p.id === "LOCAL").disponible).toBe(true);
  });

  it("responde deudores, recaudación, morosidad, comparación y reporte", async () => {
    const preguntas = [
      ["¿Cuántos alumnos hay matriculados?", "consultar_estudiantes"],
      ["¿Cuántos alumnos hay registrados y matriculados por aula?", "consultar_estudiantes"],
      ["¿Quiénes son los principales deudores al 15/06/2027?", "consultar_deudores"],
      ["¿Cuánto se recaudó al 15/06/2027?", "consultar_recaudacion"],
      ["¿Cuál es la tasa de morosidad al 15/06/2027?", "consultar_morosidad"],
      ["Compara la recaudación entre 2027-03-31 y 2027-06-15", "comparar_periodos"],
      ["Genera un reporte de recaudación y morosidad al 15/06/2027", "generar_reporte"],
    ];
    for (const [pregunta, herramienta] of preguntas) {
      const r = await t.llamar("POST", "/api/ia/consultar", direccion, { pregunta, fechaCorte: "2027-06-15" });
      expect(r.status).toBe(200);
      expect(r.body.modo).toBe("LOCAL");
      expect(r.body.herramientas).toContain(herramienta);
      expect(r.body.respuesta.length).toBeGreaterThan(20);
      if (herramienta === "consultar_estudiantes") {
        expect(r.body.datos.registrados).toBeGreaterThan(0);
        expect(r.body.datos.matriculados).toBeGreaterThan(0);
        expect(r.body.datos.porAula.length).toBeGreaterThan(0);
      }
    }
  });

  it("no inventa una respuesta cuando la pregunta no corresponde a una herramienta", async () => {
    const r = await t.llamar("POST", "/api/ia/consultar", direccion, { pregunta: "¿Qué día es hoy?", fechaCorte: "2027-06-15" });
    expect(r.status).toBe(200);
    expect(r.body.herramienta).toBeNull();
    expect(r.body.herramientas).toEqual([]);
    expect(r.body.respuesta).toContain("Puedo consultar");
  });

  it("registra el historial y la auditoría de la consulta", async () => {
    const h = await t.llamar("GET", "/api/ia/historial", direccion);
    expect(h.status).toBe(200);
    expect(h.body.total).toBeGreaterThan(0);
    const a = await t.llamar("GET", "/api/auditoria?accion=IA_CONSULTA", await t.token("10000002", "DIRECCION"));
    expect(a.body.total).toBeGreaterThan(0);
  });
});

describe("REQ-17 configuración de proveedores de IA", () => {
  it("solo Dirección/Promotoría configura y la API Key nunca se devuelve", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    expect((await t.llamar("GET", "/api/ia/config", admin)).status).toBe(403);
    const save = await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    expect(save.status).toBe(200);
    const get = await t.llamar("GET", "/api/ia/config", dir);
    expect(get.body.config).toMatchObject({ proveedor: "OPENAI", tieneApiKey: true, activo: true });
    expect(JSON.stringify(get.body)).not.toContain("sk-test");
    const estado = await t.llamar("GET", "/api/ia/estado", dir);
    expect(estado.body).toMatchObject({ modo: "EXTERNO", proveedor: "OPENAI", iaExterna: true });
    const audit = await t.llamar("GET", "/api/auditoria?accion=IA_CONFIG", dir);
    expect(audit.body.total).toBeGreaterThan(0);
  });

  it("acepta DeepSeek como proveedor externo", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    const save = await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "DEEPSEEK", modelo: "deepseek-flash", endpoint: "https://api.deepseek.com",
      apiKey: "sk-deepseek-test-123456", activo: true,
    });
    expect(save.status).toBe(200);
    expect(save.body.config).toMatchObject({ proveedor: "DEEPSEEK", modelo: "deepseek-flash", tieneApiKey: true });
    const estado = await t.llamar("GET", "/api/ia/estado", dir);
    expect(estado.body).toMatchObject({ modo: "EXTERNO", proveedor: "DEEPSEEK" });
    await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
  });

  it("vuelve a modo local y la prueba local responde OK", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    const save = await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
    expect(save.status).toBe(200);
    const estado = await t.llamar("GET", "/api/ia/estado", dir);
    expect(estado.body.modo).toBe("LOCAL");
    const prueba = await t.llamar("POST", "/api/ia/probar", dir, {});
    expect(prueba.body).toMatchObject({ ok: true, modo: "LOCAL" });
  });

  it("exige API Key para un proveedor externo", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    const save = await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "GROQ", modelo: "llama", endpoint: "https://api.groq.com/openai/v1",
      apiKey: "", activo: true,
    });
    expect(save.status).toBe(400);
  });

  it("no reutiliza la clave de otro proveedor, pero sí la conserva si es el mismo", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    const cambio = await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "GROQ", modelo: "llama", endpoint: "https://api.groq.com/openai/v1",
      apiKey: "", activo: true,
    });
    expect(cambio.status).toBe(400);
    const reuso = await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "", activo: true,
    });
    expect(reuso.status).toBe(200);
    expect(reuso.body.config).toMatchObject({ proveedor: "OPENAI", tieneApiKey: true });
    await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
  });

  it("usa el proveedor externo para saludos y consultas del sistema", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hola, soy el asistente y puedo ayudarte." } }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    try {
      const r = await t.llamar("POST", "/api/ia/consultar", dir, { pregunta: "hola", fechaCorte: "2027-06-15" });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ modo: "EXTERNO", proveedor: "OPENAI" });
      expect(r.body.respuesta).toContain("Hola, soy el asistente");
      expect(spy).toHaveBeenCalledTimes(1);

      const pii = await t.llamar("POST", "/api/ia/consultar", dir, {
        pregunta: "¿Cuál es la situación del alumno con DNI 75000001?", fechaCorte: "2027-06-15",
      });
      expect(pii.status).toBe(200);
      expect(pii.body).toMatchObject({ modo: "LOCAL", proveedor: "LOCAL", herramienta: "consultar_estudiante" });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
    }
  });

  it("rechaza sin consultar al proveedor las preguntas ajenas al sistema", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    try {
      for (const pregunta of ["¿Cuál es la capital de Francia?", "Escribe un poema sobre el mar", "¿Quién ganó el mundial?"]) {
        const r = await t.llamar("POST", "/api/ia/consultar", dir, { pregunta, fechaCorte: "2027-06-15" });
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ modo: "FUERA_DE_ALCANCE", herramienta: null, datos: null, iaExterna: false });
        expect(r.body.herramientas).toEqual([]);
        expect(r.body.respuesta).toContain("SGP-MPS");
      }
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
    }
  });

  it("con IA externa devuelve los datos de la herramienta como objeto, igual que el modo local", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });
    const spy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
        { id: "c1", type: "function", function: { name: "consultar_estudiantes", arguments: "{}" } }] } }] }))
      .mockResolvedValueOnce(json({ choices: [{ message: { role: "assistant", content: "Hay alumnos registrados." } }] }));
    try {
      const r = await t.llamar("POST", "/api/ia/consultar", dir, { pregunta: "¿Cuántos alumnos hay matriculados?", fechaCorte: "2027-06-15" });
      expect(r.status).toBe(200);
      expect(r.body.modo).toBe("EXTERNO");
      expect(Array.isArray(r.body.datos)).toBe(false);
      expect(typeof r.body.datos.registrados).toBe("number");
      expect(r.body.herramientas).toContain("consultar_estudiantes");
    } finally {
      spy.mockRestore();
      await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
    }
  });

  it("cae a modo local si el proveedor externo no responde", async () => {
    const dir = await t.token("10000002", "DIRECCION");
    await t.llamar("PUT", "/api/ia/config", dir, {
      proveedor: "OPENAI", modelo: "gpt-4o-mini", endpoint: "http://127.0.0.1:9/v1",
      apiKey: "sk-test-1234567890", activo: true,
    });
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    try {
      const r = await t.llamar("POST", "/api/ia/consultar", dir, {
        pregunta: "¿Cuál es la tasa de morosidad al 15/06/2027?", fechaCorte: "2027-06-15",
      });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ modo: "LOCAL_FALLBACK", proveedor: "LOCAL", iaExterna: false });
      expect(r.body.aviso).toContain("modo local");
      expect(r.body.herramienta).toBe("consultar_morosidad");
      expect(r.body.respuesta).toContain("morosidad");
      const fb = await t.llamar("POST", "/api/ia/feedback", dir, { consultaId: r.body.id, valor: 1 });
      expect(fb.status).toBe(200);
      expect(fb.body).toMatchObject({ ok: true, valor: 1 });
      const fb2 = await t.llamar("POST", "/api/ia/feedback", dir, {
        consultaId: r.body.id, valor: -1, comentario: "Falta el detalle por aula",
      });
      expect(fb2.status).toBe(200);
      expect(fb2.body).toMatchObject({ ok: true, valor: -1 });
    } finally {
      spy.mockRestore();
      await t.llamar("PUT", "/api/ia/config", dir, { proveedor: "LOCAL", activo: true });
    }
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
    const r = await t.llamar("POST", "/api/migracion/estudiantes", await t.token("10000002", "DIRECCION"), { fuente: "Excel 2026", filas });
    expect(r.body).toMatchObject({ simulacion: true, leidas: 5, cargadas: 2, rechazadas: 3 });
    expect(r.body.brechas.sinApoderado).toBe(1);
    expect((await t.llamar("GET", "/api/estudiantes?q=80000001", admin)).body.total).toBe(0);
  });
  it("carga como HISTORICO sin mezclarlo con la operación 2027", async () => {
    const prom = await t.token("10000002", "DIRECCION");
    const r = await t.llamar("POST", "/api/migracion/estudiantes", prom, { fuente: "Excel 2026", simular: false, filas });
    expect(r.body.simulacion).toBe(false);
    const e = (await t.llamar("GET", "/api/estudiantes?q=80000001", admin)).body.filas[0];
    expect(e).toMatchObject({ origen: "HISTORICO", condicion: "ANTIGUO", apellidosNombres: "ROJAS LUNA ANA" });
    const det = await t.llamar("GET", `/api/estudiantes/${e.id}`, admin);
    expect(det.body.historial).toHaveLength(1);
    expect(det.body.apoderados[0].dni).toBe("41000001");
  });
});

describe("Permisos por rol (menús y datos)", () => {
  const rutas = {
    dashboard: "/api/bi/resumen", deudas: "/api/deudas", pagos: "/api/pagos", matriculas: "/api/matriculas",
    ia: "/api/ia/estado", vacantes: "/api/catalogo/vacantes", estudiantes: "/api/estudiantes",
    usuarios: "/api/usuarios", estructura: "/api/estructura/niveles", migracion: "/api/migracion/estudiantes", auditoria: "/api/auditoria",
  } as const;
  const permitido = async (rol: string, dni: string, ruta: keyof typeof rutas) => {
    const login = await t.login(dni, rol, dni === "10000005" ? "Nueva2027x" : undefined);
    expect(login.status, `login ${rol}`).toBe(200);
    const r = await t.llamar("GET", rutas[ruta], login.body.token);
    expect(r.status, `${rol} ${ruta}`).not.toBe(401);
    return r.status !== 403;
  };

  it("Docente solo accede a Estudiantes", async () => {
    for (const r of Object.keys(rutas) as (keyof typeof rutas)[]) {
      expect(await permitido("DOCENTE", "10000004", r), `DOCENTE ${r}`).toBe(r === "estudiantes");
    }
  });
  it("Administración opera matrícula, pagos y deudas, sin Dashboard ni Asistente", async () => {
    const ok = ["estudiantes", "matriculas", "pagos", "deudas", "vacantes"];
    for (const r of Object.keys(rutas) as (keyof typeof rutas)[]) {
      if (["usuarios", "estructura", "migracion", "auditoria", "dashboard", "ia"].includes(r)) expect(await permitido("ADMINISTRACION", "10000003", r), `ADM ${r}`).toBe(false);
      else expect(await permitido("ADMINISTRACION", "10000003", r), `ADM ${r}`).toBe(ok.includes(r));
    }
  });
  it("Soporte no accede a datos de alumnos, pagos ni deudas", async () => {
    for (const r of ["estudiantes", "matriculas", "pagos", "deudas", "dashboard", "ia", "vacantes"] as const) expect(await permitido("SOPORTE", "10000005", r), `SOPORTE ${r}`).toBe(false);
    for (const r of ["auditoria", "migracion"] as const) expect(await permitido("SOPORTE", "10000005", r), `SOPORTE ${r}`).toBe(true);
  });
  it("Promotoría consulta pero no registra ni anula", async () => {
    const prom = await t.token("10000001", "PROMOTORIA");
    for (const r of ["dashboard", "estudiantes", "pagos", "deudas", "ia"] as const) expect((await t.llamar("GET", rutas[r], prom)).status, r).toBe(200);
    expect((await t.llamar("POST", "/api/estudiantes", prom, estudianteBase("71000777"))).status).toBe(403);
    expect((await t.llamar("POST", "/api/pagos", prom, {})).status).toBe(403);
  });
  it("Docente ve solo los estudiantes y el catálogo de su aula, sin deudas", async () => {
    const aulas = (await t.llamar("GET", "/api/catalogo", admin)).body.aulas as { id: number; codigo: string }[];
    const propia = aulas.find((a) => a.codigo === "104")!;
    const ajena = aulas.find((a) => a.codigo !== "104")!;
    const mio = await matricular("71000801", propia.id);
    const otro = await matricular("71000802", ajena.id);
    const doc = await t.token("10000004", "DOCENTE");
    const lista = await t.llamar("GET", "/api/estudiantes?limite=1000", doc);
    expect(lista.status).toBe(200);
    const ids = lista.body.filas.map((f: { id: number }) => f.id);
    expect(ids).toContain(mio.estudianteId);
    expect(ids).not.toContain(otro.estudianteId);
    expect(lista.body.filas.every((f: { aula: string }) => f.aula === "104")).toBe(true);
    expect(lista.body.filas.some((f: Record<string, unknown>) => "deuda2026" in f)).toBe(false);
    expect((await t.llamar("GET", `/api/estudiantes/${mio.estudianteId}`, doc)).status).toBe(200);
    expect((await t.llamar("GET", `/api/estudiantes/${otro.estudianteId}`, doc)).status).toBe(403);
    const cat = (await t.llamar("GET", "/api/catalogo", doc)).body;
    expect(cat.aulas.map((a: { codigo: string }) => a.codigo)).toEqual(["104"]);
    expect(cat.grados).toHaveLength(1);
  });
});

describe("Edición de datos de usuario", () => {
  it("cambia DNI, nombre y correo; mantiene al docente vinculado y respeta duplicados", async () => {
    const prom = await t.token("10000001", "PROMOTORIA");
    const nuevo = await t.llamar("POST", "/api/usuarios", prom, { dni: "55000001", nombres: "Profesor Prueba Uno", rol: "DOCENTE" });
    expect(nuevo.status).toBe(201);
    const id = nuevo.body.usuario.id;
    const ed = await t.llamar("PATCH", `/api/usuarios/${id}`, prom, { dni: "55000002", nombres: "Profesora Prueba Dos", email: "p2@colegio.pe" });
    expect(ed.status).toBe(200);
    expect(ed.body.usuario).toMatchObject({ dni: "55000002", nombres: "PROFESORA PRUEBA DOS", email: "p2@colegio.pe" });
    const [doc] = await t.conexion.db.select().from(t.schema.docentes);
    expect((await t.llamar("GET", "/api/usuarios", prom)).body.filas.find((u: any) => u.id === id).dni).toBe("55000002");
    expect(doc).toBeTruthy();
    expect((await t.llamar("PATCH", `/api/usuarios/${id}`, prom, { dni: "10000003" })).status).toBe(409);
    expect((await t.llamar("PATCH", `/api/usuarios/${id}`, prom, { dni: "123" })).status).toBe(400);
    expect((await t.login("55000002", "DOCENTE", nuevo.body.claveTemporal)).status).toBe(200);
    expect((await t.login("55000001", "DOCENTE", nuevo.body.claveTemporal)).status).toBe(401);
  });
  it("Dirección no puede editar a Promotoría", async () => {
    const proms = (await t.llamar("GET", "/api/usuarios", direccion)).body.filas.find((u: any) => u.rol === "PROMOTORIA");
    expect((await t.llamar("PATCH", `/api/usuarios/${proms.id}`, direccion, { nombres: "Cambio No Permitido" })).status).toBe(403);
  });
});
