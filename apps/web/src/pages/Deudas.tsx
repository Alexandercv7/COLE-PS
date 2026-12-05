import { useEffect, useState } from "react";
import { api } from "../api";
import { Kpi, Vacio, money, fecha, pct, ordenGrado, nombreConceptoDeuda } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";

const per = (d: any) => (d.fechaInicio ? `del ${fecha(d.fechaInicio)} al ${fecha(d.fechaFin ?? d.fechaCorte)}` : `al ${fecha(d.fechaFin ?? d.fechaCorte)}`);

export default function Deudas() {
  const [d, setD] = useState<any>(null);
  const [catalogo, setCatalogo] = useState<any>(null);
  const [fechaCorte, setFechaCorte] = useState(""); // fin del periodo
  const [fechaInicio, setFechaInicio] = useState(""); // vacío = desde el comienzo
  const rangoInvalido = !!fechaInicio && !!fechaCorte && fechaInicio > fechaCorte;
  const periodo = fechaInicio ? `del ${fecha(fechaInicio)} al ${fecha(fechaCorte)}` : `al ${fecha(fechaCorte)}`;
  const [gradoId, setGradoId] = useState("");
  const [aulaId, setAulaId] = useState("");
  const [tramo, setTramo] = useState("");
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
    const qs = new URLSearchParams({ fechaFin: fechaCorte, ...(fechaInicio ? { fechaInicio } : {}), ...(gradoId ? { gradoId } : {}), ...(aulaId ? { aulaId } : {}), ...(tramo ? { tramo } : {}) }).toString();
    api("GET", `/api/deudas?${qs}`)
      .then((r) => { if (activo) setD(r); })
      .catch((e) => { if (activo) setError(e.message); });
    return () => { activo = false; };
  }, [fechaCorte, fechaInicio, rangoInvalido, gradoId, aulaId, tramo]);

  const aulas = (catalogo?.aulas ?? []).filter((a: any) => !gradoId || String(a.gradoId) === gradoId);
  const tramos: any[] = d?.resumen?.porTramo ?? [];
  const totalTramos = tramos.reduce((a, t) => a + Number(t.monto), 0);
  const COLOR: Record<string, string> = { "1-30": "var(--klein)", "31-60": "var(--dorado)", "61+": "var(--rojo)" };
  const gradosDeuda = [...(d?.resumen?.porGrado ?? [])].sort((a: any, b: any) => ordenGrado(a.grado) - ordenGrado(b.grado));
  const maxGrado = Math.max(1, ...gradosDeuda.map((g: any) => Number(g.monto)));
  const hojas = (): Hoja[] => !d ? [] : [
    { nombre: "Cuotas vencidas", columnas: [{ titulo: "Estudiante", ancho: 36 }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula" }, { titulo: "Concepto", ancho: 18 }, { titulo: "Vencimiento", tipo: "fecha", ancho: 14 }, { titulo: "Días de atraso", tipo: "entero" }, { titulo: "Saldo", tipo: "moneda" }, { titulo: "Tramo" }],
      filas: d.filas.map((f: any) => [f.estudiante, f.grado, f.aula, nombreConceptoDeuda(f.concepto, f.numero), f.vencimiento, f.diasAtraso, f.saldo, `${f.tramo} días`]) },
    { nombre: "Por antigüedad", columnas: [{ titulo: "Tramo (días)" }, { titulo: "Cuotas", tipo: "entero" }, { titulo: "Monto", tipo: "moneda" }], filas: tramos.map((t) => [t.tramo, t.cantidad, t.monto]) },
    { nombre: "Por grado", columnas: [{ titulo: "Grado", ancho: 18 }, { titulo: "Cuotas", tipo: "entero" }, { titulo: "Monto", tipo: "moneda" }], filas: gradosDeuda.map((g: any) => [g.grado, g.cantidad, g.monto]) },
    { nombre: "Resumen", columnas: [{ titulo: "Indicador", ancho: 26 }, { titulo: "Valor", tipo: "decimal" }], filas: [["Deuda vencida (S/)", d.resumen.totalVencido], ["Cuotas vencidas", d.resumen.cuotasVencidas], ["Estudiantes con deuda", d.resumen.estudiantes], ["Antigüedad promedio (días)", d.resumen.promedioDias]] },
  ];
  const hayDeuda = Number(d?.resumen?.totalVencido ?? 0) > 0;

  return (<>
    <div className="cabecera">
      <div><h1>Deudas y Morosidad</h1><div className="miga">Inicio &gt; Deudas y Morosidad &gt; Cuotas vencidas y antigüedad</div></div>
      <AccionesReporte archivo="deudas-morosidad" hojas={hojas} deshabilitado={!d} />
    </div>
    <div className="contenido">
      <CabeceraImpresion titulo="Deudas y morosidad · Cuotas vencidas" detalle={[`Periodo ${periodo}`, gradoId ? (catalogo?.grados ?? []).find((g: any) => String(g.id) === gradoId)?.nombre : "Todos los grados", aulaId ? `Aula ${(catalogo?.aulas ?? []).find((a: any) => String(a.id) === aulaId)?.codigo}` : "Todas las aulas", tramo ? `Tramo ${tramo} días` : "Todos los tramos"]} />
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
        <label className="f">Antigüedad<select value={tramo} onChange={(e) => setTramo(e.target.value)}>
          <option value="">Todos los tramos</option><option value="1-30">1 a 30 días</option><option value="31-60">31 a 60 días</option><option value="61+">61 días o más</option>
        </select></label>
      </div>
      {rangoInvalido && <div className="aviso error" role="alert">La fecha inicial no puede ser posterior a la fecha final.</div>}
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="kpis con-hero">
          <Kpi hero etiqueta="Deuda vencida" valor={money(d.resumen.totalVencido)} nota={hayDeuda ? `${per(d)}` : `Sin atrasos ${per(d)}`} />
          <Kpi etiqueta="Cuotas vencidas" valor={d.resumen.cuotasVencidas} />
          <Kpi etiqueta="Estudiantes con deuda" valor={d.resumen.estudiantes} />
          <Kpi etiqueta="Antigüedad promedio" valor={`${d.resumen.promedioDias} días`} tono={d.resumen.promedioDias > 60 ? "alerta" : undefined} />
        </div>

        {!hayDeuda && !d.filas.length ? (
          <section className="panel"><Vacio titulo="Todo al día" texto={`No hay cuotas vencidas ${per(d)} con los filtros elegidos. Cambie las fechas para ver otro periodo.`} /></section>
        ) : (<>
          <div className="paneles">
            <section className="panel"><header><h2>Antigüedad de la deuda</h2><small>{money(totalTramos)} en total</small></header><div className="cuerpo">
              <div className="segmentos" role="img" aria-label="Distribución por antigüedad">
                {tramos.filter((t) => t.monto > 0).map((t) => <i key={t.tramo} style={{ width: `${(t.monto / totalTramos) * 100}%`, background: COLOR[t.tramo] }} />)}
              </div>
              <div className="tramos">{tramos.map((t) => <div className="tramo" key={t.tramo}><i style={{ background: COLOR[t.tramo] }} /><span>{t.tramo} días <small>· {t.cantidad} cuota(s)</small></span><small>{pct(Number(t.monto), totalTramos)} %</small><b>{money(t.monto)}</b></div>)}</div>
            </div></section>
            <section className="panel"><header><h2>Deuda por grado</h2><small>{gradosDeuda.length} grado(s)</small></header>
              {gradosDeuda.length ? <table>
                <thead><tr><th>Grado</th><th className="num">Cuotas</th><th className="num">Monto</th></tr></thead>
                <tbody>{gradosDeuda.map((g: any) => <tr key={g.grado}><td>{g.grado}</td><td className="num">{g.cantidad}</td>
                  <td className="num"><div className="mini-monto"><div className="mini"><i style={{ width: `${(g.monto / maxGrado) * 100}%` }} /></div><b>{money(g.monto)}</b></div></td></tr>)}</tbody></table>
                : <Vacio titulo="Sin deuda en el filtro" />}
            </section>
          </div>

          <section className="panel"><header><h2>Detalle de cuotas vencidas</h2><small>{d.filas.length} cuota(s)</small></header>
            {d.filas.length ? <table>
              <thead><tr><th>Estudiante</th><th>Grado / Aula</th><th>Concepto</th><th>Vencimiento</th><th className="num">Días</th><th className="num">Saldo</th><th>Tramo</th></tr></thead>
              <tbody>{d.filas.map((f: any) => <tr key={f.cuotaId}>
                <td><b>{f.estudiante}</b></td><td>{f.grado} / {f.aula}</td>
                <td>{nombreConceptoDeuda(f.concepto, f.numero)}</td>
                <td>{fecha(f.vencimiento)}</td><td className="num">{f.diasAtraso}</td><td className="num"><b>{money(f.saldo)}</b></td>
                <td><span className={`chip ${f.tramo === "61+" ? "rojo" : f.tramo === "31-60" ? "naranja" : ""}`}>{f.tramo} días</span></td>
              </tr>)}</tbody></table>
              : <Vacio bien={false} titulo="Sin cuotas vencidas con estos filtros" />}
          </section>
        </>)}
      </>)}
    </div>
  </>);
}
