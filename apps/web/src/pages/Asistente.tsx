import { useEffect, useRef, useState } from "react";
import { api } from "../api";

interface Mensaje {
  rol: "user" | "assistant";
  texto: string;
  herramientas?: string[];
  datos?: any;
}

export default function Asistente() {
  const [estado, setEstado] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [mensajes, setMensajes] = useState<Mensaje[]>([
    { rol: "assistant", texto: "Hola. Soy el asistente del SGP-MPS 2027. Puedo consultar deudores, recaudación, morosidad, comparar periodos o generar un reporte. ¿Qué necesitas?" },
  ]);
  const [pregunta, setPregunta] = useState("");
  const [fechaCorte, setFechaCorte] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const fin = useRef<HTMLDivElement>(null);

  const cargarHistorial = () => api("GET", "/api/ia/historial").then((r) => setHistorial(r.filas ?? [])).catch(() => {});

  useEffect(() => {
    api("GET", "/api/ia/estado").then((e) => {
      setEstado(e);
      setFechaCorte((f) => f || e.fechaSistema || new Date().toISOString().slice(0, 10));
    }).catch((e) => setError(e.message));
    cargarHistorial();
  }, []);

  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensajes, cargando]);

  async function enviar(texto?: string) {
    const p = (texto ?? pregunta).trim();
    if (!p || cargando) return;
    setPregunta("");
    setError("");
    setMensajes((m) => [...m, { rol: "user", texto: p }]);
    setCargando(true);
    try {
      const r = await api("POST", "/api/ia/consultar", { pregunta: p, fechaCorte });
      setMensajes((m) => [...m, { rol: "assistant", texto: r.respuesta, herramientas: r.herramientas, datos: r.datos }]);
      cargarHistorial();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }

  return (<>
    <div className="cabecera">
      <div><h1>Asistente IA</h1><div className="miga">Inicio &gt; Asistente IA &gt; Consultas en lenguaje natural</div></div>
      <div className="acciones">
        <span className="chip verde">Modo local · sin IA externa</span>
      </div>
    </div>
    <div className="contenido">
      <div className="rejilla">
        <div className="tarjeta"><h2>CONSULTA</h2><div className="cuerpo">
          <div className="aviso info" style={{ marginTop: 0 }}>
            {estado?.mensaje ?? "Modo local activo: responde con herramientas autorizadas y no requiere API key."}
          </div>
          <div className="chat">
            {mensajes.map((m, i) => (
              <div key={i} className={`msg ${m.rol}`}>
                <div>{m.texto}</div>
                {!!m.herramientas?.length && <div className="meta">Herramientas: {m.herramientas.join(", ")}</div>}
                {m.datos && <details className="meta"><summary>Ver datos de la consulta</summary><pre className="json">{JSON.stringify(m.datos, null, 2)}</pre></details>}
              </div>
            ))}
            {cargando && <div className="msg assistant">Consultando las herramientas autorizadas…</div>}
            <div ref={fin} />
          </div>
          {error && <div className="aviso error">{error}</div>}
          <div className="chat-input">
            <input value={pregunta} onChange={(e) => setPregunta(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") enviar(); }} placeholder="Escribe una pregunta sobre recaudación, deudas o morosidad" />
            <button className="btn primario" disabled={cargando || !pregunta.trim()} onClick={() => enviar()}>Enviar</button>
          </div>
          <div className="filtros" style={{ marginTop: 10 }}>
            <input type="date" value={fechaCorte} onChange={(e) => setFechaCorte(e.target.value)} aria-label="Fecha de corte" />
          </div>
          <div className="sugerencias">
            {(estado?.ejemplos ?? []).map((e: string) => <button key={e} onClick={() => enviar(e)}>{e}</button>)}
          </div>
        </div></div>

        <div>
          <div className="tarjeta"><h2>HERRAMIENTAS AUTORIZADAS</h2><div className="cuerpo">
            <p style={{ marginTop: 0, fontSize: 12, color: "var(--suave)" }}>El asistente no ejecuta SQL libre. Solo usa estas herramientas y devuelve datos de la base.</p>
            {(estado?.herramientas ?? []).map((h: any) => <div key={h.nombre} style={{ padding: "7px 0", borderTop: "1px solid #e6ebf3" }}>
              <b style={{ fontSize: 12, color: "var(--azul)" }}>{h.nombre}</b>
              <div className="pie" style={{ marginTop: 2 }}>{h.descripcion}</div>
            </div>)}
          </div></div>

          <div className="tarjeta"><h2>PROVEEDORES</h2><div className="cuerpo">
            {(estado?.proveedores ?? []).map((p: any) => <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 12 }}>
              <span>{p.nombre}</span><span className={`chip ${p.disponible ? "verde" : ""}`}>{p.disponible ? "Activo" : "Pendiente"}</span>
            </div>)}
            <div className="pie" style={{ marginTop: 8 }}>Los proveedores externos requieren API Key y quedan pendientes de credenciales.</div>
          </div></div>

          <div className="tarjeta"><h2>HISTORIAL RECIENTE</h2><div className="cuerpo">
            {historial.slice(0, 6).map((h) => <div key={h.id} style={{ padding: "7px 0", borderTop: "1px solid #e6ebf3" }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{h.pregunta}</div>
              <div className="pie" style={{ marginTop: 2 }}>{(h.herramientas ?? []).join(", ") || "Sin herramienta"} · {h.modo}</div>
            </div>)}
            {!historial.length && <div className="pie">Sin consultas registradas.</div>}
          </div></div>
        </div>
      </div>
    </div>
  </>);
}
