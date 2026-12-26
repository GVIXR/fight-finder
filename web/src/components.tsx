import type { ReactNode } from 'react';
import type { Fighter, MatchScore } from './api';
import { PunchLoader } from './fx';
import { fmtAvailability, fmtDistance, SKILL_LABEL } from './format';

export function Avatar({ nickname, size }: { nickname: string; size?: 'md' | 'lg' }) {
  return (
    <div className={`avatar${size === 'lg' ? ' lg' : ''}`} aria-hidden>
      {nickname.slice(0, 2)}
    </div>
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
        <Avatar nickname={fighter.nickname} />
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