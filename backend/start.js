const fs = require("fs");
const path = require("path");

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

require("./server");
