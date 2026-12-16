# NetPulse · Network performance dashboard

A local dashboard for investigating network slowdowns. Upload a CSV, compare latency, throughput and packet loss by location, then reopen the analysis after a restart.

[Run the sample test](#run-the-sample-test) · [API implementation](NetPulse-GitHub-upload/backend/app/main.py) · [React dashboard](NetPulse-GitHub-upload/frontend/src/App.tsx) · [Sample CSV](NetPulse-GitHub-upload/frontend/public/sample-network.csv) · [中文说明](#中文说明)

![The sample has 12 observations. London peaks at 42 ms at 14:00 UTC.](docs/sample-latency.svg)

## What happened at 14:00?

In the [sample data](NetPulse-GitHub-upload/frontend/public/sample-network.csv), London's highest latency **(42 ms)** coincides with its lowest download speed **(182 Mbps)** and highest packet loss **(1.2%)**. Filter the dashboard to London to compare this observation with the next one. At 15:00, latency falls to 34 ms and download speed recovers to 209 Mbps.

The filter changes the charts and table. Summary cards still use all 12 measurements. That distinction matters because consecutive rows can belong to different cities.

## Run the sample test

What happens if the last row of a CSV is invalid? This [regression test](NetPulse-GitHub-upload/backend/tests/test_sample.py) uses the dashboard's sample file and a temporary SQLite database. It runs without a browser or a running server.

From the repository root with Python 3.11+ and a virtual environment active, run

```sh
cd NetPulse-GitHub-upload/backend
python -m pip install -r requirements.txt
python -m unittest discover -s tests -p test_sample.py -v
```

| Step | Expected result |
| --- | --- |
| Upload the original CSV | **201** · 12 rows, 42 ms peak latency and 227.5 Mbps average download speed |
| Change the last packet loss value to 101% and upload again | **422** · Only the original upload appears in history |
| Start a new app instance on the same database | **200** · The full report matches the first response, including every measurement |

## How an upload works

1. **React and TypeScript** send the file to `POST /api/analyses` as multipart form data.
2. **FastAPI and pandas** validate the full file, normalize timestamps to UTC, sort measurements and calculate each metric's mean, minimum and maximum.
3. **SQLite** stores the summary and records together. The dashboard retrieves the latest 100 uploads and loads individual reports by ID.

The API accepts up to 10,000 rows and 5 MiB per file. One invalid row rejects the entire upload. Charts sample large datasets, while the statistics use every row.

## Run locally

Use Python 3.11+ and Node.js 22 with npm. Start both terminals at the root of this repository.

**Terminal 1 · API**

```sh
cd NetPulse-GitHub-upload/backend
python -m venv .venv
# macOS or Linux
source .venv/bin/activate
# For Windows PowerShell, use .\.venv\Scripts\Activate.ps1 instead
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 · Dashboard**

```sh
cd NetPulse-GitHub-upload/frontend
npm install
npm run dev
```

Open [the dashboard](http://localhost:5173) and upload the sample CSV. The [interactive API docs](http://127.0.0.1:8000/docs) let you inspect the same results as JSON. The app is designed for one local user and has no sign-in layer.

## Checks worth running

| Test suite | Command in its directory | What to look for |
| --- | --- | --- |
| [Backend](NetPulse-GitHub-upload/backend/tests/test_api.py) | `python -m pytest -q` | Nine malformed uploads leave history empty. Other cases check size limits, summary calculations, sorting and persistence across restarts. |
| [Frontend](NetPulse-GitHub-upload/frontend/src/App.test.tsx) | `npm test` | The upload button recovers after validation errors, a saved report shows its loading state, and connection failures give an actionable message. |

See the [CSV schema and API reference](NetPulse-GitHub-upload/README.md) for field definitions and response codes.

## 中文说明

NetPulse 是一个本地网络性能分析工具。上传 CSV 后，可以按地点查看延迟、上下行速率和丢包率，并从 SQLite 重新载入历史记录。

用示例文件选择伦敦，能看到 14:00 UTC 的延迟升至 42 毫秒，同时下载速率降至 182 Mbps。[运行示例测试](#run-the-sample-test)可以验证：把最后一行的丢包率改成 101% 后，接口会返回 422，历史记录中仍然只有原来的报告。重启应用后，原报告中的每条数据都能完整读回。
