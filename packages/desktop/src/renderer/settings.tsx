import { useEffect, useState, type ReactNode } from 'react';

import { COMMANDS, DEFAULT_OUTPUT, FREE_CUSTOM_ACTIONS, type Action, type AppState, type ModelInfo, type PasteStyle, type TemplateId, type View } from '../shared/types.js';
import { keys, saymd } from './api.js';

const SECTIONS = [
  ['general', 'General'],
  ['shortcuts', 'Shortcuts and actions'],
  ['models', 'Models and keys'],
  ['repos', 'Repos'],
  ['help', 'Diagnostics'],
] as const;

const LANGS = 'en hu de fr es it pt nl pl cs sk ro hr sl sr bg el uk ru tr sv da nb fi et lv lt ja ko zh ar he hi id vi th'.split(' ');
const langNames = new Intl.DisplayNames(['en'], { type: 'language' });

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);
const message = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method 'call': (Error: )?/, '');

function Row({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <div className="setting-title">{title}</div>
        {text && <div className="muted">{text}</div>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) {
  return <button className="toggle" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><span /></button>;
}

export function Settings({ state, section, setSection, toast, go }: { state: AppState; section: string; setSection: (s: string) => void; toast: (t: string) => void; go: (v: View) => void }) {
  return (
    <div className="page">
      <h1>Settings</h1>
      <div className="tabs-bar" role="tablist">
        {SECTIONS.map(([id, name]) => <button key={id} role="tab" aria-selected={section === id} onClick={() => setSection(id)}>{name}</button>)}
      </div>
      {section === 'general' && <General state={state} />}
      {section === 'shortcuts' && <Shortcuts state={state} toast={toast} go={go} />}
      {section === 'models' && <Models state={state} />}
      {section === 'repos' && <Repos state={state} />}
      {section === 'help' && <Help state={state} toast={toast} />}
    </div>
  );
}

function General({ state }: { state: AppState }) {
  const s = state.settings;
  const set = (patch: Parameters<typeof saymd.call<'updateSettings'>>[1]) => void saymd.call('updateSettings', patch);
  return (
    <>
      <h2>After a recording</h2>
      <Row title="Save to a file" text={s.currentRepo ? <>In your repo, as <code>{DEFAULT_OUTPUT}</code>. The previous version is kept beside it.</> : <>As a dated file in <code>~/saymd</code>, because no repo is selected.</>}>
        <Toggle label="Save to a file" on={s.save} set={(save) => set({ save })} />
      </Row>
      <Row title="Copy to the clipboard"><Toggle label="Copy to the clipboard" on={s.copy} set={(copy) => set({ copy })} /></Row>
      <Row title="Paste into the app you’re in" text="saymd never presses Return, so you decide when to send.">
        <Toggle
          label="Paste into the app you’re in"
          on={s.paste}
          set={(paste) => {
            set({ paste });
            if (paste && state.accessibility === 'denied') void saymd.call('askAccessibility');
          }}
        />
      </Row>
      {s.paste && state.accessibility === 'denied' && (
        <div className="callout warn">
          <p>macOS needs your permission before saymd can paste. Until then the text is copied, and you press ⌘V.</p>
          <button className="btn small" onClick={() => void saymd.call('openPrivacySettings', 'accessibility')}>Open Accessibility settings</button>
        </div>
      )}
      {s.paste && (
        <Row title="What to paste" text="Terminals always get the file link, because pasted line breaks can run commands.">
          <select value={s.pasteStyle} onChange={(e) => set({ pasteStyle: e.target.value as PasteStyle })} aria-label="What to paste">
            <option value="auto">The full text</option>
            <option value="reference">A link to the file (@{DEFAULT_OUTPUT})</option>
          </select>
        </Row>
      )}
      <h2>Speaking</h2>
      <Row title="Spoken language" text="Set it if saymd often guesses wrong.">
        <select value={s.lang} onChange={(e) => set({ lang: e.target.value })} aria-label="Spoken language">
          <option value="auto">Detect automatically</option>
          {LANGS.map((l) => <option key={l} value={l}>{langNames.of(l)}</option>)}
        </select>
      </Row>
      <h2>App</h2>
      <Row title="Open at login"><Toggle label="Open at login" on={s.launchAtLogin} set={(launchAtLogin) => set({ launchAtLogin })} /></Row>
    </>
  );
}

/** Turns a key press into an Electron accelerator. `code` is used because Option changes `key` on a Mac. */
export function acceleratorOf(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  const c = e.code;
  const key = /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit\d$/.test(c) ? c.slice(5) : /^F\d{1,2}$/.test(c) ? c : ({ Space: 'Space', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/' } as Record<string, string>)[c];
  if (!key) return null;
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean) as string[];
  if (!/^F\d/.test(key) && !(e.ctrlKey || e.altKey || e.metaKey)) return null;
  return [...mods, key].join('+');
}

function ShortcutField({ id, name, state }: { id: string; name: string; state: AppState }) {
  const [listening, setListening] = useState(false);
  const value = state.settings.shortcuts[id];
  useEffect(() => {
    if (!listening) return;
    void saymd.call('pauseShortcuts', true);
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setListening(false);
      const accelerator = e.key === 'Backspace' ? null : acceleratorOf(e);
      if (accelerator === null && e.key !== 'Backspace') return;
      void saymd.call('setShortcut', id, accelerator);
      setListening(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      void saymd.call('pauseShortcuts', false);
    };
  }, [listening, id]);
  return (
    <button className="shortcut" data-on={listening ? '' : undefined} aria-label={`Shortcut for ${name}`} onClick={() => setListening(!listening)} onBlur={() => setListening(false)}>
      {listening ? 'Press keys, or ⌫ to clear' : keys(value) || 'Not set'}
    </button>
  );
}

function Shortcuts({ state, toast, go }: { state: AppState; toast: (t: string) => void; go: (v: View) => void }) {
  const [editing, setEditing] = useState<Omit<Action, 'builtin'> | null>(null);
  const custom = state.settings.customActions;
  const blank = (): Omit<Action, 'builtin'> => ({ id: `a-${Date.now().toString(36)}`, name: '', template: 'default', instruction: '', output: '.ai/pr.md', raw: false });
  return (
    <>
      <h2>Shortcuts</h2>
      <p className="muted">They work in every app. Click one to change it.</p>
      {COMMANDS.map((c) => (
        <Row key={c.id} title={c.name} text={state.shortcutProblems[c.id] && <span className="bad">{state.shortcutProblems[c.id]}</span>}>
          <ShortcutField id={c.id} name={c.name} state={state} />
        </Row>
      ))}
      <h2>Your actions</h2>
      <p className="muted">A shortcut that records with your own instruction and file name. Free includes {FREE_CUSTOM_ACTIONS === 1 ? 'one' : FREE_CUSTOM_ACTIONS}.</p>
      {custom.map((a) => (
        <Row key={a.id} title={a.name} text={state.shortcutProblems[`action:${a.id}`] ? <span className="bad">{state.shortcutProblems[`action:${a.id}`]}</span> : <>Writes <code>{a.output}</code></>}>
          <ShortcutField id={`action:${a.id}`} name={a.name} state={state} />
          <button className="btn small" onClick={() => setEditing({ id: a.id, name: a.name, template: a.template, instruction: a.instruction, output: a.output, raw: a.raw })}>Edit</button>
        </Row>
      ))}
      {!editing && (
        <button className="btn" onClick={() => (custom.length >= FREE_CUSTOM_ACTIONS ? go('plan') : setEditing(blank()))}>
          {custom.length >= FREE_CUSTOM_ACTIONS ? 'Get more actions with Pro' : 'Add an action'}
        </button>
      )}
      {editing && <ActionForm key={editing.id} value={editing} exists={custom.some((c) => c.id === editing.id)} close={() => setEditing(null)} toast={toast} />}
    </>
  );
}

function ActionForm({ value, exists, close, toast }: { value: Omit<Action, 'builtin'>; exists: boolean; close: () => void; toast: (t: string) => void }) {
  const [a, setA] = useState(value);
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await saymd.call('saveAction', a);
      toast(exists ? 'Action saved' : 'Action added. Give it a shortcut above.');
      close();
    } catch (e) {
      setError(message(e));
    }
  };
  return (
    <form className="card" onSubmit={(e) => (e.preventDefault(), void save())}>
      <label className="field"><span>Name</span><input autoFocus value={a.name} placeholder="PR description" onChange={(e) => setA({ ...a, name: e.target.value })} /></label>
      <label className="field"><span>Your instruction</span><textarea rows={3} value={a.instruction} placeholder="Write it as a pull request description with a test plan." onChange={(e) => setA({ ...a, instruction: e.target.value })} /></label>
      <div className="pair">
        <label className="field"><span>Starts from</span>
          <select value={a.raw ? 'raw' : a.template} onChange={(e) => setA(e.target.value === 'raw' ? { ...a, raw: true } : { ...a, raw: false, template: e.target.value as TemplateId })}>
            <option value="default">Spec</option><option value="feature">Feature spec</option><option value="bug">Bug report</option><option value="plan">Plan</option><option value="raw">Transcript only</option>
          </select>
        </label>
        <label className="field"><span>File in your repo</span><input value={a.output} spellCheck={false} onChange={(e) => setA({ ...a, output: e.target.value })} /></label>
      </div>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="actions">
        <button className="btn primary" type="submit">{exists ? 'Save action' : 'Add action'}</button>
        <button className="btn ghost" type="button" onClick={close}>Cancel</button>
        {exists && <button className="btn ghost danger" type="button" onClick={() => void saymd.call('deleteAction', a.id).then(close)}>Delete action</button>}
      </div>
    </form>
  );
}

const MODEL_TEXT: Record<string, [string, string]> = {
  'whisper-large-v3-turbo': ['Whisper Turbo', 'Recommended. Fast, 99 languages.'],
  'whisper-large-v3': ['Whisper Large', 'A little more accurate in harder languages. Slower.'],
  'whisper-small': ['Whisper Small', 'Smallest download. Best for English and major languages.'],
};

export function ModelRow({ state, model, choose = false }: { state: AppState; model: ModelInfo; choose?: boolean }) {
  const [name, text] = MODEL_TEXT[model.id] ?? [model.id, model.note];
  const d = state.download?.modelId === model.id ? state.download : null;
  const inUse = state.localModel === model.id;
  return (
    <div className="setting">
      <div className="grow">
        <div className="setting-title">{name} <span className="muted">{size(model.bytes)}</span></div>
        <div className="muted">{text}</div>
        {d && !model.installed && (
          <div className="progress">
            <progress value={d.received} max={d.total} aria-label={`Downloading ${name}`} />
            <span>{d.active ? `${size(d.received)} of ${size(d.total)}` : <span className="bad">{d.error}</span>}</span>
          </div>
        )}
      </div>
      <div className="setting-control">
        {model.installed ? (
          <>
            {inUse || !choose ? <span className="ok">{choose ? 'In use' : 'Ready'}</span> : <button className="btn small" onClick={() => void saymd.call('setLocalModel', model.id)}>Use this one</button>}
            {choose && <button className="btn small ghost danger" onClick={() => void saymd.call('removeModel', model.id)}>Remove</button>}
          </>
        ) : d?.active ? (
          <button className="btn small" onClick={() => void saymd.call('cancelDownload')}>Pause</button>
        ) : (
          <button className={choose ? 'btn small' : 'btn primary'} disabled={Boolean(state.download?.active)} onClick={() => void saymd.call('downloadModel', model.id)}>{d ? 'Continue' : `Download ${size(model.bytes)}`}</button>
        )}
      </div>
    </div>
  );
}

export function KeyForm({ state }: { state: AppState }) {
  const [id, setId] = useState('groq');
  const [key, setKey] = useState('');
  const provider = state.providers.find((p) => p.id === id);
  return (
    <form className="keyform" onSubmit={(e) => {
      e.preventDefault();
      if (!key.trim()) return;
      void saymd.call('setKey', id, key).then(() => setKey(''));
    }}>
      <select value={id} onChange={(e) => setId(e.target.value)} aria-label="Provider">
        {state.providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.hasKey ? ' (key saved)' : ''}</option>)}
      </select>
      <input type="password" value={key} autoComplete="off" spellCheck={false} aria-label={`${provider?.name} API key`} placeholder={provider?.hasKey ? 'Replace the saved key' : 'Paste your API key'} onChange={(e) => setKey(e.target.value)} />
      <button className="btn primary" type="submit" disabled={!key.trim()}>Save key</button>
    </form>
  );
}

function Models({ state }: { state: AppState }) {
  const withKeys = state.providers.filter((p) => p.hasKey);
  return (
    <>
      <h2>Speech to text</h2>
      <Row title="Transcribe with" text={state.provider !== 'auto' && state.provider !== state.activeProvider ? 'No key is saved for that provider, so saymd uses another.' : undefined}>
        <select value={state.provider} onChange={(e) => void saymd.call('setProvider', e.target.value)} aria-label="Transcribe with">
          <option value="auto">Automatic ({state.activeProvider === 'local' ? 'this Mac' : state.providers.find((p) => p.id === state.activeProvider)?.name})</option>
          <option value="local">This Mac (Whisper, free)</option>
          {withKeys.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Row>
      <h3>On this Mac</h3>
      {state.models.map((m) => <ModelRow key={m.id} state={state} model={m} choose />)}
      <h2>API keys</h2>
      <p className="muted">Optional. With a key from {state.providers.filter((p) => p.writesSpecs).map((p) => p.name).join(', ')}, saymd writes the finished spec itself. Keys stay on this Mac and are shared with the saymd CLI. Keys set only in your terminal’s <code>.zshrc</code> can’t be seen here.</p>
      <KeyForm state={state} />
      {withKeys.map((p) => (
        <Row key={p.id} title={p.name} text={p.writesSpecs ? 'Transcribes and writes specs' : 'Transcribes only'}>
          <button className="btn small ghost danger" onClick={() => void saymd.call('setKey', p.id, '')}>Remove key</button>
        </Row>
      ))}
      <h2>Who writes the spec</h2>
      <Row title={state.activeStructure === 'llm' ? 'saymd, with your API key' : 'Your coding agent, from a draft'} text={state.activeStructure === 'llm' ? 'You get the finished spec.' : 'saymd saves the transcript with instructions. Claude Code, Cursor or ChatGPT finishes it.'}>
        <select value={state.structure} onChange={(e) => void saymd.call('setStructure', e.target.value as 'auto')} aria-label="Who writes the spec">
          <option value="auto">Automatic</option>
          <option value="llm">saymd, with my key</option>
          <option value="agent">Always my coding agent</option>
        </select>
      </Row>
    </>
  );
}

function Repos({ state }: { state: AppState }) {
  const { repos, currentRepo } = state.settings;
  return (
    <>
      <h2>Repos</h2>
      <p className="muted">Results go to the selected repo. Without one, they become dated files in <code>~/saymd</code>.</p>
      {repos.map((r) => (
        <Row key={r} title={r.split('/').pop()!} text={r}>
          {r === currentRepo ? <span className="ok">Selected</span> : <button className="btn small" onClick={() => void saymd.call('updateSettings', { currentRepo: r })}>Select</button>}
          <button className="btn small ghost danger" onClick={() => void saymd.call('removeRepo', r)}>Remove</button>
        </Row>
      ))}
      <button className="btn" onClick={() => void saymd.call('addRepo')}>Add a repo</button>
    </>
  );
}

function Help({ state, toast }: { state: AppState; toast: (t: string) => void }) {
  const [report, setReport] = useState('');
  useEffect(() => void saymd.call('diagnostics').then((r) => setReport(r as string)), [state]);
  return (
    <>
      <h2>Diagnostics</h2>
      <p className="muted">Send this with a support request. It holds no keys, no transcripts and no file names.</p>
      <pre className="report">{report}</pre>
      <div className="actions">
        <button className="btn primary" onClick={() => void saymd.call('copyDiagnostics').then(() => toast('Report copied'))}>Copy report</button>
        <button className="btn" onClick={() => void saymd.call('openLink', 'support')}>Email support</button>
        <button className="btn ghost" onClick={() => void saymd.call('openLink', 'github')}>Source code</button>
      </div>
      <p className="credit">saymd {state.version} · Crafted by Viktor @ <button className="link" onClick={() => void saymd.call('openLink', 'vcl')}>Vibe Coder’s Life</button></p>
    </>
  );
}
