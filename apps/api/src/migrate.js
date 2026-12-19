require("dotenv").config({ path: process.env.ENV_FILE || require("node:path").resolve(__dirname, "../../../.env") });
const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");

async function migrate() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3307),
    database: process.env.DB_NAME || process.env.MYSQL_DATABASE || "ymjewelry",
    user: process.env.DB_USER || process.env.MYSQL_USER || "ymjewelry_app",
    password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD,
    charset: "utf8mb4",
    multipleStatements: true
  });
  try {
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(190) NOT NULL PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    const directory = path.join(__dirname, "../db/migrations");
    const files = (await fs.readdir(directory)).filter(file => file.endsWith(".sql")).sort();
    for (const file of files) {
      const [applied] = await connection.execute("SELECT version FROM schema_migrations WHERE version = ?", [file]);
      if (applied.length) continue;
      const sql = await fs.readFile(path.join(directory, file), "utf8");
      console.log(`Applying migration ${file}`);
      await connection.query(sql);
      await connection.execute("INSERT INTO schema_migrations (version) VALUES (?)", [file]);
    }
    console.log("Database migrations are up to date.");
  } finally {
    await connection.end();
  }
}

migrate().catch(error => {
  console.error("Database migration failed:", error.message);
  process.exitCode = 1;
});
