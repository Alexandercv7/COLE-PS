import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, ErrorApi, type Usuario } from "../api";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";

const HOY = () => new Date().toISOString().slice(0, 10);
function estadoPago(c: any): { clase: string; texto: string } {
  if (c.estado === "PAGADA") return { clase: "pagado", texto: "Pagado" };
  if (c.estado === "VENCIDA" || c.vencimiento < HOY()) return { clase: "vencido", texto: "Vencido" };
  return { clase: "porpagar", texto: "Por pagar" };
}

const vacio = {
  dni: "", apellidosNombres: "", fechaNacimiento: "", condicion: "NUEVO", solicitaVacanteReservada: false, deuda2026: 0,
  apoderado: { dni: "", nombres: "", celular: "", email: "", parentesco: "Madre" },
};

export default function EstudianteForm({ usuario }: { usuario: Usuario }) {
  const { id } = useParams();
  const nav = useNavigate();
  const puedeEditar = ["DIRECCION", "ADMINISTRACION"].includes(usuario.rol);
  const esDocente = usuario.rol === "DOCENTE"; // consulta su nómina: sin pagos ni deudas
  const [vigente, setVigente] = useState<any>(null);
  const [cat, setCat] = useState<any>(null);
  const [f, setF] = useState<any>(vacio);
  const [codigo, setCodigo] = useState("Se genera al guardar");
  const [nivelId, setNivelId] = useState(0);
  const [gradoId, setGradoId] = useState(0);
  const [aulaId, setAulaId] = useState(0);
  const [mat, setMat] = useState<any>(null);
  const [estadoCuenta, setEstadoCuenta] = useState<any>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tipo: "ok" | "error" | "info"; texto: string; lista?: string[] } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const estudianteId = id ? Number(id) : null;
  const [editando, setEditando] = useState(!id);

  const cargarCatalogo = useCallback(() => api("GET", "/api/catalogo").then(setCat), []);
  const cargarMatricula = useCallback(async (matriculaId: number) => {
    const m = await api("GET", `/api/matriculas/${matriculaId}`);
    setMat(m);
    setEstadoCuenta(m.matricula.estado === "CONFIRMADA" ? await api("GET", `/api/matriculas/${matriculaId}/estado-cuenta`) : null);
  }, []);

  const cargarEstudiante = useCallback(async (eid: number) => {
    const e = await api("GET", `/api/estudiantes/${eid}`);
    const ap = e.apoderados[0];
    setCodigo(e.codigo);
    setF({
      dni: e.dni, apellidosNombres: e.apellidosNombres, fechaNacimiento: e.fechaNacimiento, condicion: e.condicion,
      solicitaVacanteReservada: e.solicitaVacanteReservada, deuda2026: Number(e.deuda2026) || 0,
      apoderado: ap ? { dni: ap.dni, nombres: ap.nombres, celular: ap.celular ?? "", email: ap.email ?? "", parentesco: ap.parentesco } : vacio.apoderado,
    });
    const vig = e.matriculas.find((m: any) => m.anio === 2027 && m.estado !== "ANULADA");
    setVigente(vig ?? null);
    if (vig && !esDocente) await cargarMatricula(vig.id); else { setMat(null); setEstadoCuenta(null); }
  }, [cargarMatricula, esDocente]);

  useEffect(() => { cargarCatalogo(); }, [cargarCatalogo]);
  useEffect(() => { if (estudianteId) cargarEstudiante(estudianteId).catch((e) => setMsg({ tipo: "error", texto: e.message })); }, [estudianteId, cargarEstudiante]);

  // Al abrir una matrícula existente, reflejar su aula en los selectores.
  useEffect(() => {
    if (!cat || (!mat && !(esDocente && vigente))) return;
    const aula = mat ? cat.aulas.find((a: any) => a.id === mat.matricula.aulaId) : cat.aulas.find((a: any) => a.codigo === vigente.aula);
    if (aula) { setAulaId(aula.id); setGradoId(aula.gradoId); setNivelId(cat.grados.find((g: any) => g.id === aula.gradoId)?.nivelId ?? 0); }
  }, [cat, mat, esDocente, vigente]);

  const grados = useMemo(() => cat?.grados.filter((g: any) => g.nivelId === nivelId) ?? [], [cat, nivelId]);
  const aulas = useMemo(() => cat?.aulas.filter((a: any) => a.gradoId === gradoId) ?? [], [cat, gradoId]);
  const aulaSel = cat?.aulas.find((a: any) => a.id === aulaId);
  const bloqueado = !puedeEditar || !editando;
  const bloqueoChecklist = !puedeEditar || mat?.matricula.estado === "CONFIRMADA";
  const set = (k: string, v: unknown) => setF((p: any) => ({ ...p, [k]: v }));
  const setAp = (k: string, v: string) => setF((p: any) => ({ ...p, apoderado: { ...p.apoderado, [k]: v } }));

  function validar() {
    const e: Record<string, string> = {};
    if (!f.dni) e.dni = "Campo obligatorio"; else if (!/^\d{8}$/.test(f.dni)) e.dni = "El DNI debe tener 8 dígitos.";
    if (!f.apellidosNombres.trim()) e.apellidosNombres = "Campo obligatorio"; else if (f.apellidosNombres.trim().length < 5) e.apellidosNombres = "Ingrese apellidos y nombres completos.";
    if (!f.fechaNacimiento) e.fechaNacimiento = "Campo obligatorio";
    if (!f.apoderado.dni) e.apDni = "Campo obligatorio"; else if (!/^\d{8}$/.test(f.apoderado.dni)) e.apDni = "El DNI debe tener 8 dígitos.";
    if (!f.apoderado.nombres.trim()) e.apNombres = "Campo obligatorio"; else if (f.apoderado.nombres.trim().length < 3) e.apNombres = "Ingrese nombres y apellidos.";
    if (f.apoderado.celular && !/^9\d{8}$/.test(f.apoderado.celular)) e.apCelular = "9 dígitos, empieza con 9.";
    if (!aulaId && !mat) e.aula = "Campo obligatorio";
    setErrores(e); return Object.keys(e).length === 0;
  }

  async function guardar() {
    setMsg(null); if (!validar()) { setMsg({ tipo: "error", texto: "Revise los campos marcados." }); return; }
    setOcupado(true);
    try {
      const cuerpo = { ...f, deuda2026: Number(f.deuda2026) || 0 };
      let eid = estudianteId;
      if (eid) await api("PUT", `/api/estudiantes/${eid}`, cuerpo);
      else { const r = await api("POST", "/api/estudiantes", cuerpo); eid = r.id; setCodigo(r.codigo); }
      if (!mat && aulaId) await api("POST", "/api/matriculas", { estudianteId: eid, aulaId });
      await cargarCatalogo();
      setEditando(false); setErrores({});
      setMsg({ tipo: "ok", texto: estudianteId ? "Cambios guardados." : "Estudiante registrado. Marque los documentos presentados y confirme la matrícula." });
      if (!estudianteId) nav(`/estudiantes/${eid}`, { replace: true }); else await cargarEstudiante(eid!);
    } catch (e) {
      if (e instanceof ErrorApi && e.datos?.campo === "dni") setErrores({ dni: e.message });
      setMsg({ tipo: "error", texto: (e as Error).message });
    } finally { setOcupado(false); }
  }

  async function cancelar() {
    setErrores({}); setMsg(null); setEditando(false);
    if (estudianteId) await cargarEstudiante(estudianteId);
  }

  async function marcarDocumento(documento: string, presente: boolean) {
    if (!mat) return;
    try {
      await api("PUT", `/api/matriculas/${mat.matricula.id}/documentos`, { documentos: { [documento]: presente } });
      await cargarMatricula(mat.matricula.id);
    } catch (e) { setMsg({ tipo: "error", texto: (e as Error).message }); }
  }
  async function procede(v: boolean) {
    if (!mat) return;
    await api("PUT", `/api/matriculas/${mat.matricula.id}/documentos`, { documentos: {}, procedeOtraIe: v });
    await cargarMatricula(mat.matricula.id);
  }

  async function confirmar() {
    if (!mat) return; setMsg(null); setOcupado(true);
    try {
      const r = await api("POST", `/api/matriculas/${mat.matricula.id}/confirmar`);
      setMsg({ tipo: "ok", texto: `Matrícula ${r.tipo === "EXTEMPORANEA" ? "extemporánea " : ""}confirmada${r.vacanteReservada ? " en vacante reservada (Ley N.° 32289)" : ""}. Se generó el estado de cuenta.` });
      await Promise.all([cargarMatricula(mat.matricula.id), cargarCatalogo()]);
    } catch (e) {
      if (e instanceof ErrorApi && e.datos?.bloqueos) setMsg({ tipo: "error", texto: "No se puede confirmar la matrícula:", lista: e.datos.bloqueos.map((b: any) => b.mensaje) });
      else setMsg({ tipo: "error", texto: (e as Error).message });
      await cargarMatricula(mat.matricula.id);
    } finally { setOcupado(false); }
  }

  async function anular() {
    const motivo = window.prompt("Motivo de la anulación (mínimo 5 caracteres):");
    if (!motivo || !mat) return;
    try { await api("POST", `/api/matriculas/${mat.matricula.id}/anular`, { motivo }); setMsg({ tipo: "info", texto: "Matrícula anulada." }); setMat(null); setEstadoCuenta(null); await cargarCatalogo(); }
    catch (e) { setMsg({ tipo: "error", texto: (e as Error).message }); }
  }

  const deudaTotal = (estadoCuenta?.cuotas ?? []).filter((c: any) => c.estado !== "PAGADA").reduce((t: number, c: any) => t + Number(c.montoBase), 0);
  const obligatorios = mat?.checklist.filter((c: any) => c.obligatorio) ?? [];
  const faltan = obligatorios.filter((c: any) => !c.presente).length;
  const confirmada = mat?.matricula.estado === "CONFIRMADA";
  const pct = aulaSel?.porcentaje ?? 0;
  const nivelNombre = cat?.niveles.find((n: any) => n.id === nivelId)?.nombre ?? "";
  const gradoNombre = cat?.grados.find((g: any) => g.id === gradoId)?.nombre ?? "";
  const aulaTexto = aulaSel ? `${aulaSel.codigo} · Sección ${aulaSel.seccion}` : "";
  const nombreCuota = (c: any) => (c.concepto === "CUOTA" ? `Cuota ${String(c.numero).padStart(2, "0")}` : c.concepto === "MATRICULA" ? "Matrícula" : "Pack de Módulos");
  const saldoCuota = (c: any) => Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado));
  const hojasFicha = (): Hoja[] => [
    { nombre: "Ficha", columnas: [{ titulo: "Código" }, { titulo: "DNI", ancho: 12 }, { titulo: "Apellidos y nombres", ancho: 36 }, { titulo: "Fecha de nacimiento", tipo: "fecha", ancho: 18 }, { titulo: "Condición" }, { titulo: "Nivel" }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula", ancho: 18 },
      { titulo: "Vacante reservada" }, { titulo: "Deuda 2026", tipo: "moneda" }, { titulo: "Estado de matrícula", ancho: 20 }, { titulo: "DNI apoderado", ancho: 15 }, { titulo: "Apoderado", ancho: 32 }, { titulo: "Parentesco" }, { titulo: "Celular" }, { titulo: "Correo", ancho: 30 }],
      filas: [[codigo, f.dni, f.apellidosNombres, f.fechaNacimiento, { NUEVO: "Nuevo", ANTIGUO: "Antiguo", REINGRESANTE: "Reingresante" }[f.condicion as string], nivelNombre, gradoNombre, aulaTexto, f.solicitaVacanteReservada ? "Sí" : "No", Number(f.deuda2026) || 0,
        mat ? { BORRADOR: "Borrador", CONFIRMADA: "Confirmada" }[mat.matricula.estado as string] ?? mat.matricula.estado : "Sin matrícula", f.apoderado.dni, f.apoderado.nombres, f.apoderado.parentesco, f.apoderado.celular, f.apoderado.email]] },
    { nombre: "Estado de pagos", columnas: [{ titulo: "Concepto", ancho: 18 }, { titulo: "Vencimiento", tipo: "fecha", ancho: 14 }, { titulo: "Monto base", tipo: "moneda" }, { titulo: "Descuento", tipo: "moneda" }, { titulo: "Pagado", tipo: "moneda" }, { titulo: "Saldo", tipo: "moneda" }, { titulo: "Estado", ancho: 14 }],
      filas: (estadoCuenta?.cuotas ?? []).map((c: any) => [nombreCuota(c), c.vencimiento, Number(c.montoBase), Number(c.descuento), Number(c.montoPagado), saldoCuota(c), estadoPago(c).texto]) },
    { nombre: "Checklist", columnas: [{ titulo: "Documento", ancho: 42 }, { titulo: "Obligatorio" }, { titulo: "Presentado" }],
      filas: (mat?.checklist ?? []).map((c: any) => [c.nombre, c.obligatorio ? "Sí" : "No", c.presente ? "Sí" : "No"]) },
  ];

  return (<>
    <div className="cabecera">
      <div><h1>Estudiantes y Matrícula</h1><div className="miga">Inicio › Estudiantes › {estudianteId ? f.apellidosNombres || "Estudiante" : "Nuevo estudiante"} · {editando ? "Edición" : "Lectura"}</div></div>
      <div className="acciones">
        <button className="btn" onClick={() => nav("/estudiantes")}>Volver al listado</button>
        {puedeEditar && !editando && <button className="btn primario" onClick={() => { setMsg(null); setEditando(true); }}>Editar</button>}
        {editando && <button className="btn primario" onClick={guardar} disabled={ocupado}>{estudianteId ? "Guardar cambios" : "Guardar estudiante"}</button>}
        {editando && estudianteId && <button className="btn" onClick={cancelar} disabled={ocupado}>Cancelar</button>}
        {!editando && estudianteId && <AccionesReporte archivo={`ficha-${f.dni}`} hojas={hojasFicha} />}
        {puedeEditar && !editando && mat?.matricula.estado === "BORRADOR" && <button className="btn ok" onClick={confirmar} disabled={ocupado}>Confirmar matrícula</button>}
        {puedeEditar && !editando && mat && usuario.rol === "DIRECCION" && <button className="btn" onClick={anular}>Anular matrícula</button>}
      </div>
    </div>
    <div className="contenido">
      <CabeceraImpresion titulo="Ficha del estudiante · Matrícula 2027" detalle={[f.apellidosNombres, `Código ${codigo}`, `DNI ${f.dni}`]} />
      {msg && <div className={`aviso ${msg.tipo}`} role="status" style={{ marginTop: 0, marginBottom: 14 }}>{msg.texto}{msg.lista && <ul>{msg.lista.map((l) => <li key={l}>{l}</li>)}</ul>}</div>}
      <div className={`rejilla ficha-form ${editando ? "" : "ficha-lectura"}`}>
        <div>
          <section className="tarjeta"><h2>A. Datos del estudiante <span className="chip">{{ NUEVO: "Nuevo", ANTIGUO: "Antiguo", REINGRESANTE: "Reingresante" }[f.condicion as string]}</span></h2>
            <div className="cuerpo"><div className="campos">
              <div className="campo"><label>Código</label><input value={codigo} disabled /></div>
              <div className="campo"><label htmlFor="dni">DNI</label><input id="dni" inputMode="numeric" maxLength={8} value={f.dni} disabled={bloqueado} onChange={(e) => set("dni", e.target.value.replace(/\D/g, ""))} />{errores.dni && <span className="error-campo">{errores.dni}</span>}</div>
              <div className="campo"><label htmlFor="cond">Condición</label><select id="cond" value={f.condicion} disabled={bloqueado} onChange={(e) => set("condicion", e.target.value)}><option value="NUEVO">Nuevo</option><option value="ANTIGUO">Antiguo</option><option value="REINGRESANTE">Reingresante</option></select></div>
              <div className="campo c4"><label htmlFor="nom">Apellidos y nombres</label><input id="nom" value={f.apellidosNombres} disabled={bloqueado} onChange={(e) => set("apellidosNombres", e.target.value)} />{errores.apellidosNombres && <span className="error-campo">{errores.apellidosNombres}</span>}</div>
              <div className="campo"><label htmlFor="fn">Fecha de nacimiento</label><input id="fn" type="date" value={f.fechaNacimiento} disabled={bloqueado} onChange={(e) => set("fechaNacimiento", e.target.value)} />{errores.fechaNacimiento && <span className="error-campo">{errores.fechaNacimiento}</span>}</div>
              <div className="campo"><label htmlFor="niv">Nivel</label><select id="niv" value={nivelId} disabled={bloqueado || !!mat} onChange={(e) => { setNivelId(Number(e.target.value)); setGradoId(0); setAulaId(0); }}><option value={0}>Seleccione</option>{cat?.niveles.map((n: any) => <option key={n.id} value={n.id}>{n.nombre}</option>)}</select></div>
              <div className="campo"><label htmlFor="gr">Grado</label><select id="gr" value={gradoId} disabled={bloqueado || !!mat || !nivelId} onChange={(e) => { setGradoId(Number(e.target.value)); setAulaId(0); }}><option value={0}>Seleccione</option>{grados.map((g: any) => <option key={g.id} value={g.id}>{g.nombre}</option>)}</select></div>
              <div className="campo"><label htmlFor="au">Aula</label><select id="au" value={aulaId} disabled={bloqueado || !!mat || !gradoId} onChange={(e) => setAulaId(Number(e.target.value))}><option value={0}>Seleccione</option>{aulas.map((a: any) => <option key={a.id} value={a.id}>{a.codigo} · Sección {a.seccion} · {a.vacantesDisponibles} vac.</option>)}</select>{errores.aula && <span className="error-campo">{errores.aula}</span>}</div>
              {f.condicion === "ANTIGUO" && !esDocente && <div className="campo c3"><label htmlFor="deu">Deuda 2026 (S/)</label><input id="deu" type="number" min={0} step="0.01" value={f.deuda2026} disabled={bloqueado} onChange={(e) => set("deuda2026", e.target.value)} /></div>}
              <div className="campo c6"><label className="check" style={{ padding: 0 }}><input type="checkbox" checked={f.solicitaVacanteReservada} disabled={bloqueado} onChange={(e) => set("solicitaVacanteReservada", e.target.checked)} /> La familia solicita vacante reservada (NEE)</label></div>
            </div></div></section>

          <section className="tarjeta"><h2>B. Datos del apoderado <span className="chip">Principal</span></h2>
            <div className="cuerpo"><div className="campos">
              <div className="campo"><label htmlFor="adni">DNI</label><input id="adni" inputMode="numeric" maxLength={8} value={f.apoderado.dni} disabled={bloqueado} onChange={(e) => setAp("dni", e.target.value.replace(/\D/g, ""))} />{errores.apDni && <span className="error-campo">{errores.apDni}</span>}</div>
              <div className="campo c3"><label htmlFor="anom">Nombres y apellidos</label><input id="anom" value={f.apoderado.nombres} disabled={bloqueado} onChange={(e) => setAp("nombres", e.target.value)} />{errores.apNombres && <span className="error-campo">{errores.apNombres}</span>}</div>
              <div className="campo"><label htmlFor="par">Parentesco</label><select id="par" value={f.apoderado.parentesco} disabled={bloqueado} onChange={(e) => setAp("parentesco", e.target.value)}>{["Madre", "Padre", "Abuelo/a", "Tío/a", "Tutor legal", "Otro"].map((p) => <option key={p}>{p}</option>)}</select></div>
              <div className="campo c3"><label htmlFor="cel">Celular</label><input id="cel" inputMode="numeric" maxLength={9} value={f.apoderado.celular} disabled={bloqueado} onChange={(e) => setAp("celular", e.target.value.replace(/\D/g, ""))} />{errores.apCelular && <span className="error-campo">{errores.apCelular}</span>}</div>
              <div className="campo c3"><label htmlFor="mail">Correo electrónico</label><input id="mail" type="email" value={f.apoderado.email} disabled={bloqueado} onChange={(e) => setAp("email", e.target.value)} /></div>
            </div></div></section>

        </div>

        <div>
          {!esDocente && (<section className="tarjeta"><h2>Estado de pagos 2027 {estadoCuenta ? <span className="chip verde">Generado</span> : <span className="chip">Sin generar</span>}</h2>
            {!estadoCuenta ? <div className="cuerpo"><div className="pie" style={{ marginTop: 0 }}>El estado de cuenta se genera al confirmar la matrícula.</div></div> : (<>
              <table className="pagos-tabla"><thead><tr><th>Concepto</th><th>Vence</th><th style={{ textAlign: "right" }}>Monto S/</th><th>Estado</th></tr></thead><tbody>
                {estadoCuenta.cuotas.map((c: any) => { const e = estadoPago(c); return <tr key={c.id}><td>{c.concepto === "CUOTA" ? `Cuota ${String(c.numero).padStart(2, "0")}` : c.concepto === "MATRICULA" ? "Matrícula" : "Pack de Módulos"}</td><td>{c.vencimiento.split("-").reverse().join("/")}</td><td style={{ textAlign: "right" }}>{Number(c.montoBase).toFixed(2)}</td><td><span className={`estado ${e.clase}`}>{e.texto}</span></td></tr>; })}
              </tbody></table>
              <div className={`total-deuda ${deudaTotal > 0 ? "alerta" : ""}`}><span>Deuda total</span><span>S/ {deudaTotal.toFixed(2)}</span></div>
            </>)}
          </section>)}

          {!esDocente && (<section className="tarjeta"><h2>C. Checklist documental {mat && <span className="chip naranja" style={faltan === 0 ? { background: "#e2f0d9", color: "#38761d" } : undefined}>{obligatorios.length - faltan} de {obligatorios.length}</span>}</h2>
            <div className="cuerpo">
              {!mat && <div className="aviso info" style={{ marginTop: 0 }}>Guarde el estudiante con su aula para habilitar el checklist.</div>}
              {mat && (<>
                <label className="check"><input type="checkbox" checked={mat.matricula.procedeOtraIe} disabled={bloqueoChecklist} onChange={(e) => procede(e.target.checked)} /> Procede de otra I.E.</label>
                {mat.checklist.map((c: any) => (
                  <label key={c.documento} className={`check ${c.obligatorio ? "" : "off"}`}>
                    <input type="checkbox" checked={c.presente} disabled={bloqueoChecklist} onChange={(e) => marcarDocumento(c.documento, e.target.checked)} />
                    {c.nombre}{c.obligatorio ? "" : " (no requerido)"}
                  </label>))}
                {!confirmada && (faltan > 0
                  ? <div className="aviso error">Faltan {faltan} documento(s) obligatorio(s). La matrícula no se puede confirmar hasta completarlos.</div>
                  : <div className="aviso ok">Documentación completa.</div>)}
                {mat.bloqueos.filter((b: any) => b.codigo !== "DOCUMENTOS_FALTANTES").length > 0 && !confirmada &&
                  <div className="aviso error">Otros impedimentos:<ul>{mat.bloqueos.filter((b: any) => b.codigo !== "DOCUMENTOS_FALTANTES").map((b: any) => <li key={b.codigo}>{b.mensaje}</li>)}</ul></div>}
                {confirmada && <div className="aviso ok">Matrícula {mat.matricula.tipo === "EXTEMPORANEA" ? "extemporánea " : ""}confirmada el {mat.matricula.fechaConfirmacion.split("-").reverse().join("/")}.</div>}
              </>)}
            </div></section>)}

          {!esDocente && (<section className="tarjeta"><h2>D. Vacantes y aforo</h2>
            <div className="cuerpo">
              {!aulaSel ? <div className="pie" style={{ marginTop: 0 }}>Seleccione un aula para ver su ocupación.</div> : (<>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Ocupación del aula {aulaSel.codigo}</span><strong style={{ fontSize: 20 }}>{aulaSel.total} / {aulaSel.aforo}</strong></div>
                <div className={`barra ${pct >= 100 ? "lleno" : pct >= 90 ? "casi" : ""}`} style={{ margin: "8px 0" }}><div style={{ width: `${Math.min(pct, 100)}%` }} /></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Vacantes disponibles: <b>{aulaSel.vacantesDisponibles}</b></span><b style={{ color: "var(--claro)" }}>{pct} %</b></div>
                <div className="pie">Regulares libres: {aulaSel.vacantesRegulares} · Reservadas libres: {aulaSel.vacantesReservadas}<br />Reserva mínima Ley N.° 32289: {aulaSel.reserva} vacantes por aula.</div>
              </>)}
            </div></section>)}
        </div>
      </div>
      <div className="ficha-impresa">
        <section><h2>A. Datos del estudiante <span>{{ NUEVO: "Nuevo", ANTIGUO: "Antiguo", REINGRESANTE: "Reingresante" }[f.condicion as string]}</span></h2>
          <div className="datos">
            <div><label>Código</label><b>{codigo}</b></div><div><label>DNI</label><b>{f.dni}</b></div><div><label>Fecha de nacimiento</label><b>{f.fechaNacimiento ? f.fechaNacimiento.split("-").reverse().join("/") : "—"}</b></div>
            <div className="tres"><label>Apellidos y nombres</label><b>{f.apellidosNombres}</b></div>
            <div><label>Nivel</label><b>{nivelNombre || "—"}</b></div><div><label>Grado</label><b>{gradoNombre || "—"}</b></div><div><label>Aula</label><b>{aulaTexto || "—"}</b></div>
            <div><label>Vacante reservada (NEE)</label><b>{f.solicitaVacanteReservada ? "Solicitada" : "No"}</b></div>
            {f.condicion === "ANTIGUO" && !esDocente && <div><label>Deuda 2026</label><b>S/ {Number(f.deuda2026 || 0).toFixed(2)}</b></div>}
            <div><label>Matrícula 2027</label><b>{mat ? (confirmada ? "Confirmada" : "Borrador") : "Sin matrícula"}</b></div>
          </div></section>
        <section><h2>B. Datos del apoderado <span>Principal</span></h2>
          <div className="datos">
            <div><label>DNI</label><b>{f.apoderado.dni || "—"}</b></div><div className="dos"><label>Nombres y apellidos</label><b>{f.apoderado.nombres || "—"}</b></div>
            <div><label>Parentesco</label><b>{f.apoderado.parentesco}</b></div><div><label>Celular</label><b>{f.apoderado.celular || "—"}</b></div><div><label>Correo electrónico</label><b>{f.apoderado.email || "—"}</b></div>
          </div></section>
        {!esDocente && (<section><h2>Estado de pagos 2027 <span>{estadoCuenta ? "Generado" : "Sin generar"}</span></h2>
          {estadoCuenta ? <>
            <table><thead><tr><th>Concepto</th><th>Vence</th><th className="num">Base S/</th><th className="num">Desc. S/</th><th className="num">Pagado S/</th><th className="num">Saldo S/</th><th>Estado</th></tr></thead>
              <tbody>{estadoCuenta.cuotas.map((c: any) => <tr key={c.id}><td>{nombreCuota(c)}</td><td>{c.vencimiento.split("-").reverse().join("/")}</td><td className="num">{Number(c.montoBase).toFixed(2)}</td><td className="num">{Number(c.descuento).toFixed(2)}</td><td className="num">{Number(c.montoPagado).toFixed(2)}</td><td className="num">{saldoCuota(c).toFixed(2)}</td><td className="estado-chip">{estadoPago(c).texto}</td></tr>)}</tbody></table>
            <div className="totales"><span>Total emitido <b>S/ {estadoCuenta.cuotas.reduce((t: number, c: any) => t + Number(c.montoBase), 0).toFixed(2)}</b></span><span>Pagado <b>S/ {estadoCuenta.cuotas.reduce((t: number, c: any) => t + Number(c.montoPagado), 0).toFixed(2)}</b></span><span>Deuda total <b>S/ {deudaTotal.toFixed(2)}</b></span></div>
          </> : <div className="datos"><div className="tres"><b>El estado de cuenta se genera al confirmar la matrícula.</b></div></div>}
        </section>)}
        {!esDocente && (<section><h2>C. Checklist documental {mat && <span>{obligatorios.length - faltan} de {obligatorios.length} obligatorios</span>}</h2>
          {mat ? <div className="docs">{mat.checklist.map((c: any) => <span key={c.documento} className={c.obligatorio ? "" : "no"}>{c.presente ? "☑" : "☐"} {c.nombre}{c.obligatorio ? "" : " (no requerido)"}</span>)}</div>
            : <div className="datos"><div className="tres"><b>Sin matrícula registrada.</b></div></div>}
        </section>)}
        {!esDocente && (<section><h2>D. Vacantes y aforo del aula</h2>
          {aulaSel ? <div className="datos">
            <div><label>Aula</label><b>{aulaTexto}</b></div><div><label>Ocupación</label><b>{aulaSel.total} / {aulaSel.aforo} ({pct} %)</b></div><div><label>Vacantes disponibles</label><b>{aulaSel.vacantesDisponibles}</b></div>
            <div><label>Regulares libres</label><b>{aulaSel.vacantesRegulares}</b></div><div><label>Reservadas libres (Ley N.° 32289)</label><b>{aulaSel.vacantesReservadas}</b></div><div><label>Reserva mínima por aula</label><b>{aulaSel.reserva}</b></div>
          </div> : <div className="datos"><div className="tres"><b>Sin aula asignada.</b></div></div>}
        </section>)}
        <div className="firmas"><div>Firma del padre, madre o apoderado</div><div>Sello y firma de Secretaría</div></div>
      </div>
    </div>
  </>);
}
