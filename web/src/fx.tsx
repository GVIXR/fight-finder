import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UnreadContext } from './notifications';
import { applyTheme, currentTheme } from './theme';

/** Cartoon artwork, punch loader and icons. All inline SVG so it works offline inside the APK. */

const INK = '#14090a';

export function Glove({ color = '#ff3b2f', className }: { color?: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 100" aria-hidden>
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <rect x="6" y="34" width="30" height="40" rx="7" fill="#fff4dc" />
        <path d="M16 34v40M26 34v40" fill="none" strokeWidth="3" />
        <path d="M34 28C46 8 92 6 108 30c12 20 6 48-20 56-20 6-42 4-54-10z" fill={color} />
        <path d="M58 52c2-14 30-16 32-2 1 12-14 18-32 14" fill={color} />
        <path d="M82 22c10 2 16 8 18 16" fill="none" stroke="#fff" strokeWidth="6" />
      </g>
    </svg>
  );
}

export function Burst({ className, text }: { className?: string; text?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <polygon
        points="50,2 60,24 82,10 77,35 98,42 79,55 95,76 68,71 66,97 50,78 33,96 31,71 5,77 21,55 2,42 24,35 18,10 40,24"
        fill="#ffc531"
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {text && (
        <text x="50" y="58" textAnchor="middle" fontSize="21" fill={INK} fontFamily="'Lilita One', sans-serif">
          {text}
        </text>
      )}
    </svg>
  );
}

/** Two gloves trading punches into an impact star. */
export function PunchLoader({ label = 'Warming up…', full = false }: { label?: string; full?: boolean }) {
  return (
    <div className={`punch${full ? ' full' : ''}`} role="status">
      <div className="punch-stage">
        <Glove className="punch-l" />
        <Burst className="punch-hit" text="POW!" />
        <div className="punch-r">
          <Glove color="#2f6bff" />
        </div>
      </div>
      <div className="punch-label">{label}</div>
    </div>
  );
}

export function HeroArt() {
  return (
    <div className="hero-art" aria-hidden>
      <Burst className="hero-burst" />
      <Glove className="hero-glove one" />
      <div className="hero-glove two">
        <Glove color="#2f6bff" />
      </div>
      <span className="spark s1">✦</span>
      <span className="spark s2">✦</span>
      <span className="spark s3">✦</span>
    </div>
  );
}

const PATHS = {
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  discover: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 5 5',
  match: 'M13 2 4 14h7l-1 8 9-12h-7z',
  crew: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10c0-4 3-7 7-7s7 3 7 7M17 11a3 3 0 1 0-1-6M18 14c3 1 4 3 4 6',
  events: 'M7 3h10v6a5 5 0 0 1-10 0zM7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5M12 14v4M7 21h10',
  profile: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm-9 10c0-5 4-7 9-7s9 2 9 7',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  timer: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 4v4l3 2M9 2h6',
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Bell() {
  const unread = useContext(UnreadContext);
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="btn sm bell"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      onClick={() => navigate('/notifications')}
    >
      <Icon name="bell" />
      {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
  );
}

export function ThemeButton() {
  const [theme, setTheme] = useState(currentTheme);
  return (
    <button
      type="button"
      className="btn sm theme-btn"
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => {
        const next = theme === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        setTheme(next);
      }}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
