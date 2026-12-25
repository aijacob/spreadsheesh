// Wraps a packed workbook in one self-contained page.
import { RUNTIME, RUNTIME_HASH, CSS } from './bundle.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** JSON that cannot close its own script tag or start a comment. */
export const safeJson = (o) => JSON.stringify(o).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '');
const luma = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/** The browser allows exactly one script, by its fingerprint, and no connection at all. */
export const CSP = `default-src 'none'; script-src '${RUNTIME_HASH}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'`;

export const buildHtml = (data, look = {}) => {
  const theme = ['light', 'dark', 'auto'].includes(look.theme) ? look.theme : 'light', accent = isColor(look.accent) ? look.accent.toLowerCase() : '#1238d6', title = data.title || data.outputs[0]?.label || 'Calculator';
  // Pale colours stay as chosen for lines, but never carry white text.
  const style = `:root{--accent:${accent};--on:${luma(accent) > 0.4 ? '#171a21' : '#fff'}}`;
  const text = `Work out ${data.outputs.slice(0, 3).map((f) => f.label.toLowerCase()).join(', ')} from ${data.inputs.slice(0, 5).map((f) => f.label.toLowerCase()).join(', ')}.`;
  return `<!doctype html>
<html lang="en" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${esc(CSP)}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="spreadsheesh">
<title>${esc(title)}</title>
<meta name="description" content="${esc(text)}">
<style>${CSS}${style}</style>
</head>
<body>
<main id="app"><h1>${esc(title)}</h1><noscript>This calculator needs JavaScript.</noscript></main>
<script type="application/json" id="data">${safeJson({ ...data, look: { chart: look.chart !== false, share: look.share !== false, credit: look.credit !== false } })}</script>
<script>${RUNTIME}</script>
</body>
</html>
`;
};
/** What to paste into another website. The script only sets the height of its own frame. */
export const embedCode = (url, title) => `<iframe src="${esc(url)}" title="${esc(title)}" style="width:100%;border:0;height:640px" loading="lazy"></iframe>
<script>addEventListener("message",function(e){if(e.data&&e.data.type==="spreadsheesh:height")document.querySelectorAll("iframe").forEach(function(f){if(f.contentWindow===e.source)f.style.height=Math.min(+e.data.height||640,6000)+"px"})})</script>`;
