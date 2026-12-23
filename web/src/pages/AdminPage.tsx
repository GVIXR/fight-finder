import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { toast } from '../App';

interface Report {
  id: number;
  reporter_nickname: string;
  target_kind: string;
  target_id: number;
  target_nickname: string | null;
  reason: string;
  details: string;
  status: string;
  created_at: string;
}

export default function AdminPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<{ reports: Report[] }>('/admin/reports');
      setReports(data.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(report: Report, action: 'dismiss' | 'suspend') {
    try {
      await api.post(`/admin/reports/${report.id}/resolve`, { action, days: 7 });
      toast(action === 'suspend' ? 'User suspended for 7 days.' : 'Report dismissed.');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update report.');
    }
  }

  if (loading) return <div className="card">Loading reports…</div>;
  if (error) {
    return (
      <div className="card stack">
        {error}
        <button className="btn ghost" onClick={() => void load()}>Retry</button>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="app-bar">
        <div className="brand">MODERATION</div>
        <button className="btn ghost sm" onClick={() => void load()}>Refresh</button>
      </div>
      <p className="faint">Open reports first. Suspending a user blocks their access for 7 days (configurable in the API).</p>
      {reports.length === 0 && <div className="card">No reports. 🎉</div>}
      {reports.map((r) => (
        <div className="card stack" key={r.id}>
          <div className="row-between">
            <div className="card-title">#{r.id} · {r.reason} · {r.status}</div>
            {r.status === 'open' && (
              <div className="row">
                <button className="btn sm" onClick={() => void resolve(r, 'dismiss')}>Dismiss</button>
                <button className="btn danger sm" onClick={() => void resolve(r, 'suspend')}>Suspend 7d</button>
              </div>
            )}
          </div>
          <div className="faint">
            Reporter: {r.reporter_nickname} · Target: {r.target_kind} {r.target_id}
            {r.target_nickname ? ` (${r.target_nickname})` : ''}
          </div>
          {r.details && <p>{r.details}</p>}
          {r.status === 'resolved' && <div className="faint">Resolved.</div>}
        </div>
      ))}
    </div>
  );
}