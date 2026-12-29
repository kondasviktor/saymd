import { useState } from 'react';

import type { AppState } from '../shared/types.js';
import { keys, saymd } from './api.js';
import { KeyForm, ModelRow } from './settings.js';

const STEPS = ['Microphone', 'Speech', 'Folder', 'Try it'];

export function Onboarding({ state }: { state: AppState }) {
  const [step, setStep] = useState(-1);
  const [useKey, setUseKey] = useState(false);
  const next = () => setStep((s) => s + 1);
  const recommended = state.models.find((m) => m.id === state.localModel) ?? state.models[0];
  const done = state.history.length > 0;

  return (
    <div className="welcome">
      <div className="brand">saymd</div>
      <div className="welcome-body">
        {step >= 0 && (
          <ol className="steps" aria-label="Setup">
            {STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} data-done={i < step ? '' : undefined}>{s}</li>)}
          </ol>
        )}

        {step === -1 && (
          <>
            <h1>Say it. Find the spec in your repo.</h1>
            <p className="lead">Press a shortcut in any app, say what you want built, and saymd writes it down as Markdown your coding agent can work from.</p>
            <button className="btn primary large" onClick={next}>Get started</button>
          </>
        )}

        {step === 0 && (
          <>
            <h1>Let saymd hear you</h1>
            <p className="lead">The microphone is on only while you record. macOS shows its orange dot during that time.</p>
            {state.microphone === 'granted' ? (
              <p className="ok">Microphone allowed</p>
            ) : state.microphone === 'denied' ? (
              <>
                <p className="bad">macOS is blocking the microphone for saymd. Turn it on in System Settings, then come back.</p>
                <button className="btn" onClick={() => void saymd.call('openPrivacySettings', 'microphone')}>Open System Settings</button>
              </>
            ) : (
              <button className="btn primary large" onClick={() => void saymd.call('askMicrophone')}>Allow microphone</button>
            )}
            <div className="next"><button className="btn primary" disabled={state.microphone !== 'granted'} onClick={next}>Continue</button></div>
          </>
        )}

        {step === 1 && (
          <>
            <h1>{useKey ? 'Use your own API key' : 'Download the speech model'}</h1>
            <p className="lead">
              {useKey
                ? 'Your audio goes to the provider you choose, and the provider bills you. The key stays on this Mac.'
                : 'Speech is turned into text on this Mac. No account, no key, and your audio never leaves the computer.'}
            </p>
            {useKey ? <KeyForm state={state} /> : <ModelRow state={state} model={recommended} />}
            <button className="link" onClick={() => setUseKey(!useKey)}>{useKey ? 'Use the free local model instead' : 'Use my own API key instead'}</button>
            <div className="next">
              <button className="btn primary" disabled={!state.ready} onClick={next}>Continue</button>
              {!state.ready && <button className="btn ghost" onClick={next}>{state.download?.active ? 'Continue while it downloads' : 'Skip for now'}</button>}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1>Where should specs go?</h1>
            <p className="lead">Choose the repo you’re working on. saymd writes to <code>.ai/prompt.md</code> there and keeps the previous version beside it.</p>
            {state.settings.currentRepo && <p className="ok">{state.settings.currentRepo.split('/').pop()}</p>}
            <button className={state.settings.currentRepo ? 'btn' : 'btn primary large'} onClick={() => void saymd.call('addRepo')}>
              {state.settings.currentRepo ? 'Choose another' : 'Choose a repo'}
            </button>
            <div className="next">
              <button className="btn primary" disabled={!state.settings.currentRepo} onClick={next}>Continue</button>
              {!state.settings.currentRepo && <button className="btn ghost" onClick={next}>No repo, use ~/saymd</button>}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1>{done ? 'That’s all there is to it' : <>Press <kbd className="big">{keys(state.settings.shortcuts.record)}</kbd> and say something</>}</h1>
            <p className="lead">
              {done
                ? 'saymd stays in your menu bar. The shortcut works in every app.'
                : state.ready
                  ? 'For example: “Add a dark mode toggle to the settings page and remember the choice.” Press it again to stop.'
                  : 'The speech model isn’t ready yet. You can finish here and record as soon as it is.'}
            </p>
            {!done && state.ready && <button className="btn large" onClick={() => void saymd.call('toggleRecording', null)}>{state.hud.phase === 'recording' ? 'Stop recording' : 'Record with the mouse'}</button>}
            {done && (
              <div className="setting">
                <div>
                  <div className="setting-title">Paste results into the app you’re in</div>
                  <div className="muted">macOS asks once for Accessibility permission. You can change this in Settings.</div>
                </div>
                <div className="setting-control">
                  {state.settings.paste ? <span className="ok">On</span> : (
                    <button className="btn" onClick={() => void saymd.call('updateSettings', { paste: true }).then(() => saymd.call('askAccessibility'))}>Turn on</button>
                  )}
                </div>
              </div>
            )}
            <div className="next">
              <button className={done ? 'btn primary large' : 'btn'} onClick={() => void saymd.call('updateSettings', { onboarded: true })}>{done ? 'Open saymd' : 'Finish'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
