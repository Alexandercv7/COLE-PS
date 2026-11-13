import { useEffect, useState } from "react";
import { api } from "../api";

const money = (v: unknown) => `S/ ${Number(v ?? 0).toFixed(2)}`;
const fecha = (v: string) => (v ? v.split("-").reverse().join("/") : "-");

export default function Deudas() {
  const [d, setD] = useState<any>(null);
  const [catalogo, setCatalogo] = useState<any>(null);
  const [fechaCorte, setFechaCorte] = useState("");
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
    if (!fechaCorte) return;
    let activo = true;
    const qs = new URLSearchParams({ fechaCorte, ...(gradoId ? { gradoId } : {}), ...(aulaId ? { aulaId } : {}), ...(tramo ? { tramo } : {}) }).toString();
    api("GET", `/api/deudas?${qs}`)
      .then((r) => { if (activo) setD(r); })
      .catch((e) => { if (activo) setError(e.message); });
    return () => { activo = false; };
  }, [fechaCorte, gradoId, aulaId, tramo]);

  const aulas = (catalogo?.aulas ?? []).filter((a: any) => !gradoId || String(a.gradoId) === gradoId);
  const maxTramo = Math.max(1, ...(d?.resumen?.porTramo ?? []).map((x: any) => x.monto));

  return (<>
    <div className="cabecera">
      <div><h1>Deudas y Morosidad</h1><div className="miga">Inicio &gt; Deudas y Morosidad &gt; Cuotas vencidas y antigüedad</div></div>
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
        <select value={tramo} onChange={(e) => setTramo(e.target.value)} aria-label="Tramo">
          <option value="">Todos los tramos</option><option value="1-30">1 a 30 días</option><option value="31-60">31 a 60 días</option><option value="61+">61 días o más</option>
        </select>
      </div>
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="resumen">
          <div><b>{money(d.resumen.totalVencido)}</b><span>Deuda vencida al {fecha(d.fechaCorte)}</span></div>
          <div><b>{d.resumen.cuotasVencidas}</b><span>Cuotas vencidas</span></div>
          <div><b>{d.resumen.estudiantes}</b><span>Estudiantes con deuda</span></div>
          <div><b>{d.resumen.promedioDias} días</b><span>Antigüedad promedio</span></div>
        </div>

        <div className="rejilla">
          <div className="tarjeta"><h2>Antigüedad de la deuda</h2><div className="cuerpo">
            {(d.resumen.porTramo ?? []).map((t: any) => <div key={t.tramo} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><b>{t.tramo} días</b><span>{money(t.monto)} · {t.cantidad} cuota(s)</span></div>
              <div className={`barra ${t.tramo === "61+" ? "lleno" : t.tramo === "31-60" ? "casi" : ""}`}><div style={{ width: `${Math.max(2, (t.monto / maxTramo) * 100)}%` }} /></div>
            </div>)}
          </div></div>
          <div className="tarjeta"><h2>Deuda por grado</h2><table>
            <thead><tr><th>Grado</th><th>Cuotas</th><th>Monto</th></tr></thead>
            <tbody>{(d.resumen.porGrado ?? []).map((g: any) => <tr key={g.grado}><td>{g.grado}</td><td>{g.cantidad}</td><td><b>{money(g.monto)}</b></td></tr>)}
              {!(d.resumen.porGrado ?? []).length && <tr><td colSpan={3} style={{ textAlign: "center", color: "var(--suave)" }}>Sin deuda en el filtro.</td></tr>}</tbody></table>
          </div>
        </div>

        <div className="tarjeta"><h2>Detalle de cuotas vencidas</h2><table>
          <thead><tr><th>Estudiante</th><th>DNI</th><th>Grado / Aula</th><th>Concepto</th><th>Vencimiento</th><th>Días</th><th>Saldo</th><th>Tramo</th></tr></thead>
          <tbody>{d.filas.map((f: any) => <tr key={f.cuotaId}>
            <td><b>{f.estudiante}</b></td><td>{f.dni}</td><td>{f.grado} / {f.aula}</td>
            <td>{f.concepto === "CUOTA" ? `Cuota ${String(f.numero).padStart(2, "0")}` : f.concepto}</td>
            <td>{fecha(f.vencimiento)}</td><td>{f.diasAtraso}</td><td><b>{money(f.saldo)}</b></td>
            <td><span className={`chip ${f.tramo === "61+" ? "rojo" : f.tramo === "31-60" ? "naranja" : ""}`}>{f.tramo}</span></td>
          </tr>)}
            {!d.filas.length && <tr><td colSpan={8} style={{ textAlign: "center", color: "var(--suave)" }}>No hay cuotas vencidas con los filtros seleccionados.</td></tr>}</tbody></table></div>
      </>)}
    </div>
  </>);
}
