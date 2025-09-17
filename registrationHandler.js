const fs = require("fs");
const PDFDocument = require("pdfkit");
const { MessageMedia } = require("whatsapp-web.js");
const { query } = require("./db"); // Importación de la función 'query'

const handleRegistration = async (message, sesion, sesiones) => {
    const chatId = message.from;
    const texto = message.body.trim();

    // ❌ Lógica para cancelar el registro en cualquier momento
    if (texto === '0' && sesion.estado !== "inicio" && sesion.estado !== "esperando_tipo_cliente") {
        sesion.estado = "esperando_tipo_cliente";
        sesion.datosNuevoCliente = {}; // Limpia los datos del registro
        await message.reply("🔄 Proceso cancelado. Has vuelto al inicio.");
        return true;
    }

    if (sesion.estado === "inicio") {
        sesion.estado = "esperando_tipo_cliente";
        await message.reply(
            "👋 ¡Hola, bienvenido a *Distribuidora S&C Soluciones Integrales*!\n" +
            "Soy tu Vendedor virtual 🤖✨.\n" +
            "Estoy aquí para ayudarte a realizar tus pedidos de manera rápida, sencilla y segura 🛒🚚.\n\n" +
            "Antes de continuar, por favor, elige una opción:\n" +
            "*1.* Soy un cliente registrado\n" +
            "*2.* Soy un cliente nuevo"
        );
        return true;
    }

    if (sesion.estado === "esperando_tipo_cliente") {
        if (texto === '1') {
            sesion.estado = "esperando_id";
            await message.reply("¡Perfecto! Por favor, ingresa tu *número de documento* para que pueda identificarte.\n\nEscribe *'0'* para volver al menú principal.");
            return true;
        } else if (texto === '2') {
            sesion.estado = "esperando_razon_social";
            sesion.datosNuevoCliente = {};
            await message.reply("¡Bienvenido! Empecemos con tu registro. Por favor, ingresa tu *razón social* o nombre completo.\n\nEscribe *'0'* para volver al menú principal.");
            return true;
        } else {
            await message.reply("❌ Opción inválida. Por favor, responde con *1* (Cliente registrado) o *2* (Cliente nuevo).");
            return true;
        }
    }

    if (sesion.estado === "esperando_razon_social") {
        sesion.datosNuevoCliente.razonSocial = texto;
        sesion.estado = "esperando_dni_nuevo";
        await message.reply("Gracias. Ahora, por favor, ingresa tu *número de DNI*:\n\nEscribe *'0'* para volver al menú principal.");
        return true;
    }

    if (sesion.estado === "esperando_dni_nuevo") {
        const dni = texto;
        if (/^\d{8}$/.test(dni)) {
            sesion.datosNuevoCliente.dni = dni;
            sesion.datosNuevoCliente.rutaArchivos = `./registros/${dni}`;
            if (!fs.existsSync(sesion.datosNuevoCliente.rutaArchivos)) {
                fs.mkdirSync(sesion.datosNuevoCliente.rutaArchivos, { recursive: true });
            }
            sesion.estado = "esperando_direccion";
            await message.reply("Por favor, ingresa la *dirección* de tu establecimiento:\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Por favor, ingresa un número de DNI válido de 8 dígitos.");
        }
        return true;
    }

    if (sesion.estado === "esperando_direccion") {
        sesion.datosNuevoCliente.direccion = texto;
        sesion.estado = "esperando_distrito";
        await message.reply("Ahora, ingresa el *distrito* de tu establecimiento:\n\nEscribe *'0'* para volver al menú principal.");
        return true;
    }

    if (sesion.estado === "esperando_distrito") {
        sesion.datosNuevoCliente.distrito = texto;
        sesion.estado = "esperando_celular";
        await message.reply("Para finalizar los datos, ingresa tu *número de celular*:\n\nEscribe *'0'* para volver al menú principal.");
        return true;
    }

    if (sesion.estado === "esperando_celular") {
        const celular = texto;
        if (/^9\d{8}$/.test(celular)) {
            sesion.datosNuevoCliente.celular = celular;
            sesion.estado = "esperando_giro";
            await message.reply("Gracias. Ahora, por favor, ingresa el *giro de tu negocio* (Ejemplo: bodega, mayorista):\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Por favor, ingresa un número de celular válido de 9 dígitos que comience con 9.");
        }
        return true;
    }

    if (sesion.estado === "esperando_giro") {
        sesion.datosNuevoCliente.giro = texto;
        sesion.estado = "esperando_dni_anverso";
        await message.reply("✅ ¡Datos capturados!\nAhora, por favor, envía una *foto del lado anverso* (frente) de tu DNI.\n\nEscribe *'0'* para volver al menú principal.");
        return true;
    }

    if (sesion.estado === "esperando_dni_anverso") {
        if (message.hasMedia) {
            const media = await message.downloadMedia();
            const filePath = `${sesion.datosNuevoCliente.rutaArchivos}/dni_anverso_${Date.now()}.${media.mimetype.split('/')[1]}`;
            fs.writeFileSync(filePath, media.data, { encoding: "base64" });
            sesion.datosNuevoCliente.dniAnversoPath = filePath;
            sesion.estado = "esperando_dni_reverso";
            await message.reply("✅ ¡Recibido! Ahora envía una *foto del lado reverso* (atrás) de tu DNI.\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto del lado anverso de tu DNI.");
        }
        return true;
    }

    if (sesion.estado === "esperando_dni_reverso") {
        if (message.hasMedia) {
            const media = await message.downloadMedia();
            const filePath = `${sesion.datosNuevoCliente.rutaArchivos}/dni_reverso_${Date.now()}.${media.mimetype.split('/')[1]}`;
            fs.writeFileSync(filePath, media.data, { encoding: "base64" });
            sesion.datosNuevoCliente.dniReversoPath = filePath;
            sesion.estado = "esperando_recibo_luz";
            await message.reply("✅ ¡Recibido! Ahora, envía una *foto de algún recibo de agua o luz* del establecimiento.\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto del lado reverso de tu DNI.");
        }
        return true;
    }

    if (sesion.estado === "esperando_recibo_luz") {
        if (message.hasMedia) {
            const media = await message.downloadMedia();
            const filePath = `${sesion.datosNuevoCliente.rutaArchivos}/recibo_${Date.now()}.${media.mimetype.split('/')[1]}`;
            fs.writeFileSync(filePath, media.data, { encoding: "base64" });
            sesion.datosNuevoCliente.reciboLuzPath = filePath;
            sesion.estado = "esperando_comprobante_distribuidora";
            await message.reply("✅ ¡Recibido! Ahora, por favor, envía una *foto de un comprobante de alguna distribuidora*.\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto del recibo de agua o luz.");
        }
        return true;
    }

    if (sesion.estado === "esperando_comprobante_distribuidora") {
        if (message.hasMedia) {
            const media = await message.downloadMedia();
            const filePath = `${sesion.datosNuevoCliente.rutaArchivos}/comprobante_dist_${Date.now()}.${media.mimetype.split('/')[1]}`;
            fs.writeFileSync(filePath, media.data, { encoding: "base64" });
            sesion.datosNuevoCliente.comprobanteDistribuidoraPath = filePath;
            sesion.estado = "esperando_foto_punto_venta";
            await message.reply("✅ ¡Recibido! Ahora, por favor, envía una *foto del exterior de tu punto de venta*.\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto del comprobante de otra distribuidora.");
        }
        return true;
    }

    if (sesion.estado === "esperando_foto_punto_venta") {
        if (message.hasMedia) {
            const media = await message.downloadMedia();
            const filePath = `${sesion.datosNuevoCliente.rutaArchivos}/punto_venta_${Date.now()}.${media.mimetype.split('/')[1]}`;
            fs.writeFileSync(filePath, media.data, { encoding: "base64" });
            sesion.datosNuevoCliente.puntoVentaPath = filePath;
            sesion.estado = "esperando_ubicacion";
            await message.reply("✅ ¡Último paso! Por favor, comparte tu *ubicación* a través de la opción de WhatsApp.\n\nEscribe *'0'* para volver al menú principal.");
        } else {
            await message.reply("❌ Eso no es una imagen. Por favor, envía una foto del exterior de tu punto de venta.");
        }
        return true;
    }

    if (sesion.estado === "esperando_ubicacion") {
        if (message.type === 'location') {
            sesion.datosNuevoCliente.ubicacion = message.location;
            sesion.estado = "registro_completo";

            const createPdf = () => {
                return new Promise((resolve, reject) => {
                    const doc = new PDFDocument({ margin: 50 });
                    const now = new Date();
                    const pdfPath = `${sesion.datosNuevoCliente.rutaArchivos}/registro_nuevo_cliente_${now.getFullYear()}${now.getMonth() + 1}${now.getDate()}${now.getHours()}${now.getMinutes()}${now.getSeconds()}.pdf`;
                    const stream = fs.createWriteStream(pdfPath);
                    doc.pipe(stream);

                    doc.image("./logo.png", { width: 80, align: 'right' })
                        .fontSize(16).text("Registro de Nuevo Cliente", { align: "center" })
                        .moveDown();

                    doc.fontSize(12)
                        .text(`Razón Social: ${sesion.datosNuevoCliente.razonSocial}`)
                        .text(`DNI: ${sesion.datosNuevoCliente.dni}`)
                        .text(`Dirección: ${sesion.datosNuevoCliente.direccion}`)
                        .text(`Distrito: ${sesion.datosNuevoCliente.distrito}`)
                        .text(`Celular: ${sesion.datosNuevoCliente.celular}`)
                        .text(`Giro de Negocio: ${sesion.datosNuevoCliente.giro}`)
                        .text(`Ubicación (Lat, Lon): ${sesion.datosNuevoCliente.ubicacion.latitude}, ${sesion.datosNuevoCliente.ubicacion.longitude}`);

                    doc.moveDown(2)
                        .fontSize(10)
                        .text("Documentos adjuntos:\n" +
                            "- Foto de DNI (Anverso y Reverso)\n" +
                            "- Recibo de agua o luz\n" +
                            "- Comprobante de distribuidora\n" +
                            "- Foto de Punto de Venta");
                    doc.end();
                    stream.on('finish', resolve);
                    stream.on('error', reject);
                });
            };

            try {
                await createPdf();
                await message.reply(
                    "✅ ¡Registro completado!\n\n" +
                    "Hemos recibido todos tus datos y documentos. Nuestro equipo los revisará y se contactará contigo lo antes posible para finalizar tu registro y puedas empezar a hacer tus pedidos. ¡Gracias por confiar en nosotros! 😊"
                );
            } catch (error) {
                console.error("Error al generar el PDF de registro:", error);
                await message.reply("⚠️ Hubo un problema al generar el PDF de registro.");
            }

            delete sesiones[chatId];
            return true;
        } else {
            await message.reply("❌ No has enviado la ubicación. Por favor, utiliza la opción de 'Compartir ubicación' de WhatsApp.");
            return true;
        }
    }
    
    // Este caso se mantiene para el flujo de clientes registrados
    if (sesion.estado === "esperando_id") {
        const clienteTaxid = texto;
        if (!clienteTaxid) {
            await message.reply("❌ Por favor, ingresa tu número de documento. El valor no puede estar vacío.");
            return true;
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
        return true;
    }

    return false;
};

module.exports = {
    handleRegistration,
};