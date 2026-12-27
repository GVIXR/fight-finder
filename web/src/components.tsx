import { useState, type FormEvent, type ReactNode } from 'react';
import { api, photoUrl, type Fighter, type MatchScore } from './api';
import { PunchLoader } from './fx';
import { toast } from './toast';
import { fmtAvailability, fmtDistance, SKILL_LABEL } from './format';

export function Avatar({ nickname, photo, size }: { nickname: string; photo?: string | null; size?: 'md' | 'lg' }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className={`avatar${size === 'lg' ? ' lg' : ''}`} aria-hidden>
      {photo && broken !== photo ? (
        <img src={photoUrl(photo)} alt="" loading="lazy" onError={() => setBroken(photo)} />
      ) : (
        nickname.slice(0, 2)
      )}
    </div>
  );
}

/** Tap the picture to choose a photo from the phone. */
export function PhotoPicker({ name, photo, onPick }: { name: string; photo?: string | null; onPick: (file: File) => void }) {
  return (
    <label className="photo-picker">
      <Avatar nickname={name} photo={photo} size="lg" />
      <span className="photo-badge" aria-hidden>📷</span>
      <input
        type="file"
        accept="image/*"
        className="visually-hidden"
        aria-label={photo ? 'Change photo' : 'Add photo'}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </label>
  );
}

export function TrustLine({ fighter }: { fighter: Fighter }) {
  const t = fighter.trust;
  if (!t) return null;
  return (
    <div className="faint mt8">
      🤝 {t.partners} partners: {t.showedUpPct}% showed up
      {t.feltSafePct != null ? ` · ${t.feltSafePct}% felt safe` : ''}
    </div>
  );
}

const REPORT_REASONS = ['harassment', 'spam', 'fake-profile', 'unsafe-behavior', 'other'];

export function ReportModal({ kind, id, title, onClose }: {
  kind: 'user' | 'message' | 'thread' | 'post' | 'event' | 'community';
  id: number;
  title: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState(REPORT_REASONS[0]!);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/moderation/reports', { targetKind: kind, targetId: id, reason, details });
      toast('Report received.');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send report');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="reason">Reason</label>
          <select id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REPORT_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="details">Details</label>
          <textarea id="details" className="input" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
        </div>
        <button className="btn danger block" disabled={busy}>Submit report</button>
      </form>
    </Modal>
  );
}

/** Comma-separated list. Keeps the raw text while typing, so commas and spaces are not eaten. */
export function ListInput({ id, value, onChange, placeholder }: {
  id: string;
  value: string[];
  onChange: (list: string[]) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value.join(', '));
  return (
    <input
      id={id}
      className="input"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
}

export function ScoreRing({ score }: { score: MatchScore }) {
  const color = score.total >= 60 ? 'var(--red)' : score.total >= 35 ? 'var(--warn)' : 'var(--text-faint)';
  return (
    <div className="score-ring" style={{ ['--pct' as string]: score.total, color }}>
      {score.total}
    </div>
  );
}

export function FighterCard({
  fighter,
  score,
  onClick,
  footer,
}: {
  fighter: Fighter;
  score?: MatchScore;
  onClick?: () => void;
  footer?: ReactNode;
}) {
  const f = fighter.fighter;
  const dist = fmtDistance(fighter.distanceBand);
  return (
    <div className={`card${onClick ? ' clickable' : ''}`} onClick={onClick}>
      <div className="card-header">
        <Avatar nickname={fighter.nickname} photo={fighter.avatar} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="card-title">
            {fighter.nickname}
            {fighter.isOrganizer && <span className="badge ok" style={{ marginLeft: 8 }}>Organizer</span>}
          </div>
          <div className="card-sub">
            {f ? `${f.primaryDiscipline} · ${SKILL_LABEL[f.skillLevel] ?? f.skillLevel}` : 'No profile yet'}
            {fighter.city ? ` · ${fighter.city}` : ''}
            {dist ? ` · ${dist}` : ''}
          </div>
          {f && (
            <div className="chip-row">
              {f.weightClass && <span className="badge">{f.weightClass}</span>}
              {f.lookingForSparring && <span className="badge accent">Open to sparring</span>}
            </div>
          )}
        </div>
        {score && <ScoreRing score={score} />}
      </div>
      {f && f.availability.length > 0 && (
        <div className="faint mt8">🗓 {fmtAvailability(f.availability)}</div>
      )}
      <TrustLine fighter={fighter} />
      {footer && <div className="mt8">{footer}</div>}
    </div>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-label={title}>
        <div className="row-between mb8">
          <h2 className="display" style={{ fontSize: 18, margin: 0 }}>{title}</h2>
          <button className="btn ghost sm" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      {children}
    </div>
  );
}

export function Loading() {
  return <PunchLoader label="Loading…" />;
}