import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Usuario } from "../api";
import { IconoBuscar, Vacio, inicialesNombre, money } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";

const PASO = 50; // estudiantes por tanda; "Mostrar más" suma otra tanda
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
  const esDocente = usuario.rol === "DOCENTE";
  const puedeCrear = ["DIRECCION", "ADMINISTRACION"].includes(usuario.rol);

  const [aulaSel, setAulaSel] = useState(""); // solo Docente: aula elegida ("" = todas sus aulas)
  const [limite, setLimite] = useState(PASO);
  useEffect(() => setLimite(PASO), [q, condicion, soloDeuda]); // al cambiar un filtro se vuelve a la primera tanda

  useEffect(() => {
    setCargando(true);
    const t = setTimeout(() => {
      api("GET", `/api/estudiantes?limite=${esDocente ? 1000 : limite}&q=${encodeURIComponent(q)}&condicion=${condicion}&deuda=${soloDeuda ? 1 : 0}`)
        .then((r) => { setError(""); setDatos(r); }).catch((e) => setError(e.message)).finally(() => setCargando(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, condicion, soloDeuda, limite]);

  async function todos() {
    let pagina = 1; const acum: any[] = [];
    for (;;) {
      const r = await api("GET", `/api/estudiantes?limite=100&pagina=${pagina}&q=${encodeURIComponent(q)}&condicion=${condicion}&deuda=${soloDeuda ? 1 : 0}`);
      acum.push(...r.filas); if (acum.length >= r.total || !r.filas.length) break; pagina++;
    }
    return acum;
  }
  const hojas = async (): Promise<Hoja[]> => [{ nombre: "Estudiantes", columnas: [{ titulo: "Código" }, { titulo: "DNI" }, { titulo: "Apellidos y nombres", ancho: 38 }, { titulo: "Condición", ancho: 14 }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula" }, { titulo: "Matrícula 2027", ancho: 16 }, { titulo: "Deuda 2026", tipo: "moneda" }],
    filas: (await todos()).map((f) => [f.codigo, f.dni, f.apellidosNombres, CONDICION[f.condicion], f.grado ?? "", f.aula ?? "", f.estadoMatricula === "CONFIRMADA" ? "Confirmada" : f.estadoMatricula === "BORRADOR" ? "Borrador" : "Sin matrícula", Number(f.deuda2026) || 0]) }];
  const filas = datos.filas;
  // Docente: sus estudiantes agrupados por aula, para no mezclar secciones.
  const aulasDocente = esDocente
    ? Object.values(filas.reduce((m: Record<string, { aula: string; grado: string; filas: any[] }>, f) => {
        const k = f.aula ?? "—"; (m[k] ??= { aula: k, grado: f.grado ?? "", filas: [] }).filas.push(f); return m;
      }, {})).sort((a, b) => a.aula.localeCompare(b.aula, "es", { numeric: true }))
    : [];
  const grupos = esDocente ? aulasDocente.filter((g) => !aulaSel || g.aula === aulaSel) : [];
  const confirmadas = (fs: any[]) => fs.filter((f) => f.estadoMatricula === "CONFIRMADA").length;
  const fila = (f: any) => (
    <tr key={f.id} className="fila" onClick={() => nav(`/estudiantes/${f.id}`)}>
      <td><div className="persona"><span className={`ini ${CLASE_INI[f.condicion] ?? ""}`} aria-hidden="true">{inicialesNombre(f.apellidosNombres)}</span>
        <div><b>{f.apellidosNombres}</b><small>{f.codigo} · DNI {f.dni}</small></div></div></td>
      <td><span className="chip">{CONDICION[f.condicion]}</span>{f.origen === "HISTORICO" && <> <span className="chip naranja">Histórico</span></>}</td>
      {!esDocente && <td>{f.grado ? <>{f.grado}<span className="concepto-sub">Aula {f.aula}</span></> : "—"}</td>}
      <td>{f.estadoMatricula === "CONFIRMADA" ? <span className="chip verde">Confirmada</span> : f.estadoMatricula === "BORRADOR" ? <span className="chip naranja">Borrador</span> : <span className="chip">Sin matrícula</span>}</td>
      {!esDocente && <td className="num">{deuda(f) ? <b style={{ color: "#b3171c" }}>{money(f.deuda2026)}</b> : <span className="chip verde">Al día</span>}</td>}
      <td className="ir" aria-hidden="true">›</td>
    </tr>);

  return (<>
    <div className="cabecera">
      <div><h1>{esDocente ? "Mis estudiantes" : "Estudiantes y Matrícula"}</h1><div className="miga">{esDocente ? "Inicio › Mis aulas · Año lectivo 2027" : "Inicio › Estudiantes · Matrícula 2027"}</div></div>
      <div className="acciones"><AccionesReporte archivo="estudiantes-matricula-2027" hojas={hojas} />{puedeCrear && <button className="btn primario" onClick={() => nav("/estudiantes/nuevo")}>Nuevo estudiante</button>}</div>
    </div>
    <div className="contenido">
      <CabeceraImpresion titulo="Estudiantes y matrícula 2027" detalle={[q && `Búsqueda “${q}”`, condicion && `Condición ${CONDICION[condicion]}`, soloDeuda && "Solo con deuda", `${filas.length} estudiante(s) listados de ${datos.total}`]} />
      {esDocente && aulasDocente.length > 0 && (
        <div className="mis-aulas no-imprimir" role="group" aria-label="Mis aulas">
          <button className={`aula-tile ${aulaSel === "" ? "on" : ""}`} aria-pressed={aulaSel === ""} onClick={() => setAulaSel("")}>
            <span className="aula-cod">Todas</span><span className="aula-grado">{aulasDocente.length} aulas a mi cargo</span><b>{filas.length}<small> estudiantes</small></b>
          </button>
          {aulasDocente.map((g) => (
            <button key={g.aula} className={`aula-tile ${aulaSel === g.aula ? "on" : ""}`} aria-pressed={aulaSel === g.aula} onClick={() => setAulaSel(aulaSel === g.aula ? "" : g.aula)}>
              <span className="aula-cod">Aula {g.aula}</span><span className="aula-grado">{g.grado}</span><b>{g.filas.length}<small> estudiantes · {confirmadas(g.filas)} confirmadas</small></b>
            </button>))}
        </div>)}
      <div className="herramientas">
        <div className="buscador"><IconoBuscar /><input type="search" placeholder="Buscar por nombre, DNI o código" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar estudiante" /></div>
        <div className="seg-filtro" role="group" aria-label="Condición del estudiante">
          <button className={condicion === "" ? "on" : ""} onClick={() => setCondicion("")}>Todos</button>
          {Object.entries(CONDICION).map(([k, v]) => <button key={k} className={condicion === k ? "on" : ""} onClick={() => setCondicion(condicion === k ? "" : k)}>{v}</button>)}
        </div>
        {!esDocente && <button className="pildora" aria-pressed={soloDeuda} onClick={() => setSoloDeuda(!soloDeuda)}>Solo con deuda</button>}
        <span className="pie" style={{ margin: "0 0 0 auto" }} role="status">{cargando ? "Buscando…" : `Mostrando ${datos.filas.length} de ${datos.total}`}</span>
      </div>
      {error && <div className="aviso error">{error}</div>}
      <section className="panel">
        <table className="tabla-est">
          <thead><tr><th>Estudiante</th><th>Condición</th>{!esDocente && <th>Grado / Aula</th>}<th>Matrícula 2027</th>{!esDocente && <th className="num">Deuda</th>}<th /></tr></thead>
          {esDocente ? grupos.map((g) => (
            <tbody key={g.aula} className="grupo">
              <tr className="grupo-aula"><th colSpan={4} scope="colgroup"><span className="g-cod">Aula {g.aula}</span><span className="g-grado">{g.grado}</span><span className="g-n">{g.filas.length} estudiantes · {confirmadas(g.filas)} con matrícula confirmada</span></th></tr>
              {g.filas.map(fila)}
            </tbody>))
          : <tbody>{filas.map(fila)}</tbody>}
        </table>
        {!esDocente && datos.total > filas.length && (
          <div className="mas-resultados">
            <button className="btn" disabled={cargando} onClick={() => setLimite(limite + PASO)}>{cargando ? "Cargando…" : `Mostrar ${Math.min(PASO, datos.total - filas.length)} más`}</button>
            <button className="btn" disabled={cargando} onClick={() => setLimite(Math.max(datos.total, PASO))}>Mostrar todos ({datos.total})</button>
          </div>
        )}
        {!filas.length && !cargando && <Vacio bien={false} titulo="No hay estudiantes que coincidan" texto="Pruebe con otro nombre, DNI o código, o quite los filtros." />}
      </section>
    </div>
  </>);
}
