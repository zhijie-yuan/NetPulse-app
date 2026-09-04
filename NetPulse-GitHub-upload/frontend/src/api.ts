export const metrics = ['download_speed', 'upload_speed', 'latency', 'packet_loss'] as const;
export type Metric = typeof metrics[number];
export type Entry = { id: number; filename: string; created_at: string };
export type Analysis = Entry & {
  row_count: number;
  summary: Record<Metric, { average: number; minimum: number; maximum: number }>;
  records: ({ timestamp: string; location: string } & Record<Metric, number>)[];
};
export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(path, options); }
  catch { throw new Error('Cannot connect to NetPulse. Check that the backend is running.'); }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : `Request failed (${response.status}). Please try again.`);
  }
  return response.json();
}
