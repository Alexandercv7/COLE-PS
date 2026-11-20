/** Cifrado simétrico de secretos con AES-GCM usando Web Crypto (Node 20 y Workers). */

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

const fromB64 = (value: string) => {
  const s = atob(value);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

async function derivarClave(secreto: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(secreto));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function cifrarSecreto(texto: string, secreto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clave = await derivarClave(secreto);
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, enc.encode(texto));
  return `${b64(iv)}.${b64(new Uint8Array(cifrado))}`;
}

export async function descifrarSecreto(payload: string, secreto: string): Promise<string> {
  const [ivB64, dataB64] = payload.split(".");
  if (!ivB64 || !dataB64) throw new Error("Formato de secreto inválido.");
  const iv = fromB64(ivB64);
  const data = fromB64(dataB64);
  const clave = await derivarClave(secreto);
  const plano = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, clave, data);
  return dec.decode(plano);
}
