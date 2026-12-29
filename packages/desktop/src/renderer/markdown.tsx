import type { ReactNode } from 'react';

/** Just the Markdown saymd writes: frontmatter, headings, lists, checkboxes, code and bold. Never raw HTML. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code>
    : part.startsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong>
    : part
  );
}

export function Markdown({ text }: { text: string }) {
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: ReactNode[] } | undefined;
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{inline(para.join(' '))}</p>);
    if (list) out.push(list.ordered ? <ol key={out.length}>{list.items}</ol> : <ul key={out.length}>{list.items}</ul>);
    para = [];
    list = undefined;
  };
  for (const line of body.split(/\r?\n/)) {
    const heading = /^(#{1,4}) (.+)/.exec(line);
    const item = /^\s*(?:([-*])|(\d+)\.) (?:\[([ xX])\] )?(.*)/.exec(line);
    if (heading) {
      flush();
      const Tag = heading[1].length <= 2 ? 'h3' : 'h4';
      out.push(<Tag key={out.length}>{inline(heading[2])}</Tag>);
    } else if (item) {
      const ordered = Boolean(item[2]);
      if (para.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, items: [] };
      list.items.push(
        <li key={list.items.length} className={item[3] ? 'check' : undefined}>
          {item[3] && <span className="box" aria-hidden="true">{item[3] === ' ' ? '' : '✓'}</span>}
          {inline(item[4])}
        </li>
      );
    } else if (!line.trim()) flush();
    else {
      if (list) flush();
      para.push(line.trim());
    }
  }
  flush();
  return <div className="md">{out}</div>;
}
