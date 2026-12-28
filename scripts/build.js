// Bundles the calculator runtime into src/bundle.js and the web app into docs/index.html.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url), rd = (p, enc) => readFileSync(new URL(p, root), enc), text = (p) => rd(p, 'utf8').replace(/\r\n/g, '\n');
const bundle = async (entry, extra = {}) => (await build({ entryPoints: [fileURLToPath(new URL(entry, root))], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, charset: 'ascii', legalComments: 'none', ...extra })).outputFiles[0].text.trim();
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const hash = (s) => `sha256-${createHash('sha256').update(s).digest('base64')}`;
const squeeze = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '');

const runtime = safe(await bundle('src/runtime.js'));
const module = await bundle('src/calculator.js', { format: 'esm' });
writeFileSync(new URL('src/bundle.js', root), `// Made by scripts/build.js from src/runtime.js, src/calculator.js and web/calculator.css. Do not edit.\nexport const MODULE = ${JSON.stringify(module)};\nexport const RUNTIME = ${JSON.stringify(runtime)};\nexport const RUNTIME_HASH = ${JSON.stringify(hash(runtime))};\nexport const CSS = ${JSON.stringify(squeeze(text('web/calculator.css')))};\n`);
console.log(`src/bundle.js ${(runtime.length / 1024).toFixed(0)} KB`);

if (existsSync(new URL('web/index.html', root))) {
  const b64 = (p) => rd(p).toString('base64');
  const samples = [['home-loan.xlsx', 'Home loan'], ['website-quote.xlsx', 'Website quote'], ['day-rate.xlsx', 'Day rate']].map(([name, title]) => ({ name, title, data: b64(`samples/${name}`) }));
  const app = safe(await bundle('web/app.js', { define: { SAMPLES: JSON.stringify(samples) } }));
  const font = (family, file, weight, more = '') => `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64(file)}) format("woff2");font-weight:${weight};font-display:swap;${more}}`;
  const css = squeeze(text('web/style.css')).replace('FONTS{}', () => font('Anybody', 'web/fonts/anybody.woff2', '100 900', 'font-stretch:50% 150%') + font('Hanken Grotesk', 'web/fonts/hanken.woff2', '100 900'));
  // connect-src 'none': this page cannot send a workbook anywhere. The runtime is allowed so the preview frame can run it.
  const csp = `default-src 'none'; script-src '${hash(app)}' '${hash(runtime)}'; style-src 'unsafe-inline'; img-src 'self' data:; font-src data:; frame-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'`;
  const fill = (html, tag, value) => html.replace(`<!--${tag}-->`, () => value);
  let html = text('web/index.html');
  html = fill(html, 'CSP', `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
  html = fill(html, 'ICON', `data:image/svg+xml,${encodeURIComponent(text('assets/mark.svg').trim())}`);
  // The same questions as on the page, in the form search engines and AI assistants read.
  const plain = (q) => q.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim(), page = 'https://aijacob.github.io/spreadsheesh/', { version, description } = JSON.parse(text('package.json'));
  const faq = [...html.matchAll(/<summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p>/g)].map(([, q, a]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(a) } }));
  const author = { '@type': 'Person', name: 'Athul Iyju Jacob', url: 'https://athuliyjujacob.com' };
  const about = { '@type': 'WebApplication', name: 'spreadsheesh', alternateName: 'Excel to web calculator converter', url: page, image: `${page}social.png`, description, softwareVersion: version, applicationCategory: 'BusinessApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, license: 'https://www.apache.org/licenses/LICENSE-2.0', offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, author, sameAs: ['https://github.com/aijacob/spreadsheesh'], featureList: ['Convert Excel to a web calculator', 'Keep Excel formulas working in HTML', 'Compare every formula with the answers saved in the file', 'Embed in WordPress, Elementor, Webflow and Wix', 'Export Excel formulas as a JavaScript function', 'MCP server for AI agents'] };
  html = fill(html, 'DATA', `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [about, { '@type': 'FAQPage', url: page, mainEntity: faq }] }).replace(/</g, '\\u003c')}</script>`);
  html = fill(html, 'STYLE', `<style>${css}</style>`);
  html = fill(html, 'SCRIPT', `<script>${app}</script>`);
  writeFileSync(new URL('docs/index.html', root), html);
  console.log(`docs/index.html ${(html.length / 1024).toFixed(0)} KB`);
}
