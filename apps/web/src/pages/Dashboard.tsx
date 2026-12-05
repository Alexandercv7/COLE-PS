import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Kpi, Vacio, money, fecha, pct, ordenGrado } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";
const mes = (v: string) => {
  if (!v) return "-";
  const [a, m] = v.split("-");
  return new Date(Number(a), Number(m) - 1, 1).toLocaleDateString("es-PE", { month: "short", year: "numeric" });
};

const per = (d: any) => (d.fechaInicio ? `del ${fecha(d.fechaInicio)} al ${fecha(d.fechaFin ?? d.fechaCorte)}` : `al ${fecha(d.fechaFin ?? d.fechaCorte)}`);

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const columnasRef = useRef<HTMLDivElement>(null);
  const [tope, setTope] = useState({ ini: true, fin: true, hay: false });
  const medirTope = () => { const e = columnasRef.current; if (e) setTope({ ini: e.scrollLeft <= 2, fin: e.scrollLeft + e.clientWidth >= e.scrollWidth - 2, hay: e.scrollWidth > e.clientWidth + 2 }); };
  const desplazar = (dir: number) => columnasRef.current?.scrollBy({ left: dir * 280, behavior: "smooth" });
  // Al cargar, se muestran primero los meses más recientes.
  useEffect(() => {
    const e = columnasRef.current; if (e) { e.scrollLeft = e.scrollWidth; medirTope(); }
    window.addEventListener("resize", medirTope); return () => window.removeEventListener("resize", medirTope);
  }, [d]);
  const [catalogo, setCatalogo] = useState<any>(null);
  const [fechaCorte, setFechaCorte] = useState(""); // fin del periodo
  const [fechaInicio, setFechaInicio] = useState(""); // vacío = desde el comienzo
  const rangoInvalido = !!fechaInicio && !!fechaCorte && fechaInicio > fechaCorte;
  const periodo = fechaInicio ? `del ${fecha(fechaInicio)} al ${fecha(fechaCorte)}` : `al ${fecha(fechaCorte)}`;
  const [gradoId, setGradoId] = useState("");
  const [aulaId, setAulaId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("GET", "/api/catalogo").then((c) => {
      setCatalogo(c);
      setFechaCorte((f) => f || c.parametros?.fechaSistema || new Date().toISOString().slice(0, 10));
    }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!fechaCorte || rangoInvalido) return;
    let activo = true;
    const qs = new URLSearchParams({ fechaFin: fechaCorte, ...(fechaInicio ? { fechaInicio } : {}), ...(gradoId ? { gradoId } : {}), ...(aulaId ? { aulaId } : {}) }).toString();
    api("GET", `/api/bi/resumen?${qs}`)
      .then((r) => { if (activo) setD(r); })
      .catch((e) => { if (activo) setError(e.message); });
    return () => { activo = false; };
  }, [fechaCorte, fechaInicio, rangoInvalido, gradoId, aulaId]);

  const aulas = (catalogo?.aulas ?? []).filter((a: any) => !gradoId || String(a.gradoId) === gradoId);
  const maxMes = Math.max(1, ...(d?.recaudacionMensual ?? []).map((x: any) => x.monto));
  const grados = [...(d?.porGrado ?? [])].sort((a: any, b: any) => ordenGrado(a.grado) - ordenGrado(b.grado));
  const tramos: any[] = d?.morosidadPorTramo ?? [];
  const totalTramos = tramos.reduce((a, t) => a + Number(t.monto), 0);
  const COLOR: Record<string, string> = { "1-30": "var(--klein)", "31-60": "var(--dorado)", "61+": "var(--rojo)" };
  const nPagos = (d?.pagos?.puntuales ?? 0) + (d?.pagos?.tardios ?? 0);
  const vencida = Number(d?.kpi?.deudaVencida ?? 0);
  const hojas = (): Hoja[] => !d ? [] : [
    { nombre: "Indicadores", columnas: [{ titulo: "Indicador", ancho: 30 }, { titulo: "Valor", tipo: "decimal", ancho: 16 }, { titulo: "Unidad" }, { titulo: "Periodo", ancho: 30 }],
      filas: [["Recaudación total", d.kpi.recaudacionTotal, "S/", per(d)], ["Deuda pendiente", d.kpi.deudaPendiente, "S/", per(d)], ["Deuda vencida", d.kpi.deudaVencida, "S/", per(d)], ["Tasa de morosidad", d.kpi.tasaMorosidad, "%", d.fechaCorte], ["Cumplimiento de cuotas", d.kpi.cumplimiento, "%", d.fechaCorte], ["Alumnos matriculados", d.kpi.alumnosMatriculados, "alumnos", d.fechaCorte], ["Pagos registrados", d.kpi.pagosRegistrados, "pagos", d.fechaCorte]] },
    { nombre: "Recaudación mensual", columnas: [{ titulo: "Mes", ancho: 14 }, { titulo: "Monto", tipo: "moneda" }, { titulo: "Pagos", tipo: "entero" }], filas: (d.recaudacionMensual ?? []).map((x: any) => [mes(x.mes), x.monto, x.pagos]) },
    { nombre: "Por grado", columnas: [{ titulo: "Grado", ancho: 18 }, { titulo: "Alumnos", tipo: "entero" }, { titulo: "Aforo", tipo: "entero" }, { titulo: "Recaudado", tipo: "moneda" }, { titulo: "Pendiente", tipo: "moneda" }, { titulo: "% cobrado", tipo: "entero" }],
      filas: grados.map((x: any) => [x.grado, x.alumnos, x.aforo, x.recaudado, x.deuda, pct(Number(x.recaudado), Number(x.recaudado) + Number(x.deuda))]) },
    { nombre: "Morosidad por tramo", columnas: [{ titulo: "Tramo (días)" }, { titulo: "Cuotas", tipo: "entero" }, { titulo: "Monto", tipo: "moneda" }], filas: tramos.map((t) => [t.tramo, t.cantidad, t.monto]) },
    { nombre: "Mayores deudores", columnas: [{ titulo: "Estudiante", ancho: 36 }, { titulo: "DNI" }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula" }, { titulo: "Cuotas vencidas", tipo: "entero" }, { titulo: "Mayor atraso (días)", tipo: "entero" }, { titulo: "Deuda", tipo: "moneda" }],
      filas: (d.topDeudores ?? []).map((x: any) => [x.estudiante, x.dni, x.grado, x.aula, x.cuotas, x.dias, x.monto]) },
  ];

  return (<>
    <div className="cabecera">
      <div><h1>Dashboard BI</h1><div className="miga">Inicio &gt; Dashboard BI &gt; Recaudación y morosidad</div></div>
      <AccionesReporte archivo="dashboard-bi" hojas={hojas} deshabilitado={!d} />
    </div>
    <div className="contenido">
      <CabeceraImpresion titulo="Dashboard BI · Recaudación y morosidad" detalle={[`Periodo ${periodo}`, gradoId ? (catalogo?.grados ?? []).find((g: any) => String(g.id) === gradoId)?.nombre : "Todos los grados", aulaId ? `Aula ${(catalogo?.aulas ?? []).find((a: any) => String(a.id) === aulaId)?.codigo}` : "Todas las aulas"]} />
      <div className="barra-filtros no-imprimir">
        <label className="f">Desde<input type="date" value={fechaInicio} max={fechaCorte || undefined} onChange={(e) => setFechaInicio(e.target.value)} /></label>
        <label className="f">Hasta<input type="date" value={fechaCorte} min={fechaInicio || undefined} onChange={(e) => setFechaCorte(e.target.value)} /></label>
        {fechaInicio && <button className="btn suave" onClick={() => setFechaInicio("")} title="Ver desde el comienzo del año lectivo">Quitar fecha inicial</button>}
        <label className="f">Grado<select value={gradoId} onChange={(e) => { setGradoId(e.target.value); setAulaId(""); }}>
          <option value="">Todos los grados</option>
          {(catalogo?.grados ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select></label>
        <label className="f">Aula<select value={aulaId} onChange={(e) => setAulaId(e.target.value)}>
          <option value="">Todas las aulas</option>
          {aulas.map((a: any) => <option key={a.id} value={a.id}>{a.codigo} — {a.grado}</option>)}
        </select></label>
      </div>
      {rangoInvalido && <div className="aviso error" role="alert">La fecha inicial no puede ser posterior a la fecha final.</div>}
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="kpis con-hero">
          <Kpi hero etiqueta="Recaudación total" valor={money(d.kpi.recaudacionTotal)} nota={`${per(d)} · ${d.kpi.pagosRegistrados} pago(s) registrados`} />
          <Kpi etiqueta="Deuda pendiente" valor={money(d.kpi.deudaPendiente)} nota="Cuotas por cobrar del año" />
          <Kpi etiqueta="Deuda vencida" valor={money(d.kpi.deudaVencida)} tono={vencida > 0 ? "alerta" : "bien"} nota={vencida > 0 ? "Requiere gestión de cobranza" : "Sin atrasos al corte"} />
          <Kpi etiqueta="Tasa de morosidad" valor={`${d.kpi.tasaMorosidad} %`} avance={Number(d.kpi.tasaMorosidad)} />
          <Kpi etiqueta="Cumplimiento de cuotas" valor={`${d.kpi.cumplimiento} %`} avance={Number(d.kpi.cumplimiento)} />
          <Kpi etiqueta="Alumnos matriculados" valor={d.kpi.alumnosMatriculados} nota="Matrículas confirmadas" />
        </div>

        <div className="paneles">
          <section className="panel estira"><header><h2>Recaudación mensual</h2><small>{(d.recaudacionMensual ?? []).length} mes(es) con pagos</small></header><div className="cuerpo">
            {(d.recaudacionMensual ?? []).length ? <div className="columnas-wrap">
              {tope.hay && <button className="flecha izq no-imprimir" onClick={() => desplazar(-1)} disabled={tope.ini} aria-label="Ver meses anteriores">‹</button>}
              <div className="columnas" role="list" tabIndex={0} aria-label="Recaudación por mes, desplácese para ver más meses" ref={columnasRef} onScroll={medirTope}>
              {d.recaudacionMensual.map((x: any) => <div key={x.mes} role="listitem" className={`col ${x.monto === maxMes ? "max" : ""}`} title={`${money(x.monto)} · ${x.pagos} pago(s)`}>
                <b>{money(x.monto).replace("S/ ", "")}</b><div className="alto"><i style={{ height: `${Math.max(2, (x.monto / maxMes) * 100)}%` }} /></div><span>{mes(x.mes)}</span>
              </div>)}
            </div>
              {tope.hay && <button className="flecha der no-imprimir" onClick={() => desplazar(1)} disabled={tope.fin} aria-label="Ver meses siguientes">›</button>}
            </div> : <Vacio bien={false} titulo="Sin pagos en el periodo" texto="Cuando se registren pagos aparecerán aquí por mes." />}
          </div></section>

          <section className="panel"><header><h2>Recaudación por grado</h2><small>Recaudado frente a pendiente</small></header><div className="cuerpo">
            {grados.map((x: any) => { const total = Number(x.recaudado) + Number(x.deuda); const p = pct(Number(x.recaudado), total); return (
              <div className="fila-grado" key={x.grado}>
                <div className="nom">{x.grado}<small>{x.alumnos} alumnos · aforo {x.aforo}</small></div>
                <div className="dual" role="img" aria-label={`${p} % cobrado`} title={`Recaudado ${money(x.recaudado)} · Pendiente ${money(x.deuda)}`}><i className="rec" style={{ width: `${Math.max(p, x.recaudado > 0 ? 1.5 : 0)}%` }} /><i className="pen" style={{ width: `${100 - p}%` }} /></div>
                <div className="monto"><b>{money(x.recaudado).replace("S/ ", "S/ ")}</b><small>{p} % cobrado</small></div>
              </div>); })}
            {!grados.length && <Vacio bien={false} titulo="Sin datos por grado" />}
            {grados.length > 0 && <div className="leyenda"><span><i style={{ background: "var(--klein)" }} />Recaudado</span><span><i style={{ background: "#c9cde6" }} />Pendiente de cobro</span></div>}
          </div></section>
        </div>

        <div className="paneles">
          <section className="panel"><header><h2>Morosidad por antigüedad</h2><small>{money(totalTramos)} vencido</small></header><div className="cuerpo">
            {totalTramos > 0 ? <>
              <div className="segmentos" role="img" aria-label="Distribución de la deuda vencida por antigüedad">
                {tramos.filter((t) => t.monto > 0).map((t) => <i key={t.tramo} style={{ width: `${(t.monto / totalTramos) * 100}%`, background: COLOR[t.tramo] }} />)}
              </div>
              <div className="tramos">{tramos.map((t) => <div className="tramo" key={t.tramo}><i style={{ background: COLOR[t.tramo] }} /><span>{t.tramo} días <small>· {t.cantidad} cuota(s)</small></span><small>{pct(Number(t.monto), totalTramos)} %</small><b>{money(t.monto)}</b></div>)}</div>
            </> : <Vacio titulo="Sin deuda vencida" texto={`Ninguna cuota está atrasada ${per(d)}.`} />}
          </div></section>

          <section className="panel"><header><h2>Pagos puntuales y tardíos</h2><small>Fecha de operación frente al vencimiento</small></header><div className="cuerpo">
            {nPagos > 0 ? <>
              <div className="dual" role="img" aria-label={`${pct(d.pagos.puntuales, nPagos)} % de pagos puntuales`}><i className="rec" style={{ width: `${pct(d.pagos.puntuales, nPagos)}%` }} /><i style={{ width: `${100 - pct(d.pagos.puntuales, nPagos)}%`, background: "var(--dorado)" }} /></div>
              <div className="duo"><div><b>{d.pagos.puntuales}</b><span>Puntuales · {money(d.pagos.montoPuntual)}</span></div><div><b>{d.pagos.tardios}</b><span>Tardíos · {money(d.pagos.montoTardio)}</span></div></div>
            </> : <Vacio bien={false} titulo="Aún no hay pagos para comparar" />}
          </div></section>
        </div>

        <section className="panel"><header><h2>Mayores deudores</h2><small>Ordenados por monto vencido</small></header>
          {(d.topDeudores ?? []).length ? <table>
            <thead><tr><th>Estudiante</th><th>Grado / Aula</th><th className="num">Cuotas vencidas</th><th className="num">Mayor atraso</th><th className="num">Deuda</th></tr></thead>
            <tbody>{d.topDeudores.map((x: any, i: number, arr: any[]) => <tr key={x.estudianteId}>
              <td><b>{x.estudiante}</b><span className="concepto-sub">DNI {x.dni}</span></td><td>{x.grado} / {x.aula}</td><td className="num">{x.cuotas}</td><td className="num">{x.dias} días</td>
              <td className="num"><div className="mini-monto"><div className="mini"><i style={{ width: `${(x.monto / arr[0].monto) * 100}%` }} /></div><b>{money(x.monto)}</b></div></td>
            </tr>)}</tbody></table>
            : <Vacio titulo="Sin deuda vencida en este filtro" texto="No hay estudiantes con cuotas atrasadas." />}
        </section>

        <div className="pie">Periodo: {per(d)} · {d.kpi.pagosRegistrados} pago(s) registrados · {d.cuotasVencidasEmitidas} cuota(s) con vencimiento en el periodo.</div>
      </>)}
    </div>
  </>);
}
