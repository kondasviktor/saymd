import { useEffect, useState } from 'react';

export interface PaletteItem {
  name: string;
  hint: string;
  run: () => void;
}

export function Palette({ items, close }: { items: PaletteItem[]; close: () => void }) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = items.filter((i) => words.every((w) => i.name.toLowerCase().includes(w)));
  useEffect(() => setAt(0), [query]);
  const run = (i: PaletteItem | undefined) => {
    if (!i) return;
    close();
    i.run();
  };
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-label="Commands">
        <input
          autoFocus
          placeholder="Type a command"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            else if (e.key === 'ArrowDown') setAt((n) => Math.min(found.length - 1, n + 1));
            else if (e.key === 'ArrowUp') setAt((n) => Math.max(0, n - 1));
            else if (e.key === 'Enter') run(found[at]);
            else return;
            e.preventDefault();
          }}
        />
        <div className="palette-list">
          {found.map((i, n) => (
            <button key={i.name} className={n === at ? 'row on' : 'row'} onMouseMove={() => setAt(n)} onClick={() => run(i)}>
              <span>{i.name}</span>
              <span className="row-sub">{i.hint}</span>
            </button>
          ))}
          {!found.length && <p className="muted pad">No command matches.</p>}
        </div>
      </div>
    </div>
  );
}
