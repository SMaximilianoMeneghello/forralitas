/* Prueba el cuadro "Unidades vendidas de los productos para separar" de
   la Caja (v1.1.5) contra el emulador local de Firebase. */
import fs from "node:fs";
import {
    abrirNavegador, nuevaPC, vaciarEmulador, escribirDoc,
    visible, estado, afirmar, esperar
} from "./util.mjs";

const doc = (datos) => ({ datos, actualizado: Date.now() });
const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

// Lunes de esta semana y fechas relativas a él.
const hoy = new Date();
const lunes = new Date(hoy); lunes.setHours(11, 0, 0, 0);
lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
const dia = (semanasAtras, diaSemana) =>{ const d = new Date(lunes); d.setDate(d.getDate() - 7 * semanasAtras + diaSemana); return d; };
const hoyMismo = new Date(); hoyMismo.setHours(Math.max(0, hoyMismo.getHours() - 1));

let n = 0;
const venta = (fecha, vendedor, items, opciones = {}) =>{
    n++;
    const total = items.reduce((a, i) => a + i.subtotal, 0);
    const debe = !!opciones.debe;
    return {
        id: "V" + (1790000000000 + n), fecha: fecha.toISOString(), fechaTexto: fecha.toLocaleString("es-AR"),
        cliente: opciones.cliente || null, vendedor: { usuario: vendedor.toLowerCase(), nombre: vendedor },
        productos: items, total, metodoPago: debe ? "debe" : "efectivo",
        pago: debe ? { efectivo: 0, transferencia: 0, tarjeta: 0 } : { efectivo: total, transferencia: 0, tarjeta: 0 },
        saldoPendiente: debe ? total : 0, pagada: !debe, _borrado: false, _act: new Date()
    };
};
const bolsa = (id, nombre, cant, peso) => ({ id, nombre, cantidad: cant, precio: 10000, modo: "bolsa", subtotal: cant * 10000, bolsas: cant, kg: cant * peso });
const kilos = (id, nombre, kg, peso) => ({ id, nombre, cantidad: kg, precio: 500, modo: "kg", subtotal: kg * 500, bolsas: kg / peso, kg });

const ventas = [
    venta(hoyMismo, "Ana", [bolsa("PA", "ALFA VERDE", 2, 20)]),                                        // esta semana
    venta(dia(1, 2), "Lorena", [bolsa("PA", "ALFA VERDE", 5, 20)]),                                    // semana pasada
    venta(dia(1, 3), "Ana", [bolsa("P40", "MAIZ X 40KG", 3, 40), kilos("P40", "MAIZ X 40KG", 20, 40)]),
    venta(dia(2, 1), "Ana", [bolsa("PA", "ALFA VERDE", 4, 20)], { debe: true, cliente: { id: "C1", nombre: "CARLOS" } }), // fiado
    venta(dia(3, 4), "Lorena", [bolsa("P50", "MAIZ X 50 KG", 1, 50)]),
    venta(dia(9, 2), "Ana", [bolsa("PA", "ALFA VERDE", 100, 20)]),                                     // fuera de 8 semanas
    venta(dia(1, 1), "Ana", [bolsa("PAV", "AVENA", 10, 30)])                                            // no es para separar
];

await vaciarEmulador();
await escribirDoc("forralitasDatos/usuarios", doc([
    { usuario: "maxiadmin", nombre: "Maxi (Administrador)", rol: "admin", password: "forralitasadmin" },
    { usuario: "ana", nombre: "Ana", rol: "empleado", password: "ana123" }
]));
await escribirDoc("forralitasDatos/productos", doc([
    { id: "PA", nombre: "ALFA VERDE", pesoBolsa: 20, precioBolsa: 10000, precioKg: 500, stock: 100, stockMinimo: 0 },
    { id: "P40", nombre: "MAIZ X 40KG", pesoBolsa: 40, precioBolsa: 10000, precioKg: 500, stock: 100, stockMinimo: 0 },
    { id: "P50", nombre: "MAIZ X 50 KG", pesoBolsa: 50, precioBolsa: 10000, precioKg: 500, stock: 100, stockMinimo: 0 },
    { id: "PAV", nombre: "AVENA", pesoBolsa: 30, precioBolsa: 10000, precioKg: 500, stock: 100, stockMinimo: 0 }
]));
await escribirDoc("forralitasDatos/clientes", doc([{ id: "C1", nombre: "CARLOS", saldo: 40000, pagos: [] }]));
await escribirDoc("forralitasDatos/_porRegistro_historialVentas", { fecha: Date.now(), cantidad: ventas.length });
await escribirDoc("forralitasDatos/_porRegistro_eliminaciones", { fecha: Date.now(), cantidad: 0 });
for(const v of ventas) await escribirDoc("forralitasVentas/" + v.id, v);

const nav = await abrirNavegador();
const pcs = [];

async function ingresar(p, usuario, clave){
    await visible(p, "#pantallaLogin", 30000);
    await p.waitForFunction("typeof usuarios !== 'undefined' && usuarios.length > 0 && !document.querySelector('#formLogin button[type=submit]').disabled", null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.fill("#loginUsuario", usuario);
    await p.fill("#loginPassword", clave);
    await p.click("#formLogin button[type=submit]");
    await visible(p, "#appPrincipal");
}

// Lee el cuadro como { "Alfa": [celdas...], ... } con los textos visibles.
const leerCuadro = (p) => p.evaluate(() =>{
    const t = document.querySelector("#mjUnidades table");
    if(!t) return null;
    const cab = [...t.querySelectorAll("thead th")].map(th => th.textContent.trim());
    const filas = {};
    t.querySelectorAll("tbody tr").forEach(tr =>{
        const celdas = [...tr.querySelectorAll("td")].map(td => td.textContent.replace(/\s+/g, " ").trim());
        filas[celdas[0]] = celdas.slice(1);
    });
    return { cab, filas };
});

try{

const A = await nuevaPC(nav); pcs.push(A);
const p = A.pagina;
await ingresar(p, "maxiadmin", "forralitasadmin");
await p.evaluate("localStorage.removeItem('mjVistaUnidades'); localStorage.removeItem('mjUnidadesOculto')");
await p.click("#Reportes");
await esperar(p, "!!document.querySelector('#mjUnidades table')", "en la Caja aparece el cuadro de unidades vendidas");

let c = await leerCuadro(p);
console.log("    columnas:", c.cab.join(" | "));
console.log("    filas:", JSON.stringify(c.filas));
afirmar(c.cab.length === 1 + 8 + 2, "últimas 8 semanas: 8 columnas + total + promedio");
afirmar(c.cab[8].includes("en curso"), "la semana actual figura como 'en curso'");
const alfa = c.filas["🌿 Alfa"], maiz = c.filas["🌽 Maíz"];
afirmar(!!alfa && !!maiz, "una fila por cada cosa para separar (Alfa y Maíz)");
afirmar(alfa[5] === "4" && alfa[6] === "5" && alfa[7] === "2", "Alfa semana a semana: 4 (fiado) · 5 · 2");
afirmar(alfa[8] === "11", "total Alfa = 11 bolsas (no cuenta la venta de hace 9 semanas)");
afirmar(alfa[9] === "1,3", "promedio Alfa = 9 bolsas en 7 semanas completas = 1,3 por semana");
afirmar(maiz[4] === "1" && maiz[6] === "3 +20 kg", "Maíz: 1 bolsa · 3 bolsas + 20 kg sueltos");
afirmar(maiz[8] === "4 +20 kg", "total Maíz: 4 bolsas + 20 kg");
afirmar(!!c.filas["MAIZ X 40KG"] && !!c.filas["MAIZ X 50 KG"], "Maíz se abre por producto (40 kg y 50 kg)");
afirmar(!Object.keys(c.filas).some(k => k.includes("AVENA")), "los productos que no son para separar no aparecen");

await p.selectOption("#mjVistaUnidades", "4").catch(async () =>{
    await p.click("#mjVistaUnidades + .selectBoton");
    await p.click(".selectPop.visible [data-indice='0']");
});
await esperar(p, "document.querySelectorAll('#mjUnidades thead th').length === 1 + 4 + 2", "cambiar a 'Últimas 4 semanas'");
c = await leerCuadro(p);
afirmar(c.filas["🌿 Alfa"][4] === "11", "con 4 semanas el total de Alfa sigue en 11");

// Con el período de arriba: solo hoy.
await p.click("#mjVistaUnidades + .selectBoton");
await p.click(".selectPop.visible [data-indice='3']");
await p.click("#btnHoyReporte");
await esperar(p, "document.querySelectorAll('#mjUnidades thead th').length === 3", "con 'las fechas elegidas arriba' (hoy): una sola columna, sin promedio");
c = await leerCuadro(p);
afirmar(c.filas["🌿 Alfa"][0] === "2" && c.filas["🌽 Maíz"][0] === "—", "hoy: 2 de Alfa y nada de Maíz");

// Ocultar / mostrar queda recordado.
await p.click("#mjUnidades .btnCancelar");
await esperar(p, "!document.querySelector('#mjUnidades table')", "se puede ocultar (queda solo una línea)");
await p.click("#Dashboard"); await p.click("#Reportes");
await esperar(p, "!!document.getElementById('mjUnidades') && !document.querySelector('#mjUnidades table')", "y queda oculto al volver a la Caja");
await p.click("#mjUnidades .btnCancelar");
await esperar(p, "!!document.querySelector('#mjUnidades table')", "se vuelve a mostrar");

// Exportar la caja incluye el cuadro.
await p.click("#mjVistaUnidades + .selectBoton");
await p.click(".selectPop.visible [data-indice='1']");
const [descarga] = await Promise.all([p.waitForEvent("download"), p.click(".mjBarraCaja .btnCancelar >> nth=1")]);
const csv = fs.readFileSync(await descarga.path(), "utf8");
afirmar(csv.includes("Unidades vendidas") && csv.includes("Alfa") && csv.includes("MAIZ X 40KG"), "exportar la caja a Excel incluye las unidades vendidas");
if(process.env.CAPTURA){ await p.evaluate("document.getElementById('mjUnidades').scrollIntoView({block:'center'})"); await p.waitForTimeout(400); await p.screenshot({ path: process.env.CAPTURA }); }

// Una empleada ve solo lo que vendió ella.
await p.click("#btnCerrarSesion");
await ingresar(p, "ana", "ana123");
await p.click("#Reportes");
await esperar(p, "!!document.querySelector('#mjUnidades table')", "la empleada también lo ve");
c = await leerCuadro(p);
afirmar(c.filas["🌿 Alfa"][8] === "6" && c.filas["🌽 Maíz"][8] === "3 +20 kg", "pero solo con sus ventas (Alfa 6, Maíz 3 + 20 kg)");
afirmar(await estado(p, "document.getElementById('mjUnidades').textContent.includes('solo Ana')"), "y lo aclara ('solo Ana')");

if(A.errores.length){ console.log("ERRORES:", A.errores); process.exitCode = 1; }
else console.log("\nTODO OK");

}catch(e){
    console.error("\n" + e.message);
    console.log("errores:", pcs.flatMap(x => x.errores));
    process.exitCode = 1;
}
await nav.close();
