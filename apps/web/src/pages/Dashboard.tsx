import { useEffect, useState } from "react";
import { api } from "../api";

const money = (v: unknown) => `S/ ${Number(v ?? 0).toFixed(2)}`;
const fecha = (v: string) => (v ? v.split("-").reverse().join("/") : "-");
const mes = (v: string) => {
  if (!v) return "-";
  const [a, m] = v.split("-");
  return new Date(Number(a), Number(m) - 1, 1).toLocaleDateString("es-PE", { month: "short", year: "numeric" });
};

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const [catalogo, setCatalogo] = useState<any>(null);
  const [fechaCorte, setFechaCorte] = useState("");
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
    if (!fechaCorte) return;
    let activo = true;
    const qs = new URLSearchParams({ fechaCorte, ...(gradoId ? { gradoId } : {}), ...(aulaId ? { aulaId } : {}) }).toString();
    api("GET", `/api/bi/resumen?${qs}`)
      .then((r) => { if (activo) setD(r); })
      .catch((e) => { if (activo) setError(e.message); });
    return () => { activo = false; };
  }, [fechaCorte, gradoId, aulaId]);

  const aulas = (catalogo?.aulas ?? []).filter((a: any) => !gradoId || String(a.gradoId) === gradoId);
  const maxMes = Math.max(1, ...(d?.recaudacionMensual ?? []).map((x: any) => x.monto));
  const maxGrado = Math.max(1, ...(d?.porGrado ?? []).map((x: any) => x.recaudado));
  const maxTramo = Math.max(1, ...(d?.morosidadPorTramo ?? []).map((x: any) => x.monto));

  return (<>
    <div className="cabecera">
      <div><h1>Dashboard BI</h1><div className="miga">Inicio &gt; Dashboard BI &gt; Recaudación y morosidad</div></div>
      <div className="acciones"><button className="btn" onClick={() => window.print()}>Imprimir / PDF</button></div>
    </div>
    <div className="contenido">
      <div className="filtros">
        <input type="date" value={fechaCorte} onChange={(e) => setFechaCorte(e.target.value)} aria-label="Fecha de corte" />
        <select value={gradoId} onChange={(e) => { setGradoId(e.target.value); setAulaId(""); }} aria-label="Grado">
          <option value="">Todos los grados</option>
          {(catalogo?.grados ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select>
        <select value={aulaId} onChange={(e) => setAulaId(e.target.value)} aria-label="Aula">
          <option value="">Todas las aulas</option>
          {aulas.map((a: any) => <option key={a.id} value={a.id}>{a.codigo} — {a.grado}</option>)}
        </select>
      </div>
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="resumen">
          <div><b>{money(d.kpi.recaudacionTotal)}</b><span>Recaudación total al {fecha(d.fechaCorte)}</span></div>
          <div><b>{money(d.kpi.deudaPendiente)}</b><span>Deuda pendiente</span></div>
          <div><b>{money(d.kpi.deudaVencida)}</b><span>Deuda vencida</span></div>
          <div><b>{d.kpi.tasaMorosidad} %</b><span>Tasa de morosidad</span></div>
          <div><b>{d.kpi.cumplimiento} %</b><span>Cumplimiento de cuotas</span></div>
          <div><b>{d.kpi.alumnosMatriculados}</b><span>Alumnos matriculados</span></div>
        </div>

        <div className="rejilla">
          <div className="tarjeta"><h2>Recaudación mensual</h2><div className="cuerpo">
            {(d.recaudacionMensual ?? []).map((x: any) => <div key={x.mes} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><b>{mes(x.mes)}</b><span>{money(x.monto)} · {x.pagos} pago(s)</span></div>
              <div className="barra"><div style={{ width: `${Math.max(2, (x.monto / maxMes) * 100)}%` }} /></div>
            </div>)}
            {!(d.recaudacionMensual ?? []).length && <div className="pie">Sin pagos registrados en el periodo.</div>}
          </div></div>

          <div className="tarjeta"><h2>Recaudación por grado</h2><div className="cuerpo">
            {(d.porGrado ?? []).map((x: any) => <div key={x.grado} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><b>{x.grado}</b><span>{money(x.recaudado)}</span></div>
              <div className="barra"><div style={{ width: `${Math.max(2, (x.recaudado / maxGrado) * 100)}%` }} /></div>
              <small style={{ color: "var(--suave)" }}>{x.alumnos} alumno(s) · deuda {money(x.deuda)} · aforo {x.aforo}</small>
            </div>)}
            {!(d.porGrado ?? []).length && <div className="pie">Sin datos por grado.</div>}
          </div></div>
        </div>

        <div className="rejilla">
          <div className="tarjeta"><h2>Morosidad por antigüedad</h2><div className="cuerpo">
            {(d.morosidadPorTramo ?? []).map((x: any) => <div key={x.tramo} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><b>{x.tramo} días</b><span>{money(x.monto)} · {x.cantidad} cuota(s)</span></div>
              <div className={`barra ${x.tramo === "61+" ? "lleno" : x.tramo === "31-60" ? "casi" : ""}`}><div style={{ width: `${Math.max(2, (x.monto / maxTramo) * 100)}%` }} /></div>
            </div>)}
          </div></div>

          <div className="tarjeta"><h2>Pagos puntuales vs. tardíos</h2><div className="cuerpo">
            <div className="resumen" style={{ marginBottom: 0 }}>
              <div><b>{d.pagos.puntuales}</b><span>Pagos puntuales · {money(d.pagos.montoPuntual)}</span></div>
              <div><b>{d.pagos.tardios}</b><span>Pagos tardíos · {money(d.pagos.montoTardio)}</span></div>
            </div>
            <div className="pie" style={{ marginTop: 12 }}>Se compara la fecha de operación con el vencimiento de la cuota.</div>
          </div></div>
        </div>

        <div className="tarjeta"><h2>Top deudores</h2><table>
          <thead><tr><th>Estudiante</th><th>DNI</th><th>Grado / Aula</th><th>Cuotas vencidas</th><th>Mayor atraso</th><th>Deuda</th></tr></thead>
          <tbody>{(d.topDeudores ?? []).map((x: any) => <tr key={x.estudianteId}>
            <td><b>{x.estudiante}</b></td><td>{x.dni}</td><td>{x.grado} / {x.aula}</td><td>{x.cuotas}</td><td>{x.dias} días</td><td><b>{money(x.monto)}</b></td>
          </tr>)}
            {!(d.topDeudores ?? []).length && <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--suave)" }}>Sin deuda vencida en el filtro.</td></tr>}</tbody></table></div>

        <div className="pie">Corte: {fecha(d.fechaCorte)} · {d.kpi.pagosRegistrados} pago(s) registrados · {d.cuotasVencidasEmitidas} cuota(s) con vencimiento al corte.</div>
      </>)}
    </div>
  </>);
}
