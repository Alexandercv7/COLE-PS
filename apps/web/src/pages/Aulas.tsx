import { useEffect, useState } from "react";
import { api } from "../api";

export default function Aulas() {
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => { api("GET", "/api/catalogo").then(setD).catch((e) => setError(e.message)); }, []);
  const totales = d?.aulas.reduce((a: any, x: any) => ({ aforo: a.aforo + x.aforo, ocupadas: a.ocupadas + x.total }), { aforo: 0, ocupadas: 0 });
  return (<>
    <div className="cabecera"><div><h1>Vacantes y Aforo</h1><div className="miga">Inicio › Vacantes · Año lectivo 2027</div></div></div>
    <div className="contenido">
      {error && <div className="aviso error">{error}</div>}
      {d && (<>
        <div className="resumen">
          <div><b>{totales.ocupadas} / {totales.aforo}</b><span>Matrículas confirmadas / aforo total</span></div>
          <div><b>{totales.aforo - totales.ocupadas}</b><span>Vacantes disponibles</span></div>
          <div><b>{d.parametros.tipoMatriculaHoy ? (d.parametros.tipoMatriculaHoy === "REGULAR" ? "Regular" : "Extemporánea") : "Fuera de plazo"}</b><span>Matrícula a la fecha {d.parametros.fechaSistema.split("-").reverse().join("/")}</span></div>
        </div>
        <div className="tarjeta"><table>
          <thead><tr><th>Aula</th><th>Nivel</th><th>Grado</th><th>Ocupación</th><th>Regulares libres</th><th>Reservadas libres (Ley N.° 32289)</th></tr></thead>
          <tbody>{d.aulas.map((a: any) => (
            <tr key={a.id}><td><b>{a.codigo}</b> · {a.seccion}</td><td>{a.nivel}</td><td>{a.grado}</td>
              <td style={{ minWidth: 180 }}><div className={`barra ${a.porcentaje >= 100 ? "lleno" : a.porcentaje >= 90 ? "casi" : ""}`}><div style={{ width: `${a.porcentaje}%` }} /></div><small>{a.total} / {a.aforo} · {a.porcentaje} %</small></td>
              <td>{a.vacantesRegulares}</td><td>{a.vacantesReservadas}</td></tr>))}</tbody></table></div>
        <div className="pie">Catálogo único de aulas. Aforo de {d.parametros.aforo} estudiantes por aula, con {d.parametros.reserva} vacantes reservadas.</div>
      </>)}
    </div></>);
}
