const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
const config = require("../src/config");
const pool = require("../src/db");

async function migrate() {
  if (!/^[a-zA-Z0-9_]+$/.test(config.db.database)) {
    throw new Error("FIBA_DB_NAME may contain only letters, numbers, and underscores.");
  }

  const serverConnection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
  });

  try {
    await serverConnection.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await serverConnection.end();
  }

  const schema = await fs.readFile(
    path.join(config.root, "database", "node_backend_schema.sql"),
    "utf8",
  );
  const statements = schema
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await pool.query(statement);
  }

  await pool.query("ALTER TABLE news MODIFY published_at DATETIME NULL DEFAULT NULL");
  console.log(`Database schema is ready: ${config.db.database}`);
}

migrate()
  .catch((error) => {
    console.error("Database migration failed. Check MySQL is running and FIBA_DB_* settings are correct.");
    console.error(error.code || error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
