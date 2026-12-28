// ink.help(): docs/agent.md, a topic at a time. The same page gives
// `python dryfit.py --welcome` (dryfit.py reads it the same way), so the three say the
// same thing. A topic is "### id: title", one line with its main calls, then the
// details. Pure logic: node --test tests/help.test.mjs
export function topics(md) {
  const part = md.replace(/\r/g, '').split('\n## Topics\n')[1] || '';
  return part.split(/^### /m).slice(1).map((t) => {
    const [head, line, ...rest] = t.trim().split('\n'), i = head.indexOf(':');
    return { id: head.slice(0, i), title: head.slice(i + 1).trim(), line, text: [line, ...rest].join('\n') };
  });
}

// no topic: the list. A topic, or the name of a call ('swap', 'ink.swap'): its topic
export function help(md, what) {
  const all = topics(md);
  if (!what) return `${all.map((t) => `${t.id}: ${t.line}`).join('\n')}\n\nDetails: ink.help('${all[0].id}'), or the name of a call.`;
  const name = String(what).trim().replace(/^ink\./, '').replace(/\(.*$/, ''), call = `ink.${name}(`;
  const t = all.find((x) => x.id === name) || all.find((x) => x.line.includes(call)) || all.find((x) => x.text.includes(call));
  if (!t) throw new Error(`no help on ${what} (topics: ${all.map((x) => x.id).join(', ')})`);
  return `${t.title}\n${t.text}`;
}
