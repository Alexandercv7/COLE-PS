import { useState, type FormEvent } from "react";
import { api, ErrorApi, guardarSesion, type Sesion, type Usuario } from "../api";

export default function CambiarClave({ usuario, onListo, onSalir }: { usuario: Usuario; onListo: (s: Sesion) => void; onSalir: () => void }) {
  const [actual, setActual] = useState(""); const [nueva, setNueva] = useState(""); const [repite, setRepite] = useState("");
  const [ver, setVer] = useState(false); const [error, setError] = useState(""); const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault(); setError("");
    if (nueva.length < 8 || !/[A-Za-z]/.test(nueva) || !/\d/.test(nueva)) return setError("La nueva clave debe tener al menos 8 caracteres con letras y números.");
    if (nueva !== repite) return setError("Las claves nuevas no coinciden.");
    setCargando(true);
    try {
      const r = await api("POST", "/api/auth/cambiar-clave", { actual, nueva });
      onListo({ token: r.token, usuario: r.usuario });
    } catch (err) { setError(err instanceof ErrorApi || err instanceof Error ? err.message : "Error inesperado."); }
    finally { setCargando(false); }
  }

  return (
    <div className="login">
      <aside className="lado foto"><img src="/img/ninos.jpg" alt="Estudiantes del colegio leyendo juntos" /></aside>
      <section className="centro">
        <form className="caja" onSubmit={enviar}>
          <img className="insignia" src="/img/insignia.png" alt="Insignia del colegio" />
          <h2>Cree su nueva clave</h2>
          <p className="sub">{usuario.nombres}, está usando una clave temporal. Defina una clave personal para continuar.</p>
          <div className="campo"><label htmlFor="cc-act">Clave temporal</label>
            <input id="cc-act" type={ver ? "text" : "password"} autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></div>
          <div className="campo"><label htmlFor="cc-new">Nueva clave</label>
            <input id="cc-new" type={ver ? "text" : "password"} autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
            <small style={{ color: "var(--suave)" }}>Mínimo 8 caracteres, con letras y números.</small></div>
          <div className="campo"><label htmlFor="cc-rep">Repita la nueva clave</label>
            <input id="cc-rep" type={ver ? "text" : "password"} autoComplete="new-password" value={repite} onChange={(e) => setRepite(e.target.value)} /></div>
          <div className="mostrar-claves"><input id="cc-ver" type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /><label htmlFor="cc-ver">Mostrar claves</label></div>
          {error && <div className="aviso error" role="alert">{error}</div>}
          <button className="btn entrar" disabled={cargando}>{cargando ? "Guardando…" : "Guardar y continuar"}</button>
          <div className="enlace"><button type="button" onClick={() => { guardarSesion(null); onSalir(); }}>Cancelar y salir</button></div>
        </form>
      </section>
      <img className="esquina" src="/img/esquina.png" alt="" aria-hidden="true" />
    </div>
  );
}
