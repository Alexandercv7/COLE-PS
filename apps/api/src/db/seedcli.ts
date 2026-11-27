import { conectarNode } from "./node-client";
import { DIR_PGLITE } from "./ruta";
import { PASSWORD_DEMO, sembrar, sembrarProduccion } from "./seed";

const produccion = process.argv.includes("--produccion");
const demo = !process.argv.includes("--sin-demo") && !produccion;
const c = await conectarNode({ databaseUrl: process.env.DATABASE_URL, dataDir: DIR_PGLITE });

if (produccion) {
  const usuarios = await sembrarProduccion(c.db);
  console.log(`✔ Aplicación en cero (${c.modo}): estructura académica base y ${usuarios.length} usuarios (equipo y promotora). Sin datos de demostración.`);
  console.log("\n  CLAVES TEMPORALES (se muestran una sola vez; cada persona debe cambiarla al ingresar):\n");
  for (const u of usuarios) console.log(`  ${u.dni}  ${u.rol.padEnd(15)} ${u.clave ?? "(ya existía: no se modificó)"}   ${u.nombres}`);
  console.log("\n  Guárdelas en un lugar seguro y entréguelas en persona. Los DNI 2000000X y 30000001 son provisionales.");
} else {
  await sembrar(c.db, { demo });
  console.log(`✔ Datos iniciales cargados${demo ? " (con estudiantes de demostración)" : ""}.`);
  console.log(`  Usuarios demo: 10000001..10000005 · equipo G4: 20000001..20000004 · contraseña: ${PASSWORD_DEMO}`);
}
await c.cerrar();
