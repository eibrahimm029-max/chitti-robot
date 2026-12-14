// The design used #hash routes. The Next.js app uses real paths.
export function toPath(h) {
  const s = String(h).replace(/^#/, '');
  if (s === 'home' || s === '') return '/';
  if (s.startsWith('tool-')) return '/tool/' + s.slice(5);
  if (s.startsWith('bos-')) return '/business-os/' + s.slice(4);
  return '/' + s;
}

export function toolHref(tool) {
  return tool.href ? toPath(tool.href) : '/tool/' + tool.id;
}
