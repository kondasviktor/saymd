import { saymd } from './api.js';

const FEATURES = [
  ['Split into tasks', 'One long recording becomes ordered task files in .ai/tasks/.', 'split'],
  ['Grounded in your repo', 'Specs use your real files, database schema and AGENTS.md.', 'ground'],
  ['Continue by voice', 'Add to an existing spec by speaking.', 'continue'],
  ['Review for gaps', 'Finds what a spec leaves open before your agent starts.', 'review'],
  ['Speak one language, write another', 'Speak Hungarian and get an English spec.', 'out'],
  ['Recordings up to 10 minutes', 'And audio files up to 20 minutes.', 'length'],
  ['MCP server', 'Claude Code, Codex and Cursor pick up the tasks themselves.', 'mcp'],
  ['Unlimited custom actions', 'A shortcut for every prompt you repeat.', 'actions'],
] as const;

export function Plan() {
  return (
    <div className="page">
      <h1>You’re on Free</h1>
      <p className="lead">Unlimited recordings of up to 60 seconds, transcribed on this Mac. Pro adds:</p>
      <dl className="features">
        {FEATURES.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="callout">This is a test version. Pro works in the saymd CLI today. Activation in this app comes in a later version.</p>
      <div className="plans">
        <section>
          <h2>Pro Local</h2>
          <p className="price">€49 <span>once</span></p>
          <p>Everything above, on your machine with your own LLM key. One licence for the app and the CLI, with 12 months of updates.</p>
          <button className="btn primary" onClick={() => void saymd.call('openPricing', 'plan_local')}>Get Pro Local</button>
        </section>
        <section>
          <h2>Pro Cloud</h2>
          <p className="price">€9 <span>a month, or €79 a year</span></p>
          <p>Everything in Pro Local, plus the Telegram inbox: send a voice note from your phone and find the spec here.</p>
          <button className="btn" onClick={() => void saymd.call('openPricing', 'plan_cloud')}>Get Pro Cloud</button>
        </section>
      </div>
    </div>
  );
}
