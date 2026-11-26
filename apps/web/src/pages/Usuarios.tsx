import { useEffect, useState, type FormEvent } from "react";
import { api, ROLES, type Rol, type Usuario } from "../api";

interface Fila { id: number; dni: string; nombres: string; email: string | null; rol: Rol; activo: boolean; bloqueado: boolean }
const etiqueta = (r: Rol) => ROLES.find((x) => x.valor === r)?.etiqueta ?? r;
const vacio = { dni: "", nombres: "", email: "", rol: "ADMINISTRACION" as Rol, clave: "" };

export default function Usuarios({ usuario }: { usuario: Usuario }) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [asignables, setAsignables] = useState<Rol[]>([]);
  const [f, setF] = useState(vacio);
  const [abierto, setAbierto] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [clave, setClave] = useState<{ nombre: string; valor: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function cargar() {
    const r = await api("GET", "/api/usuarios");
    setFilas(r.filas); setAsignables(r.rolesAsignables);
    setF((x) => ({ ...x, rol: r.rolesAsignables.includes(x.rol) ? x.rol : r.rolesAsignables[0] }));
  }
  useEffect(() => { cargar().catch((e) => setMsg({ tipo: "error", texto: e.message })); }, []);

  async function ejecutar(fn: () => Promise<void>) {
    setOcupado(true); setMsg(null);
    try { await fn(); await cargar(); } catch (e: any) { setMsg({ tipo: "error", texto: e.message }); } finally { setOcupado(false); }
  }
  const crear = (e: FormEvent) => { e.preventDefault(); return ejecutar(async () => {
    if (!/^\d{8}$/.test(f.dni)) throw new Error("El DNI debe tener 8 dígitos.");
    if (f.nombres.trim().length < 5) throw new Error("Ingrese apellidos y nombres completos.");
    const r = await api("POST", "/api/usuarios", { dni: f.dni, nombres: f.nombres, email: f.email, rol: f.rol, clave: f.clave || undefined });
    setClave({ nombre: r.usuario.nombres, valor: r.claveTemporal }); setF({ ...vacio, rol: asignables[0] ?? vacio.rol }); setAbierto(false);
    setMsg({ tipo: "ok", texto: "Usuario creado." });
  }); };
  const cambiarRol = (u: Fila, rol: Rol) => ejecutar(async () => { await api("PATCH", `/api/usuarios/${u.id}`, { rol }); setMsg({ tipo: "ok", texto: `Rol de ${u.nombres} actualizado.` }); });
  const alternar = (u: Fila) => ejecutar(async () => { await api("PATCH", `/api/usuarios/${u.id}`, { activo: !u.activo }); setMsg({ tipo: "ok", texto: u.activo ? "Usuario desactivado." : "Usuario activado." }); });
  const restablecer = (u: Fila) => { const t = prompt(`Restablecer la clave de ${u.nombres}.\nEscriba una clave temporal (8+ caracteres, letras y números) o déjela vacía para generarla automáticamente.`); if (t === null) return; return ejecutar(async () => {
    const r = await api("POST", `/api/usuarios/${u.id}/restablecer`, { clave: t.trim() || undefined }); setClave({ nombre: u.nombres, valor: r.claveTemporal }); setMsg({ tipo: "ok", texto: "Clave restablecida." });
  }); };

  return (<>
    <div className="cabecera"><div><h1>Usuarios y roles</h1><div className="miga">Inicio › Usuarios y roles · Quién puede ingresar y con qué perfil</div></div>
      <div className="acciones"><button className="btn primario" onClick={() => setAbierto(!abierto)}>{abierto ? "Cancelar" : "Nuevo usuario"}</button></div></div>
    <div className="contenido">
      {msg && <div className={`aviso ${msg.tipo}`} role={msg.tipo === "error" ? "alert" : "status"}>{msg.texto}</div>}
      {clave && <div className="aviso info">Clave temporal de <strong>{clave.nombre}</strong>: <span className="clave-temporal">{clave.valor}</span><br />Entréguela en persona. No volverá a mostrarse. La persona deberá cambiarla en su primer ingreso. <button className="btn" onClick={() => setClave(null)}>Entendido</button></div>}
      {abierto && <form className="tarjeta" onSubmit={crear}><h2>Nuevo usuario</h2><div className="form-usuario">
        <div className="campo"><label htmlFor="u-dni">DNI</label><input id="u-dni" inputMode="numeric" maxLength={8} value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value.replace(/\D/g, "") })} /></div>
        <div className="campo"><label htmlFor="u-nom">Apellidos y nombres</label><input id="u-nom" value={f.nombres} onChange={(e) => setF({ ...f, nombres: e.target.value })} /></div>
        <div className="campo"><label htmlFor="u-mail">Correo (opcional)</label><input id="u-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="campo"><label htmlFor="u-rol">Rol</label><select id="u-rol" value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as Rol })}>{asignables.map((r) => <option key={r} value={r}>{etiqueta(r)}</option>)}</select></div>
        <div className="campo"><label htmlFor="u-clave">Clave temporal (opcional)</label><input id="u-clave" autoComplete="off" placeholder="Vacío = automática" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} /></div>
        <button className="btn primario" disabled={ocupado}>Crear usuario</button></div></form>}
      <div className="tarjeta"><table className="tabla-usuarios">
        <thead><tr><th>DNI</th><th>Apellidos y nombres</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{filas.map((u) => { const propio = u.id === usuario.id; const gestionable = asignables.includes(u.rol); return (
          <tr key={u.id}><td>{u.dni}</td><td>{u.nombres}{propio && <> <span className="chip">Usted</span></>}</td>
            <td>{gestionable && !propio
              ? <select aria-label={`Rol de ${u.nombres}`} value={u.rol} disabled={ocupado} onChange={(e) => cambiarRol(u, e.target.value as Rol)}>{asignables.map((r) => <option key={r} value={r}>{etiqueta(r)}</option>)}</select>
              : etiqueta(u.rol)}</td>
            <td>{!u.activo ? <span className="chip rojo">Inactivo</span> : u.bloqueado ? <span className="chip naranja">Bloqueado</span> : <span className="chip verde">Activo</span>}</td>
            <td>{gestionable ? <>
              <button className="btn" disabled={ocupado} onClick={() => restablecer(u)}>Restablecer clave</button>{" "}
              {!propio && <button className="btn" disabled={ocupado} onClick={() => alternar(u)}>{u.activo ? "Desactivar" : "Activar"}</button>}</> : <span className="pie" style={{ margin: 0 }}>Solo Promotoría</span>}</td></tr>); })}</tbody></table></div>
      <div className="pie">Promotoría asigna cualquier rol. Dirección administra Administración, Docente y Soporte técnico. Cada cambio queda en Auditoría.</div>
    </div></>);
}
