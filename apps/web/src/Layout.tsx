import { NavLink, Outlet } from "react-router-dom";
import type { Rol, Usuario } from "./api";

const MODULOS: { ruta?: string; texto: string; roles?: Rol[]; sprint?: string }[] = [
  { texto: "Dashboard BI", sprint: "Sprint 3" },
  { ruta: "/estudiantes", texto: "Estudiantes y Matrícula" },
  { ruta: "/aulas", texto: "Vacantes y Aforo" },
  { texto: "Pagos y Descuentos", sprint: "Semana 5" },
  { texto: "Deudas y Morosidad", sprint: "Semana 6" },
  { texto: "Asistente IA", sprint: "Sprint 3" },
  { ruta: "/migracion", texto: "Carga histórica", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"] },
  { ruta: "/auditoria", texto: "Auditoría", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"] },
];

export default function Layout({ usuario, onSalir }: { usuario: Usuario; onSalir: () => void }) {
  const iniciales = usuario.nombres.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, "").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("");
  return (
    <div className="app">
      <header className="topbar">
        <div className="marca"><strong>SGP-MPS 2027</strong><small>María del Perpetuo Socorro</small></div>
        <nav>
          {MODULOS.filter((m) => !m.roles || m.roles.includes(usuario.rol)).map((m) =>
            m.ruta
              ? <NavLink key={m.texto} to={m.ruta} className={({ isActive }) => (isActive ? "activo" : "")}>{m.texto}</NavLink>
              : <span key={m.texto} className="deshabilitado" title={`Disponible en ${m.sprint}`}>{m.texto}</span>)}
        </nav>
        <div className="usuario">
          <span>{usuario.nombres} · {usuario.rol.charAt(0) + usuario.rol.slice(1).toLowerCase()}</span>
          <button className="avatar" onClick={onSalir} title="Cerrar sesión">{iniciales}</button>
        </div>
      </header>
      <main><Outlet /></main>
    </div>
  );
}
