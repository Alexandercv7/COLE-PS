import { useEffect, useState } from "react";

/** Consultas predefinidas escritas como frases: los huecos de fecha son selectores de fecha. */
type Parte = string | { fecha: "a" | "b" };
const PLANTILLAS: { id: string; partes: Parte[] }[] = [
  { id: "alumnos", partes: ["¿Cuántos alumnos hay matriculados?"] },
  { id: "deudores", partes: ["¿Quiénes son los principales deudores al ", { fecha: "b" }, "?"] },
  { id: "recaudo", partes: ["¿Cuánto se recaudó al ", { fecha: "b" }, "?"] },
  { id: "moros", partes: ["¿Cuál es la tasa de morosidad en Primaria al ", { fecha: "b" }, "?"] },
  { id: "compara", partes: ["Compara la recaudación entre el ", { fecha: "a" }, " y el ", { fecha: "b" }, "."] },
  { id: "reporte", partes: ["Genera un reporte de recaudación y morosidad al ", { fecha: "b" }, "."] },
];

const restar = (iso: string, dias: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10); };
const ddmmaaaa = (iso: string) => iso.split("-").reverse().join("/");

export default function PreguntasRapidas({ fechaSistema, deshabilitado, onPreguntar }: { fechaSistema?: string; deshabilitado: boolean; onPreguntar: (texto: string) => void }) {
  const hoy = fechaSistema || new Date().toISOString().slice(0, 10);
  const [abierto, setAbierto] = useState(true);
  const [fechas, setFechas] = useState({ a: restar(hoy, 90), b: hoy });
  useEffect(() => { setFechas({ a: restar(hoy, 90), b: hoy }); }, [hoy]);

  function preguntar(partes: Parte[]) {
    let { a, b } = fechas;
    if (a > b) [a, b] = [b, a];
    setAbierto(false); // libera espacio para la conversación; se vuelve a abrir con «Consultas rápidas»
    onPreguntar(partes.map((p) => typeof p === "string" ? p : ddmmaaaa(p.fecha === "a" ? a : b)).join(""));
  }

  return (
    <details className="ia-rapidas" open={abierto} onToggle={(e) => setAbierto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Consultas rápidas <span>Cambie las fechas antes de preguntar</span></summary>
      <ul>
        {PLANTILLAS.map((q) => (
          <li key={q.id}>
            <p>
              {q.partes.map((p, i) => typeof p === "string" ? <span key={i}>{p}</span> : (
                <input key={i} type="date" className="ia-fecha" value={fechas[p.fecha]} aria-label={p.fecha === "a" ? "Fecha inicial" : "Fecha de corte"}
                  onChange={(e) => e.target.value && setFechas((f) => ({ ...f, [p.fecha]: e.target.value }))} />
              ))}
            </p>
            <button type="button" className="ia-preguntar" disabled={deshabilitado} onClick={() => preguntar(q.partes)} aria-label={`Preguntar: ${q.partes.map((p) => typeof p === "string" ? p : "fecha").join("")}`}>Preguntar</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
