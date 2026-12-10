# SprintDeck Frontend

Next.js static export (`frontend/out/`) served by the FastAPI backend at `/`.

## Build and Run

`npm run dev` does not proxy `/api/*`. Build static assets and run the FastAPI backend (or Docker) to use the app:

```bash
npm install
npm run build
```

Then from `backend/`:

```bash
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

## Checks

```bash
npm run lint
npx tsc --noEmit
npm run test:unit
npm run test:e2e
```
