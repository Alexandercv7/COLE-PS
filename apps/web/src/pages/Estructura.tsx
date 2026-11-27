import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { Kpi, pct } from "../components/ui";

interface Aula { id: number; codigo: string; seccion: string; aforo: number; reserva: number; activo: boolean; docenteTutorId: number | null; tutor: string | null; ocupadas: number }
interface Grado { id: number; nombre: string; activo: boolean; aulas: Aula[] }
interface Nivel { id: number; nombre: string; grados: Grado[] }
type Docente = { id: number; nombres: string };

const siguienteCodigo = (niveles: Nivel[]) => {
  const nums = niveles.flatMap((n) => n.grados.flatMap((g) => g.aulas.map((a) => parseInt(a.codigo, 10)))).filter((x) => !isNaN(x));
  return String(nums.length ? Math.max(...nums) + 1 : 101);
};
const siguienteSeccion = (g: Grado) => {
  const usadas = g.aulas.map((a) => a.seccion.toUpperCase());
  for (let i = 0; i < 26; i++) { const l = String.fromCharCode(65 + i); if (!usadas.includes(l)) return l; }
  return "";
};

export default function Estructura() {
  const [niveles, setNiveles] = useState<Nivel[]>([]);
  const [docentes, setDocentes] = useState<Docente[]>([]);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nuevaAula, setNuevaAula] = useState<{ gradoId: number; codigo: string; seccion: string; aforo: string; reserva: string } | null>(null);
  const [nuevoGrado, setNuevoGrado] = useState<{ nivelId: number; nombre: string } | null>(null);
  const [edita, setEdita] = useState<{ id: number; codigo: string; seccion: string; aforo: string; reserva: string } | null>(null);

  async function cargar() { const r = await api("GET", "/api/estructura"); setNiveles(r.niveles); setDocentes(r.docentes); }
  useEffect(() => { cargar().catch((e) => setMsg({ tipo: "error", texto: e.message })); }, []);
  async function ejecutar(fn: () => Promise<string>) {
    setOcupado(true); setMsg(null);
    try { const t = await fn(); await cargar(); setMsg({ tipo: "ok", texto: t }); } catch (e: any) { setMsg({ tipo: "error", texto: e.message }); } finally { setOcupado(false); }
  }
  const abrirAula = (g: Grado) => setNuevaAula({ gradoId: g.id, codigo: siguienteCodigo(niveles), seccion: siguienteSeccion(g), aforo: "20", reserva: "2" });
  const crearAula = (e: FormEvent) => { e.preventDefault(); if (!nuevaAula) return; return ejecutar(async () => {
    await api("POST", "/api/estructura/aulas", { gradoId: nuevaAula.gradoId, codigo: nuevaAula.codigo, seccion: nuevaAula.seccion, aforo: Number(nuevaAula.aforo), reserva: Number(nuevaAula.reserva) });
    setNuevaAula(null); return "Aula creada."; }); };
  const crearGrado = (e: FormEvent) => { e.preventDefault(); if (!nuevoGrado) return; return ejecutar(async () => {
    await api("POST", "/api/estructura/grados", nuevoGrado); setNuevoGrado(null); return "Grado creado. Agregue su primera sección."; }); };
  const guardarEdicion = (e: FormEvent) => { e.preventDefault(); if (!edita) return; return ejecutar(async () => {
    await api("PATCH", `/api/estructura/aulas/${edita.id}`, { codigo: edita.codigo, seccion: edita.seccion, aforo: Number(edita.aforo), reserva: Number(edita.reserva) });
    setEdita(null); return "Aula actualizada."; }); };
  const tutor = (a: Aula, v: string) => ejecutar(async () => { await api("PATCH", `/api/estructura/aulas/${a.id}`, { docenteTutorId: v ? Number(v) : null }); return "Tutor actualizado."; });
  const alternarAula = (a: Aula) => ejecutar(async () => { await api("PATCH", `/api/estructura/aulas/${a.id}`, { activo: !a.activo }); return a.activo ? `Aula ${a.codigo} desactivada.` : `Aula ${a.codigo} activada.`; });
  const alternarGrado = (g: Grado) => ejecutar(async () => { await api("PATCH", `/api/estructura/grados/${g.id}`, { activo: !g.activo }); return g.activo ? "Grado desactivado." : "Grado activado."; });

  const todas = niveles.flatMap((n) => n.grados.flatMap((g) => g.aulas));
  const activas = todas.filter((a) => a.activo);
  const cupos = activas.reduce((x, a) => x + a.aforo, 0);
  const ocup = activas.reduce((x, a) => x + a.ocupadas, 0);
  const sinTutor = activas.filter((a) => !a.docenteTutorId).length;
  const Mas = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

  return (<>
    <div className="cabecera"><div><h1>Estructura académica</h1><div className="miga">Inicio › Estructura académica · Grados, secciones y aulas</div></div></div>
    <div className="contenido">
      {msg && <div className={`aviso ${msg.tipo}`} role={msg.tipo === "error" ? "alert" : "status"} style={{ marginTop: 0, marginBottom: 16 }}>{msg.texto}</div>}
      <div className="kpis">
        <Kpi etiqueta="Grados" valor={niveles.reduce((x, n) => x + n.grados.filter((g) => g.activo).length, 0)} nota={niveles.map((n) => `${n.grados.filter((g) => g.activo).length} de ${n.nombre}`).join(" · ")} />
        <Kpi etiqueta="Secciones activas" valor={activas.length} nota={todas.length > activas.length ? `${todas.length - activas.length} inactiva(s)` : "Todas en uso"} />
        <Kpi etiqueta="Cupos ocupados" valor={<>{ocup} <small style={{ fontSize: 15, opacity: .6 }}>/ {cupos}</small></>} avance={pct(ocup, cupos)} />
        <Kpi etiqueta="Aulas sin tutor" valor={sinTutor} tono={sinTutor ? "alerta" : "bien"} nota={sinTutor ? "Asigne un docente tutor" : "Todas con tutor"} />
      </div>
      {niveles.map((n) => (
        <section className="panel" key={n.id}>
          <header><h2>{n.nombre}</h2><div className="nivel-acciones"><small>{n.grados.length} grado(s)</small>
            <button className="btn suave" onClick={() => setNuevoGrado(nuevoGrado?.nivelId === n.id ? null : { nivelId: n.id, nombre: "" })}>{nuevoGrado?.nivelId === n.id ? "Cancelar" : "Agregar grado"}</button></div></header>
          {nuevoGrado?.nivelId === n.id && <form className="form-panel" style={{ marginTop: 12 }} onSubmit={crearGrado}>
            <div className="campo"><label htmlFor="g-nom">Nombre del grado</label><input id="g-nom" autoFocus placeholder={n.nombre === "Inicial" ? "Ej.: Inicial 2 años" : "Ej.: 7.° Primaria"} value={nuevoGrado.nombre} onChange={(e) => setNuevoGrado({ ...nuevoGrado, nombre: e.target.value })} /></div>
            <button className="btn primario" disabled={ocupado}>Crear grado</button></form>}
          {n.grados.map((g) => (
            <div className="grado-fila" key={g.id}>
              <div className="grado-cab"><h3>{g.nombre}<small>{g.aulas.length} sección(es)</small></h3>
                {!g.activo && <span className="chip rojo">Desactivado</span>}
                {g.aulas.every((a) => !a.activo) && <button className="btn suave" disabled={ocupado} onClick={() => alternarGrado(g)}>{g.activo ? "Desactivar grado" : "Activar grado"}</button>}</div>
              <div className="aulas">
                {g.aulas.map((a) => edita?.id === a.id ? (
                  <form key={a.id} className="aula-card admin" onSubmit={guardarEdicion}>
                    <div className="mini-form">
                      <div className="campo"><label htmlFor="e-cod">Código</label><input id="e-cod" value={edita.codigo} onChange={(e) => setEdita({ ...edita, codigo: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="e-sec">Sección</label><input id="e-sec" maxLength={3} value={edita.seccion} onChange={(e) => setEdita({ ...edita, seccion: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="e-afo">Aforo</label><input id="e-afo" inputMode="numeric" value={edita.aforo} onChange={(e) => setEdita({ ...edita, aforo: e.target.value.replace(/\D/g, "") })} /></div>
                      <div className="campo"><label htmlFor="e-res">Reserva</label><input id="e-res" inputMode="numeric" value={edita.reserva} onChange={(e) => setEdita({ ...edita, reserva: e.target.value.replace(/\D/g, "") })} /></div></div>
                    <div className="pie-card"><button className="btn primario" disabled={ocupado}>Guardar</button><button type="button" className="btn suave" onClick={() => setEdita(null)}>Cancelar</button></div>
                  </form>
                ) : (
                  <div key={a.id} className={`aula-card admin ${a.activo ? (a.ocupadas >= a.aforo ? "llena" : "") : "inactiva"}`}>
                    <div className="cab"><span className="cod">{a.codigo}<small>Sección {a.seccion}</small></span>{a.activo ? <span className="chip verde">Activa</span> : <span className="chip">Inactiva</span>}</div>
                    <div className="cupo"><span><b>{a.ocupadas}</b> de {a.aforo} cupos</span><span>{pct(a.ocupadas, a.aforo)} %</span></div>
                    <div className="meter" role="img" aria-label={`${pct(a.ocupadas, a.aforo)} % ocupado`}><i style={{ width: `${Math.min(100, pct(a.ocupadas, a.aforo))}%` }} /></div>
                    <div className="meta">{a.reserva} vacante(s) reservada(s)</div>
                    <label className="tutor">Tutor<select aria-label={`Tutor del aula ${a.codigo}`} value={a.docenteTutorId ?? ""} disabled={ocupado} onChange={(e) => tutor(a, e.target.value)}><option value="">Sin tutor</option>{docentes.map((d) => <option key={d.id} value={d.id}>{d.nombres}</option>)}</select></label>
                    <div className="pie-card"><button className="btn suave" disabled={ocupado} onClick={() => setEdita({ id: a.id, codigo: a.codigo, seccion: a.seccion, aforo: String(a.aforo), reserva: String(a.reserva) })}>Editar</button>
                      <button className={`btn suave ${a.activo ? "peligro" : ""}`} disabled={ocupado} onClick={() => alternarAula(a)}>{a.activo ? "Desactivar" : "Activar"}</button></div>
                  </div>))}
                {nuevaAula?.gradoId === g.id ? (
                  <form className="aula-card admin" onSubmit={crearAula}>
                    <div className="mini-form">
                      <div className="campo"><label htmlFor="a-cod">Código del aula</label><input id="a-cod" value={nuevaAula.codigo} onChange={(e) => setNuevaAula({ ...nuevaAula, codigo: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="a-sec">Sección</label><input id="a-sec" maxLength={3} value={nuevaAula.seccion} onChange={(e) => setNuevaAula({ ...nuevaAula, seccion: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="a-afo">Aforo</label><input id="a-afo" inputMode="numeric" value={nuevaAula.aforo} onChange={(e) => setNuevaAula({ ...nuevaAula, aforo: e.target.value.replace(/\D/g, "") })} /></div>
                      <div className="campo"><label htmlFor="a-res">Vacantes reservadas</label><input id="a-res" inputMode="numeric" value={nuevaAula.reserva} onChange={(e) => setNuevaAula({ ...nuevaAula, reserva: e.target.value.replace(/\D/g, "") })} /></div></div>
                    <div className="pie-card"><button className="btn primario" disabled={ocupado}>Crear aula</button><button type="button" className="btn suave" onClick={() => setNuevaAula(null)}>Cancelar</button></div>
                  </form>
                ) : g.activo && <button className="aula-card nueva" onClick={() => abrirAula(g)}><Mas />Agregar sección</button>}
              </div>
            </div>))}
        </section>))}
      <div className="nota-estructura">El colegio atiende Inicial y Primaria. Un aula con matrículas confirmadas no puede desactivarse ni reducir su aforo por debajo de lo ocupado. Cada cambio queda en Auditoría.</div>
    </div></>);
}
