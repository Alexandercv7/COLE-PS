import { useState } from "react";
import { api } from "../api";

const COLUMNAS = ["dni", "apellidosNombres", "fechaNacimiento", "anio", "grado", "seccion", "estado", "apoderadoDni", "apoderadoNombres", "apoderadoCelular", "parentesco"];

/** CSV simple con cabecera; admite coma o punto y coma. */
function leerCsv(texto: string) {
  const lineas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = (lineas[0] ?? "").includes(";") ? ";" : ",";
  const cab = (lineas[0] ?? "").split(sep).map((c) => c.trim());
  return lineas.slice(1).map((l) => { const v = l.split(sep); return Object.fromEntries(cab.map((c, i) => [c, (v[i] ?? "").trim()])); });
}

export default function Migracion() {
  const [fuente, setFuente] = useState("Excel Secretaría 2026");
  const [filas, setFilas] = useState<any[]>([]);
  const [res, setRes] = useState<any>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function archivo(f?: File) { if (!f) return; setRes(null); setError(""); setFilas(leerCsv(await f.text())); }
  async function ejecutar(simular: boolean) {
    setOcupado(true); setError("");
    try { setRes(await api("POST", "/api/migracion/estudiantes", { fuente, simular, filas })); } catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }
  return (<>
    <div className="cabecera"><div><h1>Carga histórica</h1><div className="miga">Inicio › Carga histórica · Limpieza y migración (RN-10)</div></div></div>
    <div className="contenido">
      <div className="tarjeta"><h2>1. Archivo CSV</h2><div className="cuerpo">
        <p style={{ marginTop: 0 }}>Columnas: <code>{COLUMNAS.join(", ")}</code>. Los datos cargados se marcan como <b>histórico</b> y no se mezclan con la operación 2027.</p>
        <div className="campos"><div className="campo c3"><label>Fuente</label><input value={fuente} onChange={(e) => setFuente(e.target.value)} /></div>
          <div className="campo c3"><label>Archivo</label><input type="file" accept=".csv,text/csv" onChange={(e) => archivo(e.target.files?.[0])} /></div></div>
        <div className="acciones" style={{ marginTop: 14 }}>
          <button className="btn" disabled={!filas.length || ocupado} onClick={() => ejecutar(true)}>Simular (no guarda)</button>
          <button className="btn ok" disabled={!filas.length || ocupado || !res?.simulacion} onClick={() => ejecutar(false)}>Cargar al sistema</button>
        </div>
        {!!filas.length && <div className="pie">{filas.length} fila(s) leídas del archivo. Ejecute primero la simulación.</div>}
      </div></div>
      {error && <div className="aviso error">{error}</div>}
      {res && (<>
        <div className={`aviso ${res.simulacion ? "info" : "ok"}`} style={{ marginTop: 0, marginBottom: 14 }}>{res.simulacion ? "Simulación: no se guardó nada." : `Carga completada (lote ${res.loteId}).`}</div>
        <div className="resumen"><div><b>{res.leidas}</b><span>Filas leídas</span></div><div><b>{res.cargadas}</b><span>Filas {res.simulacion ? "cargables" : "cargadas"}</span></div><div><b>{res.rechazadas}</b><span>Filas rechazadas</span></div><div><b>{res.brechas.sinApoderado + res.brechas.apoderadoIncompleto}</b><span>Sin apoderado válido</span></div></div>
        {!!res.rechazos.length && <div className="tarjeta"><h2>Filas rechazadas</h2><table><thead><tr><th>Fila</th><th>DNI</th><th>Motivo</th></tr></thead><tbody>{res.rechazos.map((r: any, i: number) => <tr key={i}><td>{r.fila}</td><td>{r.dni || "—"}</td><td>{r.motivo}</td></tr>)}</tbody></table></div>}
      </>)}
    </div></>);
}
