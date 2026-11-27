import { useEffect, useMemo, useState } from "react";
import { api, type Usuario } from "../api";
import { IconoBuscar, Kpi, Vacio, fecha, inicialesNombre, money, pct, quitaTildes } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";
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
  const [buscar, setBuscar] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [indice, setIndice] = useState(0);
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

  const coincidencias = useMemo(() => {
    const q = quitaTildes(buscar.trim());
    const lista = q ? matriculas.filter((m) => quitaTildes(`${m.estudiante} ${m.dni} ${m.grado} ${m.aula}`).includes(q)) : matriculas;
    return lista;
  }, [matriculas, buscar]);
  const visibles = coincidencias.slice(0, 8);
  function elegir(m: any) { setMatriculaId(String(m.id)); setAbierto(false); setBuscar(""); setIndice(0); setMsg(""); }
  function teclas(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setAbierto(true); setIndice((i) => Math.min(visibles.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndice((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && abierto && visibles[indice]) { e.preventDefault(); elegir(visibles[indice]); }
    else if (e.key === "Escape") setAbierto(false);
  }
  const hoy = fechaSistema;
  const proxima = (ec?.cuotas ?? []).find((c: any) => Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado)) > 0 && c.estado !== "PAGADA");
  const seleccion = matriculas.find((m) => String(m.id) === matriculaId);
  const totales = (ec?.cuotas ?? []).reduce((a: any, c: any) => {
    const saldo = Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado));
    return { base: a.base + Number(c.montoBase), pagado: a.pagado + Number(c.montoPagado), saldo: a.saldo + saldo, descuento: a.descuento + Number(c.descuento) };
  }, { base: 0, pagado: 0, saldo: 0, descuento: 0 });

  const concepto = (v: string, n?: number) => (v === "CUOTA" ? `Cuota ${String(n ?? 0).padStart(2, "0")}` : v === "MATRICULA" ? "Matrícula" : v === "PACK_MODULOS" ? "Pack de Módulos" : v);
  const hojas = (): Hoja[] => !ec || !seleccion ? [] : [
    { nombre: "Estado de cuenta", columnas: [{ titulo: "Estudiante", ancho: 34 }, { titulo: "DNI" }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula" }, { titulo: "Concepto", ancho: 18 }, { titulo: "Vencimiento", tipo: "fecha", ancho: 14 }, { titulo: "Monto base", tipo: "moneda" }, { titulo: "Descuento", tipo: "moneda" }, { titulo: "Pagado", tipo: "moneda" }, { titulo: "Saldo", tipo: "moneda" }, { titulo: "Estado" }],
      filas: ec.cuotas.map((c: any) => { const saldo = Math.max(0, Number(c.montoBase) - Number(c.descuento) - Number(c.montoPagado)); return [seleccion.estudiante, seleccion.dni, seleccion.grado, seleccion.aula, concepto(c.concepto, c.numero), c.vencimiento, Number(c.montoBase), Number(c.descuento), Number(c.montoPagado), saldo, c.estado === "PAGADA" ? "Pagada" : saldo > 0 && c.vencimiento < hoy ? "Vencida" : "Pendiente"]; }) },
    { nombre: "Historial de pagos", columnas: [{ titulo: "Fecha de operación", tipo: "fecha", ancho: 18 }, { titulo: "Concepto", ancho: 18 }, { titulo: "N.° de operación", ancho: 20 }, { titulo: "Banco" }, { titulo: "Monto", tipo: "moneda" }, { titulo: "Descuento", tipo: "moneda" }, { titulo: "Neto", tipo: "moneda" }, { titulo: "Estado", ancho: 22 }],
      filas: historial.map((p: any) => [p.fechaOperacion, concepto(p.concepto, p.numero), p.nroOperacion, p.banco ?? "", Number(p.montoPagado), Number(p.descuento), Number(p.montoNeto), p.estado === "VALIDADO" ? "Validado" : "Pendiente de evidencia"]) },
  ];
  const avance = pct(totales.pagado, totales.base - totales.descuento);
  return (<>
    <div className="cabecera">
      <div><h1>Pagos y Descuentos</h1><div className="miga">Inicio &gt; Pagos y Descuentos &gt; Conciliación de vouchers</div></div>
      {ec && seleccion && <AccionesReporte archivo={`estado-de-cuenta-${seleccion.dni}`} hojas={hojas} />}
    </div>
    <div className="contenido">
      <CabeceraImpresion titulo="Estado de cuenta del estudiante · 2027" detalle={seleccion && [seleccion.estudiante, `DNI ${seleccion.dni}`, `${seleccion.grado} · Aula ${seleccion.aula}`, `Matrícula N.° ${seleccion.id}`]} />
      <section className="panel" style={{ overflow: "visible" }}><header><h2>{seleccion ? "Estudiante seleccionado" : "¿De qué estudiante es el pago?"}</h2><small>Solo matrículas confirmadas</small></header><div className="cuerpo">
        {seleccion ? (
          <div className="elegido">
            <span className="ini" aria-hidden="true">{inicialesNombre(seleccion.estudiante)}</span>
            <div><h3>{seleccion.estudiante}</h3><small>{seleccion.grado} · Aula {seleccion.aula} · DNI {seleccion.dni} · Matrícula #{seleccion.id}</small></div>
            <div className="acciones"><button className="btn suave" onClick={() => { setMatriculaId(""); setMsg(""); setError(""); }}>Cambiar estudiante</button></div>
          </div>
        ) : (
          <div className="picker">
            <div className="buscador" style={{ maxWidth: "none" }}><IconoBuscar />
              <input role="combobox" aria-expanded={abierto} aria-controls="lista-est" aria-autocomplete="list" placeholder="Escriba el nombre, DNI o aula del estudiante" value={buscar}
                onChange={(e) => { setBuscar(e.target.value); setAbierto(true); setIndice(0); }} onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 150)} onKeyDown={teclas} /></div>
            {abierto && <ul id="lista-est" role="listbox">
              {visibles.map((m, i) => <li key={m.id} role="option" aria-selected={i === indice} onMouseDown={(e) => { e.preventDefault(); elegir(m); }} onMouseEnter={() => setIndice(i)}>
                <span className="ini" aria-hidden="true">{inicialesNombre(m.estudiante)}</span><div><b>{m.estudiante}</b><small>{m.grado} · Aula {m.aula} · DNI {m.dni}</small></div></li>)}
              {!visibles.length && <li className="mas" role="option" aria-selected="false">Ningún estudiante coincide con “{buscar}”.</li>}
              {coincidencias.length > visibles.length && <li className="mas" role="presentation">y {coincidencias.length - visibles.length} más: siga escribiendo para acotar.</li>}
            </ul>}
          </div>
        )}
      </div></section>

      {error && <div className="aviso error" role="alert">{error}</div>}
      {msg && <div className="aviso ok" role="status">{msg}</div>}

      {!ec && !seleccion && <section className="panel"><Vacio bien={false} titulo="Elija un estudiante para ver su estado de cuenta" texto="Aquí aparecerán sus cuotas, el historial de pagos y el formulario para registrar un pago." /></section>}

      {ec && (<>
        <div className="kpis">
          <Kpi etiqueta="Total emitido" valor={money(totales.base)} />
          <Kpi etiqueta="Pagado" valor={money(totales.pagado)} tono="bien" avance={avance} nota={`${avance} % de lo exigible`} />
          <Kpi etiqueta="Descuentos aplicados" valor={money(totales.descuento)} />
          <Kpi etiqueta="Saldo pendiente" valor={money(totales.saldo)} tono={totales.saldo > 0 ? undefined : "bien"} nota={proxima ? `Próxima: ${nombreConcepto(proxima)} · vence ${fecha(proxima.vencimiento)}` : "Sin saldo por pagar"} />
        </div>

        <div className="pagos-grid">
          <div>
            <section className="panel"><header><h2>Cuotas y obligaciones</h2><small>{ec.cuotas.length} concepto(s)</small></header><table>
              <thead><tr><th>Concepto</th><th>Vence</th><th className="num">Base</th><th className="num">Dscto.</th><th>Pagado</th><th className="num">Saldo</th><th>Estado</th></tr></thead>
              <tbody>{ec.cuotas.map((c: any) => {
                const neto = Math.max(0, Number(c.montoBase) - Number(c.descuento));
                const saldo = Math.max(0, neto - Number(c.montoPagado));
                const vencida = saldo > 0 && c.vencimiento < hoy;
                return <tr key={c.id} className={proxima?.id === c.id ? "proxima" : ""}>
                  <td className="nw"><b>{nombreConcepto(c)}</b></td><td className="nw">{fecha(c.vencimiento)}</td><td className="num">{money(c.montoBase)}</td>
                  <td className="num">{Number(c.descuento) > 0 ? money(c.descuento) : "—"}</td>
                  <td><div className="cuota-prog"><div className="mini"><i style={{ width: `${pct(Number(c.montoPagado), neto)}%` }} /></div><span>{money(c.montoPagado)}</span></div></td>
                  <td className="num"><b>{money(saldo)}</b></td>
                  <td><span className={`chip ${c.estado === "PAGADA" ? "verde" : vencida ? "rojo" : saldo > 0 ? "naranja" : ""}`}>{c.estado === "PAGADA" ? "Pagada" : vencida ? "Vencida" : "Pendiente"}</span></td>
                </tr>;
              })}</tbody></table></section>

            <section className="panel"><header><h2>Historial de pagos</h2><small>{historial.length} pago(s)</small></header>
              {historial.length ? <table>
                <thead><tr><th>Fecha</th><th>Concepto</th><th>Operación</th><th className="num">Monto</th><th className="num">Dscto.</th><th className="num">Neto</th><th>Estado</th></tr></thead>
                <tbody>{historial.map((p: any) => <tr key={p.id}>
                  <td className="nw">{fecha(p.fechaOperacion)}</td><td className="nw">{p.concepto === "CUOTA" ? `Cuota ${String(p.numero).padStart(2, "0")}` : p.concepto === "MATRICULA" ? "Matrícula" : p.concepto === "PACK_MODULOS" ? "Pack de Módulos" : p.concepto}</td>
                  <td className="nw">{p.nroOperacion}</td><td className="num">{money(p.montoPagado)}</td><td className="num">{Number(p.descuento) > 0 ? money(p.descuento) : "—"}</td><td className="num"><b>{money(p.montoNeto)}</b></td>
                  <td><span className={`chip ${p.estado === "VALIDADO" ? "verde" : "naranja"}`}>{p.estado === "VALIDADO" ? "Validado" : "Pendiente de evidencia"}</span></td>
                </tr>)}</tbody></table>
                : <Vacio bien={false} titulo="Aún no hay pagos registrados" texto="Cuando se concilie el primero, aparecerá aquí." />}
            </section>
          </div>

          {puedeGestionar && <aside className="lateral"><section className="panel"><header><h2>Registrar pago</h2><small>Se concilia al guardar</small></header><div className="cuerpo">
            <div className="form-pago">
              <div className="campo completo"><label htmlFor="p-cuota">Cuota a pagar</label>
                <select id="p-cuota" value={form.cuotaId} onChange={(e) => setForm({ ...form, cuotaId: e.target.value, monto: "" })}>
                  <option value="">Seleccione una cuota pendiente</option>
                  {cuotasPendientes.map((c: any) => <option key={c.id} value={c.id}>{nombreConcepto(c)} — vence {fecha(c.vencimiento)} — {money(c.montoBase)}</option>)}
                </select></div>
              <div className="campo"><label htmlFor="p-fecha">Fecha de operación</label><input id="p-fecha" type="date" value={form.fechaOperacion} onChange={(e) => setForm({ ...form, fechaOperacion: e.target.value })} /></div>
              <div className="campo"><label htmlFor="p-herm">Hermanos en el colegio</label><select id="p-herm" value={form.hermanos} onChange={(e) => setForm({ ...form, hermanos: e.target.value })}><option value="1">1 (sin descuento)</option><option value="2">2 (20 %)</option><option value="3">3 o más (50 %)</option></select></div>
              <div className="campo"><label htmlFor="p-banco">Banco / cuenta</label><select id="p-banco" value={form.banco} onChange={(e) => setForm({ ...form, banco: e.target.value })}><option value="BCP">BCP 570-35858084-0-39</option><option value="BBVA">BBVA 0011-0814-0217988018</option></select></div>
              <div className="campo"><label htmlFor="p-op">N.° de operación</label><input id="p-op" value={form.nroOperacion} onChange={(e) => setForm({ ...form, nroOperacion: e.target.value })} placeholder="Ej. 00123456" /></div>
              <div className="campo completo"><label htmlFor="p-monto">Monto pagado (S/)</label><input id="p-monto" type="number" step="0.01" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} /></div>
              <div className="campo completo"><label htmlFor="p-url">URL del voucher (opcional)</label><input id="p-url" value={form.voucherUrl} onChange={(e) => setForm({ ...form, voucherUrl: e.target.value })} placeholder="https://… Sin voucher queda pendiente de evidencia" /></div>
            </div>

            {sim && !sim.error && <div className="aviso info" style={{ marginTop: 14 }}>
              {sim.descripcionDescuento}<br />
              Base {money(sim.montoBase)} − descuento {money(sim.descuento)} = <b>neto {money(sim.montoNeto)}</b>
              {sim.tipoDescuento && <span className="chip verde" style={{ marginLeft: 8 }}>{sim.tipoDescuento}</span>}
            </div>}
            {sim?.error && <div className="aviso error" role="alert">{sim.error}</div>}

            <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
              <button className="btn primario" disabled={ocupado || !form.cuotaId || !form.nroOperacion || !form.monto} onClick={registrar}>{ocupado ? "Registrando…" : "Registrar y conciliar pago"}</button>
              <span className="pie" style={{ margin: 0 }}>Fecha del sistema: {fecha(fechaSistema)}. El monto debe coincidir con el neto esperado.</span>
            </div>
          </div></section></aside>}
        </div>
      </>)}
    </div>
  </>);
}
