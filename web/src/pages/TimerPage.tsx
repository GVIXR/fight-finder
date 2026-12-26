import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Glove } from '../fx';

/** Boxing round timer with bell and vibration; runs entirely on the device. */
export default function TimerPage() {
  const navigate = useNavigate();
  const [rounds, setRounds] = useState(3);
  const [work, setWork] = useState(180);
  const [rest, setRest] = useState(60);
  const [state, setState] = useState({ round: 1, resting: false, left: 180 });
  const [running, setRunning] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const endsAt = useRef(0);

  function bell(times: number) {
    navigator.vibrate?.(Array(times).fill([220, 120]).flat());
    const ctx = audio.current;
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.4, ctx.currentTime + i * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.35 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.35);
      osc.stop(ctx.currentTime + i * 0.35 + 0.3);
    }
  }

  useEffect(() => {
    if (!running) return;
    // Wall-clock based, so a throttled background tab does not drift.
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      if (left > 0) {
        setState((s) => (s.left === left ? s : { ...s, left }));
        return;
      }
      if (!state.resting && state.round >= rounds) {
        bell(3);
        setRunning(false);
        setState({ round: 1, resting: false, left: work });
        return;
      }
      const next = state.resting
        ? { round: state.round + 1, resting: false, left: work }
        : { round: state.round, resting: true, left: rest };
      bell(next.resting ? 2 : 1);
      endsAt.current = Date.now() + next.left * 1000;
      setState(next);
    }, 200);
    return () => clearInterval(id);
  }, [running, state.round, state.resting, rounds, work, rest]);

  function toggle() {
    if (!running) {
      audio.current ??= new AudioContext();
      void audio.current.resume();
      endsAt.current = Date.now() + state.left * 1000;
      bell(1);
    }
    setRunning(!running);
  }

  function reset(nextWork = work) {
    setRunning(false);
    setState({ round: 1, resting: false, left: nextWork });
  }

  const total = state.resting ? rest : work;
  const picker = (label: string, value: number, options: number[], set: (v: number) => void, show: (v: number) => string) => (
    <div className="field">
      <label>{label}</label>
      <div className="chip-row">
        {options.map((o) => (
          <button key={o} className={`chip${value === o ? ' on' : ''}`} onClick={() => set(o)}>
            {show(o)}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="page">
      <div className="topbar">
        <button className="btn sm" onClick={() => navigate(-1)}>←</button>
        <div className="brand">Round timer</div>
        <span className="badge">{state.round}/{rounds}</span>
      </div>

      <div className={`timer-dial${state.resting ? ' rest' : ''}${running ? ' running' : ''}`} style={{ ['--pct' as string]: (state.left / total) * 100 }}>
        <div>
          <Glove className="timer-glove" />
          <div className="timer-time">
            {Math.floor(state.left / 60)}:{String(state.left % 60).padStart(2, '0')}
          </div>
          <div className="timer-phase">{state.resting ? 'Rest' : running ? 'Fight!' : 'Ready'}</div>
        </div>
      </div>

      <div className="split">
        <button className="btn primary block" onClick={toggle}>{running ? 'Pause' : 'Start'}</button>
        <button className="btn block" onClick={() => reset()}>Reset</button>
      </div>

      <div className="card mt16">
        {picker('Rounds', rounds, [3, 5, 8, 12], (v) => { setRounds(v); reset(); }, String)}
        {picker('Round length', work, [60, 120, 180, 300], (v) => { setWork(v); reset(v); }, (v) => `${v / 60} min`)}
        {picker('Rest', rest, [30, 60, 90], setRest, (v) => `${v}s`)}
      </div>
    </div>
  );
}
