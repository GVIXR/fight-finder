import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Fighter } from '../api';
import { Avatar, Empty, Loading } from '../components';
import { fmtDateTime } from '../format';

interface Conversation {
  partner: Fighter;
  lastMessage: { body: string; createdAt: string; fromMe: boolean } | null;
  unread: number;
}

export default function MessagesPage() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<Conversation[] | null>(null);

  useEffect(() => {
    api
      .get<{ conversations: Conversation[] }>('/messages/conversations')
      .then((d) => setConversations(d.conversations))
      .catch(() => setConversations([]));
  }, []);

  return (
    <div className="page">
      <div className="app-bar" style={{ position: 'static', margin: '0 -16px', padding: '12px 16px' }}>
        <button className="btn ghost sm" aria-label="Back" onClick={() => navigate('/match?tab=matches')}>←</button>
        <div className="brand">MESSAGES</div>
        <span />
      </div>

      <div className="safety-note" style={{ marginBottom: 12 }}>
        Messaging is available only between <strong>accepted sparring partners</strong> — after both
        fighters agreed to the terms. You can report a message inside the chat, or block and report from a profile.
      </div>

      {conversations == null ? (
        <Loading />
      ) : conversations.length === 0 ? (
        <Empty icon="💬">
          No conversations yet.
          <br />
          Accept a sparring request to open a chat.
        </Empty>
      ) : (
        conversations.map((c) => (
          <button
            key={c.partner.id}
            className="card clickable"
            style={{ display: 'block', width: '100%', textAlign: 'left' }}
            onClick={() => navigate(`/chat/${c.partner.id}`)}
          >
            <div className="card-header">
              <Avatar nickname={c.partner.nickname} photo={c.partner.avatar} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="card-title">{c.partner.nickname}</div>
                <div className="card-sub">
                  {c.lastMessage ? (
                    <>
                      {c.lastMessage.fromMe ? 'You: ' : ''}
                      {c.lastMessage.body}
                    </>
                  ) : (
                    'No messages yet'
                  )}
                </div>
                {c.lastMessage && <div className="faint">{fmtDateTime(c.lastMessage.createdAt)}</div>}
              </div>
              {c.unread > 0 && <span className="badge accent">{c.unread}</span>}
            </div>
          </button>
        ))
      )}
    </div>
  );
}