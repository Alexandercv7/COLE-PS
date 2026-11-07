import { useState, type FormEvent } from "react";
import { api, ErrorApi, ROLES, type Rol, type Usuario } from "../api";

export default function Login({ onEntrar }: { onEntrar: (s: { token: string; usuario: Usuario }) => void }) {
  const [rol, setRol] = useState<Rol>("ADMINISTRACION");
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [modo, setModo] = useState<"login" | "recuperar" | "restablecer">("login");
  const [info, setInfo] = useState("");
  const [token, setToken] = useState("");

  async function enviar(e: FormEvent) {
    e.preventDefault(); setError(""); setInfo(""); setCargando(true);
    try {
      if (modo === "login") {
        if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener 8 dígitos.");
        onEntrar(await api("POST", "/api/auth/login", { dni, password, rol }));
      } else if (modo === "recuperar") {
        const r = await api("POST", "/api/auth/recuperar", { dni });
        setInfo(r.mensaje); if (r.tokenDev) { setToken(r.tokenDev); setModo("restablecer"); setInfo(`${r.mensaje} (Entorno de desarrollo: el código se completó automáticamente.)`); }
      } else {
        await api("POST", "/api/auth/restablecer", { token, password });
        setModo("login"); setPassword(""); setInfo("Contraseña actualizada. Ya puede ingresar.");
      }
    } catch (err) { setError(err instanceof ErrorApi || err instanceof Error ? err.message : "Error inesperado."); }
    finally { setCargando(false); }
  }

  return (
    <div className="login">
      <aside className="lado">
        <strong style={{ letterSpacing: 2, opacity: .8 }}>I.E.P.</strong>
        <h1>MARÍA DEL PERPETUO SOCORRO</h1>
        <em>“Marcando siempre la diferencia”</em>
        <small>RUC 10181810667 · UGEL N.° 02 — La Esperanza</small>
        <div style={{ marginTop: 24, fontWeight: 700, letterSpacing: 1, fontSize: 12, opacity: .85 }}>SISTEMA DE GESTIÓN DE PAGOS</div>
        <div style={{ fontSize: 26, fontWeight: 700 }}>SGP-MPS 2027</div>
        <ul>
          <li>Matrícula y estudiantes <span>M01 · M02</span></li>
          <li>Pagos, vouchers y descuentos <span>M03</span></li>
          <li>Deudas y morosidad <span>M04</span></li>
          <li>Business Intelligence <span>M05</span></li>
          <li>Asistente de Inteligencia Artificial <span>M06</span></li>
        </ul>
        <div className="pie-lado">Grupo 4 — Universidad Privada del Norte<br />Proyecto aplicado en empresa real · 2026</div>
      </aside>
      <section className="centro">
        <form className="caja" onSubmit={enviar}>
          <h2>{modo === "login" ? "INICIAR SESIÓN" : modo === "recuperar" ? "RECUPERAR CLAVE" : "NUEVA CLAVE"}</h2>
          <p className="sub">{modo === "login" ? "Ingrese sus credenciales institucionales" : modo === "recuperar" ? "Ingrese su DNI para recuperar el acceso" : "Defina una contraseña de 8 caracteres con letras y números"}</p>
          {modo === "login" && (<>
            <div className="campo"><label>Año lectivo</label><select disabled><option>2027</option></select></div>
            <div className="campo"><label htmlFor="rol">Perfil de acceso</label>
              <select id="rol" value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}</select></div>
          </>)}
          {modo !== "restablecer" && <div className="campo"><label htmlFor="dni">Usuario o DNI</label>
            <input id="dni" inputMode="numeric" maxLength={8} placeholder="Ingrese su número de DNI" value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} /></div>}
          {modo !== "recuperar" && <div className="campo"><label htmlFor="pw">{modo === "login" ? "Contraseña" : "Nueva contraseña"}</label>
            <div style={{ position: "relative" }}>
              <input id="pw" type={ver ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={modo === "login" ? "current-password" : "new-password"} />
              <button type="button" onClick={() => setVer(!ver)} aria-label="Mostrar u ocultar contraseña" style={{ position: "absolute", right: 8, top: 7, border: 0, background: "none" }}>{ver ? "🙈" : "👁"}</button>
            </div></div>}
          {error && <div className="aviso error" role="alert">{error}</div>}
          {info && <div className="aviso ok">{info}</div>}
          <button className="btn entrar" disabled={cargando}>{cargando ? "PROCESANDO…" : modo === "login" ? "INGRESAR AL SISTEMA" : modo === "recuperar" ? "ENVIAR INSTRUCCIONES" : "GUARDAR CONTRASEÑA"}</button>
          <div className="enlace">
            {modo === "login" ? <>¿Olvidó su contraseña? <button type="button" onClick={() => { setModo("recuperar"); setError(""); setInfo(""); }}>Recuperar clave</button></>
              : <button type="button" onClick={() => { setModo("login"); setError(""); setInfo(""); }}>Volver a iniciar sesión</button>}
          </div>
          <div className="nota-legal"><strong>Acceso restringido y auditado</strong>Ley N.° 29733 de Protección de Datos Personales</div>
        </form>
      </section>
    </div>
  );
}
