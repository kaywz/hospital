const fs = require("fs");
const path = require("path");
const express = require("express");

// Render mounts the persistent disk at RENDER_DISK_PATH. Keep the existing
// JSON database on that disk so it survives restarts and new deployments.
const diskPath = process.env.RENDER_DISK_PATH;

if (diskPath) {
  const appDatabasePath = path.join(__dirname, "db.json");
  const persistentDatabasePath = path.join(diskPath, "db.json");

  fs.mkdirSync(diskPath, { recursive: true });

  // On first deploy, initialize the disk with the database bundled in the repo.
  if (!fs.existsSync(persistentDatabasePath)) {
    if (fs.existsSync(appDatabasePath)) {
      fs.copyFileSync(appDatabasePath, persistentDatabasePath);
    } else {
      fs.writeFileSync(
        persistentDatabasePath,
        JSON.stringify({
          usuarios: [],
          pacientes: [],
          triagens: [],
          consultas: [],
          estoque: [],
          historicoEntradas: []
        }, null, 2)
      );
    }
  }

  // The current server reads and writes backend/db.json. Point that path at
  // Render's persistent disk without changing the existing API routes.
  if (fs.existsSync(appDatabasePath)) {
    fs.unlinkSync(appDatabasePath);
  }
  fs.symlinkSync(persistentDatabasePath, appDatabasePath);
}

// Add the shared visual theme to every HTML page served by Express static.
// This keeps page-specific scripts and markup untouched while ensuring all
// screens (including the login) use the same accessible blue design.
const originalStatic = express.static;
express.static = function (root, options) {
  const serveStatic = originalStatic.call(this, root, options);

  return function serveStaticWithTheme(req, res, next) {
    if (req.method !== "GET" || !/\.html?$/i.test(req.path)) {
      return serveStatic(req, res, next);
    }

    // Static middleware may otherwise answer 304 with an old HTML body that
    // predates the injected stylesheet link.
    delete req.headers["if-none-match"];
    delete req.headers["if-modified-since"];

    const originalWrite = res.write;
    const originalEnd = res.end;
    const chunks = [];

    res.write = function (chunk, encoding, callback) {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === "string" ? encoding : undefined));
      }
      if (typeof encoding === "function") encoding();
      if (typeof callback === "function") callback();
      return true;
    };

    res.end = function (chunk, encoding, callback) {
      if (typeof chunk === "function") {
        callback = chunk;
        chunk = undefined;
      } else if (typeof encoding === "function") {
        callback = encoding;
        encoding = undefined;
      }

      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === "string" ? encoding : undefined));
      }

      const html = Buffer.concat(chunks).toString("utf8");
      const stylesheet = '<link rel="stylesheet" href="/css/sistema.css?v=1">';
      const themedHtml = /<\/head\s*>/i.test(html)
        ? html.replace(/<\/head\s*>/i, `${stylesheet}</head>`)
        : `${stylesheet}${html}`;

      res.write = originalWrite;
      res.end = originalEnd;
      res.removeHeader("Content-Length");
      res.removeHeader("ETag");
      res.removeHeader("Content-MD5");
      res.statusCode = res.statusCode === 200 ? 200 : res.statusCode;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return originalEnd.call(res, themedHtml, callback);
    };

    return serveStatic(req, res, next);
  };
};

require("./server");
