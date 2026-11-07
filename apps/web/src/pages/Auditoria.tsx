import { useEffect, useState } from "react";
import { api } from "../api";

export default function Auditoria() {
  const [f, setF] = useState({ usuario: "", accion: "", resultado: "", desde: "", hasta: "" });
  const [d, setD] = useState<{ total: number; filas: any[] }>({ total: 0, filas: [] });
  const [error, setError] = useState("");
  useEffect(() => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
    api("GET", `/api/auditoria?${qs}`).then(setD).catch((e) => setError(e.message));
  }, [f]);
  const hora = (s: string) => new Date(s).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "medium" });
  return (<>
    <div className="cabecera"><div><h1>Auditoría</h1><div className="miga">Inicio › Auditoría · Registro de acciones</div></div></div>
    <div className="contenido">
      <div className="filtros">
        <input placeholder="DNI del usuario" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })} aria-label="Usuario" />
        <input placeholder="Acción (p. ej. LOGIN)" value={f.accion} onChange={(e) => setF({ ...f, accion: e.target.value.toUpperCase() })} aria-label="Acción" style={{ minWidth: 200 }} />
        <select value={f.resultado} onChange={(e) => setF({ ...f, resultado: e.target.value })} aria-label="Resultado"><option value="">Todos los resultados</option><option value="OK">OK</option><option value="ERROR">Error</option><option value="DENEGADO">Denegado</option></select>
        <input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} aria-label="Desde" style={{ minWidth: 150 }} />
        <input type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} aria-label="Hasta" style={{ minWidth: 150 }} />
      </div>
      {error && <div className="aviso error">{error}</div>}
      <div className="tarjeta"><table>
        <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>IP</th><th>Resultado</th></tr></thead>
        <tbody>{d.filas.map((a) => <tr key={a.id}><td>{hora(a.fecha)}</td><td>{a.usuarioDni ?? "—"}</td><td>{a.accion}</td><td>{a.entidad ? `${a.entidad} ${a.entidadId ?? ""}` : "—"}</td><td>{a.ip ?? "—"}</td>
          <td><span className={`chip ${a.resultado === "OK" ? "verde" : a.resultado === "DENEGADO" ? "naranja" : "rojo"}`}>{a.resultado}</span></td></tr>)}</tbody></table></div>
      <div className="pie">{d.total} registro(s) · se muestran los más recientes</div>
    </div></>);
}
