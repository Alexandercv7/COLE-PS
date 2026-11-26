const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";
const CLAVE = "sgp-mps-sesion";

export interface Usuario { id: number; dni: string; nombres: string; rol: Rol }
export type Rol = "PROMOTORIA" | "DIRECCION" | "ADMINISTRACION" | "DOCENTE" | "SOPORTE";
export const ROLES: { valor: Rol; etiqueta: string }[] = [
  { valor: "ADMINISTRACION", etiqueta: "Administración / Secretaría" },
  { valor: "DIRECCION", etiqueta: "Dirección" },
  { valor: "PROMOTORIA", etiqueta: "Promotoría" },
  { valor: "DOCENTE", etiqueta: "Docente" },
  { valor: "SOPORTE", etiqueta: "Soporte técnico" },
];

export interface Sesion { token: string; usuario: Usuario; debeCambiarClave?: boolean }
export function leerSesion(): Sesion | null {
  try { const s = localStorage.getItem(CLAVE); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function guardarSesion(s: Sesion | null) {
  try { s ? localStorage.setItem(CLAVE, JSON.stringify(s)) : localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
}

export class ErrorApi extends Error {
  constructor(public estado: number, mensaje: string, public datos: any) { super(mensaje); }
}

export async function api<T = any>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const s = leerSesion();
  const res = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(s ? { Authorization: `Bearer ${s.token}` } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const datos = await res.json().catch(() => ({}));
  if (res.status === 401 && s && !ruta.startsWith("/api/auth/")) { guardarSesion(null); location.href = "/login"; }
  if (!res.ok) throw new ErrorApi(res.status, datos?.error ?? "Error de comunicación con el servidor.", datos);
  return datos as T;
}
