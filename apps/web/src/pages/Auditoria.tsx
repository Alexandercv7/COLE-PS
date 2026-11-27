import { Fragment, useEffect, useState } from "react";
import { api } from "../api";
import { Kpi, Vacio } from "../components/ui";
import { AccionesReporte, CabeceraImpresion } from "../components/Reporte";
import type { Hoja } from "../lib/xlsx";

const ACCIONES: Record<string, string> = {
  LOGIN: "Inicio de sesión", CAMBIAR_CLAVE: "Cambio de clave", CAMBIO_CLAVE: "Cambio de clave",
  USUARIO_CREAR: "Usuario creado", USUARIO_EDITAR: "Usuario editado", USUARIO_CAMBIAR_ROL: "Cambio de rol", USUARIO_RESTABLECER_CLAVE: "Clave restablecida",
  ESTRUCTURA_AULA_CREAR: "Aula creada", ESTRUCTURA_AULA_EDITAR: "Aula modificada", ESTRUCTURA_GRADO_CREAR: "Grado creado", ESTRUCTURA_GRADO_EDITAR: "Grado modificado",
  ESTUDIANTE_CREAR: "Estudiante registrado", ESTUDIANTE_ACTUALIZAR: "Estudiante actualizado", ESTUDIANTE_BAJA: "Baja de estudiante",
  MATRICULA_CREAR: "Matrícula creada", MATRICULA_CONFIRMAR: "Matrícula confirmada", MATRICULA_ANULAR: "Matrícula anulada", MATRICULA_CHECKLIST: "Requisitos de matrícula",
  PAGO_REGISTRAR: "Pago registrado", MIGRACION_SIMULAR: "Simulación de carga", MIGRACION_CARGAR: "Carga de datos",
  IA_CONSULTA: "Consulta al asistente", IA_FEEDBACK: "Valoración del asistente", IA_CONFIG: "Configuración de IA", FECHA_SISTEMA: "Cambio de fecha del sistema",
};
const etiqueta = (c: string) => ACCIONES[c] ?? c.toLowerCase().replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
const RESULTADOS: [string, string][] = [["", "Todos"], ["OK", "Correctos"], ["ERROR", "Errores"], ["DENEGADO", "Denegados"]];
const NOMBRE_RESULTADO: Record<string, string> = { OK: "Correcto", ERROR: "Error", DENEGADO: "Denegado" };
const diaLima = (s: string) => new Date(s).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const horaLima = (s: string) => new Date(s).toLocaleTimeString("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const titulo = (dia: string) => {
  const hoy = diaLima(new Date().toISOString()); const ayer = diaLima(new Date(Date.now() - 864e5).toISOString());
  const largo = new Date(`${dia}T12:00:00-05:00`).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" });
  return dia === hoy ? `Hoy · ${largo}` : dia === ayer ? `Ayer · ${largo}` : largo.replace(/^./, (x) => x.toUpperCase());
};

export default function Auditoria() {
  const [f, setF] = useState({ usuario: "", accion: "", resultado: "", desde: "", hasta: "" });
  const [d, setD] = useState<{ total: number; filas: any[] }>({ total: 0, filas: [] });
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    setCargando(true);
    const t = setTimeout(() => {
      const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
      api("GET", `/api/auditoria?${qs}`).then((r) => { setD(r); setError(""); }).catch((e) => setError(e.message)).finally(() => setCargando(false));
    }, 200);
    return () => clearTimeout(t);
  }, [f]);

  const hojas = async (): Promise<Hoja[]> => {
    const qs = new URLSearchParams({ ...(Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>), limite: "500" }).toString();
    const r = await api("GET", `/api/auditoria?${qs}`);
    return [{ nombre: "Auditoría", columnas: [{ titulo: "Fecha", tipo: "fecha", ancho: 12 }, { titulo: "Hora", ancho: 10 }, { titulo: "Usuario (DNI)", ancho: 15 }, { titulo: "Acción", ancho: 28 }, { titulo: "Código de acción", ancho: 26 }, { titulo: "Entidad", ancho: 18 }, { titulo: "N.° entidad" }, { titulo: "IP", ancho: 16 }, { titulo: "Resultado" }],
      filas: r.filas.map((a: any) => [diaLima(a.fecha), horaLima(a.fecha), a.usuarioDni ?? "", etiqueta(a.accion), a.accion, a.entidad ?? "", a.entidadId ?? "", a.ip ?? "", NOMBRE_RESULTADO[a.resultado] ?? a.resultado]) }];
  };
  const fallidos = d.filas.filter((a) => a.resultado !== "OK").length;
  const usuarios = new Set(d.filas.map((a) => a.usuarioDni).filter(Boolean)).size;
  const hayFiltros = Object.values(f).some(Boolean);
  const opcionesAccion = Object.entries(ACCIONES).filter(([k]) => k !== "CAMBIO_CLAVE").sort((a, b) => a[1].localeCompare(b[1], "es"));

  return (<>
    <div className="cabecera"><div><h1>Auditoría</h1><div className="miga">Inicio › Auditoría · Registro de acciones</div></div><AccionesReporte archivo="auditoria" hojas={hojas} /></div>
    <div className="contenido">
      <CabeceraImpresion titulo="Auditoría · Registro de acciones" detalle={[f.usuario && `Usuario ${f.usuario}`, f.accion && etiqueta(f.accion), f.resultado && NOMBRE_RESULTADO[f.resultado], f.desde && `Desde ${f.desde.split("-").reverse().join("/")}`, f.hasta && `Hasta ${f.hasta.split("-").reverse().join("/")}`, `${d.filas.length} de ${d.total} registro(s)`]} />
      <div className="barra-filtros no-imprimir">
        <label className="f">Usuario (DNI)<input inputMode="numeric" placeholder="Ej. 20000001" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="f">Acción<select value={f.accion} onChange={(e) => setF({ ...f, accion: e.target.value })} style={{ minWidth: 220 }}>
          <option value="">Todas las acciones</option>{opcionesAccion.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="f">Desde<input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></label>
        <label className="f">Hasta<input type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></label>
        <span className="relleno" />
        {hayFiltros && <button className="btn suave" onClick={() => setF({ usuario: "", accion: "", resultado: "", desde: "", hasta: "" })}>Quitar filtros</button>}
      </div>
      <div className="herramientas">
        <div className="seg-filtro" role="group" aria-label="Resultado">
          {RESULTADOS.map(([v, t]) => <button key={v} className={f.resultado === v ? "on" : ""} onClick={() => setF({ ...f, resultado: v })}>{t}</button>)}
        </div>
        <span className="pie" style={{ margin: "0 0 0 auto" }} role="status">{cargando ? "Buscando…" : `${d.total} registro(s) · se muestran los ${d.filas.length} más recientes`}</span>
      </div>
      {error && <div className="aviso error" role="alert">{error}</div>}
      <div className="kpis">
        <Kpi etiqueta="Registros encontrados" valor={d.total} nota={`${d.filas.length} en pantalla`} />
        <Kpi etiqueta="Usuarios distintos" valor={usuarios} nota="En los registros mostrados" />
        <Kpi etiqueta="Errores o denegados" valor={fallidos} tono={fallidos > 0 ? "alerta" : "bien"} nota={fallidos > 0 ? "Revise las filas marcadas" : "Sin incidencias en la vista"} />
      </div>
      <section className="panel">
        {d.filas.length ? <table>
          <thead><tr><th>Hora</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>IP</th><th>Resultado</th></tr></thead>
          <tbody>{d.filas.map((a, i, arr) => {
            const dia = diaLima(a.fecha); const nuevo = i === 0 || diaLima(arr[i - 1].fecha) !== dia;
            return <Fragment key={a.id}>
              {nuevo && <tr className="aud-dia"><td colSpan={6}>{titulo(dia)}</td></tr>}
              <tr className={a.resultado === "ERROR" ? "aud-mal" : a.resultado === "DENEGADO" ? "aud-den" : ""}>
                <td className="aud-hora">{horaLima(a.fecha)}</td><td className="aud-usuario">{a.usuarioDni ?? "—"}</td>
                <td className="aud-accion"><b>{etiqueta(a.accion)}</b><small>{a.accion}</small></td>
                <td>{a.entidad ? <>{a.entidad.replace(/_/g, " ")}{a.entidadId != null && <span className="concepto-sub">N.° {a.entidadId}</span>}</> : "—"}</td>
                <td>{a.ip ?? "—"}</td>
                <td><span className={`aud-resultado ${a.resultado}`}><i />{NOMBRE_RESULTADO[a.resultado] ?? a.resultado}</span></td>
              </tr></Fragment>;
          })}</tbody></table>
          : !cargando && <Vacio bien={false} titulo="No hay registros con estos filtros" texto="Pruebe con otro rango de fechas o quite los filtros." />}
      </section>
    </div></>);
}
