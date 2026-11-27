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

// Add a persistent, accessible return-to-login link to every HTML page served
// by the Render app (except the login page itself). Keep this in the startup
// wrapper so the existing HTML and inline page scripts remain untouched.
const originalSendFile = express.response.sendFile;
express.response.sendFile = function (file, options, callback) {
  const absolutePath = typeof file === "string" ? path.resolve(file) : "";
  const isHtml = absolutePath.toLowerCase().endsWith(".html");
  const isLoginPage = path.basename(absolutePath).toLowerCase() === "index.html";

  if (!isHtml || isLoginPage) {
    return originalSendFile.call(this, file, options, callback);
  }

  fs.readFile(absolutePath, "utf8", (error, html) => {
    if (error) {
      if (typeof options === "function") options(error);
      else if (typeof callback === "function") callback(error);
      else if (!this.headersSent) this.status(404).end();
      return;
    }

    const loginButton = `
      <style>
        .hospital-login-link {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 9999;
          display: inline-flex;
          min-height: 48px;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 12px 18px;
          border: 2px solid #fffefa;
          border-radius: 10px;
          background: #163d3a;
          color: #fffefa;
          box-shadow: 0 6px 20px rgba(16, 43, 43, .24);
          font: 700 15px/1.2 Arial, sans-serif;
          text-decoration: none;
        }
        .hospital-login-link:hover { background: #102b2b; }
        .hospital-login-link:focus-visible { outline: 3px solid #e48c70; outline-offset: 3px; }
        @media (max-width: 600px) {
          .hospital-login-link { right: 12px; bottom: 12px; min-height: 46px; padding: 11px 15px; }
        }
      </style>
      <a class="hospital-login-link" href="index.html" aria-label="Voltar para a página de login">← Voltar para o login</a>
    `;

    const updatedHtml = /<\/body\s*>/i.test(html)
      ? html.replace(/<\/body\s*>/i, `${loginButton}</body>`)
      : `${html}${loginButton}`;

    this.status(200).type("html").send(updatedHtml);
    if (typeof options === "function") options(null);
    else if (typeof callback === "function") callback(null);
  });

  return this;
};

require("./server");
