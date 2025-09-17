const ExcelJS = require("exceljs");
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { MessageMedia } = require("whatsapp-web.js");
const { query } = require("./db");

const handleOrder = async (message, sesion, sesiones) => {
    const chatId = message.from;
    const texto = message.body.trim();

    // ❌ Verificación en cada estado para volver al menú principal si se envía '0'
    if (sesion.estado !== "inicio" && texto === '0') {
        sesion.estado = "menu_principal";
        await message.reply("🔄 Has vuelto al menú principal.\n\n¿Qué deseas hacer hoy?\n\n*1.* Realizar un pedido\n*2.* Realizar un reclamo");
        return;
    }

    // NUEVO - Menú principal para elegir entre pedido o reclamo
    if (sesion.estado === "menu_principal") {
        const opcion = parseInt(texto);
        if (opcion === 1) {
            sesion.estado = "menu";
            await message.reply("Ok, empecemos tu pedido. Elige un producto de la lista o escribe su nombre para buscarlo.");
            await mostrarRecomendaciones(message, sesion, sesiones);
        } else if (opcion === 2) {
            sesion.estado = "reclamo_menu";
            await message.reply(
                "📝 Por favor, elige el tipo de reclamo que deseas realizar:\n\n" +
                "*1.* Pedido incorrecto\n" +
                "*2.* Pedido incompleto\n" +
                "*3.* No realicé el pedido\n" +
                "*4.* No llegó mi pedido\n" +
                "*5.* Pedido en mal estado (golpeado)\n" +
                "*6.* Pedido vencido\n\n" +
                "Escribe *'0'* para volver al menú principal."
            );
        } else {
            await message.reply("❌ Opción inválida. Por favor, elige *1* para hacer un pedido o *2* para hacer un reclamo.");
        }
        return;
    }

    // FLUJO DE PEDIDOS
    if (sesion.estado === "esperando_id") {
        const clienteTaxid = texto;
        if (!clienteTaxid) {
            await message.reply("❌ Por favor, ingresa tu número de documento. El valor no puede estar vacío.");
            return;
        }
        try {
            const { rows } = await query(
                `SELECT taxid, name, isactive, distribuidor_id, id
                 FROM tp_cliente
                 WHERE taxid = $1 AND isactive = 'Y' AND distribuidor_id = '01'`,
                [clienteTaxid]
            );
            if (rows.length > 0) {
                const cliente = rows[0];
                sesion.cliente = cliente;
                sesion.estado = "menu_principal";
                await message.reply(`✅ ¡Bienvenido, *${cliente.name}*! Qué gusto verte por aquí. 🎉\n\n¿Qué deseas hacer hoy?\n\n*1.* Realizar un pedido\n*2.* Realizar un reclamo`);
            } else {
                await message.reply("❌ ¡Ups! No puedo encontrarte con ese número. 😔 Verifícalo o asegúrate de que tu cuenta esté activa para este distribuidor.");
            }
        } catch (error) {
            console.error("Error al buscar cliente o recomendaciones:", error);
            await message.reply("⚠️ Hubo un error al buscar tu información. Por favor, intenta de nuevo más tarde.");
        }
        return;
    }

    if (sesion.estado === "menu") {
        const num = parseInt(texto);
        if (!isNaN(num) && num > 0) {
            const elegido = sesion.ultimoResultado[num - 1];
            if (elegido) {
                sesion.productoSeleccionado = elegido;
                sesion.estado = "esperando_cantidad";
                await message.reply(`✅ ¡Excelente elección! Seleccionaste *${elegido.name}*. Ahora, ¿cuántos quieres? Ingresa la cantidad:\n(O responde *0* para cancelar)`);
            } else {
                await message.reply("❌ Número inválido. Por favor, elige uno de la lista o escribe un producto para buscar.");
            }
            return;
        }
        if (texto === '0') {
            sesion.estado = "buscando_producto";
            await message.reply("🔎 ¡Claro! Escribe el nombre del producto que buscas.");
            return;
        }
        try {
            const { rows: rowsSimilares } = await query(
                `SELECT p.name, p.preciolista, p.value
                 FROM tp_producto p
                 WHERE p.isactive = 'Y' AND p.distribuidor_id = '01' AND SIMILARITY(p.name, $1) > 0.1
                 ORDER BY SIMILARITY(p.name, $1) DESC
                 LIMIT 5`,
                [texto]
            );
            if (rowsSimilares.length > 0) {
                sesion.ultimoResultado = rowsSimilares;
                sesion.estado = "menu";
                let lista = "📋 ¡Mira lo que encontré! Aquí están los productos que coinciden:\n\n";
                rowsSimilares.forEach((p, i) => {
                    const precioRedondeado = parseFloat(p.preciolista).toFixed(2);
                    lista += `${i + 1}. ${p.name} → *S/ ${precioRedondeado}*\n`;
                });
                lista += "\n\n*0.* Ingresar otro nombre 🔄\n\n👉 Responde con el número del producto que quieres o *0* para una nueva búsqueda.";
                await message.reply(lista);
            } else {
                await message.reply("😕 ¡Vaya! No encontré nada con ese nombre. ¿Podrías intentar con algo más específico?");
                sesion.estado = "menu";
            }
        } catch (error) {
            console.error("Error en la búsqueda de productos:", error);
            await message.reply("⚠️ Hubo un error al buscar productos. Por favor, intenta de nuevo más tarde.");
            sesion.estado = "menu";
        }
        return;
    }

    if (sesion.estado === "buscando_producto") {
        const textoBusqueda = texto;
        try {
            const { rows: rowsSimilares } = await query(
                `SELECT p.name, p.preciolista, p.value
                 FROM tp_producto p
                 WHERE p.isactive = 'Y' AND p.distribuidor_id = '01' AND SIMILARITY(p.name, $1) > 0.1
                 ORDER BY SIMILARITY(p.name, $1) DESC
                 LIMIT 5`,
                [textoBusqueda]
            );
            if (rowsSimilares.length > 0) {
                sesion.ultimoResultado = rowsSimilares;
                sesion.estado = "menu";
                let lista = "📋 ¡Mira lo que encontré! Aquí están los productos que coinciden:\n\n";
                rowsSimilares.forEach((p, i) => {
                    const precioRedondeado = parseFloat(p.preciolista).toFixed(2);
                    lista += `${i + 1}. ${p.name} → *S/ ${precioRedondeado}*\n`;
                });
                lista += "\n\n*0.* Ingresar otro nombre 🔄\n\n👉 Responde con el número del producto que quieres o *0* para una nueva búsqueda.";
                await message.reply(lista);
            } else {
                await message.reply("😕 ¡Vaya! No encontré nada con ese nombre. ¿Podrías intentar con algo más específico?");
                sesion.estado = "menu";
            }
        } catch (error) {
            console.error("Error en la búsqueda de productos:", error);
            await message.reply("⚠️ Hubo un error al buscar productos. Por favor, intenta de nuevo más tarde.");
            sesion.estado = "menu";
        }
        return;
    }

    if (sesion.estado === "esperando_cantidad") {
        if (texto === '0') {
            sesion.estado = "menu";
            await message.reply("✅ Acción cancelada. ¿Qué te gustaría hacer ahora? Puedes elegir un producto de la lista o buscar uno nuevo.");
            return;
        }
        const cant = parseInt(texto);
        if (!isNaN(cant) && cant > 0) {
            sesion.carrito.push({
                producto: sesion.productoSeleccionado.name,
                precio: sesion.productoSeleccionado.preciolista,
                cantidad: cant,
                value: sesion.productoSeleccionado.value
            });
            sesion.productoSeleccionado = null;
            sesion.estado = "agregar_otro";
            await message.reply(
                "📦 ¡Listo! Producto agregado a tu carrito. ¿Quieres agregar algo más a tu pedido? (responde con *1* o *2*)\n" +
                "*1.* Sí\n" +
                "*2.* No"
            );
        } else {
            await message.reply("❌ Por favor, ingresa un número válido para la cantidad.\n(O responde *0* para cancelar)");
        }
        return;
    }

    if (sesion.estado === "agregar_otro") {
        const num = parseInt(texto);
        if (num === 1) {
            sesion.estado = "menu";
            await message.reply("🔎 ¡Perfecto! Escribe el nombre del siguiente producto que buscas:");
        } else if (num === 2) {
            sesion.estado = "resumen";
            let resumen = `📝 ¡Aquí está el resumen de tu pedido, *${sesion.cliente.name}*!\nCódigo de cliente: ${sesion.cliente.id}\n\n`;
            let total = 0;
            sesion.carrito.forEach((item, i) => {
                const sub = (parseFloat(item.cantidad) * parseFloat(item.precio)).toFixed(2);
                total += parseFloat(sub);
                resumen += `*${i + 1}.* ${item.producto} x${item.cantidad} → *S/ ${sub}*\n`;
            });
            resumen += `\n💰 *Total de tu pedido: S/ ${total.toFixed(2)}*\n\n👉 ¿Todo se ve bien? Responde con el número de la opción:\n` +
                "*1.* Confirmar\n" +
                "*2.* Eliminar\n" +
                "*3.* Agregar\n\n" +
                "Escribe *'0'* para volver al menú principal."
            await message.reply(resumen);
        } else {
            await message.reply("🤔 No te entendí. Por favor, responde con *1* o *2*.");
        }
        return;
    }

    if (sesion.estado === "resumen") {
        const num = parseInt(texto);
        if (num === 1) {
            sesion.estado = "finalizado";
            let vendedorId = "N/A", fuerzaVentas = "N/A", vendedorValue = "N/A", vendedorName = "N/A";
            try {
                const { rows: rowsRuta } = await query(`SELECT vendedor_id FROM tp_rutacliente WHERE cliente_id = $1::bigint LIMIT 1`, [sesion.cliente.id]);
                if (rowsRuta.length > 0) {
                    vendedorId = rowsRuta[0].vendedor_id;
                    const { rows: rowsVendedor } = await query(`SELECT name, fuerzaventas_id, value FROM tp_vendedor WHERE id = $1 LIMIT 1`, [vendedorId]);
                    if (rowsVendedor.length > 0) {
                        vendedorName = rowsVendedor[0].name;
                        const fuerzaId = rowsVendedor[0].fuerzaventas_id;
                        fuerzaVentas = fuerzaId == 1 ? "FUERZA NESTLE A" : fuerzaId == 2 ? "FUERZA NESTLE B" : "N/A";
                        vendedorValue = rowsVendedor[0].value;
                    }
                }
            } catch (error) {
                console.error("Error al obtener datos de vendedor:", error);
            }
            if (!fs.existsSync("./pedidos")) fs.mkdirSync("./pedidos");
            const pdfPath = `./pedidos/pedido_${sesion.cliente.id}_${Date.now()}.pdf`;
            const createPdf = () => {
                return new Promise((resolve, reject) => {
                    const doc = new PDFDocument({ margin: 50 });
                    const stream = fs.createWriteStream(pdfPath);
                    doc.pipe(stream);
                    doc.image("./logo.png", { width: 80, align: 'right' }).fontSize(16).text("Detalle de Pedido", { align: "center" }).moveDown();
                    const today = new Date();
                    const tomorrow = new Date(today);
                    tomorrow.setDate(today.getDate() + 1);
                    doc.fontSize(10).font('Helvetica-Bold').text(`Fecha de Pedido: ${today.toLocaleDateString('es-PE')}`, { align: 'right' }).text(`Fecha de Entrega: ${tomorrow.toLocaleDateString('es-PE')}`, { align: 'right' }).moveDown(0.5).text(`Cliente: ${sesion.cliente.name}`).text(`Nro. Documento: ${sesion.cliente.taxid}`).text(`Código de Cliente: ${sesion.cliente.id}`);
                    if (vendedorValue !== "N/A") {
                        doc.text(`Vendedor: ${vendedorName} (${vendedorValue})`);
                        doc.text(`Fuerza de Ventas: ${fuerzaVentas}`);
                    }
                    doc.moveDown();
                    const tableTop = doc.y;
                    doc.font('Helvetica-Bold').text('Producto (Código)', 50, tableTop, { width: 240 }).text('Cantidad', 300, tableTop, { width: 50, align: 'center' }).text('Precio Unit.', 380, tableTop, { width: 70, align: 'right' }).text('Subtotal', 480, tableTop, { width: 70, align: 'right' });
                    doc.moveTo(50, tableTop + 15).lineTo(550, tableTop + 15).stroke();
                    doc.moveDown(0.5);
                    let currentY = doc.y;
                    let total = 0;
                    sesion.carrito.forEach((item) => {
                        const sub = (parseFloat(item.cantidad) * parseFloat(item.precio)).toFixed(2);
                        total += parseFloat(sub);
                        doc.font('Helvetica').text(`${item.producto} (${item.value})`, 50, currentY, { width: 240 });
                        const textY = doc.y;
                        doc.text(item.cantidad.toString(), 300, currentY, { width: 50, align: 'center' }).text(`S/ ${parseFloat(item.precio).toFixed(2)}`, 380, currentY, { width: 70, align: 'right' }).text(`S/ ${sub}`, 480, currentY, { width: 70, align: 'right' });
                        currentY = textY + 5;
                        doc.y = currentY;
                    });
                    doc.moveDown();
                    doc.moveTo(450, doc.y).lineTo(550, doc.y).stroke();
                    doc.font('Helvetica-Bold').fontSize(12).text('Total del Pedido:', 300, doc.y, { width: 150, align: 'right' }).text(`S/ ${total.toFixed(2)}`, 480, doc.y, { width: 70, align: 'right' });
                    doc.moveDown(5);
                    doc.font('Helvetica-Oblique').fontSize(9).text("Gracias por su compra. Un asesor se comunicará para confirmar su pedido. ¡Que tenga un excelente día!", 50, doc.y, { width: doc.page.width - 100, align: 'left', continued: false });
                    doc.end();
                    stream.on('finish', resolve);
                    stream.on('error', reject);
                });
            };
            try {
                await createPdf();
                const media = MessageMedia.fromFilePath(pdfPath);

                await message.reply(media, undefined, {
                    caption: "📄 ¡Tu pedido ha sido confirmado! Aquí está el PDF de tu orden. ¡Muchas gracias por tu compra! 😊"
                });

            } catch (error) {
                console.error("Error al generar o enviar el PDF:", error);
                await message.reply("⚠️ Hubo un problema al generar el PDF del pedido.");
            }
            try {
                const productosString = sesion.carrito.map(item => `${item.value};${item.cantidad}`).join(':');
                const workbook = new ExcelJS.Workbook();
                const today = new Date();
                const tomorrow = new Date(today);
                tomorrow.setDate(today.getDate() + 1);
                const dateString = today.toISOString().slice(0, 10);
                const excelPath = `./pedidos/pedidos_${dateString}.xlsx`;
                if (fs.existsSync(excelPath)) {
                    await workbook.xlsx.readFile(excelPath);
                } else {
                    workbook.addWorksheet("Pedidos");
                }
                const worksheet = workbook.getWorksheet("Pedidos");
                let pedidoNumber;
                if (worksheet.rowCount === 0) {
                    worksheet.addRow(["Nro. Pedido", "Fuerza de Ventas", "Dia Pedido", "Mes Pedido", "Anio Pedido", "Dia Entrega", "Mes Entrega", "Anio Entrega", "Codigo Cliente", "Productos", "Estado", "Observacion", "Vendedor"]);
                    pedidoNumber = 1;
                } else {
                    const lastRow = worksheet.lastRow;
                    const lastPedidoNumber = parseInt(lastRow.getCell(1).value);
                    pedidoNumber = lastPedidoNumber + 1;
                }
                const formattedPedidoNumber = String(pedidoNumber).padStart(4, '0');
                worksheet.addRow([formattedPedidoNumber, fuerzaVentas, today.getDate().toString().padStart(2, '0'), (today.getMonth() + 1).toString().padStart(2, '0'), today.getFullYear(), tomorrow.getDate().toString().padStart(2, '0'), (tomorrow.getMonth() + 1).toString().padStart(2, '0'), tomorrow.getFullYear(), sesion.cliente.id, productosString, "0", "", vendedorValue]);
                await workbook.xlsx.writeFile(excelPath);
            } catch (error) {
                console.error("Error al generar el archivo Excel:", error);
                await message.reply("⚠️ Hubo un problema al generar el reporte en Excel.");
            }
            
            await message.reply("¡Gracias por tu compra! Ha sido un placer atenderte. ¡Hasta la próxima! 😊");
            delete sesiones[chatId]; // Aquí se elimina la sesión
            return;
        } else if (num === 2) {
            sesion.estado = "esperando_accion_eliminar";
            let lista = "🗑️ ¿Qué producto deseas modificar o eliminar?\nResponde con el número del artículo que quieres cambiar:\n\n";
            sesion.carrito.forEach((item, i) => {
                lista += `*${i + 1}.* ${item.producto} x${item.cantidad}\n`;
            });
            lista += "\n\n*0.* Cancelar y volver.";
            await message.reply(lista);
        } else if (num === 3) {
            sesion.estado = "menu";
            await message.reply("🔄 ¡Claro! Escribe el nombre de otro producto para agregarlo al carrito.");
        } else {
            await message.reply("🤔 No te entendí. Por favor, responde con *1*, *2* o *3*.");
        }
        return;
    }
    if (sesion.estado === "finalizado") {
        const num = parseInt(texto);
        if (num === 1) {
            sesiones[chatId] = { estado: "menu", carrito: [], ultimoResultado: [], cliente: sesion.cliente };
            await message.reply("¡Perfecto! Vamos a empezar un nuevo pedido. Escribe el nombre del producto que buscas.");
        } else if (num === 2) {
            delete sesiones[chatId];
            await message.reply("¡Gracias por tu compra! Ha sido un placer atenderte. ¡Hasta la próxima! 😊");
        } else {
            await message.reply("🤔 Por favor, responde con *1* (Realizar otro pedido) o *2* (Finalizar).");
        }
        return;
    }
    if (sesion.estado === "esperando_accion_eliminar") {
        const num = parseInt(texto);
        if (!isNaN(num) && num > 0 && num <= sesion.carrito.length) {
            sesion.productoParaModificar = num - 1;
            sesion.estado = "esperando_opcion_reducir";
            await message.reply(`El producto seleccionado es *${sesion.carrito[sesion.productoParaModificar].producto}*. ¿Qué deseas hacer?\n\n👉 Responde con el número de la opción:\n` + "*1.* Eliminar por completo\n" + "*2.* Cambiar la cantidad\n\n" + "Escribe *'0'* para volver al menú principal.");
        } else if (num === 0) {
            sesion.estado = "resumen";
            await message.reply("🚫 Operación cancelada. Vuelve al resumen del pedido.");
        } else {
            await message.reply("❌ Número inválido. Por favor, elige un número de la lista o *0* para cancelar.");
        }
        return;
    }
    if (sesion.estado === "esperando_opcion_reducir") {
        const num = parseInt(texto);
        if (num === 1) {
            const productoEliminado = sesion.carrito.splice(sesion.productoParaModificar, 1);
            sesion.estado = "resumen";
            sesion.productoParaModificar = null;
            await message.reply(`✅ Producto *${productoEliminado[0].producto}* eliminado por completo. Aquí está el nuevo resumen.`);
            let resumen = `📝 Tu pedido actualizado, *${sesion.cliente.name}*!\nCódigo de cliente: ${sesion.cliente.id}\n\n`;
            let total = 0;
            sesion.carrito.forEach((item, i) => {
                const sub = (parseFloat(item.cantidad) * parseFloat(item.precio)).toFixed(2);
                total += parseFloat(sub);
                resumen += `*${i + 1}.* ${item.producto} x${item.cantidad} → *S/ ${sub}*\n`;
            });
            resumen += `\n💰 *Total: S/ ${total.toFixed(2)}*\n\n👉 ¿Todo se ve bien? Responde con el número de la opción:\n` + "*1.* Confirmar\n" + "*2.* Eliminar\n" + "*3.* Agregar";
            await message.reply(resumen);
        } else if (num === 2) {
            sesion.estado = "esperando_nueva_cantidad";
            const producto = sesion.carrito[sesion.productoParaModificar];
            await message.reply(`Actualmente tienes *${producto.cantidad}* unidades de *${producto.producto}*. Ingresa la nueva cantidad que deseas:`);
        } else {
            await message.reply("❌ Opción inválida. Por favor, responde con *1* o *2*.");
        }
        return;
    }
    if (sesion.estado === "esperando_nueva_cantidad") {
        const nuevaCantidad = parseInt(texto);
        if (!isNaN(nuevaCantidad) && nuevaCantidad > 0) {
            sesion.carrito[sesion.productoParaModificar].cantidad = nuevaCantidad;
            sesion.estado = "resumen";
            sesion.productoParaModificar = null;
            await message.reply(`✅ Cantidad actualizada. Aquí está el nuevo resumen.`);
            let resumen = `📝 Tu pedido actualizado, *${sesion.cliente.name}*!\nCódigo de cliente: ${sesion.cliente.id}\n\n`;
            let total = 0;
            sesion.carrito.forEach((item, i) => {
                const sub = (parseFloat(item.cantidad) * parseFloat(item.precio)).toFixed(2);
                total += parseFloat(sub);
                resumen += `*${i + 1}.* ${item.producto} x${item.cantidad} → *S/ ${sub}*\n`;
            });
            resumen += `\n💰 *Total: S/ ${total.toFixed(2)}*\n\n👉 ¿Todo se ve bien? Responde con el número de la opción:\n` + "*1.* Confirmar\n" + "*2.* Eliminar\n" + "*3.* Agregar";
            await message.reply(resumen);
        } else {
            await message.reply("❌ Ingresa una cantidad válida. Por favor, escribe un número mayor a 0.");
        }
        return;
    }
    // LÓGICA DE RECLAMOS
    if (sesion.estado === "reclamo_menu") {
        const opcion = parseInt(texto);
        if (opcion >= 1 && opcion <= 6) {
            switch (opcion) {
                case 1:
                    sesion.tipoReclamo = "Pedido incorrecto";
                    break;
                case 2:
                    sesion.tipoReclamo = "Pedido incompleto";
                    break;
                case 3:
                    sesion.tipoReclamo = "No realicé el pedido";
                    break;
                case 4:
                    sesion.tipoReclamo = "No llegó mi pedido";
                    break;
                case 5:
                    sesion.tipoReclamo = "Pedido en mal estado (golpeado)";
                    break;
                case 6:
                    sesion.tipoReclamo = "Pedido vencido";
                    break;
            }
            sesion.estado = "esperando_detalle_reclamo";
            sesion.datosReclamo = {};
            await message.reply(`✅ Reclamo seleccionado: *${sesion.tipoReclamo}*.\n\nPor favor, cuéntame en detalle lo que sucedió.\n\nEscribe *'0'* para volver al menú principal.`);
        } else {
            await message.reply(
                "❌ Opción inválida. Por favor, elige el tipo de reclamo que deseas realizar:\n\n" +
                "*1.* Pedido incorrecto\n" +
                "*2.* Pedido incompleto\n" +
                "*3.* No realicé el pedido\n" +
                "*4.* No llegó mi pedido\n" +
                "*5.* Pedido en mal estado (golpeado)\n" +
                "*6.* Pedido vencido\n\n" +
                "Escribe *'0'* para volver al menú principal."
            );
        }
        return;
    }

    if (sesion.estado === "esperando_detalle_reclamo") {
        sesion.datosReclamo.detalle = texto;
        sesion.estado = "esperando_fotos_reclamo";
        await message.reply("✅ ¡Detalle recibido!\n\nAhora, por favor, envía una o varias fotos que sirvan de evidencia (por ejemplo, del producto o de la boleta). Cuando termines, escribe la palabra *'listo'*.\n\nEscribe *'0'* para volver al menú principal.");
        sesion.datosReclamo.fotos = [];
        return;
    }

    if (sesion.estado === "esperando_fotos_reclamo") {
        if (texto.toLowerCase() === 'listo') {
            sesion.estado = "esperando_fecha_comprobante";
            await message.reply("✅ ¡Recibí todas tus fotos!\nAhora, por favor, ingresa la *fecha del comprobante* (Ej: 10/11/2023).\n\nEscribe *'0'* para volver al menú principal.");
            return;
        } else if (message.hasMedia) {
            const media = await message.downloadMedia();
            if (!sesion.datosReclamo.fotos) {
                sesion.datosReclamo.fotos = [];
            }
            sesion.datosReclamo.fotos.push(media);
            await message.reply("✅ ¡Foto recibida! Puedes enviar otra o escribe *'listo'* para continuar.");
            return;
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto o escribe *'listo'* para terminar.");
            return;
        }
    }

    if (sesion.estado === "esperando_fecha_comprobante") {
        sesion.datosReclamo.fechaComprobante = texto;
        sesion.estado = "esperando_codigo_lote";
        await message.reply("✅ Fecha recibida.\nAhora, ingresa el *código de lote* del producto.\n\nEscribe *'0'* para volver al menú principal.");
        return;
    }

    if (sesion.estado === "esperando_codigo_lote") {
        sesion.datosReclamo.codigoLote = texto;
        sesion.estado = "esperando_fecha_vencimiento";
        await message.reply("✅ Código de lote recibido.\nAhora, ingresa la *fecha de vencimiento* del producto (Ej: 15/12/2024).\n\nEscribe *'0'* para volver al menú principal.");
        return;
    }

    if (sesion.estado === "esperando_fecha_vencimiento") {
        sesion.datosReclamo.fechaVencimiento = texto;
        
        let vendedorId = "N/A", fuerzaVentas = "N/A", vendedorValue = "N/A", vendedorName = "N/A";
        try {
            const { rows: rowsRuta } = await query(`SELECT vendedor_id FROM tp_rutacliente WHERE cliente_id = $1::bigint LIMIT 1`, [sesion.cliente.id]);
            if (rowsRuta.length > 0) {
                vendedorId = rowsRuta[0].vendedor_id;
                const { rows: rowsVendedor } = await query(`SELECT name, fuerzaventas_id, value FROM tp_vendedor WHERE id = $1 LIMIT 1`, [vendedorId]);
                if (rowsVendedor.length > 0) {
                    vendedorName = rowsVendedor[0].name;
                    const fuerzaId = rowsVendedor[0].fuerzaventas_id;
                    fuerzaVentas = fuerzaId == 1 ? "FUERZA NESTLE A" : fuerzaId == 2 ? "FUERZA NESTLE B" : "N/A";
                    vendedorValue = rowsVendedor[0].value;
                }
            }
        } catch (error) {
            console.error("Error al obtener datos de vendedor para reclamo:", error);
        }

        const claimId = Date.now();
        const folderPath = `./reclamos/${sesion.cliente.id}_${claimId}`;
        
        if (!fs.existsSync(folderPath)) {
            fs.mkdirSync(folderPath, { recursive: true });
        }
        
        const pdfPath = path.join(folderPath, `reclamo_${sesion.cliente.id}_${claimId}.pdf`);
        const createPdf = () => {
            return new Promise((resolve, reject) => {
                const doc = new PDFDocument({ margin: 50 });
                const stream = fs.createWriteStream(pdfPath);
                doc.pipe(stream);

                doc.image("./logo.png", { width: 80, align: 'right' })
                   .fontSize(16).text("Detalle de Reclamo", { align: "center" }).moveDown();

                doc.fontSize(12)
                   .text(`Cliente: ${sesion.cliente.name}`)
                   .text(`Nro. Documento: ${sesion.cliente.taxid}`)
                   .text(`Código de Cliente: ${sesion.cliente.id}`).moveDown(0.5);

                if (vendedorValue !== "N/A") {
                    doc.text(`Vendedor: ${vendedorName} (${vendedorValue})`);
                    doc.text(`Fuerza de Ventas: ${fuerzaVentas}`);
                }
                
                doc.font('Helvetica-Bold').text(`Tipo de Reclamo: ${sesion.tipoReclamo}`).moveDown();
                
                doc.font('Helvetica-Bold').text("Detalle del Reclamo:");
                doc.font('Helvetica').text(sesion.datosReclamo.detalle).moveDown();

                doc.font('Helvetica-Bold').text("Información del Producto:");
                doc.font('Helvetica').fontSize(10)
                   .text(`- Fecha del Comprobante: ${sesion.datosReclamo.fechaComprobante}`)
                   .text(`- Código de Lote: ${sesion.datosReclamo.codigoLote}`)
                   .text(`- Fecha de Vencimiento: ${sesion.datosReclamo.fechaVencimiento}`).moveDown();

                doc.font('Helvetica-Bold').text("Evidencia (Fotos):");
                if (sesion.datosReclamo.fotos && sesion.datosReclamo.fotos.length > 0) {
                    sesion.datosReclamo.fotos.forEach(foto => {
                        const img = Buffer.from(foto.data, 'base64');
                        doc.image(img, { fit: [doc.page.width - 100, 300], align: 'center' }).moveDown();
                    });
                } else {
                    doc.font('Helvetica-Oblique').text("No se adjuntaron fotos.");
                }

                doc.end();
                stream.on('finish', resolve);
                stream.on('error', reject);
            });
        };
        
        try {
            await createPdf();
            const workbook = new ExcelJS.Workbook();
            const today = new Date();
            const dateString = today.toISOString().slice(0, 10);
            const excelPath = `./reclamos/reclamos_${dateString}.xlsx`;
            
            if (fs.existsSync(excelPath)) {
                await workbook.xlsx.readFile(excelPath);
            } else {
                workbook.addWorksheet("Reclamos");
            }
            const worksheet = workbook.getWorksheet("Reclamos");
            if (worksheet.rowCount === 0) {
                worksheet.addRow(["Fecha Reclamo", "Cliente ID", "Tipo de Reclamo", "Detalle", "Fecha Comprobante", "Código de Lote", "Fecha de Vencimiento"]);
            }

            worksheet.addRow([
                today.toLocaleDateString('es-PE'),
                sesion.cliente.id,
                sesion.tipoReclamo,
                sesion.datosReclamo.detalle,
                sesion.datosReclamo.fechaComprobante,
                sesion.datosReclamo.codigoLote,
                sesion.datosReclamo.fechaVencimiento
            ]);
            
            await workbook.xlsx.writeFile(excelPath);

            await message.reply(
                `✅ ¡Reclamo registrado!\n\nTu reclamo ha sido enviado al área correspondiente. Un asesor se comunicará contigo en el transcurso de las próximas 24 horas para dar seguimiento. ¡Gracias por tu paciencia!`
            );
            
            delete sesiones[chatId];
            
        } catch (error) {
            console.error("Error al procesar el reclamo:", error);
            await message.reply("⚠️ Hubo un error al procesar tu reclamo. Por favor, intenta de nuevo más tarde.");
        }
        return;
    }
};

const mostrarRecomendaciones = async (message, sesion, sesiones) => {
    let mensajeInicial = "";
    let lista = "";
    try {
        const { rows: rowsRecomendaciones } = await query(
            `SELECT DISTINCT ON (p.id) p.name, p.preciolista, p.value
             FROM tp_producto p
             JOIN tp_pedidodetalle pd ON p.id = pd.producto_id
             JOIN tp_pedido tp ON pd.pedido_id = tp.id
             WHERE tp.cliente_id = $1::bigint
             ORDER BY p.id, tp.id DESC
             LIMIT 5`,
            [sesion.cliente.id]
        );
        if (rowsRecomendaciones.length > 0) {
            sesion.ultimoResultado = rowsRecomendaciones;
            lista += "⭐ *Recomendaciones para ti:*\n";
            rowsRecomendaciones.forEach((p, i) => {
                const precioRedondeado = parseFloat(p.preciolista).toFixed(2);
                lista += `${i + 1}. ${p.name} → *S/ ${precioRedondeado}*\n`;
            });
            lista += "\n\n*0.* Buscar un producto nuevo 🔄";
        }
        lista += "\n\n👉 Responde con el número del producto que quieres o escribe el nombre del producto que buscas.";
        await message.reply(mensajeInicial + lista);
    } catch (error) {
        console.error("Error al buscar recomendaciones:", error);
        await message.reply("⚠️ Hubo un error al buscar recomendaciones. Por favor, intenta de nuevo más tarde.");
    }
}

module.exports = {
    handleOrder,
};