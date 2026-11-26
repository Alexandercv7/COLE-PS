import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";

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

  return (<>
    <div className="cabecera"><div><h1>Estructura académica</h1><div className="miga">Inicio › Estructura académica · Grados, secciones y aulas</div></div></div>
    <div className="contenido">
      {msg && <div className={`aviso ${msg.tipo}`} role={msg.tipo === "error" ? "alert" : "status"}>{msg.texto}</div>}
      {niveles.map((n) => (
        <div className="tarjeta" key={n.id} style={{ marginBottom: 16 }}>
          <div className="encabezado-nivel"><h2>{n.nombre}</h2>
            <button className="btn" onClick={() => setNuevoGrado(nuevoGrado?.nivelId === n.id ? null : { nivelId: n.id, nombre: "" })}>Agregar grado</button></div>
          {nuevoGrado?.nivelId === n.id && <form className="form-usuario" onSubmit={crearGrado}>
            <div className="campo"><label htmlFor="g-nom">Nombre del grado</label><input id="g-nom" placeholder={n.nombre === "Inicial" ? "Ej.: Inicial 2 años" : "Ej.: 7.° Primaria"} value={nuevoGrado.nombre} onChange={(e) => setNuevoGrado({ ...nuevoGrado, nombre: e.target.value })} /></div>
            <button className="btn primario" disabled={ocupado}>Crear grado</button></form>}
          {n.grados.map((g) => (
            <div className="bloque-grado" key={g.id}>
              <div className="encabezado-grado"><h3>{g.nombre}{!g.activo && <span className="chip rojo" style={{ marginLeft: 8 }}>Desactivado</span>}</h3>
                <span>{g.activo && <button className="btn" onClick={() => abrirAula(g)}>Agregar sección</button>}{" "}
                  {g.aulas.every((a) => !a.activo) && <button className="btn" disabled={ocupado} onClick={() => alternarGrado(g)}>{g.activo ? "Desactivar grado" : "Activar grado"}</button>}</span></div>
              {nuevaAula?.gradoId === g.id && <form className="form-usuario" onSubmit={crearAula}>
                <div className="campo"><label htmlFor="a-cod">Código del aula</label><input id="a-cod" value={nuevaAula.codigo} onChange={(e) => setNuevaAula({ ...nuevaAula, codigo: e.target.value })} /></div>
                <div className="campo"><label htmlFor="a-sec">Sección</label><input id="a-sec" maxLength={3} value={nuevaAula.seccion} onChange={(e) => setNuevaAula({ ...nuevaAula, seccion: e.target.value })} /></div>
                <div className="campo"><label htmlFor="a-afo">Aforo</label><input id="a-afo" inputMode="numeric" value={nuevaAula.aforo} onChange={(e) => setNuevaAula({ ...nuevaAula, aforo: e.target.value.replace(/\D/g, "") })} /></div>
                <div className="campo"><label htmlFor="a-res">Vacantes reservadas</label><input id="a-res" inputMode="numeric" value={nuevaAula.reserva} onChange={(e) => setNuevaAula({ ...nuevaAula, reserva: e.target.value.replace(/\D/g, "") })} /></div>
                <button className="btn primario" disabled={ocupado}>Crear aula</button></form>}
              <table className="tabla-usuarios"><thead><tr><th>Aula</th><th>Sección</th><th>Ocupación {2027}</th><th>Reserva</th><th>Tutor</th><th>Estado</th><th>Acciones</th></tr></thead>
                <tbody>{g.aulas.length === 0 && <tr><td colSpan={7} style={{ color: "var(--suave)" }}>Sin secciones. Use “Agregar sección”.</td></tr>}
                  {g.aulas.map((a) => edita?.id === a.id ? (
                    <tr key={a.id}><td colSpan={7}><form className="form-usuario" onSubmit={guardarEdicion} style={{ padding: 0 }}>
                      <div className="campo"><label htmlFor="e-cod">Código</label><input id="e-cod" value={edita.codigo} onChange={(e) => setEdita({ ...edita, codigo: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="e-sec">Sección</label><input id="e-sec" maxLength={3} value={edita.seccion} onChange={(e) => setEdita({ ...edita, seccion: e.target.value })} /></div>
                      <div className="campo"><label htmlFor="e-afo">Aforo</label><input id="e-afo" inputMode="numeric" value={edita.aforo} onChange={(e) => setEdita({ ...edita, aforo: e.target.value.replace(/\D/g, "") })} /></div>
                      <div className="campo"><label htmlFor="e-res">Reserva</label><input id="e-res" inputMode="numeric" value={edita.reserva} onChange={(e) => setEdita({ ...edita, reserva: e.target.value.replace(/\D/g, "") })} /></div>
                      <span><button className="btn primario" disabled={ocupado}>Guardar</button>{" "}<button type="button" className="btn" onClick={() => setEdita(null)}>Cancelar</button></span></form></td></tr>
                  ) : (
                    <tr key={a.id}><td><b>{a.codigo}</b></td><td>{a.seccion}</td><td>{a.ocupadas} / {a.aforo}</td><td>{a.reserva}</td>
                      <td><select aria-label={`Tutor del aula ${a.codigo}`} value={a.docenteTutorId ?? ""} disabled={ocupado} onChange={(e) => tutor(a, e.target.value)}><option value="">Sin tutor</option>{docentes.map((d) => <option key={d.id} value={d.id}>{d.nombres}</option>)}</select></td>
                      <td>{a.activo ? <span className="chip verde">Activa</span> : <span className="chip rojo">Inactiva</span>}</td>
                      <td><button className="btn" disabled={ocupado} onClick={() => setEdita({ id: a.id, codigo: a.codigo, seccion: a.seccion, aforo: String(a.aforo), reserva: String(a.reserva) })}>Editar</button>{" "}
                        <button className="btn" disabled={ocupado} onClick={() => alternarAula(a)}>{a.activo ? "Desactivar" : "Activar"}</button></td></tr>))}</tbody></table>
            </div>))}
        </div>))}
      <div className="pie">El colegio atiende Inicial y Primaria. Un aula con matrículas confirmadas no puede desactivarse ni reducir su aforo por debajo de lo ocupado. Cada cambio queda en Auditoría.</div>
    </div></>);
}
