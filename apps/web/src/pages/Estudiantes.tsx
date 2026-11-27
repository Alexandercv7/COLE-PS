import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Usuario } from "../api";
import { IconoBuscar, Vacio, inicialesNombre, money } from "../components/ui";

const deuda = (f: any) => Number(f.deuda2026) > 0;
const CONDICION: Record<string, string> = { NUEVO: "Nuevo", ANTIGUO: "Antiguo", REINGRESANTE: "Reingresante" };
const CLASE_INI: Record<string, string> = { NUEVO: "nuevo", REINGRESANTE: "reingreso" };

export default function Estudiantes({ usuario }: { usuario: Usuario }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [condicion, setCondicion] = useState("");
  const [soloDeuda, setSoloDeuda] = useState(false);
  const [datos, setDatos] = useState<{ total: number; filas: any[] }>({ total: 0, filas: [] });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const puedeCrear = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"].includes(usuario.rol);

  useEffect(() => {
    setCargando(true);
    const t = setTimeout(() => {
      api("GET", `/api/estudiantes?limite=50&q=${encodeURIComponent(q)}&condicion=${condicion}`).then(setDatos).catch((e) => setError(e.message)).finally(() => setCargando(false));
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
      <div className="herramientas">
        <div className="buscador"><IconoBuscar /><input type="search" placeholder="Buscar por nombre, DNI o código" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar estudiante" /></div>
        <div className="seg-filtro" role="group" aria-label="Condición del estudiante">
          <button className={condicion === "" ? "on" : ""} onClick={() => setCondicion("")}>Todos</button>
          {Object.entries(CONDICION).map(([k, v]) => <button key={k} className={condicion === k ? "on" : ""} onClick={() => setCondicion(condicion === k ? "" : k)}>{v}</button>)}
        </div>
        <button className="pildora" aria-pressed={soloDeuda} onClick={() => setSoloDeuda(!soloDeuda)}>Solo con deuda</button>
        <span className="pie" style={{ margin: "0 0 0 auto" }} role="status">{cargando ? "Buscando…" : soloDeuda ? `${filas.length} con deuda entre los ${datos.filas.length} mostrados` : `Mostrando ${datos.filas.length} de ${datos.total}`}</span>
      </div>
      {error && <div className="aviso error">{error}</div>}
      <section className="panel">
        <table className="tabla-est">
          <thead><tr><th>Estudiante</th><th>Condición</th><th>Grado / Aula</th><th>Matrícula 2027</th><th className="num">Deuda</th><th /></tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="fila" onClick={() => nav(`/estudiantes/${f.id}`)}>
                <td><div className="persona"><span className={`ini ${CLASE_INI[f.condicion] ?? ""}`} aria-hidden="true">{inicialesNombre(f.apellidosNombres)}</span>
                  <div><b>{f.apellidosNombres}</b><small>{f.codigo} · DNI {f.dni}</small></div></div></td>
                <td><span className="chip">{CONDICION[f.condicion]}</span>{f.origen === "HISTORICO" && <> <span className="chip naranja">Histórico</span></>}</td>
                <td>{f.grado ? <>{f.grado}<span className="concepto-sub">Aula {f.aula}</span></> : "—"}</td>
                <td>{f.estadoMatricula === "CONFIRMADA" ? <span className="chip verde">Confirmada</span> : f.estadoMatricula === "BORRADOR" ? <span className="chip naranja">Borrador</span> : <span className="chip">Sin matrícula</span>}</td>
                <td className="num">{deuda(f) ? <b style={{ color: "#b3171c" }}>{money(f.deuda2026)}</b> : <span className="chip verde">Al día</span>}</td>
                <td className="ir" aria-hidden="true">›</td>
              </tr>
            ))}
          </tbody></table>
        {!filas.length && !cargando && <Vacio bien={false} titulo="No hay estudiantes que coincidan" texto="Pruebe con otro nombre, DNI o código, o quite los filtros." />}
      </section>
    </div>
  </>);
}
