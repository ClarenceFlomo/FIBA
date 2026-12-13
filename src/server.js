const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const multer = require("multer");
const config = require("./config");
const pool = require("./db");

const app = express();
const sessionCookie = "fiba_admin_session";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const sessionSecret = config.sessionSecret || crypto.randomBytes(32).toString("hex");
const dummyPasswordHash = bcrypt.hashSync(crypto.randomBytes(32).toString("hex"), 12);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});
const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());

function hash(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function constantTimeEqual(left, right) {
  const leftBuffer = Buffer.from(left || "");
  const rightBuffer = Buffer.from(right || "");
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function issuePublicFormToken() {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", sessionSecret).update(`${timestamp}.${nonce}`).digest("hex");
  return `${timestamp}.${nonce}.${signature}`;
}

function validPublicFormToken(token) {
  if (typeof token !== "string") return false;
  const match = token.match(/^(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
  if (!match) return false;
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp) || Date.now() - timestamp > 2 * 60 * 60 * 1000 || timestamp > Date.now() + 30_000) {
    return false;
  }
  const signature = crypto.createHmac("sha256", sessionSecret).update(`${match[1]}.${match[2]}`).digest("hex");
  return constantTimeEqual(signature, match[3]);
}

function htmlEscape(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function text(value, field, maxLength, required = false) {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) {
    const error = new Error(`${field} is required.`);
    error.status = 400;
    throw error;
  }
  if (result.length > maxLength) {
    const error = new Error(`${field} must be ${maxLength} characters or fewer.`);
    error.status = 400;
    throw error;
  }
  return result;
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 160;
}

function contentId(value) {
  const id = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(id) || id < 1) {
    const error = new Error("Invalid content item.");
    error.status = 400;
    throw error;
  }
  return id;
}

function contentType(value) {
  if (!["staff", "news", "gallery"].includes(value)) {
    const error = new Error("Unknown content type.");
    error.status = 404;
    throw error;
  }
  return value;
}

function imageExtension(file) {
  const data = file.buffer;
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "webp";
  const error = new Error("Upload a valid JPG, PNG, or WebP image.");
  error.status = 400;
  throw error;
}

async function saveImage(file, folder) {
  if (!file) return null;
  const extension = imageExtension(file);
  const filename = `${crypto.randomBytes(16).toString("hex")}.${extension}`;
  const relativePath = path.posix.join("images", "uploads", folder, filename);
  const absolutePath = path.join(config.root, ...relativePath.split("/"));
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, file.buffer, { flag: "wx" });
  return relativePath;
}

async function removeUpload(filePath) {
  if (typeof filePath !== "string" || !/^images\/uploads\/(staff|news|gallery)\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(filePath)) {
    return;
  }
  await fs.unlink(path.join(config.root, ...filePath.split("/"))).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}

function adminAuth(requiredCsrf = false) {
  return asyncRoute(async (req, res, next) => {
    const token = req.cookies[sessionCookie];
    if (!token) return res.status(401).json({ ok: false, message: "Please sign in again." });

    const [sessions] = await pool.execute(
      `SELECT s.session_hash, s.csrf_hash, u.id AS user_id, u.username
       FROM admin_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.session_hash = ? AND s.expires_at > NOW() AND u.role = 'admin'
       LIMIT 1`,
      [hash(token)],
    );
    if (!sessions.length) {
      res.clearCookie(sessionCookie, { path: "/api", sameSite: "strict", httpOnly: true, secure: config.nodeEnv === "production" });
      return res.status(401).json({ ok: false, message: "Your session expired. Please sign in again." });
    }

    req.admin = sessions[0];
    if (requiredCsrf) {
      const presented = req.get("x-csrf-token") || "";
      if (!constantTimeEqual(hash(presented), req.admin.csrf_hash)) {
        return res.status(403).json({ ok: false, message: "The security token expired. Refresh and try again." });
      }
    }
    next();
  });
}

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Too many sign-in attempts. Try again later." },
});
const publicFormRateLimit = rateLimit({
  windowMs: 30 * 1000,
  limit: 1,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: "Please wait before submitting another enquiry." },
});

app.get("/api/health", asyncRoute(async (req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true, database: "connected" });
}));

app.post("/api/admin/login", authRateLimit, asyncRoute(async (req, res) => {
  const username = text(req.body.username, "Username", 80, true);
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const [users] = await pool.execute(
    "SELECT id, username, password_hash FROM users WHERE username = ? AND role = 'admin' LIMIT 1",
    [username],
  );
  const user = users[0];
  const storedHash = user?.password_hash?.replace(/^\$2y\$/, "$2b$");
  const passwordMatches = await bcrypt.compare(password || "", storedHash || dummyPasswordHash);
  if (!user || !passwordMatches) {
    return res.status(401).json({ ok: false, message: "Invalid username or password." });
  }

  const sessionToken = crypto.randomBytes(32).toString("base64url");
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionDurationMs);
  await pool.execute(
    "INSERT INTO admin_sessions (session_hash, user_id, csrf_hash, expires_at) VALUES (?, ?, ?, ?)",
    [hash(sessionToken), user.id, hash(csrfToken), expiresAt],
  );
  res.cookie(sessionCookie, sessionToken, {
    httpOnly: true,
    secure: config.nodeEnv === "production",
    sameSite: "strict",
    path: "/api",
    maxAge: sessionDurationMs,
  });
  res.json({ ok: true, csrfToken, user: { username: user.username } });
}));

app.get("/api/admin/me", adminAuth(), asyncRoute(async (req, res) => {
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  await pool.execute(
    "UPDATE admin_sessions SET csrf_hash = ? WHERE session_hash = ?",
    [hash(csrfToken), req.admin.session_hash],
  );
  res.json({ ok: true, csrfToken, user: { username: req.admin.username } });
}));

app.post("/api/admin/logout", adminAuth(true), asyncRoute(async (req, res) => {
  await pool.execute("DELETE FROM admin_sessions WHERE session_hash = ?", [req.admin.session_hash]);
  res.clearCookie(sessionCookie, { path: "/api", sameSite: "strict", httpOnly: true, secure: config.nodeEnv === "production" });
  res.json({ ok: true });
}));

app.get("/api/admin/stats", adminAuth(), asyncRoute(async (req, res) => {
  const [[staff]] = await pool.query("SELECT COUNT(*) AS count FROM teachers");
  const [[news]] = await pool.query("SELECT COUNT(*) AS count FROM news WHERE status = 'published'");
  const [[gallery]] = await pool.query("SELECT COUNT(*) AS count FROM gallery");
  const [[admissions]] = await pool.query("SELECT COUNT(*) AS count FROM admissions WHERE status = 'new'");
  const [[messages]] = await pool.query("SELECT COUNT(*) AS count FROM contact_messages WHERE status = 'new'");
  res.json({ ok: true, stats: { staff: staff.count, news: news.count, gallery: gallery.count, admissions: admissions.count, messages: messages.count } });
}));

app.get("/api/admin/content", adminAuth(), asyncRoute(async (req, res) => {
  const [staff] = await pool.query("SELECT id, first_name, last_name, position, qualification, photo FROM teachers ORDER BY id DESC");
  const [news] = await pool.query("SELECT id, title, body, cover_image, published_at, status FROM news ORDER BY id DESC");
  const [gallery] = await pool.query("SELECT id, title, category, image_path FROM gallery ORDER BY id DESC");
  res.json({ ok: true, staff, news, gallery });
}));

app.get("/api/public/content", asyncRoute(async (req, res) => {
  const type = contentType(req.query.type);
  if (type === "staff") {
    const [items] = await pool.query(
      `SELECT id, CONCAT(first_name, ' ', last_name) AS name, position, qualification, photo AS image
       FROM teachers ORDER BY id DESC`,
    );
    return res.json({ ok: true, items });
  }
  if (type === "news") {
    const [items] = await pool.query(
      "SELECT id, title, body, cover_image AS image, published_at FROM news WHERE status = 'published' ORDER BY published_at DESC, id DESC",
    );
    return res.json({ ok: true, items });
  }
  const [items] = await pool.query("SELECT id, title, image_path AS image FROM gallery ORDER BY uploaded_at DESC, id DESC");
  res.json({ ok: true, items });
}));

app.get("/api/public/form-token", (req, res) => {
  res.json({ ok: true, token: issuePublicFormToken() });
});

app.post("/api/public/submissions", publicFormRateLimit, asyncRoute(async (req, res) => {
  const origin = req.get("origin");
  if (origin && new URL(origin).host !== req.get("host")) {
    return res.status(403).json({ ok: false, message: "This form request was rejected." });
  }
  if (!validPublicFormToken(req.get("x-form-token"))) {
    return res.status(403).json({ ok: false, message: "Refresh the page and submit the form again." });
  }
  if (text(req.body.website, "Website", 500) !== "") {
    return res.status(202).json({ ok: true, message: "Thank you. Your enquiry has been received." });
  }
  const startedAt = Number(req.body.form_started);
  if (!Number.isFinite(startedAt) || Date.now() - startedAt < 2000 || Date.now() - startedAt > 2 * 60 * 60 * 1000) {
    return res.status(400).json({ ok: false, message: "Please review the form and try again." });
  }

  const email = text(req.body.email, "Email", 160, true);
  if (!validEmail(email)) return res.status(400).json({ ok: false, message: "Enter a valid email address." });
  const phone = text(req.body.phone, "Phone", 30);

  if (req.body.type === "admission") {
    const student = text(req.body.student, "Student name", 160, true);
    const guardian = text(req.body.guardian, "Parent or guardian", 160, true);
    const classApplied = text(req.body.class, "Class applying for", 80, true);
    const message = text(req.body.message, "Message", 5000);
    await pool.execute(
      "INSERT INTO admissions (student_name, guardian_name, email, phone, class_applied, message) VALUES (?, ?, ?, ?, ?, ?)",
      [student, guardian, email, phone || null, classApplied, message || null],
    );
  } else if (req.body.type === "contact") {
    const name = text(req.body.name, "Name", 160, true);
    const message = text(req.body.message, "Message", 5000, true);
    await pool.execute(
      "INSERT INTO contact_messages (name, email, phone, message) VALUES (?, ?, ?, ?)",
      [name, email, phone || null, message],
    );
  } else {
    return res.status(400).json({ ok: false, message: "Choose a valid enquiry type." });
  }

  res.status(201).json({ ok: true, message: "Thank you. Your enquiry has been received." });
}));

app.get("/api/admin/enquiries", adminAuth(), asyncRoute(async (req, res) => {
  const [admissions] = await pool.query(
    "SELECT id, student_name, guardian_name, email, phone, class_applied, message, status, created_at FROM admissions ORDER BY created_at DESC LIMIT 100",
  );
  const [contacts] = await pool.query(
    "SELECT id, name, email, phone, message, status, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 100",
  );
  res.json({ ok: true, admissions, contacts });
}));

app.patch("/api/admin/enquiries/:type/:id", adminAuth(true), asyncRoute(async (req, res) => {
  const id = contentId(req.params.id);
  const type = req.params.type;
  const options = {
    admission: ["new", "reviewing", "accepted", "declined"],
    contact: ["new", "reviewing", "resolved"],
  };
  if (!options[type] || !options[type].includes(req.body.status)) {
    return res.status(400).json({ ok: false, message: "Invalid enquiry status." });
  }
  const table = type === "admission" ? "admissions" : "contact_messages";
  const [result] = await pool.execute(`UPDATE ${table} SET status = ? WHERE id = ?`, [req.body.status, id]);
  if (!result.affectedRows) return res.status(404).json({ ok: false, message: "Enquiry not found." });
  res.json({ ok: true });
}));

app.get("/api/admin/content/:type/:id", adminAuth(), asyncRoute(async (req, res) => {
  const type = contentType(req.params.type);
  const id = contentId(req.params.id);
  const tables = {
    staff: ["teachers", "id, first_name, last_name, position, qualification, photo"],
    news: ["news", "id, title, body, cover_image, published_at, status"],
    gallery: ["gallery", "id, title, category, image_path"],
  };
  const [table, columns] = tables[type];
  const [items] = await pool.execute(`SELECT ${columns} FROM ${table} WHERE id = ? LIMIT 1`, [id]);
  if (!items.length) return res.status(404).json({ ok: false, message: "Content item not found." });
  res.json({ ok: true, item: items[0] });
}));

app.post("/api/admin/staff", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const first = text(req.body.first_name, "First name", 80, true);
  const last = text(req.body.last_name, "Last name", 80, true);
  const position = text(req.body.position, "Position", 120, true);
  const qualification = text(req.body.qualification, "Qualification", 160);
  const photo = await saveImage(req.file, "staff");
  try {
    const [result] = await pool.execute(
      "INSERT INTO teachers (first_name, last_name, position, qualification, photo) VALUES (?, ?, ?, ?, ?)",
      [first, last, position, qualification || null, photo],
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (error) {
    if (photo) await removeUpload(photo);
    throw error;
  }
}));

app.put("/api/admin/staff/:id", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const id = contentId(req.params.id);
  const first = text(req.body.first_name, "First name", 80, true);
  const last = text(req.body.last_name, "Last name", 80, true);
  const position = text(req.body.position, "Position", 120, true);
  const qualification = text(req.body.qualification, "Qualification", 160);
  const [rows] = await pool.execute("SELECT photo FROM teachers WHERE id = ? LIMIT 1", [id]);
  if (!rows.length) return res.status(404).json({ ok: false, message: "Staff profile not found." });
  const photo = await saveImage(req.file, "staff");
  const newPath = photo || rows[0].photo;
  try {
    await pool.execute(
      "UPDATE teachers SET first_name = ?, last_name = ?, position = ?, qualification = ?, photo = ? WHERE id = ?",
      [first, last, position, qualification || null, newPath, id],
    );
    if (photo) await removeUpload(rows[0].photo);
    res.json({ ok: true });
  } catch (error) {
    if (photo) await removeUpload(photo);
    throw error;
  }
}));

app.post("/api/admin/news", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const title = text(req.body.title, "Title", 200, true);
  const body = text(req.body.body, "Story", 20_000, true);
  const status = req.body.status === "published" ? "published" : "draft";
  const image = await saveImage(req.file, "news");
  try {
    const [result] = await pool.execute(
      "INSERT INTO news (title, body, cover_image, published_at, status) VALUES (?, ?, ?, ?, ?)",
      [title, body, image, status === "published" ? new Date() : null, status],
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (error) {
    if (image) await removeUpload(image);
    throw error;
  }
}));

app.put("/api/admin/news/:id", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const id = contentId(req.params.id);
  const title = text(req.body.title, "Title", 200, true);
  const body = text(req.body.body, "Story", 20_000, true);
  const status = req.body.status === "published" ? "published" : "draft";
  const [rows] = await pool.execute("SELECT cover_image FROM news WHERE id = ? LIMIT 1", [id]);
  if (!rows.length) return res.status(404).json({ ok: false, message: "News story not found." });
  const image = await saveImage(req.file, "news");
  try {
    await pool.execute(
      "UPDATE news SET title = ?, body = ?, cover_image = ?, published_at = ?, status = ? WHERE id = ?",
      [title, body, image || rows[0].cover_image, status === "published" ? new Date() : null, status, id],
    );
    if (image) await removeUpload(rows[0].cover_image);
    res.json({ ok: true });
  } catch (error) {
    if (image) await removeUpload(image);
    throw error;
  }
}));

app.post("/api/admin/gallery", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const title = text(req.body.title, "Image title", 160, true);
  const category = text(req.body.category, "Category", 80);
  if (!req.file) return res.status(400).json({ ok: false, message: "Choose an image." });
  const image = await saveImage(req.file, "gallery");
  try {
    const [result] = await pool.execute(
      "INSERT INTO gallery (title, category, image_path) VALUES (?, ?, ?)",
      [title, category || null, image],
    );
    res.status(201).json({ ok: true, id: result.insertId });
  } catch (error) {
    await removeUpload(image);
    throw error;
  }
}));

app.put("/api/admin/gallery/:id", adminAuth(true), upload.single("image"), asyncRoute(async (req, res) => {
  const id = contentId(req.params.id);
  const title = text(req.body.title, "Image title", 160, true);
  const category = text(req.body.category, "Category", 80);
  const [rows] = await pool.execute("SELECT image_path FROM gallery WHERE id = ? LIMIT 1", [id]);
  if (!rows.length) return res.status(404).json({ ok: false, message: "Gallery image not found." });
  const image = await saveImage(req.file, "gallery");
  try {
    await pool.execute(
      "UPDATE gallery SET title = ?, category = ?, image_path = ? WHERE id = ?",
      [title, category || null, image || rows[0].image_path, id],
    );
    if (image) await removeUpload(rows[0].image_path);
    res.json({ ok: true });
  } catch (error) {
    if (image) await removeUpload(image);
    throw error;
  }
}));

app.delete("/api/admin/content/:type/:id", adminAuth(true), asyncRoute(async (req, res) => {
  const type = contentType(req.params.type);
  const id = contentId(req.params.id);
  const tableConfig = {
    staff: ["teachers", "photo"],
    news: ["news", "cover_image"],
    gallery: ["gallery", "image_path"],
  };
  const [table, imageColumn] = tableConfig[type];
  const [rows] = await pool.execute(`SELECT ${imageColumn} AS image FROM ${table} WHERE id = ? LIMIT 1`, [id]);
  if (!rows.length) return res.status(404).json({ ok: false, message: "Content item not found." });
  await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [id]);
  await removeUpload(rows[0].image);
  res.json({ ok: true });
}));

app.use("/css", express.static(path.join(config.root, "css"), { fallthrough: false, index: false }));
app.use("/js", express.static(path.join(config.root, "js"), { fallthrough: false, index: false }));
app.use("/pages", express.static(path.join(config.root, "pages"), { fallthrough: false, index: false }));
app.use("/images", express.static(path.join(config.root, "images"), { fallthrough: false, index: false }));
app.use("/admin/css", express.static(path.join(config.root, "admin", "css"), { fallthrough: false, index: false }));
app.use("/admin/js", express.static(path.join(config.root, "admin", "js"), { fallthrough: false, index: false }));

app.get("/", (req, res) => res.sendFile(path.join(config.root, "index.html")));
app.get("/admin", (req, res) => res.redirect("/admin/login.html"));
app.get("/admin/:page.html", (req, res, next) => {
  if (!["login", "dashboard", "content", "messages"].includes(req.params.page)) return next();
  res.sendFile(path.join(config.root, "admin", `${req.params.page}.html`));
});

app.use((req, res) => res.status(404).json({ ok: false, message: "Not found." }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ ok: false, message: "Images must be 5 MB or smaller." });
  }
  const status = Number.isInteger(error.status) ? error.status : 503;
  if (status >= 500) {
    console.error("FIBA API error:", error.code || error.message);
    return res.status(status).json({ ok: false, message: "The service is temporarily unavailable. Check the server and database settings." });
  }
  res.status(status).json({ ok: false, message: error.message || "Invalid request." });
});

const server = app.listen(config.port, () => {
  if (!config.sessionSecret && config.nodeEnv === "development") {
    console.warn("FIBA_SESSION_SECRET is unset; development sessions will expire when the server restarts.");
  }
  console.log(`FIBA Node server listening at http://localhost:${config.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}

module.exports = app;
