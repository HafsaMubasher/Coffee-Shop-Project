const mysql = require('mysql2/promise');

const DB_CONFIG = {
  allowPublicKeyRetrieval: true,
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'oho_coffee_co',
  waitForConnections: true,
  connectionLimit: 10,
  namedPlaceholders: false,
};

const pool = mysql.createPool(DB_CONFIG);

module.exports = { pool, DB_CONFIG };
