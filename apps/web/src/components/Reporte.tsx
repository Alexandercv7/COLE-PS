import { useState } from "react";
import { createPortal } from "react-dom";
import { ROLES, leerSesion } from "../api";
import { crearXlsx, descargarBlob, type Hoja } from "../lib/xlsx";

const ahora = () => new Date().toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "long", timeStyle: "short" });
export const nombreArchivo = (base: string) => `${base}-${new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" })}`;

/** Encabezado y pie que solo aparecen al imprimir o guardar como PDF: logo con nombre del colegio, título, filtros y emisión. */
export function CabeceraImpresion({ titulo, detalle }: { titulo: string; detalle?: (string | false | undefined)[] | null | false }) {
  const s = leerSesion(); const rol = ROLES.find((r) => r.valor === s?.usuario.rol)?.etiqueta;
  const lineas = (detalle || []).filter(Boolean) as string[];
  return (<>
    <div className="hoja-cab">
      <div className="hoja-marca"><img src="/img/logo.png" alt="I.E.P. María del Perpetuo Socorro" /></div>
      <div className="hoja-titulo"><h1>{titulo}</h1>{lineas.length > 0 && <p>{lineas.join(" · ")}</p>}
        <small>Emitido el {ahora()}{s && <> por {s.usuario.nombres} ({rol})</>}</small></div>
    </div>
    {createPortal(<div className="hoja-pie"><span>I.E.P. María del Perpetuo Socorro · SGP-MPS 2027 · Sistema de control de pagos</span><span>Documento reservado: contiene datos personales (Ley N.° 29733)</span></div>, document.body)}
  </>);
}

/** Tres salidas del mismo informe: Imprimir, Descargar PDF (mismo formato de impresión) y Descargar Excel. */
export function AccionesReporte({ archivo, hojas, deshabilitado }: { archivo: string; hojas?: () => Hoja[] | Promise<Hoja[]>; deshabilitado?: boolean }) {
  const [aviso, setAviso] = useState("");
  const [generando, setGenerando] = useState(false);
  const imprimir = () => window.print();
  const pdf = () => {
    const previo = document.title; document.title = nombreArchivo(archivo);
    const restaurar = () => { document.title = previo; window.removeEventListener("afterprint", restaurar); };
    window.addEventListener("afterprint", restaurar);
    setAviso("En la ventana que se abre, elija «Guardar como PDF» como destino."); setTimeout(() => setAviso(""), 7000);
    window.print();
  };
  const excel = async () => {
    if (!hojas) return;
    setGenerando(true);
    try { descargarBlob(crearXlsx(await hojas()), `${nombreArchivo(archivo)}.xlsx`); setAviso("Excel descargado."); }
    catch (e) { setAviso(`No se pudo generar el Excel: ${(e as Error).message}`); }
    finally { setGenerando(false); setTimeout(() => setAviso(""), 5000); }
  };
  const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
  return (
    <div className="acciones-reporte no-imprimir">
      <button className="btn suave" onClick={imprimir} disabled={deshabilitado}><Ico d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z" />Imprimir</button>
      <button className="btn suave" onClick={pdf} disabled={deshabilitado}><Ico d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 14h6M9 17h4" />Descargar PDF</button>
      {hojas && <button className="btn suave" onClick={excel} disabled={deshabilitado || generando}><Ico d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />{generando ? "Generando…" : "Descargar Excel (.xlsx)"}</button>}
      {aviso && <span className="aviso-reporte" role="status">{aviso}</span>}
    </div>
  );
}
