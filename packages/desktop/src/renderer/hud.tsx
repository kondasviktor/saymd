import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { FREE_MAX_SECONDS, IDLE_HUD, WARN_AT_SECONDS, type Hud } from '../shared/types.js';
import { saymd } from './api.js';
import { listenForCapture } from './capture.js';

const BARS = 28;
let pushLevel: (peak: number) => void = () => undefined;
listenForCapture((peak) => pushLevel(peak));

function Meter() {
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  useEffect(() => {
    pushLevel = (peak) => setLevels((l) => [...l.slice(1), peak]);
    return () => void (pushLevel = () => undefined);
  }, []);
  return (
    <svg className="meter" viewBox={`0 0 ${BARS * 5} 28`} aria-hidden="true">
      {levels.map((v, i) => {
        // Speech peaks sit around 0.05 to 0.5; the square root spreads that over the bar height.
        const h = Math.max(3, Math.min(26, Math.sqrt(v) * 32));
        return <rect key={i} x={i * 5} y={14 - h / 2} width="3" height={h} rx="1.5" />;
      })}
    </svg>
  );
}

function Clock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  const s = Math.min(FREE_MAX_SECONDS, Math.max(0, Math.floor((now - startedAt) / 1000)));
  const left = FREE_MAX_SECONDS - s;
  return (
    <span className={s >= WARN_AT_SECONDS ? 'clock warn' : 'clock'} role="timer">
      {s >= WARN_AT_SECONDS ? `${left} s left` : `0:${String(s).padStart(2, '0')}`}
    </span>
  );
}

const Spinner = () => <span className="spinner" aria-hidden="true" />;

function Panel({ hud }: { hud: Hud }) {
  const where = hud.repoName ? `${hud.actionName} · ${hud.repoName}` : hud.actionName;
  switch (hud.phase) {
    case 'starting':
      return (
        <div className="pill">
          <Spinner />
          <span className="main">Opening the microphone…</span>
          <button onClick={() => saymd.call('cancelRecording')}>Cancel</button>
        </div>
      );
    case 'recording':
      return (
        <div className="pill">
          <span className="dot" aria-hidden="true" />
          <span className="stack">
            <Meter />
            <span className="sub">{where}</span>
          </span>
          {hud.startedAt && <Clock startedAt={hud.startedAt} />}
          <button className="quiet" onClick={() => saymd.call('cancelRecording')}>Cancel</button>
          <button className="strong" onClick={() => saymd.call('stopRecording')}>Done</button>
        </div>
      );
    case 'transcribing':
    case 'structuring':
      return (
        <div className="pill">
          <Spinner />
          <span className="stack">
            <span className="main">{hud.phase === 'transcribing' ? 'Transcribing…' : 'Writing the spec…'}</span>
            <span className="sub">{[where, hud.detail].filter(Boolean).join(' · ')}</span>
          </span>
          <button className="quiet" onClick={() => saymd.call('cancelRecording')}>Cancel</button>
        </div>
      );
    default:
      return (
        <div className={`pill ${hud.phase}`}>
          <span className="stack">
            <span className="main">{hud.message}</span>
            {hud.detail && <span className="sub wrap">{hud.detail}</span>}
            {hud.hitLimit && hud.phase === 'done' && <span className="sub wrap">Stopped at 60 seconds. Pro records up to 10 minutes.</span>}
          </span>
          {hud.hitLimit && <button className="offer" onClick={() => saymd.call('openPricing', 'limit')}>See Pro</button>}
          {hud.canUndo && <button className="quiet" onClick={() => saymd.call('undoSave')}>Undo</button>}
          {hud.canRetry && <button className="strong" onClick={() => saymd.call('retry')}>Retry</button>}
          {hud.itemId && <button onClick={() => saymd.call('openItem', hud.itemId)}>Open</button>}
          {hud.phase !== 'notice' && (
            <button className="close" aria-label="Dismiss" onClick={() => saymd.call('dismissHud')}>×</button>
          )}
        </div>
      );
  }
}

function App() {
  const [hud, setHud] = useState<Hud>(IDLE_HUD);
  const live = useRef<HTMLDivElement>(null);
  useEffect(() => saymd.onHud(setHud), []);
  return (
    <div className="stage" ref={live} role="status">
      {hud.phase !== 'idle' && <Panel hud={hud} />}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
