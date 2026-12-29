import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { FREE_MAX_SECONDS, type AppState, type View } from '../shared/types.js';
import { keys, saymd } from './api.js';
import { processDropped } from './decode.js';
import { Library } from './library.js';
import { Onboarding } from './onboarding.js';
import { Palette, type PaletteItem } from './palette.js';
import { Plan } from './plan.js';
import { Settings } from './settings.js';

function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>('library');
  const [section, setSection] = useState('general');
  const [selected, setSelected] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState('');
  const newest = useRef<string | undefined>(undefined);

  useEffect(() => {
    void saymd.call('getState').then((s) => setState(s as AppState));
    const offState = saymd.onState(setState);
    const offNav = saymd.onNavigate((to) => {
      setView(to.view);
      if (to.view === 'library' && to.section) setSelected(to.section);
      if (to.view === 'settings' && to.section) setSection(to.section);
    });
    return () => {
      offState();
      offNav();
    };
  }, []);

  // A new result selects itself.
  useEffect(() => {
    const first = state?.history[0]?.id;
    if (newest.current !== undefined && first && first !== newest.current) setSelected(first);
    newest.current = first ?? '';
  }, [state?.history]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const go = useCallback((v: View, s?: string) => {
    setView(v);
    if (s) setSection(s);
  }, []);

  const commands = useMemo((): PaletteItem[] => {
    if (!state) return [];
    const sc = state.settings.shortcuts;
    return [
      { name: 'Record a spec', hint: keys(sc.record), run: () => void saymd.call('toggleRecording', 'spec') },
      { name: 'Record a feature spec', hint: keys(sc['action:feature']), run: () => void saymd.call('toggleRecording', 'feature') },
      { name: 'Record a bug report', hint: keys(sc['action:bug']), run: () => void saymd.call('toggleRecording', 'bug') },
      { name: 'Record a plan', hint: keys(sc['action:plan']), run: () => void saymd.call('toggleRecording', 'plan') },
      ...state.settings.customActions.map((a) => ({ name: `Record: ${a.name}`, hint: keys(sc[`action:${a.id}`]), run: () => void saymd.call('toggleRecording', a.id) })),
      ...state.settings.repos.map((r) => ({ name: `Switch to ${r.split('/').pop()}`, hint: 'Repo', run: () => void saymd.call('updateSettings', { currentRepo: r }) })),
      { name: 'Add a repo', hint: '', run: () => void saymd.call('addRepo') },
      { name: 'Open shortcuts and actions', hint: 'Settings', run: () => go('settings', 'shortcuts') },
      { name: 'Open models and keys', hint: 'Settings', run: () => go('settings', 'models') },
      { name: 'See plans', hint: '', run: () => go('plan') },
    ];
  }, [state, go]);

  if (!state) return <div className="boot" />;
  if (!state.settings.onboarded) return <Onboarding state={state} />;

  const item = state.history.find((h) => h.id === selected) ?? state.history[0];
  const recording = state.hud.phase === 'recording' || state.hud.phase === 'starting';
  const busy = state.hud.phase === 'transcribing' || state.hud.phase === 'structuring';

  return (
    <div
      className="shell"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.relatedTarget === null && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) void processDropped(file).then((problem) => problem && setToast(problem));
      }}
    >
      <aside className="side">
        <div className="brand">saymd</div>
        <button className="btn primary record" disabled={busy} onClick={() => void saymd.call('toggleRecording', null)}>
          <span>{recording ? 'Stop recording' : busy ? 'Working…' : 'New recording'}</span>
          <kbd>{keys(state.settings.shortcuts.record)}</kbd>
        </button>
        <label className="field small">
          <span>Save to</span>
          <select
            value={state.settings.currentRepo ?? ''}
            onChange={(e) => (e.target.value === '+' ? void saymd.call('addRepo') : void saymd.call('updateSettings', { currentRepo: e.target.value || null }))}
          >
            {state.settings.repos.map((r) => <option key={r} value={r}>{r.split('/').pop()}</option>)}
            <option value="">~/saymd (no repo)</option>
            <option value="+">Add a repo…</option>
          </select>
        </label>
        <nav className="list" aria-label="Results">
          {state.history.map((h) => (
            <button
              key={h.id}
              className={view === 'library' && item?.id === h.id ? 'row on' : 'row'}
              aria-current={view === 'library' && item?.id === h.id}
              onClick={() => {
                setSelected(h.id);
                setView('library');
              }}
            >
              <span className="row-title">{h.title}</span>
              <span className="row-sub">{h.actionName} · {when(h.createdAt)}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <button className={view === 'settings' ? 'row on' : 'row'} onClick={() => go('settings')}>Settings</button>
          <button className={view === 'plan' ? 'row on' : 'row'} onClick={() => go('plan')}>Free plan <span className="tag">See Pro</span></button>
        </div>
      </aside>
      <main className="content" key={`${view}-${view === 'settings' ? section : ''}`}>
        {view === 'library' && <Library key={item?.id ?? 'empty'} state={state} item={item} toast={setToast} go={go} />}
        {view === 'settings' && <Settings state={state} section={section} setSection={setSection} toast={setToast} go={go} />}
        {view === 'plan' && <Plan />}
      </main>
      {dragging && <div className="drop">Drop the audio file. Free handles up to {FREE_MAX_SECONDS} seconds.</div>}
      {palette && <Palette items={commands} close={() => setPalette(false)} />}
      <div className="toast" role="status" data-on={toast ? '' : undefined}>{toast}</div>
    </div>
  );
}

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

createRoot(document.getElementById('root')!).render(<App />);
