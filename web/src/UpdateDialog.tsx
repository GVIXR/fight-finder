import { useEffect, useState } from 'react';
import { Modal } from './components';
import { appVersion, fetchReleases, type Release, type UpdateState } from './updates';

const ASKED = 'ff.updateAsked';
const DAY = 86_400_000;

/** Shows the simple Markdown of the changelog: headings, bullets and bold text. */
export function Notes({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((raw, i) => {
        const line = raw.trim();
        if (!line) return null;
        const parts = line.replace(/^(#+|[-*])\s+/, '').replace(/`/g, '').split('**');
        const content = parts.map((p, n) => (n % 2 ? <b key={n}>{p}</b> : p));
        if (line.startsWith('#')) return <div key={i} className="card-title mt8">{content}</div>;
        return <div key={i} className="note-line">{/^[-*]\s/.test(line) ? '• ' : ''}<span>{content}</span></div>;
      })}
    </>
  );
}

/** Asks at most once a day by itself; the button in Settings opens it at any time. */
export function useUpdate() {
  const [releases, setReleases] = useState<Release[] | null>(null);
  useEffect(() => {
    if (!appVersion()) return;
    let current = true;
    let asked = 0;
    try {
      asked = Number(localStorage.getItem(ASKED)) || 0;
    } catch { /* storage unavailable: ask again */ }
    if (Date.now() - asked < DAY) return;
    fetchReleases().then((found) => {
      if (!current || !found.length) return;
      setReleases(found);
      try {
        localStorage.setItem(ASKED, String(Date.now()));
      } catch { /* fine */ }
    }, () => {});
    return () => {
      current = false;
    };
  }, []);
  return [releases, setReleases] as const;
}

export function UpdateDialog({ releases, onClose }: { releases: Release[]; onClose: () => void }) {
  const [progress, setProgress] = useState<UpdateState | null>(null);
  const newest = releases[0]!;

  useEffect(() => {
    const listen = (e: Event) => setProgress((e as CustomEvent<UpdateState>).detail);
    window.addEventListener('ff-update', listen);
    return () => window.removeEventListener('ff-update', listen);
  }, []);

  const busy = progress?.state === 'downloading';
  return (
    <Modal title={`Update to ${newest.version}`} onClose={onClose}>
      <p className="faint" style={{ marginTop: 0 }}>
        You have {appVersion()} · {(newest.size / 1_048_576).toFixed(1)} MB
      </p>
      <div className="notes">
        {releases.map((r) => (
          <div key={r.version}>
            {releases.length > 1 && <div className="badge mt8">{r.version}</div>}
            <Notes text={r.notes} />
          </div>
        ))}
      </div>
      {busy && <div className="xp mt16" role="progressbar" aria-valuenow={progress.percent}><i style={{ width: `${progress.percent ?? 0}%` }} /></div>}
      {progress?.state === 'failed' && <p className="safety-note mt8">{progress.message}</p>}
      {progress?.state === 'installing' && <p className="faint mt8">Android now asks you to confirm. Allow installs from Fight Finder if it asks.</p>}
      <div className="split mt16">
        <button className="btn ghost" onClick={onClose}>Later</button>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => {
            setProgress({ state: 'downloading', percent: 0 });
            window.AndroidShell?.update?.(newest.url, newest.sha256);
          }}
        >
          {busy ? `${progress.percent ?? 0}%` : progress ? 'Try again' : 'Update now'}
        </button>
      </div>
    </Modal>
  );
}
