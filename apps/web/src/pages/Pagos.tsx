import { useEffect, useMemo, useState } from "react";
import { api, type Usuario } from "../api";

const money = (v: unknown) => `S/ ${Number(v ?? 0).toFixed(2)}`;
const fecha = (v: string) => (v ? v.split("-").reverse().join("/") : "-");
const nombreConcepto = (c: any) => (c.concepto === "CUOTA" ? `Cuota ${String(c.numero).padStart(2, "0")}` : c.concepto === "MATRICULA" ? "Matrícula" : "Pack de Módulos");

export default function Pagos({ usuario }: { usuario: Usuario }) {
  const [matriculas, setMatriculas] = useState<any[]>([]);
  const [matriculaId, setMatriculaId] = useState<string>("");
  const [ec, setEc] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [fechaSistema, setFechaSistema] = useState(new Date().toISOString().slice(0, 10));
  const [form, setForm] = useState({ cuotaId: "", fechaOperacion: "", banco: "BCP", nroOperacion: "", monto: "", voucherUrl: "", hermanos: "1" });
  const [sim, setSim] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const puedeGestionar = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"].includes(usuario.rol);

  useEffect(() => {
    api("GET", "/api/catalogo").then((c) => {
      const f = c.parametros?.fechaSistema ?? new Date().toISOString().slice(0, 10);
      setFechaSistema(f);
      setForm((x) => ({ ...x, fechaOperacion: x.fechaOperacion || f }));
    }).catch(() => {});
    api("GET", "/api/matriculas?estado=CONFIRMADA").then((r) => setMatriculas(r.filas ?? [])).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!matriculaId) { setEc(null); setHistorial([]); return; }
    setError("");
    api("GET", `/api/matriculas/${matriculaId}/estado-cuenta`).then(setEc).catch((e) => setError(e.message));
    api("GET", `/api/pagos?matriculaId=${matriculaId}`).then((r) => setHistorial(r.filas ?? [])).catch(() => {});
  }, [matriculaId]);

  const cuotasPendientes = useMemo(
    () => (ec?.cuotas ?? []).filter((c: any) => c.estado !== "PAGADA" && Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado) > 0),
    [ec],
  );

  useEffect(() => {
    if (!form.cuotaId || !form.fechaOperacion) { setSim(null); return; }
    const t = setTimeout(() => {
      api("POST", "/api/pagos/simular", {
        cuotaId: Number(form.cuotaId), fechaOperacion: form.fechaOperacion, hermanos: Number(form.hermanos),
      }).then((r) => {
        setSim(r);
        setForm((x) => ({ ...x, monto: String(r.montoNeto) }));
      }).catch((e) => setSim({ error: e.message }));
    }, 200);
    return () => clearTimeout(t);
  }, [form.cuotaId, form.fechaOperacion, form.hermanos]);

  async function registrar() {
    setOcupado(true); setError(""); setMsg("");
    try {
      const r = await api("POST", "/api/pagos", {
        cuotaId: Number(form.cuotaId), fechaOperacion: form.fechaOperacion, banco: form.banco,
        nroOperacion: form.nroOperacion.trim(), monto: Number(form.monto),
        voucherUrl: form.voucherUrl.trim() || undefined, hermanos: Number(form.hermanos),
      });
      setMsg(`Pago registrado y conciliado. Comprobante ${r.codigo}. Descuento aplicado: ${money(r.descuento)}.`);
      setForm((x) => ({ ...x, cuotaId: "", nroOperacion: "", monto: "", voucherUrl: "" }));
      setSim(null);
      if (matriculaId) {
        const [nuevoEc, nuevoHist] = await Promise.all([
          api("GET", `/api/matriculas/${matriculaId}/estado-cuenta`),
          api("GET", `/api/pagos?matriculaId=${matriculaId}`),
        ]);
        setEc(nuevoEc); setHistorial(nuevoHist.filas ?? []);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  const seleccion = matriculas.find((m) => String(m.id) === matriculaId);
  const totales = (ec?.cuotas ?? []).reduce((a: any, c: any) => {
    const saldo = Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado));
    return { base: a.base + Number(c.montoBase), pagado: a.pagado + Number(c.montoPagado), saldo: a.saldo + saldo, descuento: a.descuento + Number(c.descuento) };
  }, { base: 0, pagado: 0, saldo: 0, descuento: 0 });

  return (<>
    <div className="cabecera">
      <div><h1>Pagos y Descuentos</h1><div className="miga">Inicio &gt; Pagos y Descuentos &gt; Conciliación de vouchers</div></div>
    </div>
    <div className="contenido">
      <div className="tarjeta"><h2>Estado de cuenta del estudiante</h2><div className="cuerpo">
        <div className="campos">
          <div className="campo c6"><label>Matrícula confirmada</label>
            <select value={matriculaId} onChange={(e) => setMatriculaId(e.target.value)}>
              <option value="">Seleccione estudiante / matrícula</option>
              {matriculas.map((m) => <option key={m.id} value={m.id}>{m.estudiante} — {m.grado} / {m.aula} — DNI {m.dni}</option>)}
            </select>
          </div>
        </div>
        {seleccion && <div className="pie" style={{ marginTop: 8 }}>Matrícula #{seleccion.id} · {seleccion.estudiante} · {seleccion.grado} / {seleccion.aula}</div>}
      </div></div>

      {error && <div className="aviso error">{error}</div>}
      {msg && <div className="aviso ok">{msg}</div>}

      {ec && (<>
        <div className="resumen">
          <div><b>{money(totales.base)}</b><span>Total emitido</span></div>
          <div><b>{money(totales.pagado)}</b><span>Pagado</span></div>
          <div><b>{money(totales.descuento)}</b><span>Descuentos aplicados</span></div>
          <div><b>{money(totales.saldo)}</b><span>Saldo pendiente</span></div>
        </div>

        <div className="tarjeta"><h2>Cuotas y obligaciones</h2><table>
          <thead><tr><th>Concepto</th><th>Vencimiento</th><th>Monto base</th><th>Descuento</th><th>Pagado</th><th>Saldo</th><th>Estado</th></tr></thead>
          <tbody>{ec.cuotas.map((c: any) => {
            const saldo = Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado));
            return <tr key={c.id}>
              <td><b>{nombreConcepto(c)}</b></td><td>{fecha(c.vencimiento)}</td><td>{money(c.montoBase)}</td>
              <td>{money(c.descuento)}</td><td>{money(c.montoPagado)}</td><td><b>{money(saldo)}</b></td>
              <td><span className={`chip ${c.estado === "PAGADA" ? "verde" : saldo > 0 ? "naranja" : ""}`}>{c.estado}</span></td>
            </tr>;
          })}</tbody></table></div>

        {puedeGestionar && <div className="tarjeta"><h2>Registrar y conciliar pago</h2><div className="cuerpo">
          <div className="campos">
            <div className="campo c3"><label>Concepto / cuota</label>
              <select value={form.cuotaId} onChange={(e) => setForm({ ...form, cuotaId: e.target.value, monto: "" })}>
                <option value="">Seleccione una cuota pendiente</option>
                {cuotasPendientes.map((c: any) => <option key={c.id} value={c.id}>{nombreConcepto(c)} — vence {fecha(c.vencimiento)} — {money(c.montoBase)}</option>)}
              </select>
            </div>
            <div className="campo c3"><label>Fecha de operación</label><input type="date" value={form.fechaOperacion} onChange={(e) => setForm({ ...form, fechaOperacion: e.target.value })} /></div>
            <div className="campo c3"><label>Banco / cuenta</label><select value={form.banco} onChange={(e) => setForm({ ...form, banco: e.target.value })}><option value="BCP">BCP 570-35858084-0-39</option><option value="BBVA">BBVA 0011-0814-0217988018</option></select></div>
            <div className="campo c3"><label>Número de operación</label><input value={form.nroOperacion} onChange={(e) => setForm({ ...form, nroOperacion: e.target.value })} placeholder="Ej. 00123456" /></div>
            <div className="campo c3"><label>Hermanos en la institución</label><select value={form.hermanos} onChange={(e) => setForm({ ...form, hermanos: e.target.value })}><option value="1">1 (sin descuento)</option><option value="2">2 (20 %)</option><option value="3">3 o más (50 %)</option></select></div>
            <div className="campo c3"><label>Monto pagado (S/)</label><input type="number" step="0.01" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} /></div>
            <div className="campo c6"><label>URL del voucher (opcional)</label><input value={form.voucherUrl} onChange={(e) => setForm({ ...form, voucherUrl: e.target.value })} placeholder="https://... (si no se adjunta, queda pendiente de evidencia)" /></div>
          </div>

          {sim && !sim.error && <div className="aviso info" style={{ marginTop: 14 }}>
            <b>Cálculo del beneficio:</b> {sim.descripcionDescuento}<br />
            Monto base {money(sim.montoBase)} − descuento {money(sim.descuento)} = <b>neto {money(sim.montoNeto)}</b>.
            {sim.tipoDescuento && <span className="chip verde" style={{ marginLeft: 8 }}>{sim.tipoDescuento}</span>}
          </div>}
          {sim?.error && <div className="aviso error">{sim.error}</div>}

          <div className="acciones" style={{ marginTop: 14 }}>
            <button className="btn primario" disabled={ocupado || !form.cuotaId || !form.nroOperacion || !form.monto} onClick={registrar}>Registrar y conciliar pago</button>
            <span className="pie">Fecha del sistema: {fecha(fechaSistema)}. El monto debe coincidir con el neto esperado.</span>
          </div>
        </div></div>}

        <div className="tarjeta"><h2>Historial de pagos</h2><table>
          <thead><tr><th>Fecha</th><th>Concepto</th><th>Operación</th><th>Monto</th><th>Descuento</th><th>Neto</th><th>Estado</th></tr></thead>
          <tbody>{historial.map((p: any) => <tr key={p.id}>
            <td>{fecha(p.fechaOperacion)}</td><td>{p.concepto === "CUOTA" ? `Cuota ${String(p.numero).padStart(2, "0")}` : p.concepto}</td>
            <td>{p.nroOperacion}</td><td>{money(p.montoPagado)}</td><td>{money(p.descuento)}</td><td>{money(p.montoNeto)}</td>
            <td><span className={`chip ${p.estado === "VALIDADO" ? "verde" : "naranja"}`}>{p.estado === "VALIDADO" ? "Validado" : "Pendiente"}</span></td>
          </tr>)}
          {!historial.length && <tr><td colSpan={7} style={{ textAlign: "center", color: "var(--suave)" }}>Sin pagos registrados para esta matrícula.</td></tr>}</tbody></table></div>
      </>)}
    </div>
  </>);
}
