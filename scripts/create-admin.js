const crypto = require("node:crypto");
const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");
const bcrypt = require("bcryptjs");
const pool = require("../src/db");

async function askForUsername() {
  if (process.env.FIBA_ADMIN_USERNAME) return process.env.FIBA_ADMIN_USERNAME.trim();
  const terminal = readline.createInterface({ input: stdin, output: stdout });
  try {
    return (await terminal.question("Admin username or email: ")).trim();
  } finally {
    terminal.close();
  }
}

async function createAdmin() {
  const username = await askForUsername();
  if (!username || username.length > 80) {
    throw new Error("Enter an admin username up to 80 characters.");
  }

  const [existing] = await pool.execute(
    "SELECT id FROM users WHERE username = ? LIMIT 1",
    [username],
  );
  if (existing.length) {
    throw new Error("That username already exists. Choose a different username.");
  }

  const password = `${crypto.randomBytes(24).toString("base64url")}A7!`;
  const passwordHash = await bcrypt.hash(password, 12);
  await pool.execute(
    "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'admin')",
    [username, passwordHash],
  );

  console.log("Admin account created successfully.");
  console.log(`Username: ${username}`);
  console.log(`Password (save it now): ${password}`);
}

createAdmin()
  .catch((error) => {
    console.error(error.message || "Admin account could not be created.");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
