const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3307),
  database: process.env.DB_NAME || process.env.MYSQL_DATABASE || "ymjewelry",
  user: process.env.DB_USER || process.env.MYSQL_USER || "ymjewelry_app",
  password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
  decimalNumbers: true,
  timezone: "Z"
});

module.exports = { pool };
