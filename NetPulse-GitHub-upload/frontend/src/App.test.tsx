import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import App from './App';
import { request } from './api';

const result = {id:1, filename:'data.csv', created_at:'2026-09-01T00:00:00Z', row_count:1,
  summary:Object.fromEntries(['latency','download_speed','upload_speed','packet_loss'].map(key => [key,{average:42,minimum:40,maximum:44}])),
  records:[{timestamp:'2026-09-01T00:00:00Z',location:'London',latency:42,download_speed:42,upload_speed:42,packet_loss:42}]};
function reply(data: unknown, ok = true) { return {ok,status:ok?200:422,json:async()=>data} as Response; }

describe('dashboard', () => {
  it('starts empty and requires a file', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply([])));
    render(<App/>);
    expect(await screen.findByText('Your network story starts here')).toBeInTheDocument();
    await waitFor(()=>expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.getByRole('button',{name:'Analyze CSV →'})).toBeDisabled();
  });
  it('uploads multipart data and renders metrics, charts and history', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(reply([])).mockResolvedValueOnce(reply(result));
    vi.stubGlobal('fetch', fetcher);
    render(<App/>); const user = userEvent.setup();
    await waitFor(()=>expect(screen.getByLabelText('Choose CSV')).toBeEnabled());
    await user.upload(screen.getByLabelText('Choose CSV'),new File(['csv'],'data.csv',{type:'text/csv'}));
    await user.click(screen.getByRole('button',{name:'Analyze CSV →'}));
    expect(await screen.findByText('Bandwidth over time')).toBeInTheDocument();
    expect(screen.getAllByText('Average across all measurements')).toHaveLength(4);
    expect(screen.getByLabelText('Saved uploads')).toHaveValue('1');
    expect(fetcher.mock.calls[1][1].body).toBeInstanceOf(FormData);
  });
  it('shows validation errors and recovers the upload button', async () => {
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(reply([])).mockResolvedValueOnce(reply({detail:'Missing required columns: latency'},false)));
    render(<App/>); const user = userEvent.setup();
    await waitFor(()=>expect(screen.getByLabelText('Choose CSV')).toBeEnabled());
    await user.upload(screen.getByLabelText('Choose CSV'),new File(['bad'],'bad.csv',{type:'text/csv'}));
    await user.click(screen.getByRole('button',{name:'Analyze CSV →'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Missing required columns: latency');
    expect(screen.getByRole('button',{name:'Analyze CSV →'})).toBeEnabled();
  });
  it('loads saved analyses and shows progress', async () => {
    let resolve!: (value: Response) => void;
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(reply([result])).mockImplementationOnce(()=>new Promise(r=>{resolve=r;})));
    render(<App/>); const user = userEvent.setup();
    await screen.findByRole('option',{name:'#1 · data.csv'});
    await user.selectOptions(screen.getByLabelText('Saved uploads'),'1');
    expect(screen.getByRole('status')).toHaveTextContent('Loading analysis');
    resolve(reply(result));
    expect(await screen.findByText('Bandwidth over time')).toBeInTheDocument();
  });
  it('provides an actionable connection error', async () => {
    vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('failed')));
    await expect(request('/api/analyses')).rejects.toThrow('backend is running');
  });
});
