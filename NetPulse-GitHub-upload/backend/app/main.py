import io
import json
import os
import sqlite3
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile

METRICS = ['latency', 'download_speed', 'upload_speed', 'packet_loss']
REQUIRED = ['timestamp', 'location', *METRICS]
MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10000


def analyze(content: bytes) -> dict:
    try:
        frame = pd.read_csv(io.BytesIO(content), encoding='utf-8-sig')
    except (ValueError, UnicodeError, pd.errors.ParserError) as exc:
        raise ValueError('Upload a valid UTF-8 CSV file.') from exc
    missing = sorted(set(REQUIRED) - set(frame.columns))
    if missing:
        raise ValueError('Missing required columns: ' + ', '.join(missing))
    if frame.empty or len(frame) > MAX_ROWS:
        raise ValueError(f'CSV must contain between 1 and {MAX_ROWS:,} rows.')
    frame = frame[REQUIRED].copy()
    dates = pd.to_datetime(frame.timestamp, errors='coerce', utc=True, format='mixed')
    if dates.isna().any():
        raise ValueError('Every timestamp must be a valid date and time.')
    if frame.location.isna().any() or frame.location.astype(str).str.strip().eq('').any():
        raise ValueError('Every row must have a location.')
    frame['location'] = frame.location.astype(str).str.strip()
    for metric in METRICS:
        values = pd.to_numeric(frame[metric], errors='coerce')
        if not np.isfinite(values).all() or (values < 0).any():
            raise ValueError(f'{metric} must contain finite, non-negative numbers.')
        if metric == 'packet_loss' and (values > 100).any():
            raise ValueError('packet_loss must be between 0 and 100 percent.')
        frame[metric] = values.astype(float)
    frame['timestamp'] = dates
    frame = frame.sort_values('timestamp', kind='stable')
    summary = {key: {'average': float((frame[key] / len(frame)).sum()), 'minimum': float(frame[key].min()),
                     'maximum': float(frame[key].max())} for key in METRICS}
    frame['timestamp'] = frame.timestamp.map(lambda value: value.isoformat())
    return {'row_count': len(frame), 'summary': summary, 'records': frame.to_dict(orient='records')}


def create_app(db_path: str | None = None) -> FastAPI:
    path = db_path or os.getenv('NETPULSE_DB', 'data/netpulse.sqlite3')

    @contextmanager
    def connect():
        connection = sqlite3.connect(path)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    @asynccontextmanager
    async def lifespan(app):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS analyses (id INTEGER PRIMARY KEY, filename TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL)')
        yield

    app = FastAPI(title='NetPulse API', lifespan=lifespan)

    @app.get('/api/health')
    def health():
        return {'status': 'ok'}

    @app.post('/api/analyses', status_code=201)
    def upload(file: UploadFile = File(...)):
        try:
            content = file.file.read(MAX_BYTES + 1)
        finally:
            file.file.close()
        if len(content) > MAX_BYTES:
            raise HTTPException(413, 'CSV exceeds the 5 MB upload limit.')
        try:
            payload = analyze(content)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        filename = (file.filename or 'upload.csv').replace('\\', '/').split('/')[-1]
        created = datetime.now(timezone.utc).isoformat()
        with connect() as db:
            cursor = db.execute('INSERT INTO analyses (filename, created_at, payload) VALUES (?, ?, ?)',
                                (filename, created, json.dumps(payload, allow_nan=False)))
            analysis_id = cursor.lastrowid
        return {'id': analysis_id, 'filename': filename, 'created_at': created, **payload}

    @app.get('/api/analyses')
    def history():
        with connect() as db:
            rows = db.execute('SELECT id, filename, created_at FROM analyses ORDER BY id DESC LIMIT 100').fetchall()
        return [dict(row) for row in rows]

    @app.get('/api/analyses/{analysis_id}')
    def detail(analysis_id: int):
        with connect() as db:
            row = db.execute('SELECT * FROM analyses WHERE id = ?', (analysis_id,)).fetchone()
        if row is None:
            raise HTTPException(404, 'Analysis not found.')
        return {'id': row['id'], 'filename': row['filename'], 'created_at': row['created_at'], **json.loads(row['payload'])}

    return app


app = create_app()
