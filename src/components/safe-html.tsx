/**
 * Shows an email body inside a sandboxed iframe: no scripts, no same-origin access,
 * so HTML from outside senders can't touch the dashboard.
 */
export function SafeHtml({ html }: { html: string }) {
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{font:14px/1.6 system-ui,sans-serif;color:#1c1917;margin:0;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{border-left:3px solid #ddd;margin:8px 0;padding-left:10px;color:#666}</style></head><body>${html}</body></html>`;
  return <iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} className="h-[50vh] w-full" title="Message" />;
}
