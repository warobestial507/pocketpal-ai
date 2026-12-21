const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Local standalone document. Only http(s) anchors, never remote images or scripts. */
export function exportHtml(text: string): string {
  let code = false;
  const lines = text.split('\n').map(line => {
    if (/^\s*```/.test(line)) {
      code = !code;
      return code ? '<pre><code>' : '</code></pre>';
    }
    if (code) return esc(line) + '\n';
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const body = heading ? heading[2] : line;
    const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^\s<>"')]+)\)|<(https?:\/\/[^\s<>"']+)>|(https?:\/\/[^\s<>"']+)|\*\*([^*]+)\*\*|`([^`]+)`/g;
    let result = '';
    let end = 0;
    for (const m of body.matchAll(pattern)) {
      const start = m.index ?? 0;
      result += esc(body.slice(end, start));
      const url = m[2] || m[3] || m[4];
      if (url) result += '<a rel="noreferrer noopener" href="' + esc(url) + '">' + esc(m[1] || url) + '</a>';
      else if (m[5]) result += '<strong>' + esc(m[5]) + '</strong>';
      else result += '<code>' + esc(m[6]) + '</code>';
      end = start + m[0].length;
    }
    result += esc(body.slice(end));
    if (heading) return '<h' + heading[1].length + '>' + result + '</h' + heading[1].length + '>';
    return result ? '<div>' + result + '</div>' : '<div class="gap"></div>';
  });
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>PocketPal</title><style>body{font:16px/1.6 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:780px;overflow-wrap:anywhere}a{color:#1759a8}pre{white-space:pre-wrap;background:#eee;padding:1rem}code{font-family:monospace}.gap{height:1em}h1,h2,h3{line-height:1.3}@media print{body{margin:0}}</style></head><body>' + lines.join('') + (code ? '</code></pre>' : '') + '</body></html>';
}
