import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Usuario } from "../api";

const deuda = (f: any) => Number(f.deuda2026) > 0;
const CONDICION: Record<string, string> = { NUEVO: "Nuevo", ANTIGUO: "Antiguo", REINGRESANTE: "Reingresante" };

export default function Estudiantes({ usuario }: { usuario: Usuario }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [condicion, setCondicion] = useState("");
  const [soloDeuda, setSoloDeuda] = useState(false);
  const [datos, setDatos] = useState<{ total: number; filas: any[] }>({ total: 0, filas: [] });
  const [error, setError] = useState("");
  const puedeCrear = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"].includes(usuario.rol);

  useEffect(() => {
    const t = setTimeout(() => {
      api("GET", `/api/estudiantes?limite=50&q=${encodeURIComponent(q)}&condicion=${condicion}`).then(setDatos).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, condicion]);

  const filas = soloDeuda ? datos.filas.filter(deuda) : datos.filas;

  return (<>
    <div className="cabecera">
      <div><h1>Estudiantes y Matrícula</h1><div className="miga">Inicio › Estudiantes · Matrícula 2027</div></div>
      <div className="acciones">{puedeCrear && <button className="btn primario" onClick={() => nav("/estudiantes/nuevo")}>Nuevo estudiante</button>}</div>
    </div>
    <div className="contenido">
      <div className="filtros">
        <input placeholder="Buscar por nombre, DNI o código" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
        <select value={condicion} onChange={(e) => setCondicion(e.target.value)} aria-label="Condición">
          <option value="">Todas las condiciones</option>{Object.entries(CONDICION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="check-filtro"><input type="checkbox" checked={soloDeuda} onChange={(e) => setSoloDeuda(e.target.checked)} /> Solo con deuda</label>
      </div>
      {error && <div className="aviso error">{error}</div>}
      <div className="tarjeta"><table>
        <thead><tr><th>Código</th><th>DNI</th><th>Apellidos y nombres</th><th>Condición</th><th>Grado / Aula</th><th>Matrícula 2027</th><th>Deuda</th></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id} className="fila" onClick={() => nav(`/estudiantes/${f.id}`)}>
              <td>{f.codigo}</td><td>{f.dni}</td><td>{f.apellidosNombres}</td>
              <td><span className="chip">{CONDICION[f.condicion]}</span>{f.origen === "HISTORICO" && <> <span className="chip naranja">Histórico</span></>}</td>
              <td>{f.grado ? `${f.grado} · ${f.aula}` : "—"}</td>
              <td>{f.estadoMatricula === "CONFIRMADA" ? <span className="chip verde">Confirmada</span> : f.estadoMatricula === "BORRADOR" ? <span className="chip naranja">Borrador</span> : <span className="chip">Sin matrícula</span>}</td>
              <td>{deuda(f) ? <span className="chip rojo">Con deuda – S/ {Number(f.deuda2026).toFixed(2)}</span> : <span className="chip verde">Al día</span>}</td>
            </tr>
          ))}
          {!filas.length && <tr><td colSpan={7} style={{ textAlign: "center", color: "var(--suave)" }}>No hay estudiantes que coincidan.</td></tr>}
        </tbody></table></div>
      <div className="pie">{soloDeuda ? `${filas.length} con deuda en esta página` : `${datos.total} estudiante(s)`}</div>
    </div>
  </>);
}
