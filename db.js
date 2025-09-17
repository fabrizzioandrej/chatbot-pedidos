const { Pool } = require("pg");

let pool;

const initializeDB = () => {
    pool = new Pool({
        user: "postgres",
        host: "localhost",
        database: "chatbot_test",
        password: "postgres",
        port: 5432,
    });

    pool.connect((err, client, done) => {
        if (err) {
            console.error("❌ Error de conexión a la base de datos:", err);
            return;
        }
        console.log("🔗 Conexión a la base de datos exitosa.");
        client.release(); // Libera la conexión inmediatamente después
    });
};

const query = async (text, params) => {
    try {
        const res = await pool.query(text, params);
        return res;
    } catch (err) {
        console.error("❌ Error en la consulta a la base de datos:", err.stack);
        throw err;
    }
};

module.exports = {
    initializeDB,
    query,
};