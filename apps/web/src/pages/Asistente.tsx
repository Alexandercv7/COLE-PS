import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, type Usuario } from "../api";
import ResultadoIA, { NOMBRE_HERRAMIENTA } from "../components/ResultadoIA";
import PreguntasRapidas from "../components/PreguntasRapidas";

interface Mensaje {
  rol: "user" | "assistant";
  texto: string;
  id?: number;
  fechaCorte?: string;
  fuente?: any;
  herramientas?: string[];
  datos?: any;
  modo?: string;
  proveedor?: string;
  aviso?: string;
  feedback?: 1 | -1;
  feedbackEnviado?: boolean;
  feedbackComentario?: string;
}

const PROVEEDORES = [
  { id: "LOCAL", nombre: "Modo local", modelo: "", endpoint: "" },
  { id: "OPENAI", nombre: "OpenAI", modelo: "gpt-4o-mini", endpoint: "https://api.openai.com/v1" },
  { id: "OPENROUTER", nombre: "OpenRouter", modelo: "openai/gpt-4o-mini", endpoint: "https://openrouter.ai/api/v1" },
  { id: "GROQ", nombre: "Groq", modelo: "llama-3.3-70b-versatile", endpoint: "https://api.groq.com/openai/v1" },
  { id: "DEEPSEEK", nombre: "DeepSeek", modelo: "deepseek-flash", endpoint: "https://api.deepseek.com" },
  { id: "GEMINI", nombre: "Google Gemini", modelo: "gemini-3.8-flash", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai" },
];

export default function Asistente({ usuario }: { usuario: Usuario }) {
  const [estado, setEstado] = useState<any>(null);
  const [config, setConfig] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [mensajes, setMensajes] = useState<Mensaje[]>([
    { rol: "assistant", texto: "Hola, soy el asistente del SGP-MPS 2027. Pregúnteme por alumnos, deudas, recaudación o morosidad; para un alumno en particular, escriba su DNI o código exacto. Si no indica una fecha, uso la fecha del sistema." },
  ]);
  const [pregunta, setPregunta] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [feedbackAbierto, setFeedbackAbierto] = useState<number | null>(null);
  const [comentarioFeedback, setComentarioFeedback] = useState<Record<number, string>>({});
  const [configForm, setConfigForm] = useState({ proveedor: "LOCAL", modelo: "", endpoint: "", apiKey: "", activo: true });
  const [configMsg, setConfigMsg] = useState("");
  const [configError, setConfigError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [probando, setProbando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const esGestor = ["DIRECCION", "PROMOTORIA"].includes(usuario.rol);
  const claveDeEsteProveedor = !!config?.tieneApiKey && config?.proveedor === configForm.proveedor;

  const cargarEstado = () => api("GET", "/api/ia/estado").then(setEstado).catch((e) => setError(e.message));

  const cargarConfig = () => {
    if (!esGestor) return;
    api("GET", "/api/ia/config").then((r) => {
      setConfig(r.config);
      if (r.config) {
        setConfigForm({
          proveedor: r.config.proveedor, modelo: r.config.modelo ?? "",
          endpoint: r.config.endpoint ?? "", apiKey: "", activo: r.config.activo,
        });
      }
    }).catch(() => {});
  };

  const cargarHistorial = () => api("GET", "/api/ia/historial").then((r) => setHistorial(r.filas ?? [])).catch(() => {});

  useEffect(() => {
    cargarEstado();
    cargarConfig();
    cargarHistorial();
  }, []);

  useEffect(() => { fin.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [mensajes, cargando]);

  useEffect(() => {
    if (location.hash !== "#configurar-ia") return;
    const t = setTimeout(() => {
      document.getElementById("configurar-ia")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    return () => clearTimeout(t);
  }, [location.hash]);

  async function enviar(texto?: string) {
    const p = (texto ?? pregunta).trim();
    if (!p || cargando) return;
    setPregunta("");
    setError("");
    setMensajes((m) => [...m, { rol: "user", texto: p }]);
    setCargando(true);
    try {
      // La fecha de corte sale de la pregunta; si no hay, el servidor usa la fecha vigente del sistema.
      const r = await api("POST", "/api/ia/consultar", { pregunta: p });
      setMensajes((m) => [...m, {
        rol: "assistant", texto: r.respuesta, id: r.id, fechaCorte: r.fechaCorte,
        fuente: r.fuente, herramientas: r.herramientas, datos: r.datos,
        modo: r.modo, proveedor: r.proveedor, aviso: r.aviso,
      }]);
      cargarHistorial();
      cargarEstado();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }

  async function enviarFeedback(indice: number, consultaId: number, valor: 1 | -1, comentario?: string) {
    try {
      await api("POST", "/api/ia/feedback", { consultaId, valor, comentario: comentario?.trim() || undefined });
      setMensajes((m) => m.map((msg, i) => i === indice
        ? { ...msg, feedback: valor, feedbackEnviado: true, feedbackComentario: comentario?.trim() || undefined }
        : msg));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function cambiarProveedor(id: string) {
    const p = PROVEEDORES.find((x) => x.id === id)!;
    setConfigForm((f) => ({ ...f, proveedor: id, modelo: p.modelo, endpoint: p.endpoint, apiKey: "" }));
    setConfigMsg(""); setConfigError("");
  }

  async function persistirConfig(mensaje = "Configuración guardada. La API Key quedó cifrada y no se vuelve a mostrar.") {
    setGuardando(true); setConfigMsg(""); setConfigError("");
    try {
      const r = await api("PUT", "/api/ia/config", {
        proveedor: configForm.proveedor,
        modelo: configForm.modelo,
        endpoint: configForm.endpoint,
        apiKey: configForm.apiKey || "",
        activo: configForm.activo,
      });
      setConfig(r.config);
      setConfigForm((f) => ({ ...f, apiKey: "" }));
      setConfigMsg(mensaje);
      cargarEstado();
      return true;
    } catch (e) {
      setConfigError((e as Error).message);
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function guardarConfig() {
    await persistirConfig();
  }

  async function probarConexion() {
    setProbando(true); setConfigMsg(""); setConfigError("");
    try {
      // Guarda primero la configuración externa para probar la clave que se acaba de escribir.
      if (configForm.proveedor !== "LOCAL") {
        const guardado = await persistirConfig("Configuración guardada. Probando conexión...");
        if (!guardado) return;
      }
      const r = await api("POST", "/api/ia/probar", {});
      setConfigMsg(r.mensaje ?? `Conexión correcta con ${r.proveedor}.`);
    } catch (e) {
      setConfigMsg("");
      setConfigError((e as Error).message);
    } finally {
      setProbando(false);
    }
  }

  return (<>
    <div className="cabecera">
      <div><h1>Asistente IA</h1><div className="miga">Inicio &gt; Asistente IA &gt; Consultas en lenguaje natural</div></div>
    </div>
    <div className="contenido">
      <div className="rejilla">
        <section className="ia-chat" aria-label="Conversación con el asistente">
          <header className="ia-cabecera">
            <img src="/img/insignia.png" alt="" />
            <div><h2>Asistente del SGP-MPS</h2><p>Responde con datos del sistema; no ejecuta SQL libre.</p></div>
            <span className={`chip ${estado?.iaExterna ? "verde" : ""}`}
              title={estado?.iaExterna ? "Todas las consultas usan el proveedor externo. Si falla, responde en modo local." : "Responde localmente con las herramientas autorizadas."}>
              {estado?.iaExterna ? `${estado.proveedor} activo` : "Modo local"}
            </span>
          </header>
          <div className="ia-mensajes" role="log" aria-live="polite">
            {mensajes.map((m, i) => (
              <div key={i} className={`ia-fila ${m.rol}`}>
                {m.rol === "assistant" && <img className="ia-avatar" src="/img/insignia.png" alt="" />}
                <div className="ia-burbuja">
                  <div className="ia-texto">{m.texto}</div>
                  {m.datos && <div className="ia-datos"><ResultadoIA herramienta={m.herramientas?.[0]} datos={m.datos} /></div>}
                  {!!m.herramientas?.length && <div className="ia-fuente">
                    <span title={m.herramientas.join(", ")}>{m.herramientas.map((h) => NOMBRE_HERRAMIENTA[h] ?? h).join(" + ")}</span>
                    <span>Corte {m.fechaCorte ? m.fechaCorte.split("-").reverse().join("/") : "—"}</span>
                    <span>{m.modo === "EXTERNO" ? `IA externa · ${m.proveedor}` : "Modo local"}</span>
                    {m.fuente?.filtros?.gradoId && <span>Grado {m.fuente.filtros.gradoId}</span>}
                    {m.fuente?.filtros?.aulaId && <span>Aula {m.fuente.filtros.aulaId}</span>}
                    {!!m.fuente?.filtros?.aulasPermitidas?.length && <span>Solo su aula</span>}
                  </div>}
                  {m.aviso && <div className="ia-aviso">{m.aviso}</div>}
                  {m.datos && <details className="ia-tecnico"><summary>Datos técnicos</summary><pre className="json">{JSON.stringify(m.datos, null, 2)}</pre></details>}
                  {m.rol === "assistant" && m.id && <div className="feedback">
                    <span>¿Fue útil?</span>
                    <button className={m.feedback === 1 ? "activo" : ""} onClick={() => enviarFeedback(i, m.id!, 1)} aria-label="Respuesta útil">👍</button>
                    <button className={m.feedback === -1 ? "activo" : ""} onClick={() => setFeedbackAbierto(feedbackAbierto === i ? null : i)} aria-label="Respuesta no útil">👎</button>
                    {m.feedbackEnviado && <span className="gracias">Gracias por su comentario</span>}
                    {feedbackAbierto === i && <div className="feedback-comentario">
                      <textarea rows={2} maxLength={300} value={comentarioFeedback[i] ?? m.feedbackComentario ?? ""}
                        onChange={(e) => setComentarioFeedback((c) => ({ ...c, [i]: e.target.value }))} placeholder="¿Qué faltó o qué estuvo mal? (opcional)" />
                      <div className="acciones">
                        <button className="btn primario" onClick={() => { void enviarFeedback(i, m.id!, -1, comentarioFeedback[i] ?? m.feedbackComentario); setFeedbackAbierto(null); }}>Enviar comentario</button>
                        <button className="btn" onClick={() => { void enviarFeedback(i, m.id!, -1); setFeedbackAbierto(null); }}>Omitir</button>
                      </div>
                    </div>}
                  </div>}
                </div>
              </div>
            ))}
            {cargando && <div className="ia-fila assistant"><img className="ia-avatar" src="/img/insignia.png" alt="" /><div className="ia-burbuja ia-escribiendo" aria-label="Consultando el sistema"><i /><i /><i /></div></div>}
            <div ref={fin} />
          </div>
          {error && <div className="aviso error" role="alert" style={{ margin: "0 16px 8px" }}>{error}</div>}
          <PreguntasRapidas fechaSistema={estado?.fechaSistema} deshabilitado={cargando} onPreguntar={(t) => enviar(t)} />
          <form className="ia-composer" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <input value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={500} aria-label="Escriba su pregunta"
              placeholder="Escriba su pregunta, por ejemplo: deudores de Inicial al 15/09/2027" />
            <button className="ia-enviar" disabled={cargando || !pregunta.trim()} aria-label="Enviar pregunta">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5l2.2 7.3L14 12l-8.8 1.2z" fill="currentColor" /></svg>
            </button>
          </form>
        </section>

        <div>
          <div className="tarjeta" id="configurar-ia"><h2>CONFIGURAR IA</h2><div className="cuerpo">
            {esGestor ? <>
              <div className="campos">
                <div className="campo c6"><label>Proveedor</label>
                  <select value={configForm.proveedor} onChange={(e) => cambiarProveedor(e.target.value)}>
                    {PROVEEDORES.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                </div>
                {configForm.proveedor !== "LOCAL" && <>
                  <div className="campo c3"><label>Modelo</label><input value={configForm.modelo} onChange={(e) => setConfigForm({ ...configForm, modelo: e.target.value })} placeholder="gpt-4o-mini" /></div>
                  <div className="campo c3"><label>Endpoint</label><input value={configForm.endpoint} onChange={(e) => setConfigForm({ ...configForm, endpoint: e.target.value })} placeholder="https://api.openai.com/v1" /></div>
                  <div className="campo c6"><label>API Key {claveDeEsteProveedor ? "(ya configurada)" : ""}</label>
                    <input type="password" value={configForm.apiKey} onChange={(e) => setConfigForm({ ...configForm, apiKey: e.target.value })} placeholder={claveDeEsteProveedor ? "Dejar vacío para conservar la clave" : "sk-..."} />
                  </div>
                  <div className="campo c6"><label className="check"><input type="checkbox" checked={configForm.activo} onChange={(e) => setConfigForm({ ...configForm, activo: e.target.checked })} /> Usar este proveedor para las consultas</label></div>
                </>}
              </div>
              {configMsg && <div className="aviso ok">{configMsg}</div>}
              {configError && <div className="aviso error">{configError}</div>}
              <div className="acciones" style={{ marginTop: 12 }}>
                <button className="btn primario" disabled={guardando} onClick={guardarConfig}>Guardar configuración</button>
                <button className="btn" disabled={probando} onClick={probarConexion}>Guardar y probar</button>
              </div>
              <div className="pie" style={{ marginTop: 8 }}>La API Key se guarda cifrada y no se vuelve a mostrar. «Guardar y probar» guarda la clave antes de verificar la conexión.</div>
            </> : <div className="aviso info" style={{ marginTop: 0 }}>
              <b>La API Key solo la registra Dirección o Promotoría.</b><br />
              Su perfil actual es <b>{usuario.rol.charAt(0) + usuario.rol.slice(1).toLowerCase()}</b>. Ingrese con un usuario de Dirección o Promotoría para configurar el proveedor externo.
            </div>}
          </div></div>

          <div className="tarjeta"><h2>HISTORIAL RECIENTE</h2><div className="cuerpo">
            {historial.slice(0, 6).map((h) => <button key={h.id} className="ia-historial" disabled={cargando} onClick={() => enviar(h.pregunta)} title="Volver a preguntar">
              <b>{h.pregunta}</b>
              <small>{(h.herramientas ?? []).map((x: string) => NOMBRE_HERRAMIENTA[x] ?? x).join(", ") || "Sin herramienta"} · {h.modo === "EXTERNO" ? "IA externa" : "Modo local"}</small>
            </button>)}
            {!historial.length && <div className="pie">Sin consultas registradas.</div>}
          </div></div>
        </div>
      </div>
    </div>
  </>);
}
