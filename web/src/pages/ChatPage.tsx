import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import type { Fighter } from '../api';
import { Avatar, Loading, ReportModal } from '../components';
import { toast } from '../toast';
import { fmtDateTime } from '../format';

interface Message {
  id: number;
  sender_id: number;
  body: string;
  created_at: string;
}

interface Conversation {
  partner: Fighter;
  messages: Message[];
}

export default function ChatPage({ me }: { me: Fighter }) {
  const navigate = useNavigate();
  const { partnerId } = useParams();
  const [data, setData] = useState<Conversation | null>(null);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const loaded = useRef(false);
  loaded.current = data != null;

  const load = useCallback(() => {
    api
      .get<Conversation>(`/messages/conversations/${partnerId}`)
      .then((d) => {
        setData(d);
        setErr(null);
      })
      .catch((e: unknown) => {
        // A dropped connection must not replace the open chat; the next poll retries.
        if (e instanceof ApiError && (e.status === 0 || e.status >= 500) && loaded.current) return;
        setErr(e instanceof Error ? e.message : 'Failed');
      });
  }, [partnerId]);

  useEffect(() => {
    load();
  }, [partnerId, load]);

  useEffect(() => {
    const t = setInterval(() => !document.hidden && load(), 5000);
    return () => clearInterval(t);
  }, [partnerId, load]);

  const lastId = data?.messages[data.messages.length - 1]?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!body.trim() || !partnerId || sending) return;
    setSending(true);
    try {
      await api.post('/messages', { recipientId: Number(partnerId), body: body.trim() });
      setBody('');
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  }

  if (err) {
    return (
      <div className="page">
        <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
          <button className="btn ghost sm" onClick={() => navigate('/match')}>←</button>
          <div className="brand" style={{ marginLeft: 10 }}>CHAT</div>
        </div>
        <div className="empty" style={{ paddingTop: 40 }}>
          <div className="big">🚫</div>
          {err}
          <br />
          <br />
          <button className="btn primary sm" onClick={() => navigate('/match')}>Go to matches</button>
        </div>
      </div>
    );
  }

  if (data == null) return <div className="page"><Loading /></div>;

  return (
    <div className="page" style={{ paddingBottom: 120 }}>
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" onClick={() => navigate('/messages')}>←</button>
        <Avatar nickname={data.partner.nickname} photo={data.partner.avatar} />
        <button className="link" style={{ flex: 1, textAlign: 'left', color: '#fff', fontSize: 17 }} onClick={() => navigate(`/fighter/${data.partner.id}`)}>
          {data.partner.nickname}
        </button>
        <button className="btn primary sm" onClick={() => navigate('/match?tab=matches')}>🗓 Session</button>
      </div>

      <p className="faint" style={{ textAlign: 'center', margin: '0 0 12px' }}>
        Either of you can end the match any time, which also closes this chat.
      </p>
      <div className="chat-wrap">
        {data.messages.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', marginTop: 30 }}>
            No messages yet. Say hi and start the session chat.
          </p>
        ) : (
          data.messages.map((m) => (
            <div key={m.id} className={`bubble ${m.sender_id === me.id ? 'mine' : ''}`}>
              {m.body}
              <time>{fmtDateTime(m.created_at)}</time>
              {m.sender_id !== me.id && <button className="link" onClick={() => setReporting(m.id)}>Report</button>}
            </div>
          ))
        )}
        <div ref={end} style={{ scrollMarginBottom: 90 }} />
      </div>
      {reporting != null && <ReportModal kind="message" id={reporting} title="Report message" onClose={() => setReporting(null)} />}

      <form className="chat-composer" onSubmit={send}>
        <input
          className="input"
          placeholder="Message…"
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Message"
        />
        <button className="btn primary" type="submit" disabled={!body.trim() || sending}>Send</button>
      </form>
    </div>
  );
}