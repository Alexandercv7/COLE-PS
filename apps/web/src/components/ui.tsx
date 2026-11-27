import type { ReactNode } from "react";

export const money = (v: unknown) => `S/ ${Number(v ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fecha = (v?: string) => (v ? v.split("-").reverse().join("/") : "-");
export const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);
/** Inicial 3-5 años primero y luego 1.° a 6.° de Primaria. */
export const ordenGrado = (n: string) => { const m = n.match(/\d+/); return (/inicial/i.test(n) ? 0 : 10) + (m ? Number(m[0]) : 0); };
/** "ABANTO ESQUIVEL, MALÚ" -> "AM" */
export const inicialesNombre = (n: string) => {
  const [ap, no] = n.split(",").map((s) => s.trim());
  return ((ap?.[0] ?? "") + (no?.[0] ?? ap?.split(" ")[1]?.[0] ?? "")).toUpperCase();
};
export const quitaTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Kpi({ etiqueta, valor, nota, tono, hero, avance }: { etiqueta: string; valor: ReactNode; nota?: ReactNode; tono?: "alerta" | "bien"; hero?: boolean; avance?: number }) {
  return (
    <div className={`kpi ${hero ? "hero" : ""} ${tono ?? ""}`}>
      <span className="et">{etiqueta}</span>
      <span className="val">{valor}</span>
      {avance !== undefined && <div className="mini" role="img" aria-label={`${avance} %`}><i style={{ width: `${Math.min(100, Math.max(0, avance))}%` }} /></div>}
      {nota && <span className="nota">{nota}</span>}
    </div>
  );
}

export function Vacio({ titulo, texto, bien = true }: { titulo: string; texto?: string; bien?: boolean }) {
  return (
    <div className="vacio">
      {bien && <div className="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>}
      <b>{titulo}</b>{texto && <span>{texto}</span>}
    </div>
  );
}

export function IconoBuscar() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
}

export const nombreConceptoDeuda = (concepto: string, numero?: number) =>
  concepto === "CUOTA" ? `Cuota ${String(numero ?? 0).padStart(2, "0")}` : concepto === "MATRICULA" ? "Matrícula" : concepto === "PACK_MODULOS" ? "Pack de Módulos" : concepto;
