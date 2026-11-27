import { conectarNode } from "./node-client";
import { DIR_PGLITE } from "./ruta";
import { sembrar } from "./seed";
import { sembrarPrueba, CORTE_PRUEBA } from "./seed-prueba";

const c = await conectarNode({ databaseUrl: process.env.DATABASE_URL, dataDir: DIR_PGLITE });
await sembrar(c.db, { demo: true });
await sembrarPrueba(c.db, { log: (m) => console.log("✔ " + m) });
console.log(`  Pagos simulados hasta ${CORTE_PRUEBA}. Para ver deudas vencidas use fecha de corte ${CORTE_PRUEBA} (o FECHA_SISTEMA=${CORTE_PRUEBA}).`);
await c.cerrar();
