const fs = require("fs");
const path = require("path");
const express = require("express");

// Render's persistent disk keeps the complete hospital session database across
// web-service restarts and deployments while the disk remains attached.
const diskPath = process.env.RENDER_DISK_PATH;
if (diskPath) {
  const appDatabasePath = path.join(__dirname, "db.json");
  const persistentDatabasePath = path.join(diskPath, "db.json");
  fs.mkdirSync(diskPath, { recursive: true });

  if (!fs.existsSync(persistentDatabasePath)) {
    if (fs.existsSync(appDatabasePath)) {
      fs.copyFileSync(appDatabasePath, persistentDatabasePath);
    } else {
      fs.writeFileSync(persistentDatabasePath, JSON.stringify({
        usuarios: [], pacientes: [], triagens: [], consultas: [],
        estoque: [], historicoEntradas: []
      }, null, 2));
    }
  }

  if (fs.existsSync(appDatabasePath)) fs.unlinkSync(appDatabasePath);
  fs.symlinkSync(persistentDatabasePath, appDatabasePath);
}

// Override just the patient-flow routes before server.js registers its legacy
// handlers. All data is written to the same persistent db.json file.
const createWorkflowHandlers = require("./workflow-routes");
const workflow = createWorkflowHandlers(path.join(__dirname, "db.json"));
const workflowRoutes = {
  get: {
    "/atendimento": workflow.listForTriage,
    "/triagens": workflow.listForDoctor
  },
  post: {
    "/atendimento": workflow.createAtendimento,
    "/triagem": workflow.saveTriagem,
    "/liberar": workflow.discharge
  },
  delete: {
    "/atendimento/:id": workflow.deleteAtendimento
  }
};

for (const method of ["get", "post", "delete"]) {
  const original = express.application[method];
  express.application[method] = function (route, ...handlers) {
    const replacement = workflowRoutes[method] && workflowRoutes[method][route];
    return original.call(this, route, ...(replacement ? [replacement] : handlers));
  };
}

// Keep the shared stylesheet and make browser requests same-origin on Render.
// This also adds a light refresh of the medical queue so new triages show up.
const originalStatic = express.static;
express.static = function (root, options) {
  const serveStatic = originalStatic.call(this, root, options);
  return function serveStaticWithHospitalSession(req, res, next) {
    if (req.method !== "GET" || !/\.html?$/i.test(req.path)) {
      return serveStatic(req, res, next);
    }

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
      if (typeof chunk === "function") { callback = chunk; chunk = undefined; }
      else if (typeof encoding === "function") { callback = encoding; encoding = undefined; }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === "string" ? encoding : undefined));
      }

      let html = Buffer.concat(chunks).toString("utf8");
      html = html
        .replaceAll("http://localhost:3000/triagem", "/triagem")
        .replaceAll("http://localhost:3000/atendimento", "/atendimento")
        .replaceAll("http://localhost:3000/tv/chamada", "/tv/chamada")
        .replaceAll("http://localhost:3000/usuarios", "/usuarios");

      const stylesheet = '<link rel="stylesheet" href="/css/sistema.css?v=1">';
      if (!html.includes("/css/sistema.css")) {
        html = /<\/head\s*>/i.test(html)
          ? html.replace(/<\/head\s*>/i, `${stylesheet}</head>`)
          : `${stylesheet}${html}`;
      }

      if (path.basename(req.path).toLowerCase() === "medico.html") {
        const refresh = `<script>
          window.setInterval(() => {
            if (typeof carregar === "function" &&
                (typeof triagemSelecionadaId === "undefined" || triagemSelecionadaId === null)) {
              carregar();
            }
          }, 10000);
        </script>`;
        html = html.replace(/<\/body\s*>/i, `${refresh}</body>`);
      }

      res.write = originalWrite;
      res.end = originalEnd;
      res.removeHeader("Content-Length");
      res.removeHeader("ETag");
      res.removeHeader("Content-MD5");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return originalEnd.call(res, html, callback);
    };

    return serveStatic(req, res, next);
  };
};

require("./server");
