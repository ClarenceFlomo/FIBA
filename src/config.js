require("dotenv").config();

const config = {
  root: require("node:path").resolve(__dirname, ".."),
  port: Number.parseInt(process.env.PORT || "3000", 10),
  nodeEnv: process.env.NODE_ENV || "development",
  sessionSecret: process.env.FIBA_SESSION_SECRET || "",
  db: {
    host: process.env.FIBA_DB_HOST || "127.0.0.1",
    port: Number.parseInt(process.env.FIBA_DB_PORT || "3306", 10),
    database: process.env.FIBA_DB_NAME || "fiba_school",
    user: process.env.FIBA_DB_USER || "root",
    password: process.env.FIBA_DB_PASS || "",
  },
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

if (!Number.isInteger(config.db.port) || config.db.port < 1 || config.db.port > 65535) {
  throw new Error("FIBA_DB_PORT must be a valid TCP port.");
}

module.exports = config;
