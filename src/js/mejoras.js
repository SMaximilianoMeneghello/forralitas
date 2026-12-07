/* ==========================================
   MEJORAS 1.1.3
   ------------------------------------------
   Funciones que se suman a la 1.0.20 sin
   cambiar su diseño ni dónde se guardan los
   datos (las ventas siguen en forralitasVentas).

   - Administrador: editar/eliminar pagos de
     clientes, compras y pagos a proveedores,
     anular producciones de mezclas, restaurar
     lo eliminado y limpiar el panel.
   - Eliminar una venta también descuenta lo
     que el cliente debía de esa venta.
   - Ficha del cliente: total comprado, estado
     de cuenta imprimible, editar datos y
     acciones sobre cada venta.
   - Filtros: historial por forma de pago (con
     totales), clientes que deben, productos con
     poco stock.
   - Exportar a Excel: ventas, gastos, productos
     y caja.
   - Copia de seguridad con todas las tablas.
   - Precios especiales: si un precio especial
     quedó en $0 se usa el de lista, y al elegir
     el cliente después de cargar productos se
     aplican sus precios.

   La editora de ventas está en editarVenta.js.
   Los estilos nuevos están en mejoras.css (no
   se cambió ningún estilo existente).
========================================== */

/* ==========================================
   UTILIDADES
========================================== */

function mjEsc(valor){

    return String(valor === null || valor === undefined ? "" : valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

}

function mjNum(id){

    const el = document.getElementById(id);

    return el ? (Number(String(el.value).replace(",", ".")) || 0) : 0;

}

function mjRed(n, decimales = 2){

    const f = Math.pow(10, decimales);

    return Math.round((Number(n) || 0) * f) / f;

}

function mjFechaInput(fecha){

    const d = new Date(fecha);

    if(isNaN(d.getTime())) return "";

    return fechaLocalISO(d) + "T"
        + String(d.getHours()).padStart(2, "0") + ":"
        + String(d.getMinutes()).padStart(2, "0");

}

function mjFechaTextoISO(iso){

    const p = String(iso || "").slice(0, 10).split("-");

    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : "—";

}

function mjSoloAdmin(){

    if(esAdmin()) return true;

    notificacion("Solo el administrador puede hacer esto.", "warning");

    return false;

}

function mjPantallaVisible(id){

    const el = document.getElementById(id);

    return !!el && !el.classList.contains("oculto");

}

function mjDescargar(nombre, contenido, tipo){

    const blob = new Blob([contenido], { type: tipo || "text/plain;charset=utf-8" });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;
    a.download = nombre;

    document.body.appendChild(a);

    a.click();

    a.remove();

    setTimeout(()=> URL.revokeObjectURL(url), 2000);

}

/* CSV que Excel abre directo (separador ; y acentos bien). */
function mjCSV(filas){

    const celda = (v) =>{

        let texto = v === null || v === undefined ? "" : String(v);

        if(typeof v === "number") texto = String(v).replace(".", ",");

        if(/[";\n\r]/.test(texto)) texto = '"' + texto.replace(/"/g, '""') + '"';

        return texto;

    };

    return "﻿" + filas.map(f => f.map(celda).join(";")).join("\r\n");

}

function mjExportarCSV(nombreBase, filas){

    mjDescargar(nombreBase + "_" + fechaLocalISO(new Date()) + ".csv", mjCSV(filas), "text/csv;charset=utf-8");

}

/* Imprime solo el contenido indicado (estado de cuenta, caja). */
function mjImprimir(html){

    let zona = document.getElementById("mjZonaImpresion");

    if(!zona){

        zona = document.createElement("div");

        zona.id = "mjZonaImpresion";

        document.body.appendChild(zona);

    }

    zona.innerHTML = html;

    document.body.classList.add("mjImprimiendo");

    const terminar = ()=>{

        document.body.classList.remove("mjImprimiendo");

        zona.innerHTML = "";

        window.removeEventListener("afterprint", terminar);

    };

    window.addEventListener("afterprint", terminar);

    setTimeout(()=> window.print(), 50);

}

/* Crea (una sola vez) una ventana con los estilos de la app. Va antes
   del cuadro de confirmación, para que ese aviso quede por encima. */
function mjModal(id, html){

    let div = document.getElementById(id);

    if(!div){

        div = document.createElement("div");

        div.id = id;
        div.className = "modal oculto";

        const confirmacion = document.getElementById("modalConfirmacion");

        if(confirmacion && confirmacion.parentNode === document.body) document.body.insertBefore(div, confirmacion);
        else document.body.appendChild(div);

    }

    div.innerHTML = `<div class="modalContenido modalPequeño">${html}</div>`;

    return div;

}

/* Los pagos guardados por versiones anteriores no tienen identificador:
   se les asigna uno (siempre el mismo para el mismo pago, en todas las
   PCs) para poder editarlos o eliminarlos. */
function mjAsegurarIdsPagos(lista, prefijo){

    let cambios = false;

    const usados = new Set((lista || []).filter(p => p.id).map(p => p.id));

    (lista || []).forEach(p =>{

        if(p.id) return;

        const base = prefijo + (Date.parse(p.fecha) || 0)
            + "_" + String(p.ventaId || p.compraId || "x")
            + "_" + Math.round(Number(p.monto) || 0);

        let id = base;
        let n = 1;

        while(usados.has(id)){ n++; id = base + "_" + n; }

        p.id = id;

        usados.add(id);

        cambios = true;

    });

    return cambios;

}

/* ==========================================
   VENTAS: PRECIOS ESPECIALES
========================================== */

/* Al elegir (o quitar) el cliente con productos ya cargados, cada
   producto pasa a tener el precio que le corresponde a ese cliente. */
function mjRecalcularCarritoConPrecios(){

    if(typeof carrito === "undefined" || !carrito.length) return;

    let cambio = false;

    carrito.forEach(item =>{

        const producto = productos.find(p => p.id === item.id);

        if(!producto) return;

        const linea = calcularLineaVenta(producto, Number(item.cantidad || 0), item.modo);

        // En modo $ el monto no cambia, pero sí los kilos: se ajusta el stock.
        const diferencia = mjRed(Number(linea.bolsas || 0) - Number(item.bolsas || 0), 4);

        if(diferencia !== 0) producto.stock = mjRed(Number(producto.stock || 0) - diferencia, 4);

        if(linea.precio !== item.precio || linea.subtotal !== item.subtotal || diferencia !== 0){

            item.precio = linea.precio;
            item.subtotal = linea.subtotal;
            item.bolsas = linea.bolsas;
            item.kg = linea.kg;

            cambio = true;

        }

    });

    if(cambio){

        guardarDatos("productos", "carrito");

        actualizarTablaVenta();

        notificacion("Se aplicaron los precios del cliente a los productos cargados.");

    }

}

/* ==========================================
   ELIMINAR UNA VENTA: DEUDA Y PAGOS DEL CLIENTE
   (lo llama eliminarVentaHistorial). Devuelve
   lo que hace falta para poder restaurarla.
========================================== */

function mjQuitarDeudaDeVenta(venta){

    const resultado = { saldoDescontado: 0, pagosEliminados: [] };

    const cliente = venta && venta.cliente ? clientes.find(c => c.id === venta.cliente.id) : null;

    if(!cliente) return resultado;

    if(venta.metodoPago === "debe"){

        const pendiente = pendienteVenta(venta);

        if(pendiente > 0.01){

            cliente.saldo = mjRed(Math.max(0, Number(cliente.saldo || 0) - pendiente));

            resultado.saldoDescontado = pendiente;

        }

    }

    const pagos = (cliente.pagos || []).filter(p => p.ventaId === venta.id);

    if(pagos.length){

        resultado.pagosEliminados = JSON.parse(JSON.stringify(pagos));

        cliente.pagos = cliente.pagos.filter(p => p.ventaId !== venta.id);

    }

    return resultado;

}

function mjRefrescarClienteYProductos(){

    if(mjPantallaVisible("pantallaClienteDetalle") && typeof clienteDetalleActualId !== "undefined" && clienteDetalleActualId){

        renderClienteDetalle(clienteDetalleActualId);

    }

    if(paginaActual === "Productos" && typeof actualizarTablaProductos === "function") actualizarTablaProductos();

    if(paginaActual === "Clientes" && typeof actualizarTablaClientes === "function") actualizarTablaClientes();

}

/* ==========================================
   FICHA DEL CLIENTE
========================================== */

function mjTotalComprado(clienteId){

    return historialVentas
        .filter(v => v.cliente && v.cliente.id === clienteId)
        .reduce((acc, v) => acc + Number(v.total || 0), 0);

}

/* Botones de cada venta en la ficha del cliente. */
function mjAccionesVentaCliente(venta){

    return `
        <span class="mjAccionesVenta">
            <button class="mjBtnIcono" title="Imprimir una copia del ticket"
                onclick="imprimirTicketClienteVentaPorId('${mjEsc(venta.id)}')">🎫</button>
            ${esAdmin() ? `
                <button class="btnEditarVenta" title="Editar venta"
                    onclick="editarVenta('${mjEsc(venta.id)}')">✏️</button>
                <button class="btnEliminarVenta" title="Eliminar venta"
                    onclick="eliminarVentaHistorial('${mjEsc(venta.id)}')">🗑️</button>
            ` : ""}
        </span>
    `;

}

/* Botones de cada pago en la ficha del cliente (solo administrador). */
function mjAccionesPagoCliente(cliente, pago){

    if(!esAdmin() || !pago.id) return "";

    return `
        <div class="mjAccionesPago">
            <button class="btnEditarVenta" title="Editar pago"
                onclick="mjEditarPagoCliente('${mjEsc(cliente.id)}', '${mjEsc(pago.id)}')">✏️</button>
            <button class="btnEliminarVenta" title="Eliminar pago"
                onclick="mjEliminarPagoCliente('${mjEsc(cliente.id)}', '${mjEsc(pago.id)}')">🗑️</button>
        </div>
    `;

}

function mjTextoFormaPagoCliente(pago){

    if(pago.tipoPago === "transferencia") return "Transferencia";

    if(pago.tipoPago === "mixto"){

        return "Mixto (E: " + dinero((pago.pago && pago.pago.efectivo) || 0)
            + " · T: " + dinero((pago.pago && pago.pago.transferencia) || 0) + ")";

    }

    return "Efectivo";

}

/* ---------- Editar un pago de cliente ---------- */

let mjPagoEditando = null;

function mjEditarPagoCliente(clienteId, pagoId){

    if(!mjSoloAdmin()) return;

    const cliente = clientes.find(c => c.id === clienteId);

    const pago = cliente ? (cliente.pagos || []).find(p => p.id === pagoId) : null;

    if(!pago) return;

    mjPagoEditando = { clienteId, pagoId };

    const metodo = ["efectivo", "transferencia", "mixto"].includes(pago.tipoPago) ? pago.tipoPago : "efectivo";

    mjModal("mjModalPagoCliente", `
        <h2>Editar pago</h2>
        <p class="mjNota">
            ${pago.ventaFechaTexto ? "Aplicado a la venta del " + mjEsc(pago.ventaFechaTexto) : "Pago a cuenta"}
        </p>
        <div class="grupoInput">
            <label>Monto</label>
            <input id="mjPcMonto" type="text" inputmode="decimal" autocomplete="off" oninput="limpiarNumero(this)" value="${mjEsc(pago.monto)}">
        </div>
        <div class="grupoInput">
            <label>Fecha y hora</label>
            <input id="mjPcFecha" type="datetime-local" value="${mjEsc(mjFechaInput(pago.fecha))}">
        </div>
        <div class="grupoInput">
            <label>Método de pago</label>
            <select id="mjPcMetodo">
                <option value="efectivo">Efectivo</option>
                <option value="transferencia">Transferencia</option>
                <option value="mixto">Mixto</option>
            </select>
        </div>
        <div class="grupoInput oculto" id="mjPcMixto">
            <label>Efectivo / Transferencia</label>
            <div class="mjDosCampos">
                <input id="mjPcEfectivo" type="text" inputmode="decimal" autocomplete="off" placeholder="Efectivo" oninput="limpiarNumero(this)" value="${mjEsc((pago.pago && pago.pago.efectivo) || "")}">
                <input id="mjPcTransferencia" type="text" inputmode="decimal" autocomplete="off" placeholder="Transferencia" oninput="limpiarNumero(this)" value="${mjEsc((pago.pago && pago.pago.transferencia) || "")}">
            </div>
        </div>
        <div class="accionesModal">
            <button class="btnGuardar" onclick="mjGuardarPagoCliente()">Guardar</button>
            <button class="btnCancelar" onclick="cerrar('mjModalPagoCliente')">Cancelar</button>
        </div>
    `);

    const sel = document.getElementById("mjPcMetodo");

    sel.value = metodo;

    const alternar = () => document.getElementById("mjPcMixto").classList.toggle("oculto", sel.value !== "mixto");

    sel.onchange = alternar;

    alternar();

    abrir("mjModalPagoCliente");

}

function mjGuardarPagoCliente(){

    if(!mjSoloAdmin() || !mjPagoEditando) return;

    const cliente = clientes.find(c => c.id === mjPagoEditando.clienteId);

    const pago = cliente ? (cliente.pagos || []).find(p => p.id === mjPagoEditando.pagoId) : null;

    if(!pago) return;

    const monto = mjNum("mjPcMonto");

    if(monto <= 0){

        notificacion("Ingresá un monto válido.", "warning");

        return;

    }

    const fechaValor = document.getElementById("mjPcFecha").value;

    const fecha = fechaValor ? new Date(fechaValor) : null;

    if(fecha && isNaN(fecha.getTime())){

        notificacion("La fecha no es válida.", "warning");

        return;

    }

    const metodo = document.getElementById("mjPcMetodo").value;

    const desglose = { efectivo: 0, transferencia: 0 };

    if(metodo === "efectivo") desglose.efectivo = monto;

    if(metodo === "transferencia") desglose.transferencia = monto;

    if(metodo === "mixto"){

        desglose.efectivo = mjNum("mjPcEfectivo");
        desglose.transferencia = mjNum("mjPcTransferencia");

        if(Math.abs(desglose.efectivo + desglose.transferencia - monto) > 0.01){

            notificacion("Los montos del pago mixto deben sumar " + dinero(monto) + ".", "warning");

            return;

        }

    }

    const diferencia = mjRed(monto - Number(pago.monto || 0));

    const venta = pago.ventaId ? historialVentas.find(v => v.id === pago.ventaId) : null;

    if(venta && venta.metodoPago === "debe"){

        const pendiente = pendienteVenta(venta);

        if(diferencia > pendiente + 0.01){

            notificacion(
                "El pago no puede superar lo que se debía de esa venta: como máximo "
                + dinero(Number(pago.monto || 0) + pendiente) + ".",
                "warning"
            );

            return;

        }

        venta.saldoPendiente = mjRed(Math.max(0, pendiente - diferencia));
        venta.pagada = venta.saldoPendiente <= 0.01;

        pago.restanteVenta = venta.saldoPendiente;

    }

    cliente.saldo = mjRed(Math.max(0, Number(cliente.saldo || 0) - diferencia));

    pago.monto = monto;
    pago.tipoPago = metodo;
    pago.pago = desglose;

    if(fecha){

        pago.fecha = fecha.toISOString();
        pago.fechaTexto = fechaHoraTexto(fecha);

    }

    guardarDatos("clientes", "historialVentas");

    cerrar("mjModalPagoCliente");

    mjPagoEditando = null;

    renderClienteDetalle(cliente.id);

    notificacion("Pago actualizado.");

}

function mjEliminarPagoCliente(clienteId, pagoId){

    if(!mjSoloAdmin()) return;

    const cliente = clientes.find(c => c.id === clienteId);

    const pago = cliente ? (cliente.pagos || []).find(p => p.id === pagoId) : null;

    if(!pago) return;

    confirmar(
        "¿Eliminar el pago de " + dinero(pago.monto) + " del " + pago.fechaTexto
        + "? Esa plata vuelve a figurar como deuda del cliente.",
        ()=>{

            const venta = pago.ventaId ? historialVentas.find(v => v.id === pago.ventaId) : null;

            if(venta && venta.metodoPago === "debe"){

                venta.saldoPendiente = mjRed(Math.min(Number(venta.total || 0), pendienteVenta(venta) + Number(pago.monto || 0)));
                venta.pagada = venta.saldoPendiente <= 0.01;

            }

            cliente.saldo = mjRed(Number(cliente.saldo || 0) + Number(pago.monto || 0));

            cliente.pagos = cliente.pagos.filter(p => p.id !== pagoId);

            registrarEliminacion(
                "Pago de cliente",
                "Pago de " + cliente.nombre + " · " + dinero(pago.monto) + " · " + pago.fechaTexto,
                { clienteId: cliente.id, pago }
            );

            guardarDatos("clientes", "historialVentas");

            renderClienteDetalle(cliente.id);

            notificacion("Pago eliminado.", "error");

        }
    );

}

/* ---------- Estado de cuenta imprimible ---------- */

function mjEstadoCuentaCliente(clienteId){

    const cliente = clientes.find(c => c.id === clienteId);

    if(!cliente) return;

    const negocio = typeof datosNegocio === "function" ? (datosNegocio() || {}) : {};

    const nombreNeg = typeof nombreNegocio === "function" ? nombreNegocio() : (negocio.nombre || "");

    const pendientes = historialVentas
        .filter(v => v.cliente && v.cliente.id === clienteId && v.metodoPago === "debe" && pendienteVenta(v) > 0.01)
        .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

    const porVentas = pendientes.reduce((acc, v) => acc + pendienteVenta(v), 0);

    const anterior = mjRed(Number(cliente.saldo || 0) - porVentas);

    const filasVentas = pendientes.map(v => `
        <tr>
            <td>${mjEsc(v.fechaTexto)}</td>
            <td>${(v.productos || []).map(i => mjEsc(formatearCantidadItem(i) + " " + unidadVenta(i.modo).toLowerCase() + " " + i.nombre)).join("<br>")}</td>
            <td class="mjDerecha">${dinero(v.total)}</td>
            <td class="mjDerecha"><strong>${dinero(pendienteVenta(v))}</strong></td>
        </tr>
    `).join("");

    const pagos = [...(cliente.pagos || [])]
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
        .slice(0, 15);

    const filasPagos = pagos.map(p => `
        <tr>
            <td>${mjEsc(p.fechaTexto)}</td>
            <td>${mjEsc(mjTextoFormaPagoCliente(p))}</td>
            <td class="mjDerecha">${dinero(p.monto)}</td>
        </tr>
    `).join("");

    mjImprimir(`
        <div class="mjHoja">
            <h1>${mjEsc(nombreNeg)}</h1>
            <h2>Estado de cuenta — ${mjEsc(cliente.nombre)}</h2>
            <p>Fecha: ${mjEsc(fechaHoraTexto(new Date()))}</p>
            <h3>Ventas pendientes de pago</h3>
            ${pendientes.length ? `
                <table>
                    <thead><tr><th>Fecha</th><th>Detalle</th><th class="mjDerecha">Total</th><th class="mjDerecha">Debe</th></tr></thead>
                    <tbody>${filasVentas}</tbody>
                </table>
            ` : "<p>No tiene ventas pendientes.</p>"}
            ${anterior > 0.01 ? `<p>Saldo anterior (sin venta asociada): <strong>${dinero(anterior)}</strong></p>` : ""}
            <p class="mjTotalHoja">SALDO TOTAL: ${dinero(cliente.saldo || 0)}</p>
            ${pagos.length ? `
                <h3>Últimos pagos</h3>
                <table>
                    <thead><tr><th>Fecha</th><th>Forma de pago</th><th class="mjDerecha">Monto</th></tr></thead>
                    <tbody>${filasPagos}</tbody>
                </table>
            ` : ""}
        </div>
    `);

}

/* ==========================================
   PROVEEDORES: EDITAR / ELIMINAR COMPRAS Y PAGOS
========================================== */

function mjVencimientoCompra(fechaISO, diasPago){

    if(!diasPago) return { fechaVencimiento: null, fechaVencimientoTexto: null };

    const d = new Date(fechaISO + "T00:00:00");

    d.setDate(d.getDate() + Number(diasPago));

    const iso = fechaLocalISO(d);

    return { fechaVencimiento: iso, fechaVencimientoTexto: d.toLocaleDateString("es-AR") };

}

function mjAccionesCompra(proveedor, compra){

    if(!esAdmin()) return "";

    return `
        <span class="mjAccionesVenta">
            <button class="btnEditarVenta" title="Editar compra"
                onclick="mjEditarCompra('${mjEsc(proveedor.id)}', '${mjEsc(compra.id)}')">✏️</button>
            <button class="btnEliminarVenta" title="Eliminar compra"
                onclick="mjEliminarCompra('${mjEsc(proveedor.id)}', '${mjEsc(compra.id)}')">🗑️</button>
        </span>
    `;

}

function mjAccionesPagoProveedor(proveedor, pago){

    if(!esAdmin() || !pago.id) return "";

    return `
        <div class="mjAccionesPago">
            <button class="btnEditarVenta" title="Editar pago"
                onclick="mjEditarPagoProveedor('${mjEsc(proveedor.id)}', '${mjEsc(pago.id)}')">✏️</button>
            <button class="btnEliminarVenta" title="Eliminar pago"
                onclick="mjEliminarPagoProveedor('${mjEsc(proveedor.id)}', '${mjEsc(pago.id)}')">🗑️</button>
        </div>
    `;

}

let mjCompraEditando = null;

function mjEditarCompra(proveedorId, compraId){

    if(!mjSoloAdmin()) return;

    const proveedor = proveedores.find(p => p.id === proveedorId);

    const compra = proveedor ? (proveedor.compras || []).find(c => c.id === compraId) : null;

    if(!compra) return;

    mjCompraEditando = { proveedorId, compraId };

    mjModal("mjModalCompra", `
        <h2>Editar compra</h2>
        <div class="grupoInput">
            <label>Qué le compramos</label>
            <input id="mjCoDescripcion" type="text" value="${mjEsc(compra.descripcion)}">
        </div>
        <div class="grupoInput">
            <label>Monto</label>
            <input id="mjCoMonto" type="text" inputmode="decimal" autocomplete="off" oninput="limpiarNumero(this)" value="${mjEsc(compra.monto)}">
        </div>
        <div class="grupoInput">
            <label>Fecha de la compra</label>
            <input id="mjCoFecha" type="date" value="${mjEsc(String(compra.fecha || "").slice(0, 10))}">
        </div>
        <div class="accionesModal">
            <button class="btnGuardar" onclick="mjGuardarCompra()">Guardar</button>
            <button class="btnCancelar" onclick="cerrar('mjModalCompra')">Cancelar</button>
        </div>
    `);

    abrir("mjModalCompra");

}

function mjGuardarCompra(){

    if(!mjSoloAdmin() || !mjCompraEditando) return;

    const proveedor = proveedores.find(p => p.id === mjCompraEditando.proveedorId);

    const compra = proveedor ? (proveedor.compras || []).find(c => c.id === mjCompraEditando.compraId) : null;

    if(!compra) return;

    const descripcion = document.getElementById("mjCoDescripcion").value.trim();

    const monto = mjNum("mjCoMonto");

    const fecha = document.getElementById("mjCoFecha").value || String(compra.fecha || "").slice(0, 10);

    if(!descripcion){

        notificacion("Describí qué le compramos.", "warning");

        return;

    }

    if(monto <= 0){

        notificacion("Ingresá un monto válido.", "warning");

        return;

    }

    const pagado = mjRed(Number(compra.monto || 0) - Number(compra.saldoPendiente || 0));

    if(monto < pagado - 0.01){

        notificacion("De esa compra ya se pagaron " + dinero(pagado) + ": el monto no puede ser menor.", "warning");

        return;

    }

    compra.descripcion = descripcion;
    compra.monto = monto;
    compra.fecha = fecha;
    compra.fechaTexto = new Date(fecha + "T00:00:00").toLocaleDateString("es-AR");
    compra.saldoPendiente = mjRed(Math.max(0, monto - pagado));
    compra.pagada = compra.saldoPendiente <= 0.01;

    Object.assign(compra, mjVencimientoCompra(fecha, proveedor.diasPago));

    (proveedor.pagos || []).forEach(p =>{

        if(p.compraId === compra.id) p.compraDescripcion = descripcion;

    });

    guardarDatos("proveedores");

    cerrar("mjModalCompra");

    mjCompraEditando = null;

    renderProveedorDetalle(proveedor.id);

    notificacion("Compra actualizada.");

}

function mjEliminarCompra(proveedorId, compraId){

    if(!mjSoloAdmin()) return;

    const proveedor = proveedores.find(p => p.id === proveedorId);

    const compra = proveedor ? (proveedor.compras || []).find(c => c.id === compraId) : null;

    if(!compra) return;

    const pagos = (proveedor.pagos || []).filter(p => p.compraId === compraId);

    confirmar(
        "¿Eliminar la compra \"" + compra.descripcion + "\" por " + dinero(compra.monto) + "?"
        + (pagos.length ? " También se quitan los " + pagos.length + " pago(s) que tenía aplicados." : ""),
        ()=>{

            proveedor.compras = proveedor.compras.filter(c => c.id !== compraId);

            proveedor.pagos = (proveedor.pagos || []).filter(p => p.compraId !== compraId);

            registrarEliminacion(
                "Compra a proveedor",
                "Compra a " + proveedor.nombre + " · " + compra.descripcion + " · " + dinero(compra.monto),
                { proveedorId: proveedor.id, compra, pagos }
            );

            guardarDatos("proveedores");

            renderProveedorDetalle(proveedor.id);

            notificacion("Compra eliminada.", "error");

        }
    );

}

let mjPagoProveedorEditando = null;

function mjEditarPagoProveedor(proveedorId, pagoId){

    if(!mjSoloAdmin()) return;

    const proveedor = proveedores.find(p => p.id === proveedorId);

    const pago = proveedor ? (proveedor.pagos || []).find(p => p.id === pagoId) : null;

    if(!pago) return;

    mjPagoProveedorEditando = { proveedorId, pagoId };

    mjModal("mjModalPagoProveedor", `
        <h2>Editar pago</h2>
        <p class="mjNota">Aplicado a: ${mjEsc(pago.compraDescripcion || "—")}</p>
        <div class="grupoInput">
            <label>Monto</label>
            <input id="mjPpMonto" type="text" inputmode="decimal" autocomplete="off" oninput="limpiarNumero(this)" value="${mjEsc(pago.monto)}">
        </div>
        <div class="grupoInput">
            <label>Fecha y hora</label>
            <input id="mjPpFecha" type="datetime-local" value="${mjEsc(mjFechaInput(pago.fecha))}">
        </div>
        <div class="accionesModal">
            <button class="btnGuardar" onclick="mjGuardarPagoProveedor()">Guardar</button>
            <button class="btnCancelar" onclick="cerrar('mjModalPagoProveedor')">Cancelar</button>
        </div>
    `);

    abrir("mjModalPagoProveedor");

}

function mjGuardarPagoProveedor(){

    if(!mjSoloAdmin() || !mjPagoProveedorEditando) return;

    const proveedor = proveedores.find(p => p.id === mjPagoProveedorEditando.proveedorId);

    const pago = proveedor ? (proveedor.pagos || []).find(p => p.id === mjPagoProveedorEditando.pagoId) : null;

    if(!pago) return;

    const monto = mjNum("mjPpMonto");

    if(monto <= 0){

        notificacion("Ingresá un monto válido.", "warning");

        return;

    }

    const fechaValor = document.getElementById("mjPpFecha").value;

    const fecha = fechaValor ? new Date(fechaValor) : null;

    const compra = (proveedor.compras || []).find(c => c.id === pago.compraId);

    const diferencia = mjRed(monto - Number(pago.monto || 0));

    if(compra){

        const pendiente = Number(compra.saldoPendiente || 0);

        if(diferencia > pendiente + 0.01){

            notificacion(
                "El pago no puede superar lo que se debía de esa compra: como máximo "
                + dinero(Number(pago.monto || 0) + pendiente) + ".",
                "warning"
            );

            return;

        }

        compra.saldoPendiente = mjRed(Math.max(0, pendiente - diferencia));
        compra.pagada = compra.saldoPendiente <= 0.01;

        pago.restanteCompra = compra.saldoPendiente;

    }

    pago.monto = monto;

    if(fecha && !isNaN(fecha.getTime())){

        pago.fecha = fecha.toISOString();
        pago.fechaTexto = fechaHoraTexto(fecha);

    }

    guardarDatos("proveedores");

    cerrar("mjModalPagoProveedor");

    mjPagoProveedorEditando = null;

    renderProveedorDetalle(proveedor.id);

    notificacion("Pago actualizado.");

}

function mjEliminarPagoProveedor(proveedorId, pagoId){

    if(!mjSoloAdmin()) return;

    const proveedor = proveedores.find(p => p.id === proveedorId);

    const pago = proveedor ? (proveedor.pagos || []).find(p => p.id === pagoId) : null;

    if(!pago) return;

    confirmar(
        "¿Eliminar el pago de " + dinero(pago.monto) + " del " + pago.fechaTexto
        + "? Esa plata vuelve a figurar como deuda con el proveedor.",
        ()=>{

            const compra = (proveedor.compras || []).find(c => c.id === pago.compraId);

            if(compra){

                compra.saldoPendiente = mjRed(Math.min(Number(compra.monto || 0), Number(compra.saldoPendiente || 0) + Number(pago.monto || 0)));
                compra.pagada = compra.saldoPendiente <= 0.01;

            }

            proveedor.pagos = proveedor.pagos.filter(p => p.id !== pagoId);

            registrarEliminacion(
                "Pago a proveedor",
                "Pago a " + proveedor.nombre + " · " + dinero(pago.monto) + " · " + pago.fechaTexto,
                { proveedorId: proveedor.id, pago }
            );

            guardarDatos("proveedores");

            renderProveedorDetalle(proveedor.id);

            notificacion("Pago eliminado.", "error");

        }
    );

}

/* ==========================================
   MEZCLAS: ANULAR UNA PRODUCCIÓN
========================================== */

function mjAccionesProduccion(mezcla, produccion){

    if(!esAdmin() || !produccion.id) return "";

    return `
        <span class="mjAccionesVenta">
            <button class="btnEliminarVenta" title="Anular esta producción (devuelve el stock)"
                onclick="mjAnularProduccion('${mjEsc(mezcla.id)}', '${mjEsc(produccion.id)}')">🗑️</button>
        </span>
    `;

}

/* Bolsas que descuenta cada ingrediente para "cantidad" bolsas producidas. */
function mjConsumoMezcla(mezcla, cantidad){

    const multiplicador = Number(cantidad || 0) / Number(mezcla.bolsasPorLote || 10);

    return (mezcla.ingredientes || []).map(ing =>{

        const producto = productos.find(p => p.id === ing.idProducto);

        const necesaria = Number(ing.cantidad || 0) * multiplicador;

        const bolsas = ing.unidad === "kg"
            ? (producto && Number(producto.pesoBolsa) > 0 ? necesaria / Number(producto.pesoBolsa) : 0)
            : necesaria;

        return { idProducto: ing.idProducto, bolsas: mjRed(bolsas, 4) };

    });

}

function mjAnularProduccion(mezclaId, produccionId){

    if(!mjSoloAdmin()) return;

    const mezcla = mezclas.find(m => m.id === mezclaId);

    const produccion = mezcla ? (mezcla.producciones || []).find(p => p.id === produccionId) : null;

    if(!produccion) return;

    const consumo = Array.isArray(produccion.consumo)
        ? produccion.consumo
        : mjConsumoMezcla(mezcla, produccion.cantidad);

    const salidaId = produccion.salidaId || (mezcla.productoSalida && mezcla.productoSalida.id);

    confirmar(
        "¿Anular la producción del " + produccion.fechaTexto + " (" + formatearStock(produccion.cantidad) + " bolsas)? "
        + "Se devuelve el stock de los ingredientes y se descuentan las bolsas producidas"
        + (Array.isArray(produccion.consumo) ? "." : " (calculado con la receta actual)."),
        ()=>{

            consumo.forEach(c =>{

                const producto = productos.find(p => p.id === c.idProducto);

                if(producto) producto.stock = mjRed(Number(producto.stock || 0) + Number(c.bolsas || 0), 4);

            });

            const salida = productos.find(p => p.id === salidaId);

            if(salida) salida.stock = mjRed(Number(salida.stock || 0) - Number(produccion.cantidad || 0), 4);

            mezcla.producciones = mezcla.producciones.filter(p => p.id !== produccionId);

            registrarEliminacion(
                "Producción de mezcla",
                "Producción de " + (mezcla.nombre || "") + " · " + formatearStock(produccion.cantidad) + " bolsas · " + produccion.fechaTexto,
                { mezclaId: mezcla.id, produccion }
            );

            guardarDatos("mezclas", "productos");

            renderMezclaDetalle(mezcla.id);

            notificacion("Producción anulada. Se devolvió el stock.", "error");

        }
    );

}

/* ==========================================
   PANEL DE ELIMINACIONES: RESTAURAR Y LIMPIAR
========================================== */

const MJ_TIPOS_RESTAURABLES = ["Venta", "Producto", "Cliente", "Proveedor", "Gasto", "Mezcla", "Anotación"];

function mjAccionesEliminacion(e){

    const restaurable = e.datos && MJ_TIPOS_RESTAURABLES.includes(e.tipo);

    return `
        <span class="mjAccionesVenta">
            ${restaurable ? `<button class="btnEditarVenta" title="Restaurar lo eliminado"
                onclick="mjRestaurarEliminacion('${mjEsc(e.id)}')">♻️</button>` : ""}
            <button class="btnEliminarVenta" title="Borrar este registro del panel"
                onclick="mjBorrarRegistroEliminacion('${mjEsc(e.id)}')">🗑️</button>
        </span>
    `;

}

function mjBarraEliminaciones(){

    if(!eliminaciones.length) return "";

    return `
        <div class="mjBarra">
            <span class="mjNota">Con ♻️ se vuelve a poner lo eliminado tal como estaba.</span>
            <button class="btnCancelar" onclick="mjVaciarEliminaciones()">Vaciar panel</button>
        </div>
    `;

}

function mjBorrarRegistroEliminacion(id){

    if(!mjSoloAdmin()) return;

    confirmar("¿Borrar este registro del panel? (No restaura ni cambia nada más).", ()=>{

        eliminaciones = eliminaciones.filter(e => e.id !== id);

        guardarDatos("eliminaciones");

        renderEliminaciones();

    });

}

function mjVaciarEliminaciones(){

    if(!mjSoloAdmin()) return;

    confirmar("¿Vaciar todo el panel de eliminaciones? Ya no se va a poder restaurar nada de lo que figura acá.", ()=>{

        eliminaciones = [];

        guardarDatos("eliminaciones");

        renderEliminaciones();

        notificacion("Panel vaciado.");

    });

}

function mjRestaurarEliminacion(id){

    if(!mjSoloAdmin()) return;

    const reg = eliminaciones.find(e => e.id === id);

    if(!reg || !reg.datos || !MJ_TIPOS_RESTAURABLES.includes(reg.tipo)) return;

    const d = JSON.parse(JSON.stringify(reg.datos));

    const listas = {
        "Producto": () => productos,
        "Cliente": () => clientes,
        "Proveedor": () => proveedores,
        "Gasto": () => gastos,
        "Mezcla": () => mezclas,
        "Anotación": () => carpetasNotas,
        "Venta": () => historialVentas
    };

    const tablas = {
        "Producto": ["productos"],
        "Cliente": ["clientes"],
        "Proveedor": ["proveedores"],
        "Gasto": ["gastos"],
        "Mezcla": ["mezclas"],
        "Anotación": ["carpetasNotas"],
        "Venta": ["historialVentas", "productos", "clientes"]
    };

    const lista = listas[reg.tipo]();

    if(d.id && lista.some(x => x.id === d.id)){

        notificacion("Ese registro ya existe: no hace falta restaurarlo.", "warning");

        return;

    }

    let aviso = "";

    if(reg.tipo === "Venta" && !d.stockDevuelto){

        aviso = " (Fue eliminada con una versión anterior: el stock y el saldo del cliente no se tocan, revisalos si hace falta).";

    }

    confirmar("¿Restaurar " + reg.detalle + "?" + aviso, ()=>{

        if(reg.tipo === "Venta"){

            const pagos = d.pagosEliminados || [];
            const saldo = Number(d.saldoDescontado || 0);
            const stockDevuelto = !!d.stockDevuelto;

            delete d.pagosEliminados;
            delete d.saldoDescontado;
            delete d.stockDevuelto;

            if(stockDevuelto){

                (d.productos || []).forEach(item =>{

                    const producto = productos.find(p => p.id === item.id);

                    if(producto) producto.stock = mjRed(Number(producto.stock || 0) - Number(item.bolsas || 0), 4);

                });

            }

            const cliente = d.cliente ? clientes.find(c => c.id === d.cliente.id) : null;

            if(cliente){

                if(saldo > 0) cliente.saldo = mjRed(Number(cliente.saldo || 0) + saldo);

                if(pagos.length){

                    if(!cliente.pagos) cliente.pagos = [];

                    pagos.forEach(p =>{

                        if(!cliente.pagos.some(x => x.id && x.id === p.id)) cliente.pagos.push(p);

                    });

                }

            }

            historialVentas.unshift(d);

        }else{

            if(!d.id) d.id = "R" + Date.now();

            if(reg.tipo === "Cliente" && Array.isArray(d.preciosEspeciales)){

                const precios = d.preciosEspeciales;

                delete d.preciosEspeciales;

                const todos = obtenerTodosPreciosCliente();

                precios.forEach(p =>{ if(!todos.some(x => x.id === p.id)) todos.push(p); });

                guardarTodosPreciosCliente(todos);

            }

            if(reg.tipo === "Mezcla" || reg.tipo === "Anotación") lista.unshift(d);
            else lista.push(d);

            if(reg.tipo === "Producto" && typeof ordenarProductosPorNombre === "function"){

                productos = ordenarProductosPorNombre(productos);

            }

        }

        eliminaciones = eliminaciones.filter(e => e.id !== id);

        guardarDatos(...tablas[reg.tipo], "eliminaciones");

        renderEliminaciones();

        notificacion("Restaurado correctamente.");

    });

}

/* ==========================================
   HISTORIAL: FILTRO POR FORMA DE PAGO, TOTALES
   Y EXPORTAR
========================================== */

let mjVentasHistorialFiltradas = [];

function mjBarraHistorial(){

    return `
        <div class="mjBarra" id="mjBarraHistorial">
            <div class="grupoInput mjFiltroPago">
                <label>Forma de pago</label>
                <select id="mjPagoHistorial" onchange="buscarHistorial()">
                    <option value="">Todas</option>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="tarjeta">Tarjeta</option>
                    <option value="mixto">Mixto</option>
                    <option value="debe">Fiado sin saldar</option>
                    <option value="fiado">Fiado (todas)</option>
                </select>
            </div>
            <div class="mjResumen" id="mjResumenHistorial"></div>
            <button class="btnCancelar" onclick="mjExportarVentas()">⬇ Exportar a Excel</button>
        </div>
    `;

}

function mjPendienteReal(venta){

    if(!venta || venta.metodoPago !== "debe") return 0;

    const p = pendienteVenta(venta);

    return p > 0.01 && venta.pagada !== true ? p : 0;

}

/* Lo llama renderListaHistorial con la lista ya filtrada. */
function mjFiltrarYResumirHistorial(ventas){

    const valor = document.getElementById("mjPagoHistorial")?.value || "";

    let lista = ventas;

    if(valor === "debe") lista = lista.filter(v => mjPendienteReal(v) > 0);
    else if(valor === "fiado") lista = lista.filter(v => v.metodoPago === "debe");
    else if(valor) lista = lista.filter(v => v.metodoPago === valor);

    mjVentasHistorialFiltradas = lista;

    const resumen = document.getElementById("mjResumenHistorial");

    if(resumen){

        const total = lista.reduce((acc, v) => acc + Number(v.total || 0), 0);

        const sinCobrar = lista.reduce((acc, v) => acc + mjPendienteReal(v), 0);

        resumen.innerHTML = `
            <span><strong>${lista.length}</strong> ventas</span>
            <span>Total: <strong>${dinero(total)}</strong></span>
            ${sinCobrar > 0 ? `<span>Sin cobrar: <strong class="saldoDeuda">${dinero(sinCobrar)}</strong></span>` : ""}
        `;

    }

    return lista;

}

function mjExportarVentas(){

    const ventas = mjVentasHistorialFiltradas;

    if(!ventas.length){

        notificacion("No hay ventas para exportar con esos filtros.", "warning");

        return;

    }

    const filas = [[
        "Fecha", "Cliente", "Vendedor", "Producto", "Cantidad", "Unidad", "Precio unitario",
        "Subtotal", "Total venta", "Pago", "Efectivo", "Transferencia", "Tarjeta", "Saldo pendiente"
    ]];

    ventas.forEach(v =>{

        (v.productos || []).forEach((item, i) =>{

            filas.push([
                v.fechaTexto,
                (v.cliente && v.cliente.nombre) || "Consumidor Final",
                (v.vendedor && v.vendedor.nombre) || "",
                item.nombre,
                Number(formatearCantidadItem(item)),
                unidadVenta(item.modo),
                Number(item.precio || 0),
                Number(item.subtotal || 0),
                i === 0 ? Number(v.total || 0) : "",
                i === 0 ? (v.metodoPago === "debe" ? "Fiado" : v.metodoPago) : "",
                i === 0 ? Number((v.pago && v.pago.efectivo) || 0) : "",
                i === 0 ? Number((v.pago && v.pago.transferencia) || 0) : "",
                i === 0 ? Number((v.pago && v.pago.tarjeta) || 0) : "",
                i === 0 ? mjPendienteReal(v) : ""
            ]);

        });

    });

    mjExportarCSV("Ventas", filas);

    notificacion("Ventas exportadas (" + ventas.length + ").");

}

/* ==========================================
   CLIENTES: SOLO LOS QUE DEBEN
========================================== */

function mjBarraClientes(){

    return `
        <div class="mjBarra">
            <label class="mjCheck">
                <input type="checkbox" id="mjSoloDeudores" onchange="actualizarTablaClientes()">
                Solo los que deben
            </label>
            <span class="mjResumen" id="mjResumenClientes"></span>
        </div>
    `;

}

/* Lo llama actualizarTablaClientes con la lista ya filtrada. */
function mjFiltrarClientes(lista){

    const solo = !!document.getElementById("mjSoloDeudores")?.checked;

    const resultado = solo ? lista.filter(c => Number(c.saldo || 0) > 0.01) : lista;

    const resumen = document.getElementById("mjResumenClientes");

    if(resumen){

        const deudores = clientes.filter(c => Number(c.saldo || 0) > 0.01);

        const total = deudores.reduce((acc, c) => acc + Number(c.saldo || 0), 0);

        resumen.innerHTML = `Por cobrar: <strong class="saldoDeuda">${dinero(total)}</strong> · ${deudores.length} cliente(s) con deuda`;

    }

    return resultado;

}

/* ==========================================
   PRODUCTOS: POCO STOCK Y EXPORTAR
========================================== */

function mjBarraProductos(){

    return `
        <div class="mjBarra">
            <label class="mjCheck">
                <input type="checkbox" id="mjSoloStockBajo" onchange="actualizarTablaProductos()">
                Solo con poco stock
            </label>
            <button class="btnCancelar" onclick="mjExportarProductos()">⬇ Exportar a Excel</button>
        </div>
    `;

}

function mjStockBajo(p){

    return Number(p.stock || 0) <= Number(p.stockMinimo || 0);

}

/* Lo llama actualizarTablaProductos con la lista ya filtrada. */
function mjFiltrarProductos(lista){

    return document.getElementById("mjSoloStockBajo")?.checked ? lista.filter(mjStockBajo) : lista;

}

function mjExportarProductos(){

    const busqueda = (typeof filtroProductos !== "undefined" ? filtroProductos : "") || "";

    let lista = !busqueda
        ? productos
        : productos.filter(p =>
            (p.nombre || "").toLowerCase().includes(busqueda)
            || (p.categoria || "").toLowerCase().includes(busqueda)
        );

    lista = mjFiltrarProductos(lista);

    const filas = [["Nombre", "Categoría", "Peso por bolsa (kg)", "Precio bolsa", "Precio kg", "Stock (bolsas)", "Stock mínimo"]];

    lista.forEach(p =>{

        filas.push([
            p.nombre,
            p.categoria || "",
            Number(p.pesoBolsa || 0),
            Number(p.precioBolsa || 0),
            Number(p.precioKg || 0),
            Number(p.stock || 0),
            Number(p.stockMinimo || 0)
        ]);

    });

    mjExportarCSV("Productos", filas);

    notificacion("Lista de productos exportada.");

}

/* ==========================================
   GASTOS: EXPORTAR
========================================== */

function mjBarraGastos(){

    return `
        <div class="mjBarra">
            <span class="mjResumen" id="mjResumenGastos"></span>
            <button class="btnCancelar" onclick="mjExportarGastos()">⬇ Exportar a Excel</button>
        </div>
    `;

}

function mjGastosFiltrados(){

    const desde = document.getElementById("fechaDesdeGasto")?.value || "";
    const hasta = document.getElementById("fechaHastaGasto")?.value || "";
    const texto = (document.getElementById("buscarTextoGasto")?.value || "").trim().toLowerCase();

    return [...gastos]
        .sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")))
        .filter(g =>{

            const f = g.fecha || "";

            if(desde && f < desde) return false;

            if(hasta && f > hasta) return false;

            if(texto
                && !(g.descripcion || "").toLowerCase().includes(texto)
                && !(g.categoria || "").toLowerCase().includes(texto)) return false;

            return true;

        });

}

/* Lo llama actualizarTablaGastos al terminar de dibujar. */
function mjResumirGastos(){

    const resumen = document.getElementById("mjResumenGastos");

    if(!resumen) return;

    const lista = mjGastosFiltrados();

    const total = lista.reduce((acc, g) => acc + Number(g.monto || 0), 0);

    resumen.innerHTML = `<strong>${lista.length}</strong> gastos · Total: <strong class="saldoDeuda">${dinero(total)}</strong>`;

}

function mjExportarGastos(){

    const lista = mjGastosFiltrados();

    if(!lista.length){

        notificacion("No hay gastos para exportar con esos filtros.", "warning");

        return;

    }

    const filas = [["Fecha", "Descripción", "Categoría", "Pago", "Efectivo", "Transferencia", "Cargado por", "Monto"]];

    lista.forEach(g =>{

        const pago = g.pago || { efectivo: g.monto || 0, transferencia: 0 };

        filas.push([
            g.fechaTexto || mjFechaTextoISO(g.fecha),
            g.descripcion || "",
            g.categoria || "general",
            g.metodoPago || "efectivo",
            Number(pago.efectivo || 0),
            Number(pago.transferencia || 0),
            (g.vendedor && g.vendedor.nombre) || "",
            Number(g.monto || 0)
        ]);

    });

    mjExportarCSV("Gastos", filas);

    notificacion("Gastos exportados (" + lista.length + ").");

}

/* ==========================================
   CAJA: IMPRIMIR Y EXPORTAR
   Toma los números tal como los muestra la
   pantalla de Caja, así siempre coinciden.
========================================== */

function mjBarraCaja(){

    return `
        <div class="mjBarra mjBarraCaja">
            <button class="btnCancelar" onclick="mjImprimirCaja()">🖨️ Imprimir</button>
            <button class="btnCancelar" onclick="mjExportarCaja()">⬇ Exportar a Excel</button>
        </div>
    `;

}

function mjFilasCaja(){

    const cont = document.getElementById("contenidoReporte");

    if(!cont) return [];

    const filas = [];

    cont.querySelectorAll(".cardMetrica").forEach(card =>{

        const titulo = (card.querySelector("small")?.textContent || "").trim();

        const valor = (card.querySelector("h2")?.textContent || "").trim();

        const detalle = (card.querySelector(".subMetrica")?.textContent || "").trim();

        if(titulo) filas.push([titulo.replace(/^[^\wÁÉÍÓÚÑáéíóúñ$]+/u, ""), valor, detalle]);

    });

    cont.querySelectorAll(".ventaDashboard").forEach(fila =>{

        const titulo = (fila.querySelector("strong")?.textContent || "").trim();

        const detalle = (fila.querySelector("small")?.textContent || "").trim();

        const valor = (fila.querySelector("span")?.textContent || "").trim();

        if(titulo) filas.push([titulo, valor, detalle]);

    });

    return filas;

}

function mjPeriodoCaja(){

    const desde = document.getElementById("fechaDesdeReporte")?.value || "";

    const hasta = document.getElementById("fechaHastaReporte")?.value || "";

    if(desde && desde === hasta) return "Día " + mjFechaTextoISO(desde);

    return "Desde " + (desde ? mjFechaTextoISO(desde) : "el inicio") + " hasta " + (hasta ? mjFechaTextoISO(hasta) : "hoy");

}

function mjExportarCaja(){

    const filas = mjFilasCaja();

    if(!filas.length){

        notificacion("No hay datos de caja para exportar.", "warning");

        return;

    }

    const unidades = mjFilasUnidades();

    mjExportarCSV("Caja", [["Caja", mjPeriodoCaja()], [], ["Concepto", "Monto", "Detalle"]].concat(filas, unidades.length ? [[]].concat(unidades) : []));

    notificacion("Caja exportada.");

}

function mjImprimirCaja(){

    const filas = mjFilasCaja();

    if(!filas.length){

        notificacion("No hay datos de caja para imprimir.", "warning");

        return;

    }

    const nombreNeg = typeof nombreNegocio === "function" ? nombreNegocio() : "";

    mjImprimir(`
        <div class="mjHoja">
            <h1>${mjEsc(nombreNeg)}</h1>
            <h2>Caja</h2>
            <p>${mjEsc(mjPeriodoCaja())} · Impreso el ${mjEsc(fechaHoraTexto(new Date()))}</p>
            <table>
                <thead><tr><th>Concepto</th><th class="mjDerecha">Monto</th><th>Detalle</th></tr></thead>
                <tbody>
                    ${filas.map(([t, v, d]) => `<tr><td>${mjEsc(t)}</td><td class="mjDerecha"><strong>${mjEsc(v)}</strong></td><td>${mjEsc(d)}</td></tr>`).join("")}
                </tbody>
            </table>
            ${(() =>{
                const u = mjFilasUnidades();
                if(u.length < 3) return "";
                return `<h3>Unidades vendidas (productos para separar)</h3>
                    <table>
                        <thead><tr>${u[1].map(h => `<th>${mjEsc(h)}</th>`).join("")}</tr></thead>
                        <tbody>${u.slice(2).map(f => `<tr>${f.map(c => `<td>${mjEsc(c)}</td>`).join("")}</tr>`).join("")}</tbody>
                    </table>`;
            })()}
        </div>
    `);

}

/* ==========================================
   COPIA DE SEGURIDAD COMPLETA
========================================== */

function mjDatosRespaldo(){

    const datos = {
        formato: "respaldo-forralitas",
        version: 2,
        fecha: new Date().toISOString(),
        productos,
        historialVentas,
        clientes,
        gastos,
        proveedores,
        usuarios,
        configuracionSistema,
        mezclas,
        carpetasNotas,
        eliminaciones,
        preciosClientes: obtenerTodosPreciosCliente()
    };

    if(typeof historialIngresosProductos !== "undefined") datos.historialIngresosProductos = historialIngresosProductos;

    return datos;

}

/* ==========================================
   v1.1.4 — QUE NO SE PIERDA NINGUNA VENTA
   ------------------------------------------
   1. Al abrir el programa, antes de reemplazar
      lo de esta PC por lo de la nube, se guarda
      una copia (respaldo automático) y se
      recuperan las ventas que estaban en la PC
      pero nunca llegaron a la nube.
   2. Un aviso en pantalla cuando algo no se
      está subiendo, con el motivo, y reintentos
      automáticos.
   3. "Recuperar ventas desde una copia": suma a
      la nube lo que falte de un archivo exportado
      (ventas, pagos de clientes, gastos, clientes
      y productos nuevos), sin borrar nada.
========================================== */

const MJ_DIAS_RECUPERACION = 60;

/* ---------- Respaldos automáticos (IndexedDB de esta PC) ---------- */

function mjAbrirRespaldos(){

    return new Promise((resolver) =>{

        try{

            const pedido = indexedDB.open("forralitasRespaldos", 1);

            pedido.onupgradeneeded = () => pedido.result.createObjectStore("respaldos", { keyPath: "fecha" });

            pedido.onsuccess = () => resolver(pedido.result);

            pedido.onerror = () => resolver(null);

        }catch(e){

            resolver(null);

        }

    });

}

async function mjGuardarRespaldoLocal(datos, motivo){

    const bd = await mjAbrirRespaldos();

    if(!bd) return;

    try{

        const tx = bd.transaction("respaldos", "readwrite");

        const almacen = tx.objectStore("respaldos");

        almacen.put({ fecha: Date.now(), motivo, datos: JSON.stringify(datos) });

        // Se conservan los 15 más nuevos.
        const claves = almacen.getAllKeys();

        claves.onsuccess = () =>{

            const todas = claves.result.sort((a, b) => a - b);

            todas.slice(0, Math.max(0, todas.length - 15)).forEach(k => almacen.delete(k));

        };

    }catch(e){

        console.warn("[Respaldo] No se pudo guardar el respaldo local:", e);

    }

}

async function mjListarRespaldos(){

    const bd = await mjAbrirRespaldos();

    if(!bd) return [];

    return new Promise((resolver) =>{

        try{

            const pedido = bd.transaction("respaldos", "readonly").objectStore("respaldos").getAll();

            pedido.onsuccess = () => resolver((pedido.result || []).sort((a, b) => b.fecha - a.fecha));

            pedido.onerror = () => resolver([]);

        }catch(e){

            resolver([]);

        }

    });

}

/* Lo llama cargarDatos ANTES de reemplazar lo de esta PC por lo de la nube. */
function mjCopiaDeLoLocal(){

    const datos = { fecha: new Date().toISOString(), origen: "respaldo automático de esta PC" };

    ["productos", "clientes", "proveedores", "gastos", "historialVentas", "eliminaciones", "mezclas", "carpetasNotas"].forEach(k =>{

        try{ datos[k] = JSON.parse(localStorage.getItem(k)) || []; }catch(e){ datos[k] = []; }

    });

    return datos;

}

async function mjAbrirRespaldosAutomaticos(){

    if(!mjSoloAdmin()) return;

    const lista = await mjListarRespaldos();

    mjModal("mjModalRespaldos", `
        <h2>Respaldos automáticos de esta PC</h2>
        <p class="mjNota">
            Cada vez que se abre el programa se guarda una copia de lo que había en esta PC
            (las últimas 15). Se pueden descargar y usar con "Recuperar ventas desde una copia".
        </p>
        ${lista.length ? lista.map(r => `
            <div class="mjFilaRespaldo">
                <span>${mjEsc(fechaHoraTexto(new Date(r.fecha)))} · ${mjEsc(r.motivo || "")}</span>
                <button class="btnCancelar" onclick="mjDescargarRespaldo(${r.fecha})">⬇ Descargar</button>
            </div>
        `).join("") : `<p class="tablaVacia">Todavía no hay respaldos automáticos.</p>`}
        <div class="accionesModal">
            <button class="btnCancelar" onclick="cerrar('mjModalRespaldos')">Cerrar</button>
        </div>
    `);

    abrir("mjModalRespaldos");

}

async function mjDescargarRespaldo(fecha){

    const r = (await mjListarRespaldos()).find(x => x.fecha === fecha);

    if(!r) return;

    mjDescargar("Respaldo_automatico_" + fechaLocalISO(new Date(fecha)) + "_" + new Date(fecha).getHours() + "h.json", r.datos, "application/json");

}

/* ---------- Qué falta en la nube ---------- */

function mjIdsVentasEliminadas(){

    const ids = new Set();

    (eliminaciones || []).forEach(e =>{

        if(e && e.tipo === "Venta" && e.datos && e.datos.id) ids.add(e.datos.id);

    });

    if(window.FirebaseDB && window.FirebaseDB.idsBorrados){

        window.FirebaseDB.idsBorrados("historialVentas").forEach(id => ids.add(id));

    }

    return ids;

}

function mjVentasFaltantes(ventasOrigen){

    const enNube = new Set(historialVentas.map(v => v.id));

    const eliminadas = mjIdsVentasEliminadas();

    const limite = new Date(Date.now() - MJ_DIAS_RECUPERACION * 86400000).toISOString();

    return (ventasOrigen || []).filter(v =>
        v && v.id && Array.isArray(v.productos)
        && !enNube.has(v.id)
        && !eliminadas.has(v.id)
        && String(v.fecha || "") >= limite
    );

}

/* Agrega las ventas recuperadas con su efecto en stock y saldo.
   "sinEfecto" = ids de productos/clientes que se recuperan completos
   (su stock/saldo del respaldo ya incluye esas ventas). */
function mjAgregarVentasRecuperadas(ventas, sinEfecto){

    const omitir = sinEfecto || new Set();

    ventas.forEach(original =>{

        const v = JSON.parse(JSON.stringify(original));

        v.recuperada = { fecha: new Date().toISOString() };

        historialVentas.push(v);

        (v.productos || []).forEach(item =>{

            if(omitir.has(item.id)) return;

            const producto = productos.find(p => p.id === item.id);

            if(producto) producto.stock = mjRed(Number(producto.stock || 0) - Number(item.bolsas || 0), 4);

        });

        if(v.metodoPago === "debe" && v.cliente && !omitir.has(v.cliente.id)){

            const pendiente = pendienteVenta(v);

            const cliente = clientes.find(c => c.id === v.cliente.id);

            if(cliente && pendiente > 0.01) cliente.saldo = mjRed(Number(cliente.saldo || 0) + pendiente);

        }

    });

    historialVentas.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));

}

/* Lo llama cargarDatos con las ventas que había en esta PC antes de
   traer las de la nube. */
function mjRecuperarVentasLocales(ventasLocales){

    try{

        const faltantes = mjVentasFaltantes(ventasLocales);

        if(!faltantes.length) return;

        mjAgregarVentasRecuperadas(faltantes);

        guardarDatos("historialVentas", "productos", "clientes");

        const total = faltantes.reduce((acc, v) => acc + Number(v.total || 0), 0);

        const registro = {
            fecha: new Date().toISOString(),
            cantidad: faltantes.length,
            total,
            ids: faltantes.map(v => v.id)
        };

        try{

            const previos = JSON.parse(localStorage.getItem("ventasRecuperadas")) || [];

            previos.unshift(registro);

            localStorage.setItem("ventasRecuperadas", JSON.stringify(previos.slice(0, 20)));

        }catch(e){ /* nada */ }

        console.warn("[Recuperación] Ventas que estaban solo en esta PC y se subieron:", registro);

        setTimeout(() =>{

            notificacion(
                "Se recuperaron " + faltantes.length + " venta(s) por " + dinero(total)
                + " que estaban guardadas solo en esta PC y no habían llegado a la nube. Ya se están subiendo.",
                "warning"
            );

        }, 1500);

    }catch(e){

        console.error("[Recuperación] Error:", e);

    }

}

/* ---------- Recuperar desde una copia (archivo exportado) ---------- */

let mjRecuperacionPendiente = null;

function mjClaveDePago(p){

    return p.id || ((p.fecha || "") + "|" + Number(p.monto || 0) + "|" + (p.ventaId || ""));

}

function mjRecuperarDesdeCopia(){

    if(!mjSoloAdmin()) return;

    const input = document.createElement("input");

    input.type = "file";
    input.accept = ".json";

    input.onchange = (e) =>{

        const archivo = e.target.files[0];

        if(!archivo) return;

        const lector = new FileReader();

        lector.onload = () =>{

            let copia;

            try{

                copia = JSON.parse(lector.result);

            }catch(err){

                notificacion("El archivo no es una copia válida.", "error");

                return;

            }

            mjPrepararRecuperacion(copia);

        };

        lector.readAsText(archivo);

    };

    input.click();

}

function mjPrepararRecuperacion(copia){

    const ventas = mjVentasFaltantes(copia.historialVentas);

    const idsClientes = new Set(clientes.map(c => c.id));
    const idsProductos = new Set(productos.map(p => p.id));
    const idsGastos = new Set(gastos.map(g => g.id));

    const eliminados = new Set();

    (eliminaciones || []).forEach(e =>{ if(e && e.datos && e.datos.id) eliminados.add(e.datos.id); });

    const clientesNuevos = (Array.isArray(copia.clientes) ? copia.clientes : [])
        .filter(c => c && c.id && !idsClientes.has(c.id) && !eliminados.has(c.id));

    const productosNuevos = (Array.isArray(copia.productos) ? copia.productos : [])
        .filter(p => p && p.id && !idsProductos.has(p.id) && !eliminados.has(p.id));

    const limite = new Date(Date.now() - MJ_DIAS_RECUPERACION * 86400000).toISOString().slice(0, 10);

    const gastosNuevos = (Array.isArray(copia.gastos) ? copia.gastos : [])
        .filter(g => g && g.id && !idsGastos.has(g.id) && !eliminados.has(g.id) && String(g.fecha || "") >= limite);

    // Pagos de clientes que están en la copia y no en la nube.
    const pagosNuevos = [];

    (Array.isArray(copia.clientes) ? copia.clientes : []).forEach(cc =>{

        const enNube = clientes.find(c => c.id === cc.id);

        if(!enNube) return;

        const conocidos = new Set((enNube.pagos || []).map(mjClaveDePago));

        // Los pagos viejos pudieron recibir un id después: se comparan también sin id.
        const conocidosSinId = new Set((enNube.pagos || []).map(p => mjClaveDePago({ ...p, id: null })));

        (cc.pagos || []).forEach(p =>{

            if(String(p.fecha || "").slice(0, 10) < limite) return;

            if(conocidos.has(mjClaveDePago(p)) || conocidosSinId.has(mjClaveDePago({ ...p, id: null }))) return;

            pagosNuevos.push({ clienteId: cc.id, clienteNombre: cc.nombre, pago: p });

        });

    });

    const total = ventas.length + clientesNuevos.length + productosNuevos.length + gastosNuevos.length + pagosNuevos.length;

    if(!total){

        notificacion("Esa copia no tiene nada que falte en la nube: está todo subido.", "success");

        return;

    }

    mjRecuperacionPendiente = { ventas, clientesNuevos, productosNuevos, gastosNuevos, pagosNuevos };

    const lineaVenta = (v) => `<li>${mjEsc(v.fechaTexto)} · ${mjEsc((v.cliente && v.cliente.nombre) || "Consumidor Final")} · ${dinero(v.total)} · ${mjEsc(v.vendedor && v.vendedor.nombre || "")}</li>`;

    mjModal("mjModalRecuperar", `
        <h2>Recuperar desde la copia</h2>
        <p class="mjNota">
            Copia del ${mjEsc(copia.fecha ? fechaHoraTexto(copia.fecha) : "—")}.
            Esto es lo que está en la copia y falta en la nube. Se va a <strong>sumar</strong>
            (no se borra ni se reemplaza nada).
        </p>
        ${ventas.length ? `<p><strong>${ventas.length} venta(s)</strong> por ${dinero(ventas.reduce((a, v) => a + Number(v.total || 0), 0))}:</p><ul class="mjListaRecuperar">${ventas.map(lineaVenta).join("")}</ul>` : ""}
        ${pagosNuevos.length ? `<p><strong>${pagosNuevos.length} pago(s) de clientes</strong>:</p><ul class="mjListaRecuperar">${pagosNuevos.map(x => `<li>${mjEsc(x.clienteNombre)} · ${dinero(x.pago.monto)} · ${mjEsc(x.pago.fechaTexto || "")}</li>`).join("")}</ul>` : ""}
        ${gastosNuevos.length ? `<p><strong>${gastosNuevos.length} gasto(s)</strong>:</p><ul class="mjListaRecuperar">${gastosNuevos.map(g => `<li>${mjEsc(g.fechaTexto || g.fecha)} · ${mjEsc(g.descripcion)} · ${dinero(g.monto)}</li>`).join("")}</ul>` : ""}
        ${clientesNuevos.length ? `<p><strong>${clientesNuevos.length} cliente(s) nuevo(s)</strong>: ${clientesNuevos.map(c => mjEsc(c.nombre)).join(", ")}</p>` : ""}
        ${productosNuevos.length ? `<p><strong>${productosNuevos.length} producto(s) nuevo(s)</strong>: ${productosNuevos.map(p => mjEsc(p.nombre)).join(", ")}</p>` : ""}
        <p class="mjNota">El stock y los saldos de los clientes se ajustan según lo recuperado.</p>
        <div class="accionesModal">
            <button class="btnGuardar" onclick="mjAplicarRecuperacion()">Recuperar</button>
            <button class="btnCancelar" onclick="cerrar('mjModalRecuperar')">Cancelar</button>
        </div>
    `);

    abrir("mjModalRecuperar");

}

function mjAplicarRecuperacion(){

    if(!mjSoloAdmin() || !mjRecuperacionPendiente) return;

    const r = mjRecuperacionPendiente;

    mjRecuperacionPendiente = null;

    // Clientes y productos que se recuperan completos: su saldo/stock de la
    // copia ya incluye sus ventas y pagos.
    const completos = new Set();

    r.clientesNuevos.forEach(c =>{ clientes.push(JSON.parse(JSON.stringify(c))); completos.add(c.id); });

    r.productosNuevos.forEach(p =>{ productos.push(JSON.parse(JSON.stringify(p))); completos.add(p.id); });

    if(typeof ordenarProductosPorNombre === "function") productos = ordenarProductosPorNombre(productos);

    mjAgregarVentasRecuperadas(r.ventas, completos);

    const ventasRecuperadas = new Set(r.ventas.map(v => v.id));

    r.pagosNuevos.forEach(({ clienteId, pago }) =>{

        const cliente = clientes.find(c => c.id === clienteId);

        if(!cliente) return;

        if(!cliente.pagos) cliente.pagos = [];

        cliente.pagos.push(JSON.parse(JSON.stringify(pago)));

        // Si la venta también se recuperó recién, su saldo pendiente ya
        // viene descontado: no se vuelve a descontar.
        if(pago.ventaId && ventasRecuperadas.has(pago.ventaId)) return;

        cliente.saldo = mjRed(Math.max(0, Number(cliente.saldo || 0) - Number(pago.monto || 0)));

        const venta = pago.ventaId ? historialVentas.find(v => v.id === pago.ventaId) : null;

        if(venta && venta.metodoPago === "debe"){

            venta.saldoPendiente = mjRed(Math.max(0, pendienteVenta(venta) - Number(pago.monto || 0)));
            venta.pagada = venta.saldoPendiente <= 0.01;

        }

    });

    r.gastosNuevos.forEach(g => gastos.push(JSON.parse(JSON.stringify(g))));

    guardarDatos("historialVentas", "productos", "clientes", "gastos");

    cerrar("mjModalRecuperar");

    if(typeof refrescarPantallaActual === "function") refrescarPantallaActual();

    notificacion("Listo: se recuperó todo lo que faltaba. Ya se está subiendo a la nube.");

}

/* ---------- Aviso en pantalla si algo no se sube ---------- */

const MJ_AVISO_PENDIENTE_MS = 90 * 1000;

let mjUltimoReintento = 0;

function mjTextoErrorNube(codigo){

    if(codigo === "resource-exhausted") return "Se llegó al límite diario gratis de Firebase. Se reintenta solo; para que no vuelva a pasar, activá el plan Blaze de Firebase.";

    if(codigo === "permission-denied") return "Firebase rechazó el guardado (permisos). Revisá las reglas de seguridad de Firestore.";

    if(codigo === "invalid-argument") return "Firebase rechazó un dato. Avisale a quien te mantiene el programa.";

    if(codigo === "unavailable" || codigo === "deadline-exceeded") return "No hay conexión con Firebase.";

    return "No se pudo guardar en la nube (" + codigo + ").";

}

function mjAvisoNube(texto, tipo){

    let aviso = document.getElementById("mjAvisoNube");

    if(!texto){

        if(aviso) aviso.remove();

        return;

    }

    if(!aviso){

        aviso = document.createElement("div");

        aviso.id = "mjAvisoNube";

        document.body.appendChild(aviso);

    }

    aviso.className = "mjAvisoNube " + (tipo || "");

    aviso.innerHTML = `
        <span>${mjEsc(texto)}</span>
        <button type="button" onclick="mjReintentarNube(true)">Reintentar ahora</button>
    `;

}

function mjReintentarNube(manual){

    mjUltimoReintento = Date.now();

    try{ guardarDatos(); }catch(e){ console.error(e); }

    if(manual) notificacion("Reintentando subir los cambios a la nube…", "warning");

}

function mjVigilarNube(){

    if(!window.FirebaseDB || !window.FirebaseDB.estadoGuardado){

        mjAvisoNube("⚠ El programa no está conectado a la nube: lo que se cargue queda guardado SOLO en esta PC. Cerralo y volvé a abrirlo con internet.", "error");

        return;

    }

    const e = window.FirebaseDB.estadoGuardado();

    const ahora = Date.now();

    if(e.ultimoError && (!e.ultimoOk || e.ultimoOk < e.ultimoError.fecha)){

        mjAvisoNube("⚠ " + mjTextoErrorNube(e.ultimoError.codigo) + " Lo cargado queda guardado en esta PC y se vuelve a intentar.", "error");

        // Reintento automático cada 2 minutos mientras siga el error.
        if(ahora - mjUltimoReintento > 120000) mjReintentarNube(false);

        return;

    }

    if(e.pendientes > 0 && e.desde && ahora - e.desde > (window.MJ_AVISO_PENDIENTE_MS || MJ_AVISO_PENDIENTE_MS)){

        const minutos = Math.max(1, Math.round((ahora - e.desde) / 60000));

        mjAvisoNube(
            "⚠ Hay cambios sin subir a la nube hace " + minutos + " min"
            + (navigator.onLine === false ? " (esta PC no tiene internet)" : "")
            + ". No se pierden: se suben solos cuando vuelva la conexión. Revisá el internet de esta PC.",
            "alerta"
        );

        return;

    }

    mjAvisoNube(null);

}

setInterval(mjVigilarNube, 5000);

/* ---------- Números: aviso si un monto parece mal escrito ---------- */

document.addEventListener("input", (ev) =>{

    const el = ev.target;

    if(!el || el.tagName !== "INPUT" || !/monto|precio|saldo|efectivo|transferencia|tarjeta/i.test(el.id || "")) return;

    let aviso = el.nextElementSibling && el.nextElementSibling.classList && el.nextElementSibling.classList.contains("mjAvisoNumero")
        ? el.nextElementSibling
        : null;

    // "3.784" (un solo punto y tres cifras): ¿son pesos con decimales o miles?
    const dudoso = /^[1-9]\d{0,2}\.\d{3}$/.test(el.value);

    if(!dudoso){

        if(aviso) aviso.remove();

        return;

    }

    if(!aviso){

        aviso = document.createElement("small");

        aviso.className = "mjAvisoNumero";

        el.insertAdjacentElement("afterend", aviso);

    }

    aviso.textContent = "Ojo: se toma como " + dinero(Number(el.value)) + " (con decimales). Si son miles, escribilo sin punto: "
        + el.value.replace(".", "") + ".";

});

/* ==========================================
   v1.1.5 — CAJA: UNIDADES VENDIDAS DE LOS
   PRODUCTOS PARA SEPARAR
   ------------------------------------------
   Las tarjetas "Separar ..." cuentan la PLATA
   que entró (una venta fiada cuenta recién al
   cobrarse, y en partes si se cobra en partes),
   así que sus bolsas no sirven para saber
   cuánto se vendió. Este cuadro cuenta lo que
   se VENDIÓ, por fecha de venta (también las
   fiadas), semana por semana (lunes a domingo).
========================================== */

const MJ_VISTAS_UNIDADES = {
    "4": "Últimas 4 semanas",
    "8": "Últimas 8 semanas",
    "12": "Últimas 12 semanas",
    "periodo": "Las fechas elegidas arriba"
};

function mjLeerPreferencia(clave, porDefecto){

    try{ return localStorage.getItem(clave) || porDefecto; }catch(e){ return porDefecto; }

}

function mjGuardarPreferencia(clave, valor){

    try{ localStorage.setItem(clave, valor); }catch(e){ /* nada */ }

}

// Lunes de la semana de una fecha (YYYY-MM-DD, hora local).
function mjLunesDe(fechaISO){

    const d = new Date(fechaISO + "T12:00:00");

    const dia = d.getDay(); // 0 = domingo

    d.setDate(d.getDate() - (dia === 0 ? 6 : dia - 1));

    return fechaLocalISO(d);

}

function mjSumarDias(fechaISO, dias){

    const d = new Date(fechaISO + "T12:00:00");

    d.setDate(d.getDate() + dias);

    return fechaLocalISO(d);

}

function mjCortoFecha(fechaISO){

    const p = fechaISO.split("-");

    return p[2] + "/" + p[1];

}

/* Rango de fechas y semanas según la vista elegida. */
function mjRangoUnidades(vista){

    let desde, hasta;

    if(vista === "periodo"){

        desde = document.getElementById("fechaDesdeReporte")?.value || "";
        hasta = document.getElementById("fechaHastaReporte")?.value || "";

        if(!hasta) hasta = fechaLocalISO(new Date());

        if(!desde){

            // Sin fecha de inicio: desde la primera venta registrada.
            const primera = historialVentas.reduce((min, v) =>{

                const f = fechaLocalISO(v.fecha);

                return !min || f < min ? f : min;

            }, "");

            desde = primera || hasta;

        }

    }else{

        const semanas = Number(vista) || 8;

        hasta = fechaLocalISO(new Date());

        desde = mjSumarDias(mjLunesDe(hasta), -7 * (semanas - 1));

    }

    if(desde > hasta){ const x = desde; desde = hasta; hasta = x; }

    // Semanas (lunes a domingo) que tocan el rango. Si son muchas, se
    // agrupan por mes para que el cuadro no se haga gigante.
    const columnas = [];

    let lunes = mjLunesDe(desde);

    while(lunes <= hasta){

        const domingo = mjSumarDias(lunes, 6);

        columnas.push({
            desde: lunes < desde ? desde : lunes,
            hasta: domingo > hasta ? hasta : domingo,
            etiqueta: mjCortoFecha(lunes) + "–" + mjCortoFecha(domingo),
            semana: true
        });

        lunes = mjSumarDias(lunes, 7);

    }

    if(columnas.length > 16){

        const meses = [];

        columnas.forEach(c =>{

            const clave = c.desde.slice(0, 7);

            let mes = meses.find(m => m.clave === clave);

            if(!mes){

                const [a, m] = clave.split("-");

                mes = { clave, desde: c.desde, hasta: c.hasta, etiqueta: m + "/" + a.slice(2), semana: false };

                meses.push(mes);

            }

            if(c.hasta > mes.hasta) mes.hasta = c.hasta;

        });

        return { desde, hasta, columnas: meses, porMes: true };

    }

    return { desde, hasta, columnas, porMes: false };

}

function mjEmpleadoCaja(){

    return esAdmin()
        ? (document.getElementById("empleadoReporte")?.value || "")
        : (usuarioActual ? usuarioActual.nombre : "");

}

/* Cuenta lo vendido de cada producto para separar, por columna. */
function mjCalcularUnidades(rango){

    const reglas = reservasConfiguradas().map(r => ({ ...r, clave: claveProducto(r.producto) }));

    const grupos = [...new Set(reglas.map(r => r.grupo))];

    const vacio = () => rango.columnas.map(() => ({ bolsas: 0, kg: 0, equivalente: 0 }));

    const datos = new Map();

    grupos.forEach(g => datos.set(g, { total: vacio(), productos: new Map() }));

    const empleado = mjEmpleadoCaja();

    historialVentas.forEach(v =>{

        const f = fechaLocalISO(v.fecha);

        if(f < rango.desde || f > rango.hasta) return;

        if(empleado && (v.vendedor && v.vendedor.nombre) !== empleado) return;

        const i = rango.columnas.findIndex(c => f >= c.desde && f <= c.hasta);

        if(i < 0) return;

        (v.productos || []).forEach(item =>{

            const clave = claveProducto(item.nombre);

            const regla = reglas.find(r => (r.productoId && r.productoId === item.id) || r.clave === clave);

            if(!regla) return;

            const grupo = datos.get(regla.grupo);

            const nombre = item.nombre || "(sin nombre)";

            if(!grupo.productos.has(nombre)) grupo.productos.set(nombre, vacio());

            const celdas = [grupo.total[i], grupo.productos.get(nombre)[i]];

            celdas.forEach(c =>{

                if(item.modo === "bolsa"){

                    const n = Number(item.cantidad || item.bolsas || 0);

                    c.bolsas += n;
                    c.equivalente += n;

                }else{

                    c.kg += Number(item.kg || 0);
                    c.equivalente += Number(item.bolsas || 0);

                }

            });

        });

    });

    return datos;

}

function mjSumarCeldas(lista){

    return lista.reduce((a, c) => ({
        bolsas: a.bolsas + c.bolsas,
        kg: a.kg + c.kg,
        equivalente: a.equivalente + c.equivalente
    }), { bolsas: 0, kg: 0, equivalente: 0 });

}

function mjNumeroCorto(n){

    const r = Math.round(Number(n || 0) * 10) / 10;

    return r.toLocaleString("es-AR", { maximumFractionDigits: 1 });

}

function mjTextoCelda(c){

    if(!c.bolsas && !c.kg) return "—";

    let texto = mjNumeroCorto(c.bolsas);

    if(c.kg > 0) texto += ` <small>+${mjNumeroCorto(c.kg)} kg</small>`;

    return texto;

}

function mjTituloCelda(c){

    if(!c.bolsas && !c.kg) return "";

    return c.kg > 0
        ? mjNumeroCorto(c.bolsas) + " bolsas enteras + " + mjNumeroCorto(c.kg) + " kg sueltos (≈ " + mjNumeroCorto(c.equivalente) + " bolsas)"
        : mjNumeroCorto(c.bolsas) + " bolsas";

}

// Encabezado en dos renglones ("19/10" y "al 25/10") para que la tabla
// entre en la tarjeta sin tener que desplazarse.
function mjEncabezadoColumna(c, enCurso){

    const partes = String(c.etiqueta).split("–");

    if(partes.length !== 2) return mjEsc(c.etiqueta);

    return `${mjEsc(partes[0])}<br><small>${enCurso ? "en curso" : "al " + mjEsc(partes[1])}</small>`;

}

function mjUnidadesSepararHTML(){

    const reglas = reservasConfiguradas();

    if(!reglas.length) return "";

    const vista = mjLeerPreferencia("mjVistaUnidades", "8");

    const oculto = mjLeerPreferencia("mjUnidadesOculto", "0") === "1";

    const rango = mjRangoUnidades(MJ_VISTAS_UNIDADES[vista] ? vista : "8");

    const datos = mjCalcularUnidades(rango);

    const semanas = rango.porMes ? 0 : rango.columnas.length;

    const columnasHTML = rango.columnas.map((c, i) =>
        `<th title="${mjEsc(c.desde + " a " + c.hasta)}">${mjEncabezadoColumna(c, !rango.porMes && i === rango.columnas.length - 1 && c.hasta === fechaLocalISO(new Date()))}</th>`
    ).join("");

    const fila = (nombre, celdas, clase) =>{

        const total = mjSumarCeldas(celdas);

        // Promedio: semanas completas (la semana en curso no se cuenta si
        // todavía no terminó, para no bajar el promedio).
        let promedio = "—";

        if(semanas > 1){

            // Solo semanas completas (de lunes a domingo, ya terminadas).
            const hoy = fechaLocalISO(new Date());

            const completas = celdas.filter((c, i) =>{

                const col = rango.columnas[i];

                const lunes = mjLunesDe(col.desde);

                return col.desde === lunes && col.hasta === mjSumarDias(lunes, 6) && col.hasta < hoy;

            });

            const usar = completas.length ? completas : celdas;

            promedio = mjNumeroCorto(mjSumarCeldas(usar).equivalente / usar.length);

        }

        return `
            <tr class="${clase}">
                <td>${mjEsc(nombre)}</td>
                ${celdas.map(c => `<td title="${mjEsc(mjTituloCelda(c))}">${mjTextoCelda(c)}</td>`).join("")}
                <td class="mjUnidadesTotal" title="${mjEsc(mjTituloCelda(total))}">${mjTextoCelda(total)}</td>
                ${semanas > 1 ? `<td class="mjUnidadesProm">${promedio}</td>` : ""}
            </tr>
        `;

    };

    let filas = "";

    datos.forEach((g, grupo) =>{

        filas += fila(grupo.replace(/Separar\s+/i, "").trim() || grupo, g.total, "mjUnidadesGrupo");

        // Si el grupo tiene varios productos, se ve cada uno debajo.
        if(g.productos.size > 1){

            [...g.productos.entries()]
                .sort((a, b) => mjSumarCeldas(b[1]).equivalente - mjSumarCeldas(a[1]).equivalente)
                .forEach(([nombre, celdas]) =>{ filas += fila("   " + nombre, celdas, "mjUnidadesProducto"); });

        }

    });

    const empleado = mjEmpleadoCaja();

    return `
        <div class="mjBarra mjUnidades" id="mjUnidades">
            <div class="mjUnidadesCabecera">
                <strong>📦 Unidades vendidas de los productos para separar</strong>
                <span class="mjNota">
                    por fecha de venta (incluye fiados) · bolsas${empleado ? " · solo " + mjEsc(empleado) : ""}
                </span>
                <div class="mjUnidadesControles">
                    <select id="mjVistaUnidades" onchange="mjCambiarVistaUnidades(this.value)">
                        ${Object.entries(MJ_VISTAS_UNIDADES).map(([v, t]) => `<option value="${v}" ${v === vista ? "selected" : ""}>${t}</option>`).join("")}
                    </select>
                    <button type="button" class="btnCancelar" onclick="mjAlternarUnidades()">${oculto ? "Ver" : "Ocultar"}</button>
                </div>
            </div>
            ${oculto ? "" : `
                <div class="mjUnidadesTabla">
                    <table>
                        <thead>
                            <tr>
                                <th>Producto</th>
                                ${columnasHTML}
                                <th>Total</th>
                                ${semanas > 1 ? `<th title="Promedio de las semanas completas (lunes a domingo)">Promedio<br><small>por semana</small></th>` : ""}
                            </tr>
                        </thead>
                        <tbody>${filas}</tbody>
                    </table>
                </div>
            `}
        </div>
    `;

}

function mjRefrescarUnidades(){

    const actual = document.getElementById("mjUnidades");

    if(!actual) return;

    const nuevo = document.createElement("div");

    nuevo.innerHTML = mjUnidadesSepararHTML();

    if(nuevo.firstElementChild) actual.replaceWith(nuevo.firstElementChild);

}

function mjCambiarVistaUnidades(valor){

    mjGuardarPreferencia("mjVistaUnidades", valor);

    mjRefrescarUnidades();

}

function mjAlternarUnidades(){

    const oculto = mjLeerPreferencia("mjUnidadesOculto", "0") === "1";

    mjGuardarPreferencia("mjUnidadesOculto", oculto ? "0" : "1");

    mjRefrescarUnidades();

}

/* Filas para exportar/imprimir la caja. */
function mjFilasUnidades(){

    const tabla = document.querySelector("#mjUnidades table");

    if(!tabla) return [];

    const encabezados = [...tabla.querySelectorAll("thead th")].map(th => th.textContent.trim());

    const filas = [["Unidades vendidas (productos para separar)", "", ""], encabezados];

    tabla.querySelectorAll("tbody tr").forEach(tr =>{

        filas.push([...tr.querySelectorAll("td")].map(td => td.textContent.trim()));

    });

    return filas;

}
