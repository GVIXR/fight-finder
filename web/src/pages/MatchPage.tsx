import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, type Fighter, type MatchScore } from '../api';
import { Avatar, Empty, FighterCard, Loading } from '../components';
import { Bell } from '../fx';
import { toast } from '../toast';
import { FeedbackCard, SessionPanel, type Session } from './SessionPanel';

interface Candidate {
  fighter: Fighter;
  score: MatchScore;
}

interface SparringRequest {
  id: number;
  status: string;
  message: string;
  ruleset: string;
  venueType: string;
  gearRequired: string[];
  createdAt: string;
  requester: Fighter;
  addressee: Fighter;
  viewerRole: 'requester' | 'addressee';
}

interface SparringMatch {
  id: number;
  partner: Fighter;
  request: SparringRequest;
}

const FLAG_LABEL: Record<string, string> = {
  'skill-gap': 'Skill gap — talk intensity first',
  'weight-gap': 'Weight gap — agree on rules carefully',
  'far-away': 'Far away — plan travel',
  'no-schedule-overlap': 'Schedules may not overlap',
};

export default function MatchPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (['requests', 'matches'] as const).find((t) => t === params.get('tab')) ?? 'candidates';
  const setTab = (t: 'candidates' | 'requests' | 'matches') => setParams({ tab: t }, { replace: true });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [inbox, setInbox] = useState<SparringRequest[]>([]);
  const [outbox, setOutbox] = useState<SparringRequest[]>([]);
  const [matches, setMatches] = useState<SparringMatch[]>([]);
  const [outboxShown, setOutboxShown] = useState(false);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState(0);
  const startX = useRef<number | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    api.get<{ candidates: Candidate[]; needsProfile?: boolean }>('/matching/candidates?limit=25').then((d) => {
      setCandidates(d.candidates ?? []);
    }).catch((e: unknown) => {
      setCandidates([]);
      setLoadError(e instanceof Error ? e.message : 'Failed to load');
    });
    reloadRequests();
  }, []);

  function reloadRequests() {
    Promise.all([
      api.get<{ requests: SparringRequest[] }>('/sparring/requests?box=in').then((d) => setInbox(d.requests)),
      api.get<{ requests: SparringRequest[] }>('/sparring/requests?box=out').then((d) => setOutbox(d.requests)),
      api.get<{ matches: SparringMatch[] }>('/sparring/matches').then((d) => setMatches(d.matches)),
      api.get<{ sessions: Session[] }>('/sparring/sessions').then((d) => setSessions(d.sessions)),
    ]).then(() => setLoadError(null), (e: unknown) => setLoadError(e instanceof Error ? e.message : 'Failed to load'));
  }

  async function act(id: number, action: 'accept' | 'decline' | 'cancel') {
    try {
      await api.post(`/sparring/requests/${id}/${action}`);
      toast(action === 'accept' ? 'Match created 🥊' : action === 'decline' ? 'Request declined' : 'Request cancelled');
      reloadRequests();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed');
    }
  }

  const isUpcoming = (s: Session) => new Date(s.startsAt).getTime() > Date.now();
  const toRate = sessions.filter((s) => s.needsFeedback);
  const toAnswer = sessions.filter((s) => isUpcoming(s) && s.status === 'proposed' && !s.proposedByMe);
  const pendingIn = inbox.filter((r) => r.status === 'pending');
  const pendingOut = outbox.filter((r) => r.status === 'pending');
  const list = outboxShown ? outbox : inbox;

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <div className="brand">MATCH<em>MAKING</em></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Bell />
          <button className="btn sm" onClick={() => navigate('/messages')}>Chats</button>
        </div>
      </div>

      <div className="chip-row">
        <button className={`chip${tab === 'candidates' ? ' on' : ''}`} onClick={() => setTab('candidates')}>Partners</button>
        <button className={`chip${tab === 'requests' ? ' on' : ''}`} onClick={() => setTab('requests')}>
          Requests {pendingIn.length + pendingOut.length > 0 && `(${pendingIn.length + pendingOut.length})`}
        </button>
        <button className={`chip${tab === 'matches' ? ' on' : ''}`} onClick={() => setTab('matches')}>
          Matches {toRate.length + toAnswer.length > 0 && `(${toRate.length + toAnswer.length})`}
        </button>
      </div>
      {loadError && <p className="safety-note mt8">{loadError}</p>}

      {tab === 'candidates' && (
        <>
          <h2 className="section-title">Best sparring partners for you</h2>
          {candidates == null ? (
            <Loading />
          ) : candidates.length === 0 ? (
            <Empty icon="🎯">
              No candidates yet.
              <br />
              Set your fighter profile to unlock matching.
            </Empty>
          ) : (
            (() => {
              const { fighter, score } = candidates[index % candidates.length]!;
              const skip = () => { setIndex(index + 1); setDrag(0); };
              const open = () => navigate(`/fighter/${fighter.id}`);
              return (
                <>
                  <div
                    key={fighter.id}
                    className="deck"
                    style={{ transform: `translateX(${drag}px) rotate(${drag / 18}deg)`, transition: startX.current == null ? 'transform 0.25s' : 'none' }}
                    onPointerDown={(e) => { startX.current = e.clientX; moved.current = false; }}
                    onPointerMove={(e) => {
                      if (startX.current == null) return;
                      const dx = e.clientX - startX.current;
                      if (Math.abs(dx) > 8) moved.current = true;
                      setDrag(dx);
                    }}
                    onPointerUp={() => {
                      startX.current = null;
                      if (drag > 90) open();
                      else if (drag < -90) skip();
                      else setDrag(0);
                    }}
                    onPointerCancel={() => { startX.current = null; setDrag(0); }}
                  >
                    <FighterCard
                      fighter={fighter}
                      score={score}
                      onClick={() => { if (!moved.current) open(); }}
                      footer={
                        score.flags.length > 0 && (
                          <div className="faint">⚠ {score.flags.map((fl) => FLAG_LABEL[fl] ?? fl).join(' · ')}</div>
                        )
                      }
                    />
                  </div>
                  <div className="split">
                    <button className="btn block" onClick={skip}>← Skip</button>
                    <button className="btn primary block" onClick={open}>Challenge 🥊</button>
                  </div>
                  <p className="faint mt8" style={{ textAlign: 'center' }}>
                    {(index % candidates.length) + 1} of {candidates.length} · swipe left to skip, right to challenge
                  </p>
                </>
              );
            })()
          )}
          <p className="faint mt8">
            Scores weigh discipline (35%), skill parity (25%), weight safety (20%), distance (12%) and schedule overlap (8%).
          </p>
        </>
      )}

      {tab === 'requests' && (
        <>
          <div className="row-between mt8" style={{ margin: '8px 0 12px' }}>
            <h2 className="section-title" style={{ margin: 0 }}>Sparring requests</h2>
            <button className="chip" onClick={() => setOutboxShown(!outboxShown)}>
              {outboxShown ? 'Show inbox' : 'Show sent'}
            </button>
          </div>
          {list.length === 0 ? (
            <Empty icon="📭">No requests {outboxShown ? 'sent' : 'yet'}.</Empty>
          ) : (
            list.map((r) => (
              <div key={r.id} className="card">
                <div className="card-header">
                  <Avatar nickname={(outboxShown ? r.addressee : r.requester).nickname} photo={(outboxShown ? r.addressee : r.requester).avatar} />
                  <div style={{ flex: 1 }}>
                    <div className="card-title">{outboxShown ? r.addressee.nickname : r.requester.nickname}</div>
                    <div className="card-sub">
                      {r.ruleset} · {r.venueType} · gear: {r.gearRequired.join(', ') || 'any'}
                    </div>
                  </div>
                  <span className={`badge ${r.status === 'accepted' ? 'ok' : r.status === 'pending' ? 'warn' : ''}`}>
                    {r.status}
                  </span>
                </div>
                {r.message && <p className="faint mt8" style={{ margin: '8px 0' }}>“{r.message}”</p>}
                {r.status === 'pending' && r.viewerRole === 'addressee' && (
                  <div className="row-between mt8">
                    <button className="btn ok sm" onClick={() => act(r.id, 'accept')}>Accept</button>
                    <button className="btn danger sm" onClick={() => act(r.id, 'decline')}>Decline</button>
                  </div>
                )}
                {r.status === 'pending' && r.viewerRole === 'requester' && (
                  <button className="btn ghost sm mt8" onClick={() => act(r.id, 'cancel')}>Cancel request</button>
                )}
              </div>
            ))
          )}
        </>
      )}

      {tab === 'matches' && (
        <>
          {toRate.map((s) => <FeedbackCard key={s.id} session={s} reload={reloadRequests} />)}
          <h2 className="section-title">Active matches</h2>
          {matches.length === 0 ? (
            <Empty icon="🥊">
              No active matches yet.
              <br />
              Accepted sparring requests appear here.
            </Empty>
          ) : (
            matches.map((m) => (
              <FighterCard
                key={m.id}
                fighter={m.partner}
                footer={
                  <>
                  <SessionPanel
                    matchId={m.id}
                    partner={m.partner.nickname}
                    session={sessions.find((s) => s.matchId === m.id && isUpcoming(s))}
                    reload={reloadRequests}
                  />
                  <div className="row-between mt8">
                    <span className="badge ok">{m.request.ruleset}</span>
                    <button className="btn sm" onClick={() => navigate(`/chat/${m.partner.id}`)}>💬 Chat</button>
                    <button
                      className="btn ghost sm"
                      onClick={async () => {
                        if (!confirm('End this sparring match? The chat closes and any planned session is cancelled.')) return;
                        try {
                          await api.post(`/sparring/matches/${m.id}/end`);
                          toast('Match ended.');
                        } catch (err) {
                          toast(err instanceof Error ? err.message : 'Failed');
                        }
                        reloadRequests();
                      }}
                    >
                      End
                    </button>
                  </div>
                  </>
                }
              />
            ))
          )}
        </>
      )}
      <p className="faint mt16">Mutual consent required — a request only becomes a match when the other fighter accepts.</p>
    </div>
  );
}