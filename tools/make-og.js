#!/usr/bin/env node
// 글마다 공유용 이미지(1200x630)를 만든다: src/assets/og/<slug>.png
// 사용: node tools/make-og.js        (없는 것만 만든다)
//       node tools/make-og.js --all  (전부 다시 만든다)
// 맥의 Chrome이 필요하다. 빌드(build.js)는 이 파일이 있으면 og:image로 쓰고, 없으면 글 사진을 쓴다.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const POSTS = path.join(ROOT, 'src', 'posts');
const OUT = path.join(ROOT, 'src', 'assets', 'og');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const all = process.argv.includes('--all');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const THEMES = [['#F3F2EF', '#141414', '#C8102E'], ['#141414', '#FFF4E6', '#FF4D5E'], ['#C8102E', '#FFFFFF', '#FFF4E6']];

fs.mkdirSync(OUT, { recursive: true });
const files = fs.readdirSync(POSTS).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
let made = 0;
files.forEach((f, i) => {
  const src = fs.readFileSync(path.join(POSTS, f), 'utf8');
  const fm = (src.split('---\n')[1] || '');
  const get = (k) => (new RegExp(`^${k}: (.*)$`, 'm').exec(fm) || [])[1] || '';
  const slug = get('slug');
  if (!slug) return;
  const out = path.join(OUT, `${slug}.png`);
  if (!all && fs.existsSync(out)) return;
  const first = (get('stats').split(';;')[0] || '').split('|').map((x) => x.trim());
  const big = get('coverStat') || first[0] || '';
  const label = get('coverStatCap') || first[1] || '';
  const [bg, fg, ac] = THEMES[i % THEMES.length];
  const title = get('title');
  const size = title.length > 34 ? 46 : title.length > 24 ? 54 : 62;
  const bigSize = big.length > 9 ? 110 : big.length > 6 ? 150 : 190;
  const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,800;0,900;1,900&family=Noto+Sans+KR:wght@500;700;900&family=Noto+Serif+KR:wght@700;900&family=Noto+Serif+SC:wght@900&display=swap">
<style>*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:${bg};color:${fg};font-family:'Noto Sans KR',sans-serif;padding:56px 72px;display:flex;flex-direction:column;justify-content:space-between}
.top{display:flex;justify-content:space-between;align-items:center}
.logo{display:flex;align-items:center;gap:8px;font-family:'Archivo';font-weight:900;font-style:italic;font-size:34px}.logo b{font-family:'Noto Serif SC';font-style:normal;color:${ac};font-size:40px}
.vol{font-family:'Archivo';font-weight:800;font-size:18px;letter-spacing:.14em;opacity:.7}
.big{font-family:'Archivo','Noto Sans KR';font-weight:900;font-size:${bigSize}px;line-height:1;letter-spacing:-.03em;color:${ac};margin:0;white-space:nowrap}
.label{font-size:24px;font-weight:700;margin:14px 0 0;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h1{font-family:'Noto Serif KR';font-weight:900;font-size:${size}px;line-height:1.3;margin:0;letter-spacing:-.02em;word-break:keep-all;text-wrap:balance}
.rule{height:3px;background:${fg};margin-bottom:22px}</style>
<div class="top"><div class="logo"><b>中</b>SIGNAL</div><div class="vol">${esc(get('issue').replace('-', '.'))} · CHINASIGNAL.KR</div></div>
${big ? `<div><p class="big">${esc(big)}</p><p class="label">${esc(label)}</p></div>` : ''}
<div><div class="rule"></div><h1>${esc(title)}</h1></div>`;
  const tmp = path.join(os.tmpdir(), `og-${slug}.html`);
  fs.writeFileSync(tmp, html);
  execFileSync(CHROME, ['--headless', '--hide-scrollbars', `--screenshot=${out}`, '--window-size=1200,630', '--virtual-time-budget=9000', `file://${tmp}`], { stdio: 'ignore' });
  fs.unlinkSync(tmp);
  made++;
  console.log('✓', slug);
});
console.log(`공유 이미지 ${made}개 생성 → src/assets/og/`);
