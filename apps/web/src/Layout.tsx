import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import type { Rol, Usuario } from "./api";

const MODULOS: { ruta?: string; texto: string; roles?: Rol[]; sprint?: string }[] = [
  { ruta: "/dashboard", texto: "Dashboard BI" },
  { ruta: "/estudiantes", texto: "Estudiantes y Matrícula" },
  { ruta: "/aulas", texto: "Vacantes" },
  { ruta: "/pagos", texto: "Pagos" },
  { ruta: "/deudas", texto: "Deudas" },
  { ruta: "/asistente", texto: "Asistente IA" },
  { ruta: "/migracion", texto: "Carga", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"] },
  { ruta: "/estructura", texto: "Estructura", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/usuarios", texto: "Usuarios", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/auditoria", texto: "Auditoría", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"] },
];

export default function Layout({ usuario, onSalir }: { usuario: Usuario; onSalir: () => void }) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const iniciales = usuario.nombres.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, "").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("");
  const puedeConfigurarIA = ["DIRECCION", "PROMOTORIA"].includes(usuario.rol);

  useEffect(() => {
    if (!menuAbierto) return;
    const fuera = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuAbierto(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [menuAbierto]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="marca"><img src="/img/insignia.png" alt="Insignia del colegio" /><div><strong>SGP-MPS 2027</strong><small>María del Perpetuo Socorro</small></div></div>
        <nav>
          {MODULOS.filter((m) => !m.roles || m.roles.includes(usuario.rol)).map((m) =>
            m.ruta
              ? <NavLink key={m.texto} to={m.ruta} className={({ isActive }) => (isActive ? "activo" : "")}>{m.texto}</NavLink>
              : <span key={m.texto} className="deshabilitado" title={`Disponible en ${m.sprint}`}>{m.texto}</span>)}
        </nav>
        <div className="usuario">
          <span>{usuario.nombres} · {usuario.rol.charAt(0) + usuario.rol.slice(1).toLowerCase()}</span>
          <div className="usuario-menu" ref={menuRef}>
            <button
              className="avatar"
              onClick={() => setMenuAbierto((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuAbierto}
              title="Opciones de la cuenta"
            >
              {iniciales}
            </button>
            {menuAbierto && <div className="menu-usuario" role="menu">
              <div className="menu-cabecera">
                <b>{usuario.nombres}</b>
                <small>{usuario.rol.charAt(0) + usuario.rol.slice(1).toLowerCase()}</small>
              </div>
              <Link className="menu-opcion" to="/asistente#configurar-ia" role="menuitem" onClick={() => setMenuAbierto(false)}>
                <span>Configuración de IA</span>
                <small>{puedeConfigurarIA ? "Proveedor, modelo y API Key" : "Solo Dirección y Promotoría"}</small>
              </Link>
              <button className="menu-opcion salir" role="menuitem" onClick={() => { setMenuAbierto(false); onSalir(); }}>
                Cerrar sesión
              </button>
            </div>}
          </div>
        </div>
      </header>
      <main><Outlet /></main>
    </div>
  );
}
