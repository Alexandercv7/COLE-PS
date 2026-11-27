/** Presentación legible de los datos que devuelven las herramientas autorizadas del asistente. */
const sol = (v: number) => `S/ ${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const entero = (v: number) => Number(v ?? 0).toLocaleString("en-US");
const fecha = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : iso);
const mes = (ym: string) => {
  const [a, m] = ym.split("-");
  return `${["", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][Number(m)] ?? m} ${a}`;
};

export const NOMBRE_HERRAMIENTA: Record<string, string> = {
  consultar_estudiantes: "Alumnos", consultar_estudiante: "Alumno", consultar_deudores: "Deudores",
  consultar_recaudacion: "Recaudación", consultar_morosidad: "Morosidad", comparar_periodos: "Comparación", generar_reporte: "Reporte",
};

function Barras({ filas, formato = sol, titulo }: { filas: { etiqueta: string; valor: number; nota?: string }[]; formato?: (v: number) => string; titulo: string }) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  return (
    <figure className="ia-barras">
      <figcaption>{titulo}</figcaption>
      {filas.map((f) => (
        <div className="ia-barra" key={f.etiqueta}>
          <span className="ia-barra-et">{f.etiqueta}</span>
          <span className="ia-barra-pista"><span style={{ width: `${Math.max(2, (f.valor / max) * 100)}%` }} /></span>
          <span className="ia-barra-val">{formato(f.valor)}{f.nota && <small> {f.nota}</small>}</span>
        </div>
      ))}
    </figure>
  );
}

const Cifras = ({ items }: { items: { etiqueta: string; valor: string }[] }) => (
  <dl className="ia-cifras">{items.map((i) => <div key={i.etiqueta}><dt>{i.etiqueta}</dt><dd>{i.valor}</dd></div>)}</dl>
);

function TablaDeudores({ top }: { top: any[] }) {
  if (!top?.length) return null;
  return (
    <table className="ia-tabla">
      <thead><tr><th>Estudiante</th><th>Aula</th><th className="num">Deuda vencida</th><th className="num">Atraso</th></tr></thead>
      <tbody>{top.map((d) => <tr key={d.estudianteId}><td>{d.estudiante}</td><td>{d.aula}</td><td className="num">{sol(d.monto)}</td><td className="num">{d.dias} días</td></tr>)}</tbody>
    </table>
  );
}

function Morosidad({ d }: { d: any }) {
  return (<>
    <Cifras items={[
      { etiqueta: "Morosidad", valor: `${Number(d.tasa).toFixed(2)} %` }, { etiqueta: "Deuda vencida", valor: sol(d.deudaVencida) },
      { etiqueta: "Cuotas vencidas", valor: entero(d.cuotasVencidas) },
    ]} />
    <Barras titulo="Deuda vencida según días de atraso" filas={d.tramos.map((t: any) => ({ etiqueta: `${t.tramo} días`, valor: t.monto, nota: `· ${t.cantidad} cuotas` }))} />
  </>);
}

function Recaudacion({ d }: { d: any }) {
  const meses = (d.mensual ?? []).slice(-8);
  return (<>
    <Cifras items={[{ etiqueta: "Recaudado", valor: sol(d.total) }, { etiqueta: "Pagos", valor: entero(d.pagos) }]} />
    {!!meses.length && <Barras titulo="Recaudación por mes" filas={meses.map((m: any) => ({ etiqueta: mes(m.mes), valor: m.monto }))} />}
  </>);
}

function Alumnos({ d }: { d: any }) {
  const aulas = (d.porAula ?? []).filter((a: any) => a.registrados > 0);
  return (<>
    <Cifras items={[{ etiqueta: "Registrados", valor: entero(d.registrados) }, { etiqueta: "Matrícula confirmada", valor: entero(d.matriculados) }, { etiqueta: "En proceso", valor: entero(d.enProceso) }]} />
    {!!aulas.length && aulas.length <= 24 && <Barras titulo="Matrícula confirmada por aula (aforo 20)" formato={entero}
      filas={aulas.map((a: any) => ({ etiqueta: `${a.aula} · ${String(a.grado).replace(" Primaria", "").replace("Inicial ", "Ini ")}`, valor: a.matriculados, nota: `/ ${a.aforo}` }))} />}
  </>);
}

function Comparacion({ d }: { d: any }) {
  const fila = (nombre: string, a: number, b: number, dif: number, buenoSube: boolean) => (
    <tr><th scope="row">{nombre}</th><td className="num">{sol(a)}</td><td className="num">{sol(b)}</td>
      <td className={`num ${dif === 0 ? "" : (dif > 0) === buenoSube ? "bien" : "mal"}`}>{dif >= 0 ? "+" : "−"}{sol(Math.abs(dif))}</td></tr>
  );
  return (
    <table className="ia-tabla">
      <thead><tr><th></th><th className="num">{fecha(d.fechaA)}</th><th className="num">{fecha(d.fechaB)}</th><th className="num">Variación</th></tr></thead>
      <tbody>{fila("Recaudación", d.recaudacionA, d.recaudacionB, d.variacionRecaudacion, true)}{fila("Deuda vencida", d.deudaVencidaA, d.deudaVencidaB, d.variacionDeuda, false)}</tbody>
    </table>
  );
}

export default function ResultadoIA({ herramienta, datos }: { herramienta?: string; datos: any }) {
  if (!datos) return null;
  switch (herramienta) {
    case "consultar_recaudacion": return <Recaudacion d={datos} />;
    case "consultar_morosidad": return <Morosidad d={datos} />;
    case "consultar_deudores": return <><Cifras items={[{ etiqueta: "Con deuda vencida", valor: entero(datos.estudiantes) }, { etiqueta: "Total vencido", valor: sol(datos.total) }]} /><TablaDeudores top={datos.top} /></>;
    case "consultar_estudiantes": return <Alumnos d={datos} />;
    case "comparar_periodos": return <Comparacion d={datos} />;
    case "generar_reporte": return (<>
      <Cifras items={[{ etiqueta: "Recaudado", valor: sol(datos.recaudacion?.total) }, { etiqueta: "Deuda vencida", valor: sol(datos.morosidad?.deudaVencida) }, { etiqueta: "Morosidad", valor: `${Number(datos.morosidad?.tasa ?? 0).toFixed(2)} %` }]} />
      <TablaDeudores top={datos.deudores?.top} />
    </>);
    default: return null;
  }
}
