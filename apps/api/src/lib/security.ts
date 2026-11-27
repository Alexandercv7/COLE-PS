/**
 * Seguridad (RNF-01): hash de contraseñas con PBKDF2-SHA256 (Web Crypto, compatible con
 * Cloudflare Workers y Node), tokens aleatorios y hash SHA-256 para tokens de recuperación.
 */
const ITERACIONES = 100_000; // máximo permitido por Cloudflare Workers
const enc = new TextEncoder();

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derivar(password: string, salt: Uint8Array, iter: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}

export async function hashPassword(password: string, iter = ITERACIONES): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivar(password, salt, iter);
  return `pbkdf2$${iter}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, almacenado: string): Promise<boolean> {
  const [alg, iter, salt, hash] = almacenado.split("$");
  if (alg !== "pbkdf2" || !iter || !salt || !hash) return false;
  const calc = new Uint8Array(await derivar(password, unb64(salt), Number(iter)));
  const esperado = unb64(hash);
  if (calc.length !== esperado.length) return false;
  let diff = 0;
  for (let i = 0; i < calc.length; i++) diff |= calc[i]! ^ esperado[i]!;
  return diff === 0;
}

export function tokenAleatorio(bytes = 32): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(texto: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(texto));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Contraseña mínima: 8 caracteres con letras y números. */
export function passwordValida(p: string): boolean {
  return p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

/** Clave temporal aleatoria (10 caracteres, sin símbolos ambiguos) con al menos una letra y un número. */
export function claveTemporal(): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const dig = "23456789";
  const tomar = (s: string) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  const base = Array.from({ length: 8 }, () => tomar(letras + dig));
  return [...base, tomar(letras), tomar(dig)].sort(() => crypto.getRandomValues(new Uint8Array(1))[0] - 128).join("");
}
