import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, ROLES, type Rol, type Usuario } from "../api";

interface Fila { id: number; dni: string; nombres: string; email: string | null; rol: Rol; activo: boolean; bloqueado: boolean; debeCambiarClave?: boolean }
const etiqueta = (r: Rol) => ROLES.find((x) => x.valor === r)?.etiqueta ?? r;
const ORDEN_ROL: Rol[] = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE", "SOPORTE"];
const PERMISOS: Record<Rol, string> = {
  PROMOTORIA: "Ve todo y asigna cualquier rol", DIRECCION: "Gestiona matrícula, estructura y usuarios (menos Promotoría)",
  ADMINISTRACION: "Registra matrículas, pagos y consultas", DOCENTE: "Consulta solo la nómina de su aula", SOPORTE: "Configuración técnica y diagnóstico",
};
const vacio = { dni: "", nombres: "", email: "", rol: "ADMINISTRACION" as Rol, clave: "" };
const iniciales = (n: string) => n.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, " ").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

export default function Usuarios({ usuario }: { usuario: Usuario }) {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [asignables, setAsignables] = useState<Rol[]>([]);
  const [f, setF] = useState(vacio);
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<Fila | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [clave, setClave] = useState<{ nombre: string; valor: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [filtroRol, setFiltroRol] = useState<Rol | "">("");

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
  const abrirEdicion = (u: Fila) => { setEditando(u); setAbierto(false); setMsg(null); setF({ ...vacio, dni: u.dni, nombres: u.nombres, email: u.email ?? "", rol: u.rol }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const cancelarEdicion = () => { setEditando(null); setF({ ...vacio, rol: asignables[0] ?? vacio.rol }); };
  const guardarEdicion = (e: FormEvent) => { e.preventDefault(); return ejecutar(async () => {
    if (!editando) return;
    if (!/^\d{8}$/.test(f.dni)) throw new Error("El DNI debe tener 8 dígitos.");
    if (f.nombres.trim().length < 5) throw new Error("Ingrese apellidos y nombres completos.");
    await api("PATCH", `/api/usuarios/${editando.id}`, { dni: f.dni, nombres: f.nombres, email: f.email });
    setMsg({ tipo: "ok", texto: `Datos de ${f.nombres.trim().toUpperCase()} actualizados.` }); cancelarEdicion();
  }); };
  const cambiarRol = (u: Fila, rol: Rol) => ejecutar(async () => { await api("PATCH", `/api/usuarios/${u.id}`, { rol }); setMsg({ tipo: "ok", texto: `Rol de ${u.nombres} actualizado.` }); });
  const alternar = (u: Fila) => ejecutar(async () => { await api("PATCH", `/api/usuarios/${u.id}`, { activo: !u.activo }); setMsg({ tipo: "ok", texto: u.activo ? "Usuario desactivado." : "Usuario activado." }); });
  const restablecer = (u: Fila) => { const t = prompt(`Restablecer la clave de ${u.nombres}.\nEscriba una clave temporal (8+ caracteres, letras y números) o déjela vacía para generarla automáticamente.`); if (t === null) return; return ejecutar(async () => {
    const r = await api("POST", `/api/usuarios/${u.id}/restablecer`, { clave: t.trim() || undefined }); setClave({ nombre: u.nombres, valor: r.claveTemporal }); setMsg({ tipo: "ok", texto: "Clave restablecida." });
  }); };

  const resumen = useMemo(() => ({
    total: filas.length, activos: filas.filter((u) => u.activo && !u.bloqueado).length,
    pendientes: filas.filter((u) => u.activo && u.debeCambiarClave).length,
    inactivos: filas.filter((u) => !u.activo).length + filas.filter((u) => u.activo && u.bloqueado).length,
  }), [filas]);
  const visibles = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return filas
      .filter((u) => (!filtroRol || u.rol === filtroRol) && (!q || u.nombres.toLowerCase().includes(q) || u.dni.includes(q)))
      .sort((a, b) => ORDEN_ROL.indexOf(a.rol) - ORDEN_ROL.indexOf(b.rol) || a.nombres.localeCompare(b.nombres));
  }, [filas, buscar, filtroRol]);

  return (<>
    <div className="cabecera"><div><h1>Usuarios y roles</h1><div className="miga">Inicio › Usuarios y roles · Quién puede ingresar y con qué perfil</div></div>
      <div className="acciones"><button className="btn primario" onClick={() => { cancelarEdicion(); setAbierto(!abierto); }}>{abierto ? "Cancelar" : "Nuevo usuario"}</button></div></div>
    <div className="contenido">
      {msg && <div className={`aviso ${msg.tipo}`} role={msg.tipo === "error" ? "alert" : "status"}>{msg.texto}</div>}
      {clave && <div className="aviso info">Clave temporal de <strong>{clave.nombre}</strong>: <span className="clave-temporal">{clave.valor}</span><br />Entréguela en persona. No volverá a mostrarse. La persona deberá cambiarla en su primer ingreso. <button className="btn" onClick={() => setClave(null)}>Entendido</button></div>}
      {editando && <form className="tarjeta" onSubmit={guardarEdicion}><h2>Editar usuario</h2><div className="form-usuario">
        <div className="campo"><label htmlFor="e-dni">DNI</label><input id="e-dni" inputMode="numeric" maxLength={8} value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value.replace(/\D/g, "") })} /></div>
        <div className="campo"><label htmlFor="e-nom">Apellidos y nombres</label><input id="e-nom" value={f.nombres} onChange={(e) => setF({ ...f, nombres: e.target.value })} /></div>
        <div className="campo"><label htmlFor="e-mail">Correo (opcional)</label><input id="e-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="acciones"><button className="btn primario" disabled={ocupado}>Guardar cambios</button><button type="button" className="btn" onClick={cancelarEdicion} disabled={ocupado}>Cancelar</button></div></div>
        {f.dni !== editando.dni && <p className="pie">El DNI es el usuario con el que la persona ingresa: desde ahora deberá usar el nuevo número. Su clave no cambia.</p>}</form>}
      {abierto && <form className="tarjeta" onSubmit={crear}><h2>Nuevo usuario</h2><div className="form-usuario">
        <div className="campo"><label htmlFor="u-dni">DNI</label><input id="u-dni" inputMode="numeric" maxLength={8} value={f.dni} onChange={(e) => setF({ ...f, dni: e.target.value.replace(/\D/g, "") })} /></div>
        <div className="campo"><label htmlFor="u-nom">Apellidos y nombres</label><input id="u-nom" value={f.nombres} onChange={(e) => setF({ ...f, nombres: e.target.value })} /></div>
        <div className="campo"><label htmlFor="u-mail">Correo (opcional)</label><input id="u-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="campo"><label htmlFor="u-rol">Rol</label><select id="u-rol" value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as Rol })}>{asignables.map((r) => <option key={r} value={r}>{etiqueta(r)}</option>)}</select></div>
        <div className="campo"><label htmlFor="u-clave">Clave temporal (opcional)</label><input id="u-clave" autoComplete="off" placeholder="Vacío = automática" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} /></div>
        <button className="btn primario" disabled={ocupado}>Crear usuario</button></div></form>}

      <div className="usr-resumen" aria-label="Resumen de usuarios">
        <div><b>{resumen.total}</b><span>Usuarios</span></div>
        <div className="verde"><b>{resumen.activos}</b><span>Activos</span></div>
        <div className="ambar"><b>{resumen.pendientes}</b><span>Con clave temporal</span></div>
        <div className="rojo"><b>{resumen.inactivos}</b><span>Inactivos o bloqueados</span></div>
      </div>

      <div className="tarjeta">
        <div className="usr-filtros">
          <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre o DNI" aria-label="Buscar usuario" />
          <div className="usr-roles" role="group" aria-label="Filtrar por rol">
            <button className={!filtroRol ? "on" : ""} onClick={() => setFiltroRol("")}>Todos</button>
            {ORDEN_ROL.map((r) => <button key={r} className={filtroRol === r ? "on" : ""} onClick={() => setFiltroRol(filtroRol === r ? "" : r)}><i className={`punto ${r}`} />{etiqueta(r).split(" /")[0]}</button>)}
          </div>
        </div>
        <table className="tabla-usuarios">
          <thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th className="der">Acciones</th></tr></thead>
          <tbody>
            {!visibles.length && <tr><td colSpan={4} className="usr-vacio">Ningún usuario coincide con la búsqueda.</td></tr>}
            {visibles.map((u) => { const propio = u.id === usuario.id; const gestionable = asignables.includes(u.rol); return (
              <tr key={u.id} className={u.activo ? "" : "inactivo"}>
                <td><div className="usr-persona"><span className={`usr-avatar ${u.rol}`} aria-hidden="true">{iniciales(u.nombres)}</span>
                  <div><b>{u.nombres}{propio && <span className="chip" style={{ marginLeft: 8 }}>Usted</span>}</b><small>DNI {u.dni}</small></div></div></td>
                <td>{gestionable && !propio
                  ? <select className="usr-rol" aria-label={`Rol de ${u.nombres}`} value={u.rol} disabled={ocupado} onChange={(e) => cambiarRol(u, e.target.value as Rol)}>{asignables.map((r) => <option key={r} value={r}>{etiqueta(r)}</option>)}</select>
                  : <span className="usr-rol-fijo" title={PERMISOS[u.rol]}><i className={`punto ${u.rol}`} />{etiqueta(u.rol)}</span>}</td>
                <td>{!u.activo ? <span className="chip rojo">Inactivo</span> : u.bloqueado ? <span className="chip naranja">Bloqueado</span> : u.debeCambiarClave ? <span className="chip naranja" title="Debe crear su clave personal en el primer ingreso">Clave temporal</span> : <span className="chip verde">Activo</span>}</td>
                <td className="der">{gestionable ? <div className="usr-acciones">
                  <button disabled={ocupado} onClick={() => abrirEdicion(u)}>Editar datos</button>
                  <button disabled={ocupado} onClick={() => restablecer(u)}>Restablecer clave</button>
                  {!propio && <button className={u.activo ? "peligro" : ""} disabled={ocupado} onClick={() => alternar(u)}>{u.activo ? "Desactivar" : "Activar"}</button>}</div>
                  : <span className="usr-solo">Solo Promotoría</span>}</td></tr>); })}
          </tbody>
        </table>
      </div>
      <div className="usr-leyenda"><h3>Qué puede hacer cada rol</h3><ul>{ORDEN_ROL.map((r) => <li key={r}><i className={`punto ${r}`} /><b>{etiqueta(r)}</b> {PERMISOS[r]}</li>)}</ul>
        <p>Promotoría asigna cualquier rol; Dirección administra Administración, Docente y Soporte técnico. Cada cambio queda en Auditoría.</p></div>
    </div></>);
}
