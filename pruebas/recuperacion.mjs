/* Prueba la recuperación de ventas de la 1.1.4 contra el emulador local:
   1. Ventas que quedaron guardadas solo en la PC (nunca llegaron a la nube)
      se recuperan solas al abrir el programa; las que otra PC eliminó, no.
   2. "Recuperar ventas desde una copia" suma ventas, pagos, gastos y
      clientes que falten, sin duplicar ni borrar nada.
   3. Sin conexión con la nube aparece el aviso, y al volver se sube todo.
   4. Los montos con puntos de miles se toman bien. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    abrirNavegador, nuevaPC, vaciarEmulador, escribirDoc, leerDoc,
    visible, estado, afirmar, esperar
} from "./util.mjs";

const hoy = new Date();
const hace = (min) => new Date(hoy.getTime() - min * 60000);
const texto = (d) => d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + d.toTimeString().slice(0, 5);
const doc = (datos) => ({ datos, actualizado: Date.now() });
const hoyISO = hoy.toISOString().slice(0, 10);

const venta = (id, minutos, opciones = {}) =>{
    const f = hace(minutos);
    const cantidad = opciones.bolsas || 1;
    const total = cantidad * 20000;
    const debe = !!opciones.debe;
    return {
        id, fecha: f.toISOString(), fechaTexto: texto(f),
        cliente: opciones.cliente || null,
        vendedor: { usuario: "anaforralitas", nombre: "Ana" },
        productos: [{ id: "P1", nombre: "MAIZ X 40KG", cantidad, precio: 20000, modo: "bolsa", subtotal: total, bolsas: cantidad, kg: cantidad * 40 }],
        total, metodoPago: debe ? "debe" : "efectivo",
        pago: debe ? { efectivo: 0, transferencia: 0, tarjeta: 0 } : { efectivo: total, transferencia: 0, tarjeta: 0 },
        saldoPendiente: debe ? (opciones.pendiente ?? total) : 0, pagada: !debe
    };
};

await vaciarEmulador();

// ----- La nube: como quedó el 26 a la tarde -----
const V1 = venta("V100", 3000), V2 = venta("V200", 2500);
const VBORRADA = venta("V250", 2400);
await escribirDoc("forralitasDatos/usuarios", doc([
    { usuario: "maxiadmin", nombre: "Maxi (Administrador)", rol: "admin", password: "forralitasadmin" },
    { usuario: "anaforralitas", nombre: "Ana", rol: "empleado", password: "ana123" }
]));
await escribirDoc("forralitasDatos/productos", doc([
    { id: "P1", nombre: "MAIZ X 40KG", categoria: "Granos", pesoBolsa: 40, precioBolsa: 20000, precioKg: 600, stock: 100, stockMinimo: 5 }
]));
await escribirDoc("forralitasDatos/clientes", doc([
    { id: "C1", nombre: "CARLOS", telefono: "", direccion: "", saldo: 50000, observaciones: "", pagos: [] }
]));
await escribirDoc("forralitasDatos/gastos", doc([]));
await escribirDoc("forralitasDatos/_porRegistro_historialVentas", { fecha: Date.now(), cantidad: 2 });
await escribirDoc("forralitasDatos/_porRegistro_eliminaciones", { fecha: Date.now(), cantidad: 0 });
for(const v of [V1, V2]) await escribirDoc("forralitasVentas/" + v.id, { ...v, _borrado: false, _act: new Date(v.fecha) });
// Una venta que otra PC eliminó a propósito.
await escribirDoc("forralitasVentas/V250", { ...VBORRADA, _borrado: true, _act: new Date() });

// ----- Lo que quedó guardado SOLO en la PC del negocio -----
const VLOCAL1 = venta("V300", 1500, { bolsas: 2 });
const VLOCAL2 = venta("V400", 900, { bolsas: 1, debe: true, cliente: { id: "C1", nombre: "CARLOS" } });
const VMUYVIEJA = { ...venta("V050", 200 * 24 * 60), id: "V050" };
const ventasLocales = [VLOCAL2, VLOCAL1, VBORRADA, V2, V1, VMUYVIEJA];

const nav = await abrirNavegador();
const pcs = [];

async function ingresar(p, usuario, clave){
    await visible(p, "#pantallaLogin", 30000);
    await p.waitForFunction("!document.querySelector('#formLogin button[type=submit]').disabled && typeof usuarios !== 'undefined' && usuarios.length > 0", null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.fill("#loginUsuario", usuario);
    await p.fill("#loginPassword", clave);
    await p.click("#formLogin button[type=submit]");
    await visible(p, "#appPrincipal");
}

try{

console.log("— 1. Al abrir la versión nueva se recuperan las ventas que estaban solo en la PC");
const negocio = await nuevaPC(nav, { previo: {
    historialVentas: ventasLocales,
    productos: [{ id: "P1", nombre: "MAIZ X 40KG", categoria: "Granos", pesoBolsa: 40, precioBolsa: 20000, precioKg: 600, stock: 97, stockMinimo: 5 }],
    clientes: [{ id: "C1", nombre: "CARLOS", telefono: "", direccion: "", saldo: 70000, observaciones: "", pagos: [] }]
} });
pcs.push(negocio);
const A = negocio.pagina;
await ingresar(A, "maxiadmin", "forralitasadmin");
await esperar(A, "historialVentas.some(v => v.id === 'V300') && historialVentas.some(v => v.id === 'V400')", "las 2 ventas que estaban solo en la PC volvieron al historial");
afirmar(await estado(A, "!historialVentas.some(v => v.id === 'V250')"), "la venta que otra PC había eliminado NO vuelve");
afirmar(await estado(A, "!historialVentas.some(v => v.id === 'V050')"), "tampoco se tocan ventas muy viejas");
afirmar(await estado(A, "productos.find(p => p.id === 'P1').stock === 97"), "el stock descuenta las 3 bolsas de esas ventas (100 → 97)");
afirmar(await estado(A, "clientes.find(c => c.id === 'C1').saldo === 70000"), "el fiado suma al saldo del cliente (50.000 → 70.000)");
await esperar(A, "[...document.querySelectorAll('.notificacion')].some(n => n.textContent.includes('Se recuperaron 2 venta'))", "avisa en pantalla cuántas ventas recuperó");
await A.waitForTimeout(3000);
afirmar(!!(await leerDoc("forralitasVentas/V300")) && !!(await leerDoc("forralitasVentas/V400")), "y ya están subidas a la nube");
afirmar((await leerDoc("forralitasDatos/productos")).datos[0].stock === 97, "el stock corregido también está en la nube");
afirmar((await leerDoc("forralitasVentas/V250"))._borrado === true, "la eliminada sigue eliminada en la nube");

console.log("— 2. Al volver a abrir no se duplica nada");
await A.reload();
await visible(A, "#appPrincipal", 30000);
await A.waitForTimeout(2500);
afirmar(await estado(A, "historialVentas.filter(v => v.id === 'V300').length === 1 && productos.find(p => p.id === 'P1').stock === 97 && clientes[0].saldo === 70000"), "sin duplicados ni descuentos dobles");
afirmar(await estado(A, "!document.getElementById('mjAvisoNube')"), "sin aviso de problemas");

console.log("— 3. Respaldos automáticos de esta PC");
await A.click("#Configuracion");
await A.waitForTimeout(500);
await A.click(".configTab[data-seccion='datos']");
await A.click("button[onclick='mjAbrirRespaldosAutomaticos()']");
await visible(A, "#mjModalRespaldos");
afirmar(await estado(A, "document.querySelectorAll('#mjModalRespaldos .mjFilaRespaldo').length >= 2"), "se guardó un respaldo cada vez que se abrió");
await A.click("#mjModalRespaldos .accionesModal .btnCancelar");

console.log("— 4. Recuperar desde una copia exportada");
const C9 = { id: "C9", nombre: "CLIENTE NUEVO", telefono: "", direccion: "", saldo: 20000, observaciones: "", pagos: [] };
const VCOPIA = venta("V500", 300, { bolsas: 4 });
const VC9 = venta("V600", 200, { bolsas: 1, debe: true, cliente: { id: "C9", nombre: "CLIENTE NUEVO" } });
const pagoCarlos = { fecha: hace(100).toISOString(), fechaTexto: texto(hace(100)), monto: 15000, tipoPago: "efectivo", pago: { efectivo: 15000, transferencia: 0 }, ventaId: "V400", ventaFechaTexto: VLOCAL2.fechaTexto, restanteVenta: 5000 };
const copia = {
    fecha: new Date().toISOString(),
    historialVentas: [VC9, VCOPIA, VLOCAL2, VLOCAL1, V2, V1],
    clientes: [{ id: "C1", nombre: "CARLOS", saldo: 55000, pagos: [pagoCarlos] }, C9],
    productos: [{ id: "P1", nombre: "MAIZ X 40KG", stock: 92 }],
    gastos: [{ id: "G900", descripcion: "Flete del sábado", monto: 8000, categoria: "general", fecha: hoyISO, fechaTexto: "hoy", metodoPago: "efectivo", pago: { efectivo: 8000, transferencia: 0 } }]
};
const archivo = path.join(os.tmpdir(), "copia-prueba-" + Date.now() + ".json");
fs.writeFileSync(archivo, JSON.stringify(copia));
const [selector] = await Promise.all([A.waitForEvent("filechooser"), A.click("button[onclick='mjRecuperarDesdeCopia()']")]);
await selector.setFiles(archivo);
await visible(A, "#mjModalRecuperar");
const resumen = await estado(A, "document.getElementById('mjModalRecuperar').textContent");
afirmar(resumen.includes("2 venta(s)") && resumen.includes("1 pago(s)") && resumen.includes("1 gasto(s)") && resumen.includes("CLIENTE NUEVO"), "muestra qué falta antes de hacer nada (2 ventas, 1 pago, 1 gasto, 1 cliente)");
await A.click("#mjModalRecuperar .btnGuardar");
await esperar(A, "historialVentas.some(v => v.id === 'V500') && historialVentas.some(v => v.id === 'V600')", "se suman las 2 ventas");
afirmar(await estado(A, "productos.find(p => p.id === 'P1').stock === 92"), "stock: 97 − 4 − 1 = 92");
afirmar(await estado(A, "clientes.find(c => c.id === 'C1').saldo === 55000 && clientes.find(c => c.id === 'C1').pagos.length === 1"), "el pago de Carlos se suma y baja su saldo (70.000 → 55.000)");
afirmar(await estado(A, "historialVentas.find(v => v.id === 'V400').saldoPendiente === 5000"), "y la venta fiada queda debiendo 5.000");
afirmar(await estado(A, "clientes.find(c => c.id === 'C9').saldo === 20000"), "el cliente nuevo vuelve con su saldo (sin sumar dos veces su venta)");
afirmar(await estado(A, "gastos.some(g => g.id === 'G900')"), "el gasto se suma");
const [selector2] = await Promise.all([A.waitForEvent("filechooser"), A.click("button[onclick='mjRecuperarDesdeCopia()']")]);
await selector2.setFiles(archivo);
await esperar(A, "[...document.querySelectorAll('.notificacion')].some(n => n.textContent.includes('está todo subido'))", "usar la misma copia otra vez no duplica nada");

console.log("— 5. Sin conexión con la nube: aviso y después se sube todo");
await A.evaluate("window.MJ_AVISO_PENDIENTE_MS = 3000");
await negocio.contexto.route(/127\.0\.0\.1:8080/, r => r.abort());
await A.click("#Ventas");
await A.fill("#buscarVenta", "maiz");
await A.click("#listaProductosVenta .itemBusquedaProducto >> nth=0");
await visible(A, "#modalCantidad");
await A.fill("#inputCantidad", "1");
await A.click("#modalCantidad .btnGuardar");
await A.click("#btnRegistrarVenta");
await esperar(A, "historialVentas.length === 7", "la venta se registra en la PC aunque no haya conexión");
await esperar(A, "!!document.getElementById('mjAvisoNube') && document.getElementById('mjAvisoNube').textContent.includes('sin subir')", "aparece el aviso de cambios sin subir", 30000);
const idSinConexion = await estado(A, "[...historialVentas].sort((a,b) => String(b.fecha).localeCompare(String(a.fecha)))[0].id");
await negocio.contexto.unroute(/127\.0\.0\.1:8080/);
await esperar(A, "!document.getElementById('mjAvisoNube')", "al volver la conexión el aviso desaparece", 90000);
await A.waitForTimeout(1500);
afirmar(!!(await leerDoc("forralitasVentas/" + idSinConexion)), "y la venta llegó a la nube");

console.log("— 6. Montos con puntos de miles");
await A.click("#Clientes");
await A.click("button[onclick=\"verDetalleCliente('C1')\"]");
await A.click("#btnPagarCliente");
await visible(A, "#modalPagoCliente");
await A.locator("#montoPagoCliente").pressSequentially("3.783.500");
afirmar((await A.inputValue("#montoPagoCliente")) === "3783500", "\"3.783.500\" se toma como 3783500 (antes quedaba 3,7835)");
await A.fill("#montoPagoCliente", "");
await A.locator("#montoPagoCliente").pressSequentially("3.784");
await esperar(A, "!!document.querySelector('#modalPagoCliente .mjAvisoNumero')", "con \"3.784\" avisa que se toma con decimales");
await A.keyboard.press("Escape");

console.log("— 7. Otra PC ve todo");
const B = await nuevaPC(nav);
pcs.push(B);
await ingresar(B.pagina, "anaforralitas", "ana123");
await esperar(B.pagina, "historialVentas.length === 7 && productos[0].stock === 91 && gastos.some(g => g.id === 'G900')", "la otra PC tiene las 7 ventas, el stock y el gasto");

const errores = pcs.flatMap(x => x.errores);
if(errores.length){ console.log("ERRORES EN LA PÁGINA:", errores); process.exitCode = 1; }
else console.log("\nTODO OK");

}catch(e){
    console.error("\n" + e.message);
    console.log("errores:", pcs.flatMap(x => x.errores));
    for(const x of pcs) console.log("estado:", await x.pagina.evaluate("JSON.stringify({ ventas: historialVentas.map(v => v.id), stock: productos.map(p => p.stock), saldo: clientes.map(c => [c.id, c.saldo]), nube: window.FirebaseDB && window.FirebaseDB.estadoGuardado() })").catch(() => "-"));
    process.exitCode = 1;
}
await nav.close();
