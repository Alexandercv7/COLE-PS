import { useState, type FormEvent } from "react";
import { api, ErrorApi, ROLES, type Rol, type Usuario } from "../api";

const ANIOS = ["2027", "2026", "2025", "2024"];
const PERFILES_LOGIN: Rol[] = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"];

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
  const [anio, setAnio] = useState(() => { try { return localStorage.getItem("sgp-mps-anio") ?? "2027"; } catch { return "2027"; } });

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
        <img className="logo" src="/img/logo-blanco.png" alt="Institución Educativa Privada María del Perpetuo Socorro" />
        <em>“Marcando siempre la diferencia”</em>
        <small>RUC 10181810667 · UGEL N.° 02 — La Esperanza</small>
        <div className="producto">SISTEMA DE GESTIÓN DE PAGOS · SGP-MPS 2027</div>
        <ul>
          <li>Matrícula</li>
          <li>Vacantes y aforo</li>
          <li>Tesorería</li>
          <li>Asistente IA</li>
        </ul>
        <div className="pie-lado">Grupo 4 — Universidad Privada del Norte<br />Proyecto aplicado en empresa real · 2026</div>
      </aside>
      <section className="centro">
        <form className="caja" onSubmit={enviar}>
          <img className="insignia" src="/img/insignia.png" alt="Insignia del colegio" />
          <h2>{modo === "login" ? "Iniciar sesión" : modo === "recuperar" ? "Recuperar clave" : "Nueva clave"}</h2>
          <p className="sub">{modo === "login" ? "Ingrese sus credenciales institucionales" : modo === "recuperar" ? "Ingrese su DNI para recuperar el acceso" : "Defina una contraseña de 8 caracteres con letras y números"}</p>
          {modo === "login" && (<>
            <div className="campo"><label htmlFor="anio">Año lectivo</label><select id="anio" value={anio} onChange={(e) => { setAnio(e.target.value); try { localStorage.setItem("sgp-mps-anio", e.target.value); } catch { /* sin almacenamiento */ } }}>{ANIOS.map((a) => <option key={a}>{a}</option>)}</select></div>
            <div className="campo"><label htmlFor="rol">Perfil de acceso</label>
              <select id="rol" value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.filter((r) => PERFILES_LOGIN.includes(r.valor)).map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}</select></div>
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
          <button className="btn entrar" disabled={cargando}>{cargando ? "Procesando…" : modo === "login" ? "Ingresar al sistema" : modo === "recuperar" ? "Enviar instrucciones" : "Guardar contraseña"}</button>
          <div className="enlace">
            {modo === "login" ? <>¿Olvidó su contraseña? <button type="button" onClick={() => { setModo("recuperar"); setError(""); setInfo(""); }}>Recuperar clave</button></>
              : <button type="button" onClick={() => { setModo("login"); setError(""); setInfo(""); }}>Volver a iniciar sesión</button>}
          </div>
          <div className="nota-legal"><strong>Acceso restringido y auditado – Ley N.° 29733</strong>Protección de Datos Personales</div>
        </form>
      </section>
      <img className="esquina" src="/img/esquina.png" alt="" aria-hidden="true" />
    </div>
  );
}
