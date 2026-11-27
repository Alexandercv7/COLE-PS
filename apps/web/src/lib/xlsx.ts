/** Generador mínimo de libros Excel (.xlsx) sin dependencias: ZIP sin compresión + XML SpreadsheetML. */
export type TipoCol = "texto" | "moneda" | "entero" | "decimal" | "fecha";
export interface Columna { titulo: string; ancho?: number; tipo?: TipoCol }
export interface Hoja { nombre: string; columnas: Columna[]; filas: (string | number | null | undefined)[][] }

const enc = new TextEncoder();
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letra = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// Estilos: 0 normal, 1 encabezado, 2 moneda, 3 fecha, 4 entero, 5 decimal
const ESTILO: Record<TipoCol, number> = { texto: 0, moneda: 2, fecha: 3, entero: 4, decimal: 5 };
const STYLES = XML + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;S/ &quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF000066"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const serial = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5) + 25569; };
const nombreHoja = (n: string, i: number) => (n.replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 31) || `Hoja ${i + 1}`);

function xmlHoja(h: Hoja): string {
  const n = h.columnas.length; const ultima = Math.max(1, h.filas.length + 1);
  const cols = h.columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? Math.min(48, Math.max(12, c.titulo.length + 4))}" customWidth="1"/>`).join("");
  const cab = `<row r="1" ht="22" customHeight="1">${h.columnas.map((c, i) => `<c r="${letra(i)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(c.titulo)}</t></is></c>`).join("")}</row>`;
  const filas = h.filas.map((f, r) => {
    const celdas = h.columnas.map((c, i) => {
      const v = f[i]; if (v === null || v === undefined || v === "") return "";
      const ref = `${letra(i)}${r + 2}`; const tipo = c.tipo ?? "texto";
      if (tipo === "texto") return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
      if (tipo === "fecha") return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? `<c r="${ref}" s="${ESTILO.fecha}"><v>${serial(String(v))}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(String(v))}</t></is></c>`;
      const num = Number(v); return Number.isFinite(num) ? `<c r="${ref}" s="${ESTILO[tipo]}"><v>${num}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(String(v))}</t></is></c>`;
    }).join("");
    return `<row r="${r + 2}">${celdas}</row>`;
  }).join("");
  return XML + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${cab}${filas}</sheetData><autoFilter ref="A1:${letra(n - 1)}${ultima}"/></worksheet>`;
}

let TABLA: Uint32Array | null = null;
function crc32(b: Uint8Array) {
  if (!TABLA) { TABLA = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLA[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
function zip(archivos: { nombre: string; datos: Uint8Array }[]): Uint8Array {
  const f = new Date(); const hora = (f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1); const dia = ((f.getFullYear() - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate();
  const partes: Uint8Array[] = []; const central: Uint8Array[] = []; let pos = 0;
  for (const a of archivos) {
    const nom = enc.encode(a.nombre); const crc = crc32(a.datos);
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, hora, true); lh.setUint16(12, dia, true); lh.setUint32(14, crc, true); lh.setUint32(18, a.datos.length, true); lh.setUint32(22, a.datos.length, true); lh.setUint16(26, nom.length, true); lh.setUint16(28, 0, true);
    partes.push(new Uint8Array(lh.buffer), nom, a.datos);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, hora, true); ch.setUint16(14, dia, true); ch.setUint32(16, crc, true); ch.setUint32(20, a.datos.length, true); ch.setUint32(24, a.datos.length, true); ch.setUint16(28, nom.length, true); ch.setUint32(42, pos, true);
    central.push(new Uint8Array(ch.buffer), nom);
    pos += 30 + nom.length + a.datos.length;
  }
  const tam = central.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22)); fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true); fin.setUint32(12, tam, true); fin.setUint32(16, pos, true);
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]; const out = new Uint8Array(todo.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of todo) { out.set(p, o); o += p.length; } return out;
}

export function crearXlsx(hojas: Hoja[]): Blob {
  const h = hojas.length ? hojas : [{ nombre: "Datos", columnas: [{ titulo: "Sin datos" }], filas: [] }];
  const a = (nombre: string, texto: string) => ({ nombre, datos: enc.encode(texto) });
  const archivos = [
    a("[Content_Types].xml", XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${h.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    a("_rels/.rels", XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    a("xl/workbook.xml", XML + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${h.map((s, i) => `<sheet name="${esc(nombreHoja(s.nombre, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    a("xl/_rels/workbook.xml.rels", XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${h.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${h.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    a("xl/styles.xml", STYLES),
    ...h.map((s, i) => a(`xl/worksheets/sheet${i + 1}.xml`, xmlHoja(s))),
  ];
  return new Blob([zip(archivos) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
