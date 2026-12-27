import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UnreadContext } from './notifications';
import { applyTheme, currentTheme } from './theme';

/** Cartoon artwork, punch loader and icons. All inline SVG so it works offline inside the APK. */

const INK = '#14090a';

const MITT = 'M34 27C40 9 82 1 102 19c16 15 16 45 2 58-15 14-52 13-70 0z';

export function Glove({ color = '#ff3b2f', shade = '#b91d12', className }: { color?: string; shade?: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 96" aria-hidden>
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M12 28h22v48H12c-5 0-8-3-8-8V36c0-5 3-8 8-8z" fill="#fff4dc" />
        <path d="M5 45h29M5 59h29" fill="none" stroke={color} strokeWidth="5" />
        <path d="M12 28h22v48H12c-5 0-8-3-8-8V36c0-5 3-8 8-8z" fill="none" />
        <path d={MITT} fill={color} stroke="none" />
        {/* Shadow along the bottom and front, highlight on top: one light from the upper left. */}
        <path d="M34 77c18 13 55 14 70 0 14-13 14-43-2-58 8 20 2 40-14 48-16 9-38 8-54-1z" fill={shade} stroke="none" />
        <path d={MITT} fill="none" />
        <path d="M46 47c0-13 28-17 36-5 7 11-2 22-16 20-8-1-14-3-20-6" fill={color} />
        <path d="M50 18c9-5 21-6 31-3" fill="none" stroke="#fff" strokeWidth="6" />
        <path d="M91 19l3 2" fill="none" stroke="#fff" strokeWidth="6" />
      </g>
    </svg>
  );
}

const BLUE = { color: '#2f6bff', shade: '#1a3fb0' };

export function Burst({ className, text, fill = '#ffc531' }: { className?: string; text?: string; fill?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <polygon
        points="50,2 60,24 82,10 77,35 98,42 79,55 95,76 68,71 66,97 50,78 33,96 31,71 5,77 21,55 2,42 24,35 18,10 40,24"
        fill={fill}
        stroke={INK}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {text && (
        <text x="50" y="58" textAnchor="middle" fontSize="25" fill="#ea3424" stroke={INK} strokeWidth="4" paintOrder="stroke" strokeLinejoin="round" fontFamily="'Lilita One', sans-serif">
          {text}
        </text>
      )}
    </svg>
  );
}

function Bag() {
  return (
    <svg viewBox="0 0 80 170" aria-hidden>
      <g stroke={INK} strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M40 2v24M40 24 18 48M40 24l22 24" fill="none" strokeWidth="8" />
        <path d="M40 2v24M40 24 18 48M40 24l22 24" fill="none" stroke="#fff4dc" strokeWidth="2.5" strokeDasharray="1 5" />
        <rect x="9" y="46" width="62" height="118" rx="15" fill="#ffc531" />
        <path d="M54 48v114h4c7 0 11-5 11-11V59c0-7-4-11-11-11z" fill="#e0940f" stroke="none" />
        <path d="M9 72h62M9 138h62" fill="none" strokeWidth="12" />
        <path d="M11 72h58M11 138h58" fill="none" stroke="#fff4dc" strokeWidth="4" strokeLinecap="butt" />
        <path d="M20 88v24" fill="none" stroke="#fff" strokeWidth="5" />
        <rect x="9" y="46" width="62" height="118" rx="15" fill="none" />
      </g>
    </svg>
  );
}

function Sparks({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round">
        <path d="M12 20l5 9 9 3-8 6 1 10-8-6-9 3 3-9-6-8 10 1z" fill="#fff4dc" />
        <path d="M80 6l4 7 8 2-6 6 1 8-7-4-7 4 1-8-6-6 8-2z" fill="#ffc531" />
        <circle cx="90" cy="58" r="5" fill="#fff" />
        <circle cx="22" cy="78" r="4" fill="#ffc531" />
        <circle cx="66" cy="92" r="5" fill="#fff4dc" />
      </g>
    </svg>
  );
}

/** A one-two on a heavy bag. Each part is its own layer, so only transforms and opacity animate. */
export function PunchLoader({ label = 'Warming up…', full = false }: { label?: string; full?: boolean }) {
  return (
    <div className={`punch${full ? ' full' : ''}`} role="status">
      {full && <div className="punch-logo" aria-hidden>FIGHT<em>FINDER</em></div>}
      <div className="punch-stage" aria-hidden>
        <div className="punch-ring" />
        <div className="punch-bag"><Bag /></div>
        <Burst className="punch-star one" fill="#fff4dc" />
        <div className="punch-glove jab"><i /><Glove {...BLUE} /></div>
        <div className="punch-glove cross"><i /><Glove /></div>
        <Burst className="punch-star two" text="POW!" fill="#fff4dc" />
        <Sparks className="punch-sparks" />
      </div>
      <div className="punch-label">{label}</div>
    </div>
  );
}

/** Touching gloves, the greeting before a round. */
export function HeroArt() {
  return (
    <div className="hero-art" aria-hidden>
      <Burst className="hero-burst" />
      <Sparks className="hero-sparks" />
      <div className="hero-glove one"><Glove /></div>
      <div className="hero-glove two"><Glove {...BLUE} /></div>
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
