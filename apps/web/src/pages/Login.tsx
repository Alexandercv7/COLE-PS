import { useState, type FormEvent } from "react";
import { api, ErrorApi, ROLES, type Rol, type Usuario } from "../api";


export default function Login({ onEntrar }: { onEntrar: (s: { token: string; usuario: Usuario }) => void }) {
  const [rol, setRol] = useState<Rol>("ADMINISTRACION");
  const [dni, setDni] = useState("");
  const [password, setPassword] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [modo, setModo] = useState<"login" | "recuperar">("login");
  const [info, setInfo] = useState("");

  async function enviar(e: FormEvent) {
    e.preventDefault(); setError(""); setInfo(""); setCargando(true);
    try {
      if (modo === "login") {
        if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener 8 dígitos.");
        onEntrar(await api("POST", "/api/auth/login", { dni, password, rol }));
      }
    } catch (err) { setError(err instanceof ErrorApi || err instanceof Error ? err.message : "Error inesperado."); }
    finally { setCargando(false); }
  }

  return (
    <div className="login">
      <aside className="lado foto"><img src="/img/ninos.jpg" alt="Estudiantes del colegio leyendo juntos" /></aside>
      <section className="centro">
        <form className="caja" onSubmit={enviar}>
          <img className="insignia" src="/img/insignia.png" alt="Insignia del colegio" />
          <h2>{modo === "login" ? "Iniciar sesión" : "Recuperar clave"}</h2>
          <p className="sub">{modo === "login" ? "Ingrese sus credenciales institucionales" : "El restablecimiento lo realiza un administrador"}</p>
          {modo === "recuperar" && <div className="aviso info">Comuníquese con Dirección o Promotoría para que restablezcan su clave. Recibirá una clave temporal y el sistema le pedirá usarla para ingresar.</div>}
          {modo === "login" && (<>
            <div className="campo"><label htmlFor="rol">Perfil de acceso</label>
              <select id="rol" value={rol} onChange={(e) => setRol(e.target.value as Rol)}>{ROLES.map((r) => <option key={r.valor} value={r.valor}>{r.etiqueta}</option>)}</select></div>
          </>)}
          {modo === "login" && <div className="campo"><label htmlFor="dni">Usuario o DNI</label>
            <input id="dni" inputMode="numeric" maxLength={8} placeholder="Ingrese su número de DNI" value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} /></div>}
          {modo === "login" && <div className="campo"><label htmlFor="pw">Contraseña</label>
            <div style={{ position: "relative" }}>
              <input id="pw" type={ver ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              <button type="button" onClick={() => setVer(!ver)} aria-label="Mostrar u ocultar contraseña" style={{ position: "absolute", right: 8, top: 7, border: 0, background: "none" }}>{ver ? "🙈" : "👁"}</button>
            </div></div>}
          {error && <div className="aviso error" role="alert">{error}</div>}
          {info && <div className="aviso ok">{info}</div>}
          {modo === "login" && <button className="btn entrar" disabled={cargando}>{cargando ? "Procesando…" : "Ingresar al sistema"}</button>}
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
