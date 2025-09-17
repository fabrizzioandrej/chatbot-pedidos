const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { handleRegistration } = require("./registrationHandler");
const { handleOrder } = require("./orderHandler");
const { initializeDB } = require("./db"); // Importación de la función initializeDB

// Objeto para manejar las sesiones de cada chat
const sesiones = {};

const client = new Client({
    authStrategy: new LocalAuth()
});

client.on('qr', (qr) => {
    console.log("Escanea este código QR con tu teléfono:");
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('Bot listo! 🤖');
});

client.on('message', async (message) => {
    const chatId = message.from;
    const texto = message.body.trim();

    // 1. Iniciar o recuperar la sesión del usuario
    if (!sesiones[chatId]) {
        sesiones[chatId] = { estado: "inicio", carrito: [], ultimoResultado: [], cliente: null };
    }

    const sesion = sesiones[chatId];
    
    // 2. Lógica para desviar al handler correcto
    let mensajeManejado = false;

    if (sesion.estado === "inicio" || (sesion.estado.startsWith("esperando_") && !sesion.cliente)) {
        mensajeManejado = await handleRegistration(message, sesion, sesiones);
    }
    
    if (!mensajeManejado) {
        await handleOrder(message, sesion, sesiones);
    }

    // 3. Limpiar sesión si el flujo ha terminado
    if (sesion.estado === "finalizado" || sesion.estado === "registro_completo") {
        delete sesiones[chatId];
    }
});

// Llama a la función de inicialización de la base de datos al inicio
initializeDB();
client.initialize();