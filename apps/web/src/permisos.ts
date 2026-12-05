import type { Rol } from "./api";

/** Qué roles ven cada módulo. Debe coincidir con las reglas de la API (middleware/auth.ts). */
const ACCESO: { ruta: string; roles: Rol[] }[] = [
  { ruta: "/dashboard", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/estudiantes", roles: ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE"] },
  { ruta: "/aulas", roles: ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"] },
  { ruta: "/pagos", roles: ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"] },
  { ruta: "/deudas", roles: ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"] },
  { ruta: "/asistente", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/estructura", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/usuarios", roles: ["PROMOTORIA", "DIRECCION"] },
  { ruta: "/migracion", roles: ["DIRECCION", "SOPORTE"] },
  { ruta: "/auditoria", roles: ["PROMOTORIA", "DIRECCION", "SOPORTE"] },
];

export const puedeVer = (rol: Rol, ruta: string) => {
  const a = ACCESO.find((x) => ruta === x.ruta || ruta.startsWith(`${x.ruta}/`));
  return !!a && a.roles.includes(rol);
};

/** Primera pantalla de cada perfil tras ingresar. */
export const rutaInicial = (rol: Rol) => (ACCESO.find((a) => a.roles.includes(rol) && ["/dashboard", "/estudiantes", "/auditoria"].includes(a.ruta))?.ruta ?? "/estudiantes");
