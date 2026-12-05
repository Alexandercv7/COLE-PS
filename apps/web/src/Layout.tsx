import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { puedeVer, rutaInicial } from "./permisos";
import type { Rol, Usuario } from "./api";

const Icono = ({ children }: { children: ReactNode }) => (
  <svg className="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICONOS: Record<string, ReactNode> = {
  dashboard: <Icono><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icono>,
  estudiantes: <Icono><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11.5V16c0 1.2 2.7 3 6 3s6-1.8 6-3v-4.5" /></Icono>,
  vacantes: <Icono><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 21v-5h6v5M9 8h.01M15 8h.01M9 12h.01M15 12h.01" /></Icono>,
  pagos: <Icono><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19M6.5 15h4" /></Icono>,
  deudas: <Icono><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icono>,
  asistente: <Icono><path d="M21 12a8 8 0 0 1-11.7 7L4 20l1.1-4.6A8 8 0 1 1 21 12z" /><path d="M9 11h6M9 14h3" /></Icono>,
  carga: <Icono><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></Icono>,
  estructura: <Icono><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5M3 17.5l9 5 9-5" /></Icono>,
  usuarios: <Icono><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M17 4.5a3.5 3.5 0 0 1 0 7M18.5 14.3c1.8.7 3 2.4 3 5.7" /></Icono>,
  auditoria: <Icono><path d="M9 4h6l1 2h3v15H5V6h3z" /><path d="M9 13l2 2 4-4" /></Icono>,
  admin: <Icono><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></Icono>,
  menu: <Icono><path d="M4 7h16M4 12h16M4 17h16" /></Icono>,
  cerrar: <Icono><path d="M6 6l12 12M18 6L6 18" /></Icono>,
  flecha: <Icono><path d="M6 9l6 6 6-6" /></Icono>,
};

interface Modulo { ruta: string; texto: string; icono: string; roles?: Rol[]; detalle?: string }
const PRINCIPALES: Modulo[] = [
  { ruta: "/dashboard", texto: "Dashboard", icono: "dashboard" },
  { ruta: "/estudiantes", texto: "Estudiantes", icono: "estudiantes" },
  { ruta: "/aulas", texto: "Vacantes", icono: "vacantes" },
  { ruta: "/pagos", texto: "Pagos", icono: "pagos" },
  { ruta: "/deudas", texto: "Deudas", icono: "deudas" },
  { ruta: "/asistente", texto: "Asistente IA", icono: "asistente" },
];
const ADMINISTRACION: Modulo[] = [
  { ruta: "/estructura", texto: "Estructura académica", icono: "estructura", roles: ["PROMOTORIA", "DIRECCION"], detalle: "Grados, secciones y aulas" },
  { ruta: "/usuarios", texto: "Usuarios y roles", icono: "usuarios", roles: ["PROMOTORIA", "DIRECCION"], detalle: "Quién ingresa y con qué perfil" },
  { ruta: "/migracion", texto: "Carga de datos", icono: "carga", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"], detalle: "Migración del histórico" },
  { ruta: "/auditoria", texto: "Auditoría", icono: "auditoria", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"], detalle: "Bitácora de acciones" },
];
const etiquetaRol = (r: string) => r.charAt(0) + r.slice(1).toLowerCase();

export default function Layout({ usuario, onSalir }: { usuario: Usuario; onSalir: () => void }) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [adminAbierto, setAdminAbierto] = useState(false);
  const [movilAbierto, setMovilAbierto] = useState(false);
  const [compacto, setCompacto] = useState(false);
  const [marcador, setMarcador] = useState<{ left: number; width: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const adminRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const iniciales = usuario.nombres.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, "").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("");
  const puedeConfigurarIA = ["DIRECCION", "PROMOTORIA"].includes(usuario.rol);
  const principales = PRINCIPALES.filter((m) => puedeVer(usuario.rol, m.ruta));
  const admin = ADMINISTRACION.filter((m) => puedeVer(usuario.rol, m.ruta));
  const enAdmin = admin.some((m) => pathname.startsWith(m.ruta));

  // La barra se compacta y proyecta sombra al desplazarse.
  useEffect(() => {
    const f = () => setCompacto(window.scrollY > 6);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);

  // El marcador dorado se desliza hasta la sección activa.
  useLayoutEffect(() => {
    const medir = () => {
      const nav = navRef.current; const activo = nav?.querySelector<HTMLElement>("a.activo, button.activo");
      if (!nav || !activo) return setMarcador(null);
      const r = activo.getBoundingClientRect(); const n = nav.getBoundingClientRect();
      setMarcador({ left: r.left - n.left, width: r.width });
    };
    medir(); window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [pathname, usuario.rol]);

  useEffect(() => { setAdminAbierto(false); setMovilAbierto(false); setMenuAbierto(false); }, [pathname]);

  useEffect(() => {
    if (!menuAbierto && !adminAbierto) return;
    const fuera = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuAbierto(false);
      if (!adminRef.current?.contains(e.target as Node)) setAdminAbierto(false);
    };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenuAbierto(false); setAdminAbierto(false); } };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", escape); };
  }, [menuAbierto, adminAbierto]);

  const enlace = (m: Modulo) => (
    <NavLink key={m.ruta} to={m.ruta} className={({ isActive }) => (isActive ? "activo" : "")}>{ICONOS[m.icono]}<span>{m.texto}</span></NavLink>
  );

  return (
    <div className="app">
      <header className={`topbar${compacto ? " compacto" : ""}`}>
        <button className="hamburguesa" onClick={() => setMovilAbierto((v) => !v)} aria-expanded={movilAbierto} aria-controls="menu-movil" aria-label={movilAbierto ? "Cerrar menú" : "Abrir menú"}>
          {ICONOS[movilAbierto ? "cerrar" : "menu"]}
        </button>
        <Link to={rutaInicial(usuario.rol)} className="marca" aria-label="SGP-MPS 2027, ir al inicio">
          <img src="/img/insignia.png" alt="" /><div><strong>SGP-MPS 2027</strong><small>María del Perpetuo Socorro</small></div>
        </Link>
        <nav ref={navRef} aria-label="Módulos">
          {principales.map(enlace)}
          {!!admin.length && (
            <div className="grupo-admin" ref={adminRef}>
              <button className={`${enAdmin ? "activo " : ""}${adminAbierto ? "abierto" : ""}`} onClick={() => setAdminAbierto((v) => !v)} aria-haspopup="menu" aria-expanded={adminAbierto}>
                {ICONOS.admin}<span>Administración</span>{ICONOS.flecha}
              </button>
              {adminAbierto && <div className="menu-admin" role="menu">
                {admin.map((m) => (
                  <NavLink key={m.ruta} to={m.ruta} role="menuitem" className={({ isActive }) => (isActive ? "activo" : "")}>
                    {ICONOS[m.icono]}<span><b>{m.texto}</b><small>{m.detalle}</small></span>
                  </NavLink>
                ))}
              </div>}
            </div>
          )}
          {marcador && <span className="marcador" style={{ transform: `translateX(${marcador.left}px)`, width: marcador.width }} aria-hidden="true" />}
        </nav>
        <div className="usuario">
          <span className="usuario-datos"><b>{usuario.nombres}</b><small>{etiquetaRol(usuario.rol)}</small></span>
          <div className="usuario-menu" ref={menuRef}>
            <button className="avatar" onClick={() => setMenuAbierto((v) => !v)} aria-haspopup="menu" aria-expanded={menuAbierto} title="Opciones de la cuenta">{iniciales}</button>
            {menuAbierto && <div className="menu-usuario" role="menu">
              <div className="menu-cabecera"><b>{usuario.nombres}</b><small>{etiquetaRol(usuario.rol)}</small></div>
              <Link className="menu-opcion" to="/asistente#configurar-ia" role="menuitem" onClick={() => setMenuAbierto(false)}>
                <span>Configuración de IA</span>
                <small>{puedeConfigurarIA ? "Proveedor, modelo y API Key" : "Solo Dirección y Promotoría"}</small>
              </Link>
              <button className="menu-opcion salir" role="menuitem" onClick={() => { setMenuAbierto(false); onSalir(); }}>Cerrar sesión</button>
            </div>}
          </div>
        </div>
        {movilAbierto && <nav id="menu-movil" className="menu-movil" aria-label="Módulos">
          {principales.map(enlace)}
          {!!admin.length && <p>Administración</p>}
          {admin.map(enlace)}
        </nav>}
      </header>
      <main>{puedeVer(usuario.rol, pathname) ? <Outlet /> : <Navigate to={rutaInicial(usuario.rol)} replace />}</main>
    </div>
  );
}
