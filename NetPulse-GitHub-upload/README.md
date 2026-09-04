# NetPulse

A small full-stack network performance dashboard. Upload a CSV, review average/minimum/maximum download speed, upload speed, latency and packet loss, explore charts by location, and reopen saved analyses.

## Architecture

```text
frontend/                 React + TypeScript + Vite
  src/                    Dashboard, API client, styles, component tests
  public/sample-network.csv
backend/
  app/main.py             FastAPI routes, pandas validation/analysis, SQLite persistence
  tests/test_api.py       API, validation, statistics and persistence tests
  requirements.txt
```

The browser sends multipart CSV uploads to FastAPI. Pandas validates every row and computes statistics; SQLite stores the resulting summary and normalized records together in a transaction. The frontend uses Recharts for bandwidth, latency and packet-loss charts. Vite proxies `/api` to FastAPI during development, so no CORS configuration is needed. Upload history lists the latest 100 datasets. Charts show at most roughly 500 sampled observations; statistics always use every row. The table displays the first 100 filtered rows.

## Run locally

Prerequisites: Python 3.11+ and Node.js 22 with npm.

From the project root, create a virtual environment and install the backend:

```sh
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows PowerShell instead:
# .venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal, from the project root:

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Download the sample CSV from the dashboard or use `frontend/public/sample-network.csv`. Interactive API documentation: http://127.0.0.1:8000/docs.

SQLite defaults to `backend/data/netpulse.sqlite3` when started from `backend`. Set `NETPULSE_DB` to override the database path. Data remains after restarting the server.

## CSV contract

UTF-8 (optional BOM), with a header and 1–10,000 rows; maximum file size 5 MB. Extra columns are ignored. Required columns:

| Column | Meaning |
| --- | --- |
| timestamp | Date/time, preferably ISO 8601; timezone-less timestamps are interpreted as UTC |
| location | Nonblank location name |
| latency | Non-negative finite number, milliseconds |
| download_speed | Non-negative finite number, Mbps |
| upload_speed | Non-negative finite number, Mbps |
| packet_loss | Finite percentage from 0 to 100 |

Invalid rows reject the entire upload and do not create a database record. Blank numeric values, infinity and NaN are rejected. Records are sorted chronologically. Averages are arithmetic means, with each measurement weighted equally. All-location charts connect consecutive measurements from different locations; select a location to isolate its trend. Summary cards always describe the full dataset.

## REST API

| Method | Route | Result |
| --- | --- | --- |
| GET | `/api/health` | Health status |
| POST | `/api/analyses` | Multipart `file`; returns saved analysis with HTTP 201 |
| GET | `/api/analyses` | Latest 100 uploads, newest first |
| GET | `/api/analyses/{id}` | Summary and normalized records; 404 if missing |

Validation errors return HTTP 422 with a readable `detail`; oversized files return 413. Each metric has `average`, `minimum`, and `maximum` fields under `summary`.

## Tests and production build

With the Python environment activated, from the project root:

```sh
cd backend
python -m pytest -q
cd ../frontend
npm test
npm run build
```

The build produces `frontend/dist`. For deployment, serve these static files and reverse-proxy `/api` to FastAPI on the same origin. `vite preview` only previews static output and does not provide the development API proxy. This initial version is a local, single-user app without authentication or retention controls; add those before exposing private measurements publicly. Configure an ingress request-body limit as well as the application CSV limit.
