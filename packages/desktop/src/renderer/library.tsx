import { useState } from 'react';

import type { AppState, HistoryItem, View } from '../shared/types.js';
import { keys, saymd } from './api.js';
import { Markdown } from './markdown.js';

export function Library({ state, item, toast, go }: { state: AppState; item?: HistoryItem; toast: (t: string) => void; go: (v: View, s?: string) => void }) {
  const [tab, setTab] = useState<'spec' | 'source' | 'transcript'>('spec');
  const [draft, setDraft] = useState<string | null>(null);
  if (!item) {
    return (
      <div className="empty">
        <h1>Press <kbd className="big">{keys(state.settings.shortcuts.record) || 'New recording'}</kbd> and speak.</h1>
        <p>Say what you want built, like you would to a colleague. Press it again when you’re done. The result lands in your repo and on your clipboard.</p>
        <p className="muted">You can also drop an audio file here.</p>
      </div>
    );
  }
  const place = item.file ? (item.repo && item.file.startsWith(item.repo) ? item.file.slice(item.repo.length + 1) : item.file.replace(/^\/(Users|home)\/[^/]+/, '~')) : 'Not saved to a file';
  const save = async () => {
    const { file } = (await saymd.call('editItem', item.id, draft!)) as { file: boolean };
    setDraft(null);
    toast(file ? `Saved to ${place}` : item.file ? 'Saved here. The file has changed since, so it was left alone.' : 'Saved');
  };
  return (
    <article className="doc">
      <header className="doc-head">
        <div>
          <h1>{item.title}</h1>
          <p className="muted">
            {item.actionName} · {Math.round(item.durationSeconds)} s
            {item.provider === 'local' ? ' · transcribed on this Mac' : ` · ${state.providers.find((p) => p.id === item.provider)?.name ?? item.provider}, about $${item.costUsd.toFixed(3)}`}
          </p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => void saymd.call('copyItem', item.id).then(() => toast('Copied'))}>Copy</button>
          {item.file && <button className="btn" onClick={() => void saymd.call('revealItem', item.id)}>Show in Finder</button>}
          <button className="btn" onClick={() => setDraft(draft === null ? item.markdown : null)}>{draft === null ? 'Edit' : 'Stop editing'}</button>
        </div>
      </header>

      {item.draft && draft === null && (
        <div className="callout">
          <p><strong>This is a draft.</strong> Paste it into Claude Code, Cursor or ChatGPT and your agent turns it into the finished spec.</p>
          <button className="btn small" onClick={() => go('settings', 'models')}>Get finished specs with an API key</button>
        </div>
      )}

      <div className="terminal">
        <div className="terminal-head">
          <span className="path" title={item.file ?? ''}>{place}</span>
          {draft === null && (
            <span className="tabs" role="tablist">
              {(item.draft ? (['spec', 'source'] as const) : (['spec', 'source', 'transcript'] as const)).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                  {t === 'spec' ? (item.draft ? 'Draft' : 'Spec') : t === 'source' ? 'Markdown' : 'Transcript'}
                </button>
              ))}
            </span>
          )}
        </div>
        {draft !== null ? (
          <>
            <textarea aria-label="Markdown" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && void save()} />
            <div className="terminal-foot">
              <button className="btn primary small" onClick={() => void save()}>Save changes</button>
              <span>⌘↩</span>
            </div>
          </>
        ) : tab === 'spec' ? (
          <div className="terminal-body">
            {item.draft ? (
              <>
                <p className="said">{item.raw}</p>
                <p className="hint">The copied text also tells your agent how to write the spec. See it under Markdown.</p>
              </>
            ) : (
              <Markdown text={item.markdown} />
            )}
          </div>
        ) : (
          <pre className="terminal-body">{tab === 'source' ? item.markdown : item.raw}</pre>
        )}
      </div>

      <footer className="doc-foot">
        <div className="locked">
          <span className="muted">With Pro:</span>
          {['Split into tasks', 'Review for gaps', 'Continue by voice'].map((name) => (
            <button key={name} className="btn small ghost" onClick={() => go('plan')}>{name}</button>
          ))}
        </div>
        <button className="btn small ghost danger" onClick={() => void saymd.call('deleteItem', item.id).then(() => toast('Removed from saymd. The file in your repo stays.'))}>Remove from list</button>
      </footer>
    </article>
  );
}
