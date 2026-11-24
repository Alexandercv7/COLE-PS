import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, type Usuario } from "../api";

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

function fechaEnTexto(texto: string): string | null {
  const iso = texto.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const dmy = texto.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  return null;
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
    { rol: "assistant", texto: "Hola. Soy el asistente del SGP-MPS 2027. Puedo consultar alumnos, deudores, recaudación, morosidad, comparar periodos o generar un reporte. Para un alumno específico, indícame su DNI o código exacto. ¿Qué necesitas?" },
  ]);
  const [pregunta, setPregunta] = useState("");
  const [fechaCorte, setFechaCorte] = useState("");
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

  const cargarEstado = () => api("GET", "/api/ia/estado").then((e) => {
    setEstado(e);
    setFechaCorte((f) => f || e.fechaSistema || new Date().toISOString().slice(0, 10));
  }).catch((e) => setError(e.message));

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
    const fecha = fechaEnTexto(p) ?? fechaCorte;
    if (fecha !== fechaCorte) setFechaCorte(fecha);
    try {
      const r = await api("POST", "/api/ia/consultar", { pregunta: p, fechaCorte: fecha });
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
      <div className="acciones">
        <span
          className={`chip ${estado?.iaExterna ? "verde" : ""}`}
          title={estado?.iaExterna ? "Todas las consultas usan el proveedor externo. Si falla, el asistente responde en modo local." : "El asistente responde localmente con las herramientas autorizadas."}
        >
          {estado?.iaExterna ? `${estado.proveedor} activo` : "Modo local · sin IA externa"}
        </span>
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
                {!!m.herramientas?.length && <div className="fuente">
                  <span>Fuente: {m.herramientas.join(", ")}</span>
                  <span>Corte: {m.fechaCorte ?? "—"}</span>
                  <span>{m.modo === "EXTERNO" ? `IA externa ${m.proveedor}` : "Modo local"}</span>
                  {m.fuente?.filtros?.gradoId && <span>Grado: {m.fuente.filtros.gradoId}</span>}
                  {m.fuente?.filtros?.aulaId && <span>Aula: {m.fuente.filtros.aulaId}</span>}
                  {!!m.fuente?.filtros?.aulasPermitidas?.length && <span>Alcance: aula asignada</span>}
                </div>}
                {m.aviso && <div className="meta" style={{ color: "var(--naranja)" }}>{m.aviso}</div>}
                {m.datos && <details className="meta"><summary>Ver datos de la consulta</summary><pre className="json">{JSON.stringify(m.datos, null, 2)}</pre></details>}
                {m.rol === "assistant" && m.id && <div className="feedback">
                  <span>¿Fue útil?</span>
                  <button className={m.feedback === 1 ? "activo" : ""} onClick={() => enviarFeedback(i, m.id!, 1)} aria-label="Respuesta útil">👍</button>
                  <button className={m.feedback === -1 ? "activo" : ""} onClick={() => setFeedbackAbierto(feedbackAbierto === i ? null : i)} aria-label="Respuesta no útil">👎</button>
                  {m.feedbackEnviado && <span className="gracias">Gracias por tu feedback</span>}
                  {feedbackAbierto === i && <div className="feedback-comentario">
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={comentarioFeedback[i] ?? m.feedbackComentario ?? ""}
                      onChange={(e) => setComentarioFeedback((c) => ({ ...c, [i]: e.target.value }))}
                      placeholder="¿Qué faltó o qué estuvo mal? (opcional)"
                    />
                    <div className="acciones">
                      <button className="btn primario" onClick={() => {
                        void enviarFeedback(i, m.id!, -1, comentarioFeedback[i] ?? m.feedbackComentario);
                        setFeedbackAbierto(null);
                      }}>Enviar comentario</button>
                      <button className="btn" onClick={() => {
                        void enviarFeedback(i, m.id!, -1);
                        setFeedbackAbierto(null);
                      }}>Omitir</button>
                    </div>
                  </div>}
                </div>}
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
              <span>{p.nombre}</span>
              <span className={`chip ${p.configurado ? "verde" : p.disponible ? "" : "naranja"}`}>
                {p.configurado ? "Configurado" : p.disponible ? "Disponible" : "Pendiente"}
              </span>
            </div>)}
            <div className="pie" style={{ marginTop: 8 }}>Los proveedores externos requieren API Key. Dirección o Promotoría la registran en «Configurar IA»; se guarda cifrada.</div>
          </div></div>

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
