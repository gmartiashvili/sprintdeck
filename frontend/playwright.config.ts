import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// E2E tests run against the real app: FastAPI serving the built frontend
// (run `npm run build` first) with a fresh throwaway SQLite database per run.
const PORT = 8001;
const E2E_DB_PATH = path.resolve(__dirname, "test-results", "e2e.db");
const BACKEND_DIR = path.resolve(__dirname, "..", "backend");
const WIN_VENV_PYTHON = path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe");
const POSIX_VENV_PYTHON = path.join(BACKEND_DIR, ".venv", "bin", "python");

const pythonCmd = fs.existsSync(WIN_VENV_PYTHON)
  ? `"${WIN_VENV_PYTHON}"`
  : fs.existsSync(POSIX_VENV_PYTHON)
    ? `"${POSIX_VENV_PYTHON}"`
    : "uv run --no-sync python";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `${pythonCmd} -c "import os, pathlib, uvicorn; p = pathlib.Path(os.environ['DB_PATH']); [pathlib.Path(str(p) + s).unlink(missing_ok=True) for s in ('', '-wal', '-shm')]; uvicorn.run('app.main:app', host='127.0.0.1', port=${PORT})"`,
    cwd: "../backend",
    env: {
      DB_PATH: E2E_DB_PATH,
      STATIC_DIR: path.resolve(__dirname, "out"),
    },
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
