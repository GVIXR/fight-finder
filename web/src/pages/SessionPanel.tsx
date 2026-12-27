import { useState, type FormEvent } from 'react';
import { api, type Fighter } from '../api';
import { Modal } from '../components';
import { fmtDate, toLocalInput } from '../format';
import { toast } from '../toast';

export interface Session {
  id: number;
  matchId: number;
  startsAt: string;
  venueName: string;
  note: string;
  status: 'proposed' | 'confirmed';
  proposedByMe: boolean;
  partner: Fighter;
  needsFeedback: boolean;
}

function when(iso: string): string {
  return `${fmtDate(iso)}, ${new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

/** Upcoming session of one match: propose, confirm, decline, change or cancel. */
export function SessionPanel({ matchId, partner, session, reload }: {
  matchId: number;
  partner: string;
  session: Session | undefined;
  reload: () => void;
}) {
  const [planning, setPlanning] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(action: 'confirm' | 'decline' | 'cancel', done: string) {
    if (action === 'cancel' && !confirm('Cancel this session?')) return;
    setBusy(true);
    try {
      await api.post(`/sparring/sessions/${session!.id}/${action}`);
      toast(done);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
      reload();
    }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      {session ? (
        <>
          <div>
            <span className={`badge ${session.status === 'confirmed' ? 'ok' : 'warn'}`}>
              {session.status === 'confirmed' ? 'Confirmed' : session.proposedByMe ? `Waiting for ${partner}` : 'Needs your answer'}
            </span>
            <div className="mt8" style={{ fontWeight: 700 }}>🗓 {when(session.startsAt)}</div>
            <div>📍 {session.venueName}</div>
            {session.note && <div className="faint">{session.note}</div>}
          </div>
          <div className="chip-row" style={{ marginTop: 0 }}>
            {session.status === 'proposed' && !session.proposedByMe && (
              <>
                <button className="btn ok sm" disabled={busy} onClick={() => act('confirm', 'Session confirmed 🥊')}>Confirm</button>
                <button className="btn danger sm" disabled={busy} onClick={() => act('decline', 'Session declined')}>Decline</button>
              </>
            )}
            <button className="btn sm" disabled={busy} onClick={() => setPlanning(true)}>Change</button>
            {(session.status === 'confirmed' || session.proposedByMe) && (
              <button className="btn ghost sm" disabled={busy} onClick={() => act('cancel', 'Session cancelled')}>Cancel session</button>
            )}
          </div>
        </>
      ) : (
        <button className="btn primary sm" onClick={() => setPlanning(true)}>🗓 Plan a session</button>
      )}
      {planning && (
        <PlanModal
          matchId={matchId}
          partner={partner}
          session={session}
          onClose={() => setPlanning(false)}
          onSent={() => {
            setPlanning(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function PlanModal({ matchId, partner, session, onClose, onSent }: {
  matchId: number;
  partner: string;
  session: Session | undefined;
  onClose: () => void;
  onSent: () => void;
}) {
  const [startsAt, setStartsAt] = useState(session ? toLocalInput(session.startsAt) : '');
  const [venueName, setVenueName] = useState(session?.venueName ?? '');
  const [note, setNote] = useState(session?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post(`/sparring/matches/${matchId}/sessions`, { startsAt: new Date(startsAt).toISOString(), venueName, note });
      toast(`Sent. ${partner} needs to confirm.`);
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send');
      setBusy(false);
    }
  }

  return (
    <Modal title={session ? 'Change session' : 'Plan a session'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="s-when">Date and time</label>
          <input id="s-when" className="input" type="datetime-local" min={toLocalInput(new Date())} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="s-venue">Gym or supervised venue</label>
          <input id="s-venue" className="input" minLength={3} maxLength={120} placeholder="Name and address" value={venueName} onChange={(e) => setVenueName(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="s-note">Note (optional)</label>
          <input id="s-note" className="input" maxLength={300} placeholder="Rounds, gear, who is coaching…" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className="safety-note mb8">Meet at a gym with a coach or supervisor present. Never share your home address.</p>
        {error && <p className="safety-note mb8">{error}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Sending…' : 'Send proposal'}</button>
      </form>
    </Modal>
  );
}

/** Two quick questions after a confirmed session. */
export function FeedbackCard({ session, reload }: { session: Session; reload: () => void }) {
  const [attended, setAttended] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const name = session.partner.nickname;

  async function send(body: { attended: boolean; feltSafe?: boolean }) {
    setBusy(true);
    try {
      await api.post(`/sparring/sessions/${session.id}/feedback`, body);
      toast('Thanks for the feedback.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setBusy(false);
      reload();
    }
  }

  return (
    <div className="card mt16">
      <div className="card-title">{attended ? `Did you feel safe with ${name}?` : `Did ${name} show up?`}</div>
      <div className="card-sub">{when(session.startsAt)} · {session.venueName}</div>
      <div className="split mt8">
        <button className="btn ok sm" disabled={busy} onClick={() => (attended ? send({ attended: true, feltSafe: true }) : setAttended(true))}>Yes</button>
        <button className="btn danger sm" disabled={busy} onClick={() => send(attended ? { attended: true, feltSafe: false } : { attended: false })}>No</button>
      </div>
      <p className="faint mt8" style={{ marginBottom: 0 }}>
        Your answer is never shown on its own: profiles show a summary from three partners up. If something serious happened, report {name} from their profile.
      </p>
    </div>
  );
}
