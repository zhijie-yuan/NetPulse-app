import { useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { type Analysis, type Entry, type Metric, metrics, request } from './api';

const labels: Record<Metric, string> = {download_speed: 'Download speed', upload_speed: 'Upload speed', latency: 'Latency', packet_loss: 'Packet loss'};
const units: Record<Metric, string> = {download_speed: 'Mbps', upload_speed: 'Mbps', latency: 'ms', packet_loss: '%'};
const number = (value: number) => value.toLocaleString(undefined, {maximumFractionDigits: 2});

function Chart({data, keys, title, subtitle}: {data: Analysis['records']; keys: Metric[]; title: string; subtitle: string}) {
  // Bound rendering cost while retaining every row for summary statistics and the table.
  const stride = Math.max(1, Math.ceil(data.length / 500));
  const points = data.filter((_, index) => index % stride === 0 || index === data.length - 1);
  return <section className="panel chart"><h2>{title}</h2><p className="muted">{subtitle}{stride > 1 ? ' · Chart sampled for readability' : ''}</p>
    <div className="plot" role="img" aria-label={`${title} over time`}><ResponsiveContainer width="100%" height="100%"><LineChart data={points} margin={{top: 15, right: 18, left: 0, bottom: 5}}>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e6ebf2"/><XAxis dataKey="timestamp" tickFormatter={value => new Date(value).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})} minTickGap={55} tick={{fontSize:11}}/><YAxis tick={{fontSize:11}} width={42}/>
      <Tooltip labelFormatter={value => new Date(String(value)).toLocaleString()} /><Legend/>
      {keys.map((key, index) => <Line key={key} type="linear" dataKey={key} name={`${labels[key]} (${units[key]})`} stroke={index ? '#0fa990' : '#5c61e6'} strokeWidth={2.5} dot={points.length === 1} isAnimationActive={false}/>)}
    </LineChart></ResponsiveContainer></div>
  </section>;
}

export default function App() {
  const [history, setHistory] = useState<Entry[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState('');
  const [location, setLocation] = useState('');
  useEffect(() => {
    let active = true;
    request<Entry[]>('/api/analyses').then(data => { if (active) setHistory(data); })
      .catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setInitializing(false); });
    return () => { active = false; };
  }, []);
  async function load(id: number) {
    setBusy(true); setError('');
    try { setAnalysis(await request<Analysis>(`/api/analyses/${id}`)); setLocation(''); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function upload() {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('CSV exceeds the 5 MB upload limit.'); return; }
    setBusy(true); setError('');
    const body = new FormData(); body.append('file', file);
    try {
      const result = await request<Analysis>('/api/analyses', {method:'POST', body});
      setAnalysis(result); setLocation('');
      setHistory(previous => [result, ...previous].slice(0, 100));
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  const records = analysis?.records.filter(row => !location || row.location === location) ?? [];
  return <div className="shell">
    <aside><a className="brand" href="/">▥ <span>NetPulse<span className="brand-dot">.</span></span></a><p className="nav-label">WORKSPACE</p><div className="nav-active">◫ &nbsp; Network overview</div><div className="aside-bottom"><span className="status-dot"/> CSV analytics workspace<br/><small>Measure. Understand. Improve.</small></div></aside>
    <main><header><span>Workspace <span className="slash">/</span> <strong>Overview</strong></span><span className="badge">NETPULSE / V1</span></header>
      <div className="page-heading"><div><p className="eyebrow">YOUR NETWORK, IN FOCUS</p><h1>Network overview</h1><p className="muted">Turn network measurements into a clearer picture.</p></div><a className="sample" href="/sample-network.csv" download>↓ Download sample CSV</a></div>
      <section className="panel upload"><div className="upload-icon">↥</div><div className="upload-description"><h2>Analyze your network</h2><p className="muted">Upload a CSV · Up to 5 MB and 10,000 measurements</p><details><summary>Required columns and units</summary><p>timestamp (ISO 8601), location, latency (ms), download_speed (Mbps), upload_speed (Mbps), packet_loss (0–100%). Times without a timezone are treated as UTC.</p></details></div><div className="upload-controls"><label className="file-label">Choose CSV<input aria-label="Choose CSV" type="file" accept=".csv,text/csv" disabled={busy || initializing} onChange={event => setFile(event.target.files?.[0] ?? null)}/></label><span className="filename">{file?.name ?? 'No file selected'}</span><button disabled={!file || busy || initializing} onClick={upload}>{busy ? 'Working…' : 'Analyze CSV →'}</button></div></section>
      {error && <div className="error" role="alert">{error}</div>}
      {(busy || initializing) && <p role="status" className="muted">{initializing ? 'Loading upload history…' : 'Loading analysis…'}</p>}
      <div className="section-heading"><h2>Performance snapshot</h2><label className="history">Saved uploads <select aria-label="Saved uploads" disabled={busy || initializing} value={analysis?.id ?? ''} onChange={event => {if(event.target.value) void load(Number(event.target.value));}}><option value="">Select an upload</option>{history.map(item => <option key={item.id} value={item.id}>#{item.id} · {item.filename}</option>)}</select></label></div>
      {!analysis ? <section className="panel empty"><span>⌁</span><h2>Your network story starts here</h2><p className="muted">Choose a CSV and select Analyze CSV to see your metrics,<br/>or open a saved upload above.</p></section> : <>
        <p className="dataset-note">{analysis.filename} · {analysis.row_count.toLocaleString()} measurements · Uploaded {new Date(analysis.created_at).toLocaleString()}</p>
        <div className="cards">{metrics.map(key => <section className="panel metric" key={key}><p>{labels[key]} <span>↗</span></p><div className="metric-value">{number(analysis.summary[key].average)} <small>{units[key]}</small></div><p className="muted">Average across all measurements</p><div className="range"><span>Min <b>{number(analysis.summary[key].minimum)}</b></span><span>Max <b>{number(analysis.summary[key].maximum)}</b></span></div></section>)}</div>
        <div className="section-heading"><h2>Trends & measurements</h2><label>Location <select aria-label="Location" value={location} onChange={event => setLocation(event.target.value)}><option value="">All locations</option>{[...new Set(analysis.records.map(row => row.location))].map(value => <option key={value}>{value}</option>)}</select></label></div>
        <p className="muted filter-note">Location filters charts and the table. Summary cards always describe the complete upload. All-location charts connect consecutive observations.</p>
        <Chart data={records} keys={['download_speed','upload_speed']} title="Bandwidth over time" subtitle="Download and upload throughput · Mbps"/>
        <div className="chart-grid"><Chart data={records} keys={['latency']} title="Latency" subtitle="Round-trip response time · ms"/><Chart data={records} keys={['packet_loss']} title="Packet loss" subtitle="Lost packets · %"/></div>
        <section className="panel table-panel"><h2>Measurements <span className="muted">/ {records.length.toLocaleString()} rows</span></h2><p className="muted">Showing the first {Math.min(100, records.length)} measurements in chronological order.</p><div className="table-scroll"><table><thead><tr><th>Timestamp</th><th>Location</th>{metrics.map(key => <th key={key}>{labels[key]} ({units[key]})</th>)}</tr></thead><tbody>{records.slice(0,100).map((row,index) => <tr key={index}><td>{new Date(row.timestamp).toLocaleString()}</td><td>{row.location}</td>{metrics.map(key => <td key={key}>{number(row[key])}</td>)}</tr>)}</tbody></table></div></section>
      </>}
      <footer>NetPulse <span>Clarity in every connection.</span></footer>
    </main>
  </div>;
}
