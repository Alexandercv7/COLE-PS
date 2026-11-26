import { conectarNode } from "./node-client";
import { DIR_PGLITE } from "./ruta";
import { sembrar, PASSWORD_DEMO } from "./seed";

const demo = !process.argv.includes("--sin-demo");
const c = await conectarNode({ databaseUrl: process.env.DATABASE_URL, dataDir: DIR_PGLITE });
await sembrar(c.db, { demo });
console.log(`✔ Datos iniciales cargados${demo ? " (con estudiantes de demostración)" : ""}.`);
console.log(`  Usuarios demo: 10000001..10000005 · equipo G4: 20000001..20000004 · contraseña: ${PASSWORD_DEMO}`);
await c.cerrar();
