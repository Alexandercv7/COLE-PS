import { useEffect, useState } from "react";
import { api } from "../api";
import { Kpi, fecha, ordenGrado, pct } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";

export default function Aulas() {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => { api("GET", "/api/catalogo").then(setD).catch((e) => setError(e.message)); }, []);
  const totales = d?.aulas.reduce((a: any, x: any) => ({ aforo: a.aforo + x.aforo, ocupadas: a.ocupadas + x.total }), { aforo: 0, ocupadas: 0 });
  const niveles: { nivel: string; grados: { grado: string; aulas: any[] }[]; aforo: number; ocupadas: number }[] = [];
  for (const a of [...(d?.aulas ?? [])].sort((x: any, y: any) => ordenGrado(x.grado) - ordenGrado(y.grado) || x.seccion.localeCompare(y.seccion))) {
    let n = niveles.find((x) => x.nivel === a.nivel); if (!n) { n = { nivel: a.nivel, grados: [], aforo: 0, ocupadas: 0 }; niveles.push(n); }
    let g = n.grados.find((x) => x.grado === a.grado); if (!g) { g = { grado: a.grado, aulas: [] }; n.grados.push(g); }
    g.aulas.push(a); n.aforo += a.aforo; n.ocupadas += a.total;
  }
  const tipo = d?.parametros.tipoMatriculaHoy ? (d.parametros.tipoMatriculaHoy === "REGULAR" ? "Regular" : "Extemporánea") : "Fuera de plazo";
  const hojas = (): Hoja[] => !d ? [] : [{ nombre: "Vacantes por aula", columnas: [{ titulo: "Nivel" }, { titulo: "Grado", ancho: 16 }, { titulo: "Aula" }, { titulo: "Sección" }, { titulo: "Aforo", tipo: "entero" }, { titulo: "Matriculados", tipo: "entero" }, { titulo: "% ocupación", tipo: "entero" }, { titulo: "Vacantes disponibles", tipo: "entero", ancho: 20 }, { titulo: "Regulares libres", tipo: "entero", ancho: 16 }, { titulo: "Reservadas libres (Ley 32289)", tipo: "entero", ancho: 28 }],
    filas: [...d.aulas].sort((x: any, y: any) => ordenGrado(x.grado) - ordenGrado(y.grado) || x.seccion.localeCompare(y.seccion)).map((a: any) => [a.nivel, a.grado, a.codigo, a.seccion, a.aforo, a.total, a.porcentaje, a.aforo - a.total, a.vacantesRegulares, a.vacantesReservadas]) }];
  return (<>
    <div className="cabecera"><div><h1>Vacantes y Aforo</h1><div className="miga">Inicio › Vacantes · Año lectivo 2027</div></div><AccionesReporte archivo="vacantes-aforo" hojas={hojas} deshabilitado={!d} /></div>
    <div className="contenido">
      <CabeceraImpresion titulo="Vacantes y aforo · Año lectivo 2027" detalle={d && [`Fecha del sistema ${fecha(d.parametros.fechaSistema)}`, `Matrícula ${tipo}`]} />
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="kpis con-hero">
          <Kpi hero etiqueta="Matrículas confirmadas" valor={<>{totales.ocupadas} <small style={{ fontSize: 18, opacity: .7 }}>/ {totales.aforo}</small></>} avance={pct(totales.ocupadas, totales.aforo)} nota={`${pct(totales.ocupadas, totales.aforo)} % del aforo total`} />
          <Kpi etiqueta="Vacantes disponibles" valor={totales.aforo - totales.ocupadas} tono={totales.aforo - totales.ocupadas === 0 ? "alerta" : "bien"} nota={`de ${totales.aforo} cupos en ${d.aulas.length} aulas`} />
          <Kpi etiqueta="Tipo de matrícula hoy" valor={tipo} nota={`Fecha del sistema ${fecha(d.parametros.fechaSistema)}`} />
        </div>
        {niveles.map((n) => (
          <section className="panel" key={n.nivel}>
            <header><div className="nivel-cab"><h2>{n.nivel}</h2><div className="mini" role="img" aria-label={`${pct(n.ocupadas, n.aforo)} %`}><i style={{ width: `${pct(n.ocupadas, n.aforo)}%` }} /></div></div>
              <small>{n.ocupadas} de {n.aforo} cupos · {n.aforo - n.ocupadas} libres</small></header>
            {n.grados.map((g) => (
              <div className="grado-fila" key={g.grado}>
                <h3>{g.grado}<small>{g.aulas.length} sección(es)</small></h3>
                <div className="aulas">{g.aulas.map((a: any) => {
                  const estado = a.porcentaje >= 100 ? "llena" : a.porcentaje >= 90 ? "casi" : "";
                  return (<div className={`aula-card ${estado}`} key={a.id}>
                    <div className="cab"><span className="cod">{a.codigo}<small>Sección {a.seccion}</small></span>{estado === "llena" ? <span className="chip rojo">Completa</span> : estado === "casi" ? <span className="chip naranja">Casi llena</span> : null}</div>
                    <div className="cupo"><span><b>{a.total}</b> de {a.aforo} cupos</span><span>{a.porcentaje} %</span></div>
                    <div className="meter" role="img" aria-label={`${a.porcentaje} % ocupado`}><i style={{ width: `${Math.min(100, a.porcentaje)}%` }} /></div>
                    <div className="libres"><span className="chip" title="Vacantes regulares libres">{a.vacantesRegulares} regulares libres</span><span className="chip" title="Reservadas por la Ley N.° 32289">{a.vacantesReservadas} reservadas libres</span></div>
                  </div>);
                })}</div>
              </div>))}
          </section>))}
        <div className="pie">Catálogo único de aulas. Aforo de {d.parametros.aforo} estudiantes por aula, con {d.parametros.reserva} vacantes reservadas (Ley N.° 32289).</div>
      </>)}
    </div></>);
}
