#!/usr/bin/env node
/* ============================================================
   中SIGNAL 빌드 스크립트 (외부 라이브러리 없음)
   src/ 의 마크다운 글과 JSON 데이터를 읽어 dist/ 에 정적 HTML을 만듭니다.
   실행: node build.js
   ============================================================ */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'dist');

// 폴더 구조(src/posts, src/issues …)와, 모든 파일을 한 폴더에 둔 구조 둘 다 지원합니다.
// GitHub 웹에서 업로드하면 폴더가 사라지는 경우가 있어서입니다.
const NESTED = fs.existsSync(path.join(__dirname, 'src', 'site.json'));
const SRC = NESTED ? path.join(__dirname, 'src') : __dirname;
const NOT_POSTS = ['readme.md', 'about.md'];
const P = {
  site: path.join(SRC, 'site.json'),
  about: path.join(SRC, 'about.md'),
  postsDir: NESTED ? path.join(SRC, 'posts') : SRC,
  issuesDir: NESTED ? path.join(SRC, 'issues') : SRC,
  imagesDir: path.join(SRC, 'images'),
  dailyDir: path.join(SRC, 'daily'),
};

// ---------- 유틸 ----------
const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (rel, content) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // 검색엔진용 대표 주소(canonical): 확장자 없는 주소를 정식 주소로 둔다
  if (typeof content === 'string' && content.includes('<!--CANONICAL-->')) {
    const base = (site.url || '').replace(/\/?$/, '/');
    const page = rel.replace(/\\/g, '/').replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
    const url = base + page;
    content = content.replace('<!--CANONICAL-->', site.url ? `<link rel="canonical" href="${url}">\n<meta property="og:url" content="${url}">` : '');
  }
  fs.writeFileSync(file, content);
};
const copyDir = (from, to) => {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name), b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
};
const splitList = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

// ---------- 프런트매터 ----------
function parsePost(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`프런트매터(--- ---)가 없습니다: ${file}`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i < 1 || line.trim().startsWith('#')) continue;
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  for (const key of ['title', 'slug', 'issue', 'type', 'category']) {
    if (!meta[key]) throw new Error(`'${key}' 항목이 필요합니다: ${path.basename(file)}`);
  }
  meta.tags = splitList(meta.tags);
  meta.keywords = splitList(meta.keywords);
  meta.stats = meta.stats
    ? meta.stats.split(';;').map((s) => { const [v, l] = s.split('|'); return { value: (v || '').trim(), label: (l || '').trim() }; })
    : [];
  meta.read = meta.read || '';
  meta.body = m[2];

  // ---- 자동 썸네일: 비워 둔 항목은 카테고리와 본문에서 채운다 ----
  const cat = catMap[meta.category];
  if (!cat) throw new Error(`category '${meta.category}' 가 site.json 에 없습니다: ${path.basename(file)}`);
  if (!meta.cover) meta.cover = cat.han;
  if (!meta.coverBg) {
    meta.coverBg = cat.color;
    if (!meta.coverFg) meta.coverFg = '#141414';
  }
  // 카드 썸네일 숫자: coverStat 이 없으면 본문 첫 :::stats 의 첫 줄을 쓴다 (coverStat: none 이면 끔)
  meta.autoStat = null;
  if (meta.coverStat === 'none') {
    meta.coverStat = '';
  } else if (!meta.coverStat) {
    const block = meta.body.match(/^:::stats[ \t]*\n([\s\S]*?)\n:::/m);
    const first = block && block[1].split('\n').map((l) => l.trim()).find((l) => l.includes('|') && !l.startsWith('source:'));
    if (first) {
      const [v, t] = first.split('|');
      meta.autoStat = { value: v.trim(), label: (t || '').trim() };
    }
  }
  return meta;
}

// ---------- 마크다운 (필요한 만큼만) ----------
function inline(text) {
  let s = esc(text);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|[^)\s]+)\)/g, (_, t, u) => {
    const ext = /^https?:/.test(u);
    return `<a href="${u}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
  });
  return s;
}

function listHTML(lines, ordered) {
  const tag = ordered ? 'ol' : 'ul';
  const items = lines.map((l) => `<li>${inline(l.replace(/^(\d+\.|-)\s+/, ''))}</li>`).join('');
  return `<${tag}>${items}</${tag}>`;
}

function blockHTML(block) {
  const lines = block.split('\n');
  const first = lines[0];
  if (/^###\s/.test(first)) return `<h3>${inline(first.replace(/^###\s+/, ''))}</h3>`;
  if (/^##\s/.test(first)) {
    const t = first.replace(/^##\s+/, '');
    const n = t.match(/^(\d{2})\s+(.*)$/);
    return n ? `<h2><span class="num">${n[1]}</span>${inline(n[2])}</h2>` : `<h2>${inline(t)}</h2>`;
  }
  if (lines.every((l) => /^>\s?/.test(l))) {
    return `<blockquote><p>${lines.map((l) => inline(l.replace(/^>\s?/, ''))).join('<br>')}</p></blockquote>`;
  }
  if (lines.every((l) => /^-\s/.test(l))) return listHTML(lines, false);
  if (lines.every((l) => /^\d+\.\s/.test(l))) return listHTML(lines, true);
  return `<p>${lines.map(inline).join('<br>')}</p>`;
}

function customBlock(kind, content) {
  const lines = content.split('\n').map((l) => l.trim()).filter(Boolean);
  if (kind === 'summary') {
    return `<div class="summary"><p class="eyebrow">3줄 요약</p>${listHTML(lines, true)}</div>`;
  }
  if (kind === 'stats') {
    const src = lines.find((l) => l.startsWith('source:'));
    const items = lines.filter((l) => !l.startsWith('source:')).map((l) => {
      const [v, t] = l.split('|');
      return `<div class="number"><b>${inline(v.trim())}</b><p>${inline((t || '').trim())}</p></div>`;
    }).join('');
    return `<figure class="stats">${items}${src ? `<figcaption>출처: ${inline(src.replace('source:', '').trim())}</figcaption>` : ''}</figure>`;
  }
  if (kind === 'compare') {
    const src = lines.find((l) => l.startsWith('source:'));
    const cap = lines.find((l) => l.startsWith('title:'));
    const rows = lines.filter((l) => !/^(source|title):/.test(l)).map((l) => l.split('|').map((c) => c.trim()));
    const [head, ...body] = rows;
    return `<figure class="compare">${cap ? `<p class="eyebrow">${inline(cap.replace('title:', '').trim())}</p>` : ''}<div class="compare__wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c, i) => i ? `<td>${inline(c)}</td>` : `<th scope="row">${inline(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>${src ? `<figcaption>출처: ${inline(src.replace('source:', '').trim())}</figcaption>` : ''}</figure>`;
  }
  if (kind === 'checklist') {
    return `<div class="checklist"><p class="eyebrow">MARKETER CHECKLIST</p>${listHTML(lines, false)}</div>`;
  }
  if (kind === 'note') return `<p class="note">${lines.map(inline).join('<br>')}</p>`;
  if (kind === 'refs') return `<div class="refs"><b>참고 자료</b>${listHTML(lines, false)}</div>`;
  return `<div class="${esc(kind)}">${markdown(content)}</div>`;
}

function markdown(src) {
  const out = [];
  const parts = src.split(/^:::(\w+)\s*\n([\s\S]*?)^:::\s*$/m);
  // parts: [text, kind, content, text, kind, content, ...]
  for (let i = 0; i < parts.length; i += 3) {
    const text = parts[i] || '';
    for (const b of text.split(/\n\s*\n/)) if (b.trim()) out.push(blockHTML(b.trim()));
    if (parts[i + 1]) out.push(customBlock(parts[i + 1], parts[i + 2] || ''));
  }
  return out.join('\n');
}

// ---------- 데이터 읽기 ----------
const site = readJSON(P.site);
const catMap = Object.fromEntries(site.categories.map((c) => [c.id, c]));

const posts = fs.readdirSync(P.postsDir)
  .filter((f) => f.endsWith('.md') && !f.startsWith('_') && !NOT_POSTS.includes(f.toLowerCase()))
  .map((f) => parsePost(path.join(P.postsDir, f)))
  .sort((a, b) => (b.issue + (b.date || '')).localeCompare(a.issue + (a.date || '')));

const bySlug = Object.fromEntries(posts.map((p) => [p.slug, p]));
for (const p of posts) {
  if (!catMap[p.category]) throw new Error(`없는 카테고리 '${p.category}' (${p.slug}). site.json의 categories를 확인하세요.`);
}

const issues = fs.readdirSync(P.issuesDir)
  .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
  .map((f) => readJSON(path.join(P.issuesDir, f)))
  .sort((a, b) => b.id.localeCompare(a.id));
const issue = issues[0];
const pick = (slug) => {
  const p = bySlug[slug];
  if (!p) throw new Error(`issues/${issue.id}.json 에서 찾을 수 없는 글: '${slug}'`);
  return p;
};

// ---------- 데일리 (src/daily/YYYY-MM-DD.json, 최신순) ----------
const days = (fs.existsSync(P.dailyDir) ? fs.readdirSync(P.dailyDir) : [])
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .map((f) => {
    const d = readJSON(path.join(P.dailyDir, f));
    const where = `daily/${f}`;
    if (d.date !== f.replace('.json', '')) throw new Error(`${where}: date 가 파일 이름과 다릅니다`);
    if (!Array.isArray(d.items) || !d.items.length) throw new Error(`${where}: items 가 비어 있습니다`);
    d.items.forEach((n, i) => {
      ['field', 'title', 'source', 'url'].forEach((k) => {
        if (!n[k]) throw new Error(`${where} 의 items[${i}]: '${k}' 가 비어 있습니다`);
      });
      if (!/^https?:\/\//.test(n.url)) throw new Error(`${where} 의 items[${i}]: url 은 http(s):// 로 시작해야 합니다`);
      if (n.origin && !['cn', 'kr'].includes(n.origin)) throw new Error(`${where} 의 items[${i}]: origin 은 cn 또는 kr 이어야 합니다`);
    });
    return d;
  })
  .sort((a, b) => b.date.localeCompare(a.date));
const dayLabel = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  const w = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}.${String(d).padStart(2, '0')} (${w})`;
};

// 날짜별 데일리 페이지의 검색용 제목·설명 (2026-12-12~). 첫 기사 제목을 앞에 둔다.
const dayMeta = (d, code) => {
  const pickT = (x) => (code && x[code] && x[code].title) || x.title;
  const [, m, dd] = d.date.split('-');
  const n = d.items.length;
  const first = pickT(d.items[0]);
  const title = code === 'zh' ? `${first}${n > 1 ? ` 等${n}条` : ''} (${m}.${dd} 每日资讯)`
    : code === 'en' ? `${first}${n > 1 ? ` +${n - 1} more` : ''} (${m}.${dd} Daily)`
    : `${first}${n > 1 ? ` 외 ${n - 1}건` : ''} (${m}.${dd} 데일리)`;
  let desc = d.items.map(pickT).join(' · ');
  if (desc.length > 155) desc = desc.slice(0, 154) + '…';
  return { title, desc };
};

const nextMonth = (id) => {
  let [y, m] = id.split('-').map(Number);
  m += 1; if (m > 12) { m = 1; y += 1; }
  return `${y}.${String(m).padStart(2, '0')}`;
};

// ---------- 심볼: 리본 말풍선 中 ----------
// 심볼: design/logo/jungsignal_symbol.svg (일러스트레이터 원본)의 도형을 그대로 옮겼다.
// 기본(빨강)은 원본 색과 그라데이션, 그 밖의 색을 주면 단색으로 그리고 中은 투명하게 뚫어 바탕이 비치게 한다.
const SYM = {
  top: 'M664.18,749.16l-.61,2.46q7.95-1.36,15.89-2.5L664.18,749.16ZM877.29,470.74c-25.13-30.57-66.45-53.95-106.43-53.98l-251.65-.22c-10.43,0-19.36,1.2-29.26,3.42-32.86,7.38-61.55,24.86-84.28,49.76-18.29,20.05-32.51,42.86-41.45,68.59l-31.44,90.51-22.89,68.25-66.73,200.94-22.07,68.84h0c1.54-1.23,168.09-134.23,356.58-193.96l5.22-23.7-149.62-.58c-17.91-.07-30.6-17.83-26.21-34.9l29.15-113.42c3.37-13.1,6.95-25.1,15.95-34.96,10.96-12.01,24.68-17.71,40.8-17.79l16.35-.08,29.77-.17,88.78-.13,21.64-91.15,86.14.02-7.58,32.09-14.76,59.04,110.33.26,21.03,1.1c18.03.95,30.1,16.88,29.82,34.7-.15,9.94-3.09,19.04-5.49,28.81l-15.38,62.69-6.74,27.24q-2.07,8.41-6.3,15.6c65.55-18.77,70.92-33.49,71.28-34.83,0-.07.02-.1.02-.1l8.11-46.95C930.11,577.05,915.13,516.75,877.29,470.74ZM663.57,751.62q7.95-1.36,15.89-2.5l-15.28.04L663.57,751.62Z',
  holes: ['M499.03,705.13c-4.88,0-8.63-4.19-7.48-9.26l5.02-22.28,15.4-59.44c2.58-6.56,7.28-11.53,14.2-13.21h90.41s-23.4,104.06-23.4,104.06L499.03,705.13Z', 'M773.79,693.2c-1.38,5.8-5.69,11.81-11.91,11.81h-87.23s12.3-50.96,12.3-50.96l13.3-53.06,85.69-.02c5.39,0,8.43,6.16,7.27,11.04L773.79,693.2Z'],
  band: 'M911.85,682.73l-5.66,34.22c-4.34,26.23-11.51,50.87-23.71,74.43-27.1,52.31-74.52,90.64-131.62,105.63-23.12,6.08-45.79,8.51-70.01,8.57l-233.98.58c-25.64.06-50.1,4.96-74.65,10.35l-19.58,4.3-39.44,10.64-7.78,1.86-10.72,3.95-12.63,4.2-21.53,7.94-9.01,3.63-30.43,13.81c1.53-1.22,168.08-134.22,356.57-193.95l-.46,2.08-5.16,21.92-16.14,70.44,79.04.24,28.62-115.95q7.95-1.36,15.89-2.5l105.44-.09c20.01,0,37.19-8.22,49.9-23.31q3.25-3.85,5.77-8.16C906.12,698.79,911.49,684.07,911.85,682.73Z',
  arcs: ['M1067.07,468.8c-.72.28-2.86.42-3.44.18-.78-.32-1.65-2.08-1.75-3.07-1.95-20.13-4.86-39.12-10.36-58.53-11.18-39.43-30.68-75.3-58.76-105.1-37.16-39.44-87.33-64.06-141.64-66.85-2.38-.12-8.3-1.14-7.13-4.52l10.76-31.02c1.51-4.37,5.35-6.53,10.43-6.34,65.7,2.39,129.26,30.75,172.89,80.47,42.66,48.6,62.92,108.57,65.67,172.87.23,5.52-2.81,8.88-7.33,10.61L1067.07,468.8Z', 'M986.17,487.9c-4.74-36.52-17.61-70.65-38.77-100.1l-15.62-18.66c-29.06-30.79-68.05-50.77-110.68-52.91-2.1-.1-4.52-.53-5.47-1.45s-1.16-4.24-.69-5.57l9.55-26.71c1.24-3.47,5.59-5.71,9.61-5.57,44.37,1.5,85.94,18.49,119.49,47.47,43.63,37.71,69.63,94.92,71.39,152.46.1,3.26-2.98,6.48-5.81,7.3l-27.36,7.88C989.23,492.78,986.61,491.33,986.17,487.9Z', 'M921.51,501.46c-4.97-17.42-11.82-33.38-21.43-48.51-22.58-35.53-63.07-63.68-105.63-65.23-1.68-.06-5.23-2.87-4.69-4.42l8.69-24.98c.81-2.34,5.84-3.6,8.56-3.55,61.04.97,111.21,39.21,134.54,94.73,5.78,13.75,8.95,27.7,11.01,42.48.45,3.17-1.98,6.3-4.64,7.03l-20.83,5.77C925.36,505.26,921.93,502.94,921.51,501.46Z'],
  han: ['M844.66,548.52l-21.03-1.1-110.33-.26,14.76-59.04,7.58-32.09-86.14-.02-21.64,91.15-88.78.13-29.77.17-16.35.08c-16.12.08-29.84,5.78-40.8,17.79-9,9.86-12.58,21.86-15.95,34.96l-29.15,113.42c-4.39,17.07,8.3,34.83,26.21,34.9l149.62.58-5.22,23.7-.46,2.08-5.16,21.92-16.14,70.44,79.04.24,28.62-115.95.61-2.46,15.28-.04,105.44-.09c20.01,0,37.19-8.22,49.9-23.31q3.25-3.85,5.77-8.16,4.22-7.18,6.3-15.6l6.74-27.24,15.38-62.69c2.4-9.77,5.34-18.87,5.49-28.81C874.76,565.4,862.69,549.47,844.66,548.52ZM499.03,705.13c-4.88,0-8.63-4.19-7.48-9.26l5.02-22.28,15.4-59.44c2.58-6.56,7.28-11.53,14.2-13.21h90.41l-23.4,104.06L499.03,705.13ZM674.65,705.01l12.3-50.96,13.3-53.06,85.69-.02c5.39,0,8.43,6.16,7.27,11.04l-19.42,81.19c-1.38,5.8-5.69,11.81-11.91,11.81H674.65Z', 'M634.95,867.57l-79.04-.24,16.14-70.44,5.16-21.92.46-2.08c28.3-8.98,57.1-16.3,85.9-21.27L634.95,867.57Z', 'M784.9,749.03l-105.44.09c75.64-10.73,126.68-21.7,161.11-31.56q-2.52,4.3-5.77,8.16C822.09,740.81,804.91,749.02,784.9,749.03Z'],
};
const SYM_VIEWBOX = '208 180 910 804';
// seam: 조각끼리 맞닿는 곳에 생기는 얇은 이음선을 같은 색 테두리로 메운다
const symPaths = (list, fill, seam = 0) => list.map((d) => `<path d="${d}" fill="${fill}"${seam ? ` stroke="${fill}" stroke-width="${seam}" stroke-linejoin="round"` : ''}/>`).join('');
let symbolId = 0;
function symbol({ color = '#C8102E', label = '', cls = '' } = {}) {
  const id = 'sym' + (++symbolId);
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  const open = `<svg class="symbol ${cls}" viewBox="${SYM_VIEWBOX}" ${a11y}>`;
  if (color !== '#C8102E') {
    return open + symPaths([SYM.top, ...SYM.holes, SYM.band], color, 5) + symPaths(SYM.arcs, color) + '</svg>';
  }
  return open + `<defs><linearGradient id="${id}r" x1="0" y1="427.5" x2="0" y2="747.14" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ed1409"/><stop offset="1" stop-color="#c10107"/></linearGradient>` +
    `<linearGradient id="${id}b" x1="221.1" y1="0" x2="911.85" y2="0" gradientUnits="userSpaceOnUse"><stop offset=".28" stop-color="#f95b5c"/><stop offset="1" stop-color="#ed1c0c"/></linearGradient></defs>` +
    symPaths([SYM.top, ...SYM.holes], `url(#${id}r)`) + symPaths(SYM.arcs, '#ea2415') + symPaths(SYM.han, '#fff') +
    symPaths([SYM.band], `url(#${id}b)`) + '</svg>';
}
// 구절 단위 줄바꿈: ' / ' 로 나눈 구절 안에서는 줄이 바뀌지 않고, '|' 는 강제 줄바꿈
const phr = (text) => text.split('|').map((line) => line.split(' / ').map((x) => `<span class="ph">${x}</span>`).join(' ')).join('<br>');
const WORDMARK = '<span class="wordmark"><span class="wordmark__han">中</span>SIGNAL</span>';
const LOGO_MARK = () => `<span class="logo__mark">${symbol({ color: '#C8102E' })}</span>`;

// ---------- 공통 조각 ----------
const ICON_ARROW = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const ICON_SEARCH = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

const postUrl = (p, root) => `${root}posts/${p.slug}`;
const tileStyle = (p) => {
  const bg = !p.coverBg || p.coverBg === 'accent' ? 'var(--accent)' : p.coverBg;
  const fg = p.coverFg || 'var(--cream)';
  return `--tile-bg:${esc(bg)};--tile-fg:${esc(fg)}`;
};
const tileImg = (p, root) => (p.image ? `<img class="tile__img" src="${root}images/${esc(p.image)}"${p.imagePos ? ` style="object-position:${esc(p.imagePos)}"` : ''} alt="" loading="lazy" decoding="async">` : '');
const tileClass = (p) => (p.image ? ' tile--has-img' : '');
const catLabel = (p) => catMap[p.category].name;

// 스타일·스크립트가 바뀌면 브라우저가 새 파일을 받도록 내용 기반 버전 값을 붙인다 (2026-12-12)
const ASSET_V = require('crypto').createHash('md5').update(fs.readFileSync(path.join(SRC, 'assets', 'style.css'))).update(fs.readFileSync(path.join(SRC, 'assets', 'main.js'))).digest('hex').slice(0, 8);
function layout({ title, description, root, active, body, image, ogType, jsonld, ogCard }) {
  const pageTitle = title ? `${title} — ${site.name}` : `${site.name}(중시그널) — 중국·한국 소비 트렌드 월간 아카이브`;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-PG62M8NF"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description || site.description)}">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(description || site.description)}">
<meta property="og:type" content="${ogType || 'website'}">
<meta property="og:site_name" content="中SIGNAL (중시그널)">
<meta property="og:locale" content="ko_KR">
<meta property="og:image" content="${site.url || root}${ogCard ? `assets/og/${esc(ogCard)}` : image ? `images/${esc(image)}` : 'assets/og.png?v=20261213'}">
${image && !ogCard ? '' : '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'}<meta name="twitter:card" content="summary_large_image">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>\n` : ''}
<!--CANONICAL-->
${site.googleVerification ? `<meta name="google-site-verification" content="${esc(site.googleVerification)}">\n` : ''}${site.naverVerification ? `<meta name="naver-site-verification" content="${esc(site.naverVerification)}">\n` : ''}<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,400;0,600;0,800;0,900;1,900&family=Noto+Sans+KR:wght@400;500;700;900&family=Noto+Serif+SC:wght@700;900&display=swap">
<link rel="icon" href="${root}favicon.ico" sizes="48x48">
<link rel="icon" href="${root}assets/icons/favicon-192.png" type="image/png" sizes="192x192">
<link rel="icon" href="${root}favicon.svg?v=2" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}assets/icons/apple-touch-icon.png">
<link rel="manifest" href="${root}manifest.webmanifest">
<meta name="theme-color" content="#C8102E">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="中SIGNAL">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
${!title ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, alternateName: ['중시그널', 'China Signal', '차이나 시그널'], url: site.url || undefined, description: site.description, inLanguage: 'ko', author: { '@type': 'Person', name: site.author } })}</script>\n` : ''}<link rel="alternate" type="application/rss+xml" title="中SIGNAL" href="${site.url || root}rss.xml">
<meta name="naver-site-verification" content="7dac50fbd3717e7dd0109318f367707fb22a0ad3">
<link rel="stylesheet" href="${root}assets/style.css?v=${ASSET_V}">
</head>
<body>
<div class="ticker"><div class="wrap">
  <span class="ticker__badge">THIS MONTH</span>
  <a class="ticker__text" href="${postUrl(pick(issue.ticker.post), root)}">${esc(issue.ticker.text)}</a>
  <span class="ticker__vol">VOL.${String(issue.vol).padStart(2, '0')} · ${esc(issue.label)}</span>
</div></div>
<header class="site-header"><div class="wrap">
  <a class="logo" href="${root || './'}" aria-label="中SIGNAL 홈">${LOGO_MARK()}${WORDMARK}</a>
  <nav class="nav" id="site-nav" aria-label="주요 메뉴">
    <a href="${root}monthly" data-new-key="reportSeen" data-new-latest="${issue.id}"${active === 'report' ? ' aria-current="page"' : ''}>월간 리포트<span class="nav-new" hidden>NEW</span></a>
    <a href="${root || './'}#case">K-브랜드 케이스</a>
    ${days.length ? `<a href="${root}daily" data-new-key="dailySeen" data-new-latest="${days[0].date}"${active === 'daily' ? ' aria-current="page"' : ''}>데일리<span class="nav-new" hidden>NEW</span></a>` : ''}
    <a href="${root}archive"${active === 'archive' ? ' aria-current="page"' : ''}>아카이브</a>
    <a href="${root}about"${active === 'about' ? ' aria-current="page"' : ''}>About</a>
  </nav>
  <div class="header-actions">
    <button class="icon-btn" type="button" aria-label="검색" aria-expanded="false" aria-controls="search" data-search-toggle>${ICON_SEARCH}</button>
    <a class="btn" href="${root || './'}#subscribe">구독하기</a>
    <button class="menu-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav" data-menu-toggle><span></span><span></span><span></span></button>
  </div>
</div>
<div class="wrap search-panel" id="search">
  <label class="sr-only" for="search-input">글 검색</label>
  <input id="search-input" type="search" placeholder="키워드로 검색 (예: 샤오홍슈, 뷰티)" autocomplete="off">
  <ul class="search-results" data-search-results></ul>
</div>
</header>
${body}
<footer class="site-footer"><div class="wrap" id="about">
  <div class="about">
    <a class="logo" href="${root || './'}" aria-label="中SIGNAL 홈">${LOGO_MARK()}${WORDMARK}</a>
    <p>발행·편집 ${esc(site.author)}</p>
  </div>
  <nav aria-label="연락처">
    <a href="${root}about">About</a>
    ${site.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('\n    ')}
    <a href="mailto:${esc(site.email)}?subject=${encodeURIComponent('中SIGNAL 의견')}" data-feedback>의견 보내기</a>
    <span>${esc(site.email)}</span>
  </nav>
  <p class="copy">© ${new Date().getFullYear()} 中SIGNAL(중시그널) · ${esc(site.author)}. 각 수치의 출처는 글마다 표기했습니다.</p>
</div></footer>
<script>window.SITE_ROOT = ${JSON.stringify(root)};</script>
<script src="${root}assets/search-index.js"></script>
<script src="${root}assets/main.js?v=${ASSET_V}"></script>
<script data-goatcounter="https://chinasignal.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</body>
</html>
`;
}

// ---------- 자동 표지형 썸네일 (사진이 없을 때) ----------
// 위: 中SIGNAL · VOL / 가운데: 큰 숫자(+설명) 또는 큰 한자 / 아래: 카테고리 영문·한글
const CAT_EN = { fnb: 'F&B' };
const volLabel = (p) => {
  const is = issues.find((i) => i.id === p.issue);
  return is ? `VOL.${String(is.vol).padStart(2, '0')} · ${is.label}` : p.issue;
};
function designThumb(p, stat) {
  const cat = catMap[p.category];
  const main = stat
    ? `<span class="tile__char thumb__bgchar">${esc(p.cover || cat.han)}</span>
    <span class="thumb__main"><span class="big${stat.value.length > 7 ? ' big--sm' : ''}">${esc(stat.value)}</span>${stat.label ? `<span class="cap">${esc(stat.label)}</span>` : ''}</span>`
    : `<span class="thumb__main thumb__main--char"><span class="tile__char">${esc(p.cover || cat.han)}</span></span>`;
  return `<div class="tile card__thumb card__thumb--design" style="${tileStyle(p)}" aria-hidden="true">
    <span class="thumb__top"><b>中SIGNAL</b><span>${esc(volLabel(p))}</span></span>
    ${main}
    <span class="thumb__bottom">${esc(CAT_EN[p.category] || p.category.toUpperCase())}<span>${esc(cat.name)}</span></span>
  </div>`;
}

const cmpBadge = (p) => (/^:::compare/m.test(p.body || '') ? '<span class="pill pill--cmp">비교 리포트</span>' : '');

// 월간 리포트 목록용 카드: 사진 위에 로고 띠 + 분류 딱지 + 제목을 얹는다 (2026-12-12, 사용자 참고 이미지)
function newsCard(p, root, wide) {
  if (!p.image) return card(p, root);
  const cmp = /^:::compare/m.test(p.body || '');
  return `<a class="card card--news${wide ? ' card--news-wide' : ''}" href="${postUrl(p, root)}" data-cat="${esc(p.category)}" data-type="${esc(p.type)}">
  <div class="tile card__thumb${tileClass(p)}" style="${tileStyle(p)}">
    ${tileImg(p, root)}
    <span class="news-brand" aria-hidden="true">${symbol({ color: '#FFFFFF' })}${WORDMARK}</span>
    <div class="news-cap">
      <span class="news-tag"><b>${esc(catLabel(p))}</b>${cmp ? '<i>비교 리포트</i>' : ''}</span>
      <h3>${esc(p.title)}</h3>
    </div>
  </div>
  <div class="card__body">
    <p>${esc(p.dek || '')}</p>
    ${p.source ? `<p class="source">출처: ${esc(p.source)}</p>` : ''}
  </div>
</a>`;
}

function card(p, root, hook) {
  // 썸네일 우선순위: 사진 → 숫자(coverStat 또는 본문 stats 자동) → 한자
  const stat = p.coverStat ? { value: p.coverStat, label: p.coverStatCap || '' } : p.autoStat;
  const thumb = p.image
    ? `<div class="tile card__thumb${tileClass(p)}" style="${tileStyle(p)}" aria-hidden="true">${tileImg(p, root)}${hook && fs.existsSync(path.join(P.imagesDir, 'thumb', p.slug + '.jpg')) ? `<img class="thumb-collage" src="${root}images/thumb/${esc(p.slug)}.jpg?v=20261222" alt="" loading="lazy" decoding="async">` : ''}${hook && p.thumbText ? `<span class="news-brand">${symbol({ color: '#FFFFFF' })}${WORDMARK}</span><span class="thumb-hook"><span>${esc(p.thumbText)}</span></span>` : ''}</div>`
    : designThumb(p, stat);
  return `<a class="card" href="${postUrl(p, root)}" data-cat="${esc(p.category)}" data-type="${esc(p.type)}">
  ${thumb}
  <div class="card__body">
    <span class="pillrow"><span class="pill">${esc(catLabel(p))}</span>${cmpBadge(p)}</span>
    <h3>${esc(p.title)}</h3>
    <p>${esc(p.dek || '')}</p>
    ${p.source ? `<p class="source">출처: ${esc(p.source)}</p>` : ''}
  </div>
</a>`;
}

function rowCard(p, root, n) {
  return `<a class="card card--row" href="${postUrl(p, root)}" data-cat="${esc(p.category)}" data-type="${esc(p.type)}">
  <div class="tile card__thumb${tileClass(p)}" style="${tileStyle(p)}" aria-hidden="true">${tileImg(p, root)}<span class="tile__char">${esc(p.cover || '')}</span></div>
  <div class="card__body">
    <span class="pillrow"><span class="pill">${esc(catLabel(p))}${n ? ` · CASE ${String(n).padStart(2, '0')}` : ''}</span>${cmpBadge(p)}</span>
    <h3>${esc(p.title)}</h3>
    <p>${esc(p.dek || '')}</p>
  </div>
</a>`;
}

function chips(root, { asButtons = false } = {}) {
  const counts = {};
  for (const p of posts) counts[p.category] = (counts[p.category] || 0) + 1;
  const all = asButtons
    ? `<button type="button" class="chip" data-filter="all"><span class="chip__dot" style="--chip-bg:var(--accent);color:#fff">全</span>전체 <span class="chip__count">${posts.length}</span></button>`
    : `<a class="chip chip--dark" href="${root}archive"><span class="chip__dot" style="--chip-bg:var(--accent);color:#fff">全</span>전체</a>`;
  const items = site.categories.map((c) => asButtons
    ? `<button type="button" class="chip" data-filter="${esc(c.id)}"><span class="chip__dot" style="--chip-bg:${esc(c.color)}" aria-hidden="true">${esc(c.han)}</span>${esc(c.name)} <span class="chip__count">${counts[c.id] || 0}</span></button>`
    : `<a class="chip" href="${root}archive#${esc(c.id)}"><span class="chip__dot" style="--chip-bg:${esc(c.color)}" aria-hidden="true">${esc(c.han)}</span>${esc(c.name)}</a>`);
  return `<nav class="chips" aria-label="카테고리">${all}${items.join('')}</nav>`;
}

// ---------- 홈: 채널 모음 (site.json 의 links) ----------
function channels() {
  if (!site.links || !site.links.length) return '';
  return `<section class="section channels" id="channels">
    <h2><span class="en">CHANNELS</span><span class="ko">다른 곳에서도 만나요</span></h2>
    <div class="channels__list">
      ${site.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} <span aria-hidden="true">↗</span></a>`).join('\n      ')}
    </div>
  </section>`;
}

function subscribe() {
  return `<section class="subscribe" id="subscribe">
  <span class="subscribe__char" aria-hidden="true">信号</span>
  <div>
    <p class="eyebrow">NEWSLETTER</p>
    <h2>매달 초,<br>중국과 한국의 소비 트렌드를<br>메일로 보내 드립니다.</h2>
    ${site.links && site.links.length ? `<p class="subscribe__links"><span>다른 곳에서도 만나요</span>${site.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}</p>` : ''}
  </div>
  <form data-subscribe${site.newsletterUrl ? ` data-url="${esc(site.newsletterUrl)}"` : ''}${site.newsletterApi ? ` data-api="${esc(site.newsletterApi)}"` : ''}>
    <label class="sr-only" for="email">이메일 주소</label>
    <input id="email" name="email" type="email" placeholder="이메일 주소" required>
    <button class="btn" type="submit">구독하기</button>
    ${site.newsletterApi ? `<label class="consent"><input type="checkbox" name="consent"> [필수] 뉴스레터 발송을 위한 개인정보(이메일) 수집·이용에 동의합니다. 발송 외 목적으로 쓰지 않으며, 구독 해지 시 즉시 파기합니다.</label>` : ''}
    <p class="form-msg" role="status" aria-live="polite"></p>
  </form>
</section>`;
}

// ---------- 이달의 뉴스 (issues/*.json 의 news, 비어 있으면 섹션 숨김) ----------
const TODO = /\[작성 필요\]/;
// ---------- 홈: 이달의 비교표 (월호 json의 featureCompare: 글 slug) ----------
function homeCompare(root) {
  const p = issue.featureCompare && bySlug[issue.featureCompare];
  const m = p && /^:::compare\s*\n([\s\S]*?)^:::\s*$/m.exec(p.body || '');
  if (!m) return '';
  return `<section class="section" id="compare">
    <div class="section-rule">
      <h2>COMPARE</h2>
      <p>이달의 비교표</p>
    </div>
    <div class="home-compare">
      ${customBlock('compare', m[1])}
      <a class="home-compare__link" href="${postUrl(p, root)}"><span>${esc(p.title)}</span><span class="arrow">${ICON_ARROW}</span></a>
    </div>
  </section>`;
}

// ---------- 홈: 숫자로 보는 흐름 (src/series.json, 매달 한 점씩 쌓는다) ----------
function trendLines() {
  const file = path.join(SRC, 'series.json');
  const all = (fs.existsSync(file) ? readJSON(file) : []).filter((x) => x.points && x.points.length >= 2);
  if (!all.length) return '';
  const W = 280, H = 96, L = 14, R = 14, T = 26, B = 22;
  const card = (x) => {
    const pts = x.points.slice(-12), n = pts.length, dec = x.decimals || 0;
    const fmt = (v) => v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const vals = pts.map((q) => q.value), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const X = (i) => L + (i * (W - L - R)) / (n - 1), Y = (v) => T + (1 - (v - lo) / span) * (H - T - B);
    const lab = (q) => q.period.slice(2).replace('-', '.');
    const last = pts[n - 1], prev = pts[n - 2], diff = last.value - prev.value;
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±';
    const line = pts.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q.value).toFixed(1)}`).join(' ');
    const marks = pts.map((q, i) => {
      const cx = X(i).toFixed(1), cy = Y(q.value).toFixed(1), end = i === n - 1, first = i === 0;
      const anchor = first ? 'start' : end ? 'end' : 'middle', tx = first ? X(i) - 6 : end ? X(i) + 6 : X(i);
      return `<g class="tl__pt${end ? ' is-last' : ''}${first || end ? ' is-labeled' : ''}" tabindex="0"><circle class="tl__hit" cx="${cx}" cy="${cy}" r="14"/><circle class="tl__dot" cx="${cx}" cy="${cy}" r="4.5"/><text class="tl__val" x="${tx.toFixed(1)}" y="${(Y(q.value) - 10).toFixed(1)}" text-anchor="${anchor}">${fmt(q.value)}</text><text class="tl__x" x="${tx.toFixed(1)}" y="${H - 4}" text-anchor="${anchor}">${lab(q)}</text></g>`;
    }).join('');
    return `<li class="tl__item">
        <h3>${esc(x.name)}</h3>
        <p class="tl__note">${esc(x.note || '')}</p>
        <p class="tl__now"><b>${fmt(last.value)}</b><span class="tl__unit">${esc(x.unit)}</span><span class="tl__delta"><span>${lab(prev)} → ${lab(last)} · ${sign}${fmt(Math.abs(diff))}</span><span>${esc(x.deltaUnit || x.unit)}</span></span></p>
        <svg class="tl__chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(x.name)}"><title>${pts.map((q) => `${lab(q)} ${fmt(q.value)}`).join(', ')}</title><path class="tl__line" d="${line}"/>${marks}</svg>
        <p class="source">출처: <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.source)}</a></p>
      </li>`;
  };
  return `<h3 class="news__group" id="trendlines"><span>TREND LINES</span>숫자로 보는 흐름</h3>
    <ol class="tl">
      ${all.map(card).join('\n      ')}
    </ol>`;
}

function followUp(root) {
  const items = issue.followup || [];
  const lines = trendLines();
  if (!items.length && !lines) return '';
  return `<section class="section" id="followup">
    <div class="section-rule">
      <h2>FOLLOW-UP</h2>
      <p>지난달과 이어 보기</p>
    </div>
    ${lines}
    ${items.length ? `<h3 class="news__group"><span>LAST ISSUE</span>지난 호 그 주제, 이번 달엔</h3>
    <ol class="follow">
      ${items.map((f) => `<li class="follow__item">
        <h3>${f.slug && bySlug[f.slug] ? `<a href="${postUrl(bySlug[f.slug], root)}">${esc(f.topic)}</a>` : esc(f.topic)}</h3>
        <div class="follow__pair">
          <p class="follow__prev"><span class="follow__tag">지난 호</span>${esc(f.prev)}</p>
          <p class="follow__now"><span class="follow__tag">이번 달</span>${esc(f.now)}</p>
        </div>
        <p class="source">출처: ${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.source)}</a>` : esc(f.source)}</p>
      </li>`).join('\n      ')}
    </ol>` : ''}
  </section>`;
}

function newsBrief() {
  const items = issue.news || [];
  if (!items.length) return '';
  items.forEach((n, i) => {
    const where = `issues/${issue.id}.json 의 news[${i}]`;
    ['date', 'field', 'title', 'source'].forEach((k) => {
      if (!n[k]) throw new Error(`${where}: '${k}' 가 비어 있습니다`);
    });
    if (n.url && !/^https?:\/\//.test(n.url)) throw new Error(`${where}: url 은 http(s):// 로 시작해야 합니다`);
  });
  // 월간 요약: 데일리와 구분되도록 중국/한국으로 나누지 않고 json 순서대로 번호를 붙인다
  return `<section class="section" id="news">
    <div class="section-rule">
      <h2>TOP 5 NEWS</h2>
      <p>저번 달 핵심 뉴스 TOP 5</p>
    </div>
    <ol class="news news--top">
      ${items.slice(0, 5).map((n, i) => `<li class="news__item">
        <span class="news__no">${String(i + 1).padStart(2, '0')}</span>
        <span class="news__meta"><span class="pill pill--soft">${esc(n.field)}</span><time>${esc(n.date)}</time><span class="news__origin">${n.origin === 'kr' ? '한국' : '중국'}</span></span>
        <div class="news__body">
          <h3>${esc(n.title)}</h3>
          <p class="source">출처: ${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.source)}</a>` : esc(n.source)}</p>
        </div>
      </li>`).join('\n      ')}
    </ol>
  </section>`;
}

// origin: 'cn'(중국 보도, 기본) / 'kr'(한국 보도). 한국 보도가 있을 때만 둘로 나눈다
function newsGroups(items) {
  const kr = items.filter((n) => n.origin === 'kr');
  if (!kr.length) return [[items, '', '']];
  return [[items.filter((n) => n.origin !== 'kr'), '중국 경제 뉴스', 'CHINA'], [kr, '한국 경제 뉴스', 'KOREA']].filter(([l]) => l.length);
}

// ---------- 데일리 목록 (홈: 가장 최근 하루 / daily.html: 전체) ----------
function dailyList(d) {
  const list = (items) => `<ol class="daily__list">
      ${items.map((n) => `<li>
        <span class="pill pill--soft">${esc(n.field)}</span>
        <div>
          <a class="daily__title" href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a>
          ${n.summary ? `<p>${esc(n.summary)}</p>` : ''}
          <p class="source">출처: ${esc(n.source)}</p>
        </div>
      </li>`).join('\n      ')}
    </ol>`;
  // origin: 'cn'(중국 매체, 기본) / 'kr'(한국 매체). 한국 기사가 있는 날만 둘로 나눠 보여 준다
  const kr = d.items.filter((n) => n.origin === 'kr');
  if (!kr.length) return list(d.items);
  const cn = d.items.filter((n) => n.origin !== 'kr');
  return [[cn, '중국 경제 뉴스', 'CHINA'], [kr, '한국 경제 뉴스', 'KOREA']]
    .filter(([items]) => items.length)
    .map(([items, ko, en]) => `<h3 class="daily__group"><span>${en}</span>${ko}</h3>\n    ${list(items)}`)
    .join('\n    ');
}
function dailyHome(root) {
  if (!days.length) return '';
  const d = days[0];
  return `<section class="section daily" id="daily">
    <div class="daily__head">
      <h2><span class="en">DAILY SIGNAL</span><span class="ko">${esc(dayLabel(d.date))} 중국·한국 경제 뉴스</span></h2>
      <a class="more" href="${root}daily">지난 데일리 <span class="arrow">${ICON_ARROW}</span></a>
    </div>
    ${dailyList({ ...d, items: [...d.items.filter((n) => n.origin !== 'kr').slice(0, 2), ...d.items.filter((n) => n.origin === 'kr').slice(0, 2)] })}
  </section>`;
}
// 데일리 달력: 월별 표를 모두 만들고, main.js가 한 달씩 보여 준다. 뉴스가 있는 날만 누를 수 있다
function dailyCalendar() {
  const have = new Set(days.map((d) => d.date));
  const months = [...new Set(days.map((d) => d.date.slice(0, 7)))].sort();
  const grid = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = Array(first).fill('<span></span>');
    for (let i = 1; i <= last; i++) {
      const date = `${ym}-${String(i).padStart(2, '0')}`;
      cells.push(have.has(date) ? `<a href="#d-${date}" data-cal-day="${date}">${i}</a>` : `<span class="is-off">${i}</span>`);
    }
    return `<div class="cal__month" data-cal-month="${ym}" hidden>
        <div class="cal__head"><button type="button" class="cal__nav" data-cal-step="-1" aria-label="Previous month">‹</button><b>${y}.${String(m).padStart(2, '0')}</b><button type="button" class="cal__nav" data-cal-step="1" aria-label="Next month">›</button></div>
        <div class="cal__grid">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w) => `<i>${w}</i>`).join('')}${cells.join('')}</div>
      </div>`;
  };
  return `<div class="cal" data-cal>
      ${months.map(grid).join('\n      ')}
      <button type="button" class="cal__all" data-cal-all hidden>전체 날짜 보기</button>
    </div>`;
}
function dailyPage() {
  if (!days.length) return;
  const root = '';
  const body = `<main class="wrap">
  <section class="page-title page-title--cal">
    <div>
      <h1>DAILY SIGNAL</h1>
      <p>매일 낮 12시에 올라오는 중국·한국 경제·소비·플랫폼·브랜드 뉴스입니다.<br>정치·연예 뉴스는 소비·브랜드와 이어질 때만 다룹니다.</p>
    </div>
    ${dailyCalendar()}
  </section>
  ${days.map((d) => `<section class="section daily daily--page" id="d-${esc(d.date)}">
    <div class="daily__head"><h2><a class="daily__date" href="daily/${esc(d.date)}"><span class="en">${esc(d.date.replace(/-/g, '.'))}</span></a><span class="ko">${esc(dayLabel(d.date).split(' ')[1])}</span></h2></div>
    ${dailyList(d)}
  </section>`).join('\n  ')}
  <nav class="pager" data-pager aria-label="Pages"></nav>
</main>`;
  write('daily.html', layout({ title: '데일리 중국·한국 경제 뉴스', description: '매일 낮 12시에 올라오는 중국·한국 경제·소비·플랫폼·브랜드 뉴스', root, active: 'daily', body }));
}

// ---------- 데일리 날짜별 페이지 (daily/YYYY-MM-DD): 검색에 하루치씩 잡히도록 ----------
function dailyDayPages() {
  const root = '../';
  days.forEach((d, i) => {
    const newer = days[i - 1], older = days[i + 1];
    const label = d.date.replace(/-/g, '.');
    const body = `<main class="wrap">
  <section class="page-title">
    <div>
      <p class="crumbs"><a href="${root}daily">DAILY SIGNAL</a> / ${esc(label)}</p>
      <h1>DAILY SIGNAL</h1>
    </div>
  </section>
  <section class="section daily daily--page" id="d-${esc(d.date)}">
    <div class="daily__head"><h2><span class="en">${esc(label)}</span><span class="ko">${esc(dayLabel(d.date).split(' ')[1])}</span></h2></div>
    ${dailyList(d)}
  </section>
  <nav class="day-nav" aria-label="Days">
    ${older ? `<a href="${esc(older.date)}">← ${esc(older.date.replace(/-/g, '.'))}</a>` : '<span></span>'}
    <a href="${root}daily">DAILY SIGNAL</a>
    ${newer ? `<a href="${esc(newer.date)}">${esc(newer.date.replace(/-/g, '.'))} →</a>` : '<span></span>'}
  </nav>
</main>`;
    write(`daily/${d.date}.html`, layout({ title: dayMeta(d).title, description: dayMeta(d).desc, root, active: 'daily', body }));
  });
}

// ---------- 이달의 중국 검색어 (issues/*.json 의 buzz, 비어 있으면 섹션 숨김) ----------
function chinaBuzz() {
  const items = issue.buzz || [];
  if (!items.length) return '';
  items.forEach((b, i) => {
    const where = `issues/${issue.id}.json 의 buzz[${i}]`;
    ['platform', 'keyword', 'ko', 'source'].forEach((k) => {
      if (!b[k]) throw new Error(`${where}: '${k}' 가 비어 있습니다`);
    });
    if (b.url && !/^https?:\/\//.test(b.url)) throw new Error(`${where}: url 은 http(s):// 로 시작해야 합니다`);
  });
  return `<section class="section" id="buzz">
    <div class="section-rule">
      <h2>BUZZ WORDS</h2>
      <p>${esc(issue.label)} ${(issue.buzz || []).some((b) => b.origin === 'kr') ? '중국과 한국에서 화제가 된 말' : '중국 온라인에서 화제가 된 말'}</p>
    </div>
    ${buzzGroups(items).map(([list, ko, en]) => `${en ? `<h3 class="news__group"><span>${en}</span>${ko}</h3>` : ''}
    <ol class="buzz">
      ${list.map((b) => `<li class="buzz__item">
        <span class="pill pill--soft">${esc(b.platform)}</span>
        <h3 class="${b.origin === 'kr' ? 'buzz__kr' : 'han'}${[...b.keyword].length > 8 ? ' buzz__long' : ''}">${esc(b.keyword)}</h3>
        <p class="buzz__ko">${esc(b.ko)}</p>
        ${b.why ? `<p class="buzz__why">${esc(b.why)}</p>` : ''}
        <p class="source">출처: ${b.url ? `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.source)}</a>` : esc(b.source)}</p>
      </li>`).join('\n      ')}
    </ol>
`).join('\n    ')}
  </section>`;
}

// ---------- KOREA NOW: 중국 독자가 궁금해할 한국 소식 (issues/*.json 의 korea, 비어 있으면 숨김) ----------
function koreaNow() {
  const items = issue.korea || [];
  if (!items.length) return '';
  items.forEach((k, i) => {
    ['tag', 'title', 'text', 'source', 'url'].forEach((f) => {
      if (!k[f]) throw new Error(`issues/${issue.id}.json 의 korea[${i}]: '${f}' 가 비어 있습니다`);
    });
  });
  return `<section class="section" id="korea">
    <div class="section-rule">
      <h2>KOREA NOW</h2>
      <p>${esc(issue.label)} 지금 한국에서 뜨는 것</p>
    </div>
    <ol class="korea${items.length > 3 ? ' is-collapsed' : ''}" id="korea-list">
      ${items.map((k) => `<li class="korea__item">
        <span class="pill pill--soft">${esc(k.tag)}</span>
        ${k.value ? `<b class="korea__value">${esc(k.value)}</b>` : ''}
        <h3>${esc(k.title)}</h3>
        <p>${esc(k.text)}</p>
        <p class="source">출처: <a href="${esc(k.url)}" target="_blank" rel="noopener">${esc(k.source)}</a></p>
      </li>`).join('\n      ')}
    </ol>
    ${items.length > 3 ? `<button type="button" class="korea__more" aria-controls="korea-list" aria-expanded="false" data-korea-more><span class="korea__open">더보기 (${items.length - 3})</span><span class="korea__close">접기</span></button>` : ''}
  </section>`;
}

function buzzGroups(items) {
  const kr = items.filter((b) => b.origin === 'kr');
  if (!kr.length) return [[items, '', '']];
  return [[items.filter((b) => b.origin !== 'kr'), '중국에서', 'CHINA'], [kr, '한국에서', 'KOREA']].filter(([l]) => l.length);
}


// ---------- 다국어 페이지 (zh/, en/): 한국어 페이지를 만든 뒤 번역 사전으로 바꿔 쓴다 ----------
// 사전: src/i18n/strings.json ("한국어": ["中文", "English"]), 데일리는 각 항목의 zh/en 필드.
const LANGS = [{ code: 'zh', html: 'zh-CN', idx: 0, label: '中文' }, { code: 'en', html: 'en', idx: 1, label: 'EN' }];
const I18N_PAGES = { 'index.html': '', 'monthly.html': 'monthly', 'about.html': 'about', 'daily.html': 'daily', 'archive.html': 'archive' };
const i18nAllPages = () => ({ ...I18N_PAGES, ...Object.fromEntries(posts.map((p) => [`posts/${p.slug}.html`, `posts/${p.slug}`])), ...Object.fromEntries(days.map((d) => [`daily/${d.date}.html`, `daily/${d.date}`])) });
const WEEK = { '일': ['周日', 'Sun'], '월': ['周一', 'Mon'], '화': ['周二', 'Tue'], '수': ['周三', 'Wed'], '목': ['周四', 'Thu'], '금': ['周五', 'Fri'], '토': ['周六', 'Sat'] };
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function i18nDict(lang) {
  const file = path.join(SRC, 'i18n', 'strings.json');
  const raw = fs.existsSync(file) ? readJSON(file) : {};
  const dict = new Map();
  const dir = path.join(SRC, 'i18n', 'posts');
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readJSON(path.join(dir, f))) : [];
  for (const obj of [raw, ...extra]) for (const [k, v] of Object.entries(obj)) if (Array.isArray(v) && v[lang.idx]) dict.set(k, v[lang.idx]);
  days.forEach((d) => d.items.forEach((n) => {
    const t = n[lang.code];
    if (!t) return;
    ['title', 'summary', 'view'].forEach((k) => { if (n[k] && t[k]) dict.set(n[k], t[k]); });
    if (n.source && t.source && !dict.has(n.source)) dict.set(n.source, t.source); // 데일리 항목의 언어별 매체 이름
  }));
  days.forEach((d) => {
    const ko = dayMeta(d), tx = dayMeta(d, lang.code);
    dict.set(ko.title, tx.title); dict.set(`${ko.title} — ${site.name}`, `${tx.title} — ${site.name}`); dict.set(ko.desc, tx.desc);
  });
  return dict;
}
function i18nText(text, dict, lang, miss) {
  const t = text.trim();
  if (!t || !/[가-힣]/.test(t)) return text;
  let out = dict.get(unesc(t));
  if (!out) {
    let m;
    if ((m = /^더보기 \((\d+)\)$/.exec(t))) out = (lang.idx === 0 ? '查看更多 (' : 'Show more (') + m[1] + ')';
    else if ((m = /^출처:\s*(.+)$/.exec(unesc(t)))) {
      const src = dict.get(m[1]) || m[1].replace(/\s*\(([^)]*?)\s*전재\)/, lang.idx === 0 ? '（$1转载）' : ' (via $1)').replace('전재', lang.idx === 0 ? '转载' : 'via');
      out = (lang.idx === 0 ? '来源：' : 'Source: ') + src;
    } else if ((m = /^\((.)\)$/.exec(t)) && WEEK[m[1]]) out = `(${WEEK[m[1]][lang.idx]})`;
    else if ((m = /^(\d\d\.\d\d) \((.)\) 중국·한국 경제 뉴스$/.exec(t)) && WEEK[m[2]]) out = lang.idx === 0 ? `${m[1]}（${WEEK[m[2]][0]}）中韩经济新闻` : `${m[1]} (${WEEK[m[2]][1]}) China & Korea business news`;
  }
  if (!out || /[가-힣]/.test(out) && out === unesc(t)) { miss.add(unesc(t)); return text; }
  return text.replace(t, esc(out));
}
function i18nPages() {
  const PAGES = i18nAllPages();
  const SITE_PATHS = new Set(Object.values(PAGES));
  // page: 사이트 경로('' / 'about' / 'posts/x'), depth: 한국어 페이지의 폴더 깊이
  const switcher = (cur, page, depth) => `<nav class="lang" aria-label="Language">${[['ko', 'KO'], ...LANGS.map((l) => [l.code, l.label])].map(([c, label]) => {
    const up = '../'.repeat(depth + (cur === 'ko' ? 0 : 1));
    const href = up + (c === 'ko' ? '' : c + '/') + page;
    return `<a href="${href || './'}" hreflang="${c}"${c === cur ? ' aria-current="true"' : ''}>${label}</a>`;
  }).join('')}</nav>`;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.html') ? [path.join(dir, e.name)] : []);
  // 한국어 페이지 전체에 언어 선택 넣기
  for (const file of walk(OUT)) {
    const rel = path.relative(OUT, file).split(path.sep).join('/');
    if (rel === 'brand.html' || PAGES[rel] === undefined) continue;
    const page = PAGES[rel], depth = rel.split('/').length - 1;
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace('<div class="header-actions">', `<div class="header-actions">\n    ${switcher('ko', page, depth)}`);
    const alt = ['ko', ...LANGS.map((l) => l.code)].map((c) => `<link rel="alternate" hreflang="${c === 'zh' ? 'zh-CN' : c}" href="${site.url || ''}${c === 'ko' ? '' : c + '/'}${page}">`).join('\n');
    html = html.replace('</head>', `${alt}\n</head>`);
    fs.writeFileSync(file, html);
  }
  for (const lang of LANGS) {
    const dict = i18nDict(lang);
    {
      const tx = (v) => dict.get(v) || v;
      const idx = posts.map((p) => ({ t: tx(p.title), d: tx(p.dek || ''), c: tx(catLabel(p)), k: [...p.tags.map(tx), ...p.keywords.map(tx), p.title].join(' '), u: `posts/${p.slug}`, i: p.issue.replace('-', '.') }));
      fs.writeFileSync(path.join(OUT, 'assets', `search-index.${lang.code}.js`), `window.SEARCH_INDEX = ${JSON.stringify(idx)};\n`);
    }
    rss(lang, dict);
    const miss = new Set();
    for (const [rel, page] of Object.entries(PAGES)) {
      const depth = rel.split('/').length - 1;
      const dir = path.posix.dirname(rel);
      let html = fs.readFileSync(path.join(OUT, rel), 'utf8');
      html = html.replace('<html lang="ko">', `<html lang="${lang.html}">`);
      html = html.replace(/images\/(thumb|cover)\/([a-z0-9-]+\.jpg)/g, (m, d, f) => (fs.existsSync(path.join(P.imagesDir, d, lang.code, f)) ? `images/${d}/${lang.code}/${f}` : m)); // 언어별 콜라주 썸네일
      html = html.replace(/<nav class="lang"[\s\S]*?<\/nav>/, '<!--LANGNAV-->');
      html = html.replace(/window\.SITE_ROOT = "([^"]*)";/, (m0, r) => `window.SITE_ROOT = "../${r}";`);
      // 주소: 번역 페이지로 가는 링크는 같은 언어 안에서, 나머지(이미지·CSS 등)는 한 단계 위 원본으로
      html = html.replace(/\b(href|src)="([^"]*)"/g, (m0, attr, url) => {
        if (/^(https?:|mailto:|data:|#|\/)/.test(url)) return m0;
        const [base] = url.split('#');
        const target = path.posix.normalize(path.posix.join(dir, base || '.')).replace(/\.html$/, '').replace(/\/$/, '').replace(/^\.$/, ''); // 홈('./', '../')은 '' 로
        if (attr === 'href' && SITE_PATHS.has(target)) return m0;
        return `${attr}="../${url}"`;
      });
      html = html.replace(/(<link rel="canonical" href="[^"]*?chinasignal\.kr\/)([^"]*)"/, `$1${lang.code}/$2"`).replace(/(<meta property="og:url" content="[^"]*?chinasignal\.kr\/)([^"]*)"/, `$1${lang.code}/$2"`);
      html = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/).map((part, i) => {
        if (i % 2) return part;
        return part
          .replace(/>([^<]+)</g, (m0, t) => '>' + i18nText(t, dict, lang, miss) + '<')
          .replace(/\b(placeholder|aria-label|content|alt|title)="([^"]*[가-힣][^"]*)"/g, (m0, a, t) => `${a}="${i18nText(t, dict, lang, miss)}"`);
      }).join('');
      if (lang.code === 'en') { // 영어 페이지: 출처 줄의 중국 매체 이름을 영문으로 (src/i18n/media-en.json)
        const mf = path.join(SRC, 'i18n', 'media-en.json');
        const media = fs.existsSync(mf) ? Object.entries(readJSON(mf)).sort((x, y) => y[0].length - x[0].length) : [];
        html = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/).map((part, i) => (i % 2 ? part : part.replace(/>([^<]*[\u4e00-\u9fff][^<]*)</g, (m0, t) => {
          if (t.length > 90 || t.includes(' — ')) return m0;
          let r = t;
          for (const [zh, en] of media) r = r.split(zh).join(en);
          if (r === t || /[\u4e00-\u9fff]/.test(r)) return m0;
          return '>' + r.replace(/([A-Za-z0-9])\(/g, '$1 (').replace(/·/g, ' · ').replace(/ {2,}/g, ' ') + '<';
        }))).join('');
      }
      if (lang.code === 'zh') html = html.replace(/>([^<]*[\u4e00-\u9fff）A-Za-z]), (20\d\d\.\d\d(?:\.\d\d)?) — /g, '>$1，$2 — '); // 중국어 참고 자료: 매체명 뒤 쉼표를 전각으로
      html = html.replace('<!--LANGNAV-->', switcher(lang.code, page, depth));
      // 중국어 홈: 중국 독자가 먼저 볼 KOREA NOW를 커버 바로 아래로 올린다
      if (lang.code === 'zh' && rel === 'index.html') {
        // TRENDING 카드 순서도 중국 독자용(월호 json의 trendingZh)으로 바꾼다
        if (Array.isArray(issue.trendingZh)) {
          html = html.replace(/(<section class="section" id="trend">[\s\S]*?<div class="grid">)([\s\S]*?)(<\/div>\s*<\/section>)/, (m0, a1, cards, z) => {
            const list = cards.split(/(?=<a class="card")/).map((c) => c.trim()).filter(Boolean);
            const rank = (c) => { const i = issue.trendingZh.findIndex((sl) => c.includes(`posts/${sl}"`)); return i < 0 ? 99 : i; };
            return a1 + '\n      ' + list.sort((x, y) => rank(x) - rank(y)).join('\n      ') + '\n    ' + z;
          });
        }
        const m = /\n?\s*<section class="section" id="korea">[\s\S]*?<\/section>/.exec(html);
        const at = html.search(/<section class="section[^"]*" id="(daily|compare|trend)">/);
        if (m && at > -1 && m.index > at) html = html.slice(0, at) + m[0].trim() + '\n\n  ' + html.slice(at, m.index) + html.slice(m.index + m[0].length);
      }
      // 공유용 언어 값, 검색 색인, 구조화 정보도 언어에 맞춘다
      html = html.replace('<meta property="og:locale" content="ko_KR">', `<meta property="og:locale" content="${lang.code === 'zh' ? 'zh_CN' : 'en_US'}">`);
      html = html.replace('assets/search-index.js"', `assets/search-index.${lang.code}.js"`);
      html = html.replace(/(type="application\/rss\+xml"[^>]*href="[^"]*\/)rss\.xml"/, `$1${lang.code}/rss.xml"`);
      html = html.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (m0, a, body, c) => {
        try {
          const tr = (v) => typeof v === 'string' ? (/[가-힣]/.test(v) ? (dict.get(v) || dict.get(v.replace(/ — 中SIGNAL$/, '')) || v) : v)
            : Array.isArray(v) ? v.map(tr) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'alternateName' ? x : k === 'inLanguage' ? lang.html : k === 'keywords' && typeof x === 'string' ? x.split(', ').map(tr).join(', ') : tr(x)])) : v;
          return a + JSON.stringify(tr(JSON.parse(body))).replace(/</g, '\\u003c') + c;
        } catch (e) { return m0; }
      });
      const note = lang.idx === 0 ? '本页由韩文原文翻译。' : 'Translated from the Korean original.';
      html = html.replace(/(<main[^>]*>)/, `$1\n<p class="i18n-note">${note}</p>`);
      write(`${lang.code}/${rel}`, html);
    }
    if (miss.size) console.log(`  · ${lang.code}: 번역 없는 문장 ${miss.size}개 (한국어로 표시)${process.env.I18N_MISS ? '\n    ' + [...miss].join('\n    ') : ''}`);
  }
}

// ---------- BRAND LENS: 어디서 본 어느 나라 브랜드인가 (issues/*.json 의 lens) ----------
const LENS = [
  ['krkr', 'KOREA × K-BRAND', '한국에서 본 한국 브랜드'],
  ['cnkr', 'CHINA × K-BRAND', '중국에서 본 한국 브랜드'],
  ['cncn', 'CHINA × C-BRAND', '중국에서 본 중국 브랜드'],
  ['krcn', 'KOREA × C-BRAND', '한국에서 본 중국 브랜드'],
];
function brandLens(root) {
  const lens = issue.lens || {};
  const groups = LENS.map(([k, en, ko]) => [en, ko, (lens[k] || []).map(pick)]).filter(([, , l]) => l.length);
  if (!groups.length) return '';
  return `<section class="section" id="lens">
    <div class="section-rule">
      <h2>BRAND LENS</h2>
      <p>한국과 중국, 어디서 본 어느 나라 브랜드인가</p>
    </div>
    ${groups.map(([en, ko, list]) => `<h3 class="news__group"><span>${en}</span>${ko}</h3>
    <div class="grid lens__grid">
      ${list.map((p) => card(p, root, true)).join('\n      ')}
    </div>`).join('\n    ')}
  </section>`;
}

// ---------- 홈 ----------
function home() {
  const root = '';
  const cover = pick(issue.cover);
  const side = issue.heroSide.map(pick);
  const trending = issue.trending.map(pick);
  const fc = pick(issue.featureCase);
  const cases = issue.cases.map(pick);

  const body = `<main class="wrap">
  <section class="masthead">
    <h1 aria-label="中SIGNAL">${symbol({ color: '#C8102E', cls: 'masthead__symbol' })}${WORDMARK}</h1>
    <div class="masthead__intro">
      <p class="eyebrow">${esc(site.tagline)}</p>
      <p>${esc(site.description)}</p>
    </div>
  </section>

  <section class="hero" aria-label="이번 호 커버스토리">
    <a class="tile hero__main${tileClass(cover)}" style="${tileStyle(cover)}" href="${postUrl(cover, root)}">
      ${tileImg(cover, root)}
      <span class="tile__char" aria-hidden="true">${esc(cover.cover || '')}</span>
      <span class="hero__label">COVER STORY · VOL.${String(issue.vol).padStart(2, '0')}</span>
      <span class="pills">${cover.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join('')}</span>
      <h2>${esc(cover.title)}</h2>
      <p>${esc(cover.dek || '')}</p>
      <span class="hero__cta">리포트 읽기 ${ICON_ARROW}</span>
    </a>
    <div class="hero__side">
      ${side.map((p) => `<a class="tile hero__sub${tileClass(p)}" style="${tileStyle(p)}" href="${postUrl(p, root)}">
        ${tileImg(p, root)}<span class="tile__char" aria-hidden="true">${esc(p.cover || '')}</span>
        <span class="meta">${esc(catLabel(p))}${p.tags[0] ? ` · ${esc(p.tags[0])}` : ''}</span>
        <h3>${esc(p.title)}</h3>
      </a>`).join('\n      ')}
    </div>
  </section>

  ${dailyHome(root)}

  <section class="section" id="trend">
    <div class="section-bar">
      <h2><span class="en">TRENDING NOW</span><span class="ko">이번 달 주목할 중국·한국 소비 트렌드</span></h2>
      <a class="more" href="archive">전체 보기 <span class="arrow">${ICON_ARROW}</span></a>
    </div>
    <div class="grid">
      ${trending.map((p) => card(p, root)).join('\n      ')}
    </div>
  </section>

  <section class="section" id="case">
    <div class="section-rule">
      <h2>K-BRAND CASE</h2>
      <p>한국 브랜드는 중국과 한국에서 어떻게 움직이고 있나</p>
    </div>
    <a class="feature-case" href="${postUrl(fc, root)}">
      <div class="tile feature-case__img${tileClass(fc)}" style="${tileStyle(fc)}" aria-hidden="true">
        ${tileImg(fc, root)}<span class="tile__char">${esc(fc.cover || '')}</span>
        <span class="label">CASE 01 · ${esc(catLabel(fc).toUpperCase())}</span>
      </div>
      <div class="feature-case__body">
        <span class="pills" style="margin:0">${[...new Set([catLabel(fc), ...fc.tags])].map((t) => `<span class="pill">${esc(t)}</span>`).join('')}${cmpBadge(fc)}</span>
        <h3>${esc(fc.title)}</h3>
        <p>${esc(fc.dek || '')}</p>
        ${fc.stats.length ? `<div class="stat-pair">${fc.stats.map((s) => `<div><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('')}</div>` : ''}
        ${fc.source ? `<p class="source">출처: ${esc(fc.source)}</p>` : ''}
      </div>
    </a>
    <div class="grid case-grid">
      ${cases.map((p, i) => rowCard(p, root, i + 2)).join('\n      ')}
    </div>
  </section>

  ${chinaBuzz()}
  ${koreaNow()}

  <p class="home-more"><a href="monthly">이달의 비교표·숫자·TOP 5 뉴스는 월간 리포트에서 ${ICON_ARROW}</a></p>

  ${subscribe()}
</main>`;
  write('index.html', layout({ root, body }));
}

// ---------- 글 상세 ----------
// ---------- 월간 리포트 페이지: 이번 호 글 + 비교표·숫자·이어 보기·TOP 5 (2026-12-11, 홈에서 옮김) ----------
function monthly() {
  const root = '';
  const cover = pick(issue.cover);
  const list = [cover, ...posts.filter((p) => p.issue === issue.id && p.slug !== cover.slug)];
  const body = `<main class="wrap">
  <section class="page-title">
    <h1>MONTHLY</h1>
    <p>${esc(issue.label)} · Vol.${String(issue.vol).padStart(2, '0')}<br>이번 달 글과 자료를 한곳에 모았습니다.</p>
  </section>

  <section class="section" id="issue-posts">
    <div class="section-rule">
      <h2>THIS ISSUE</h2>
      <p>이번 달 리포트</p>
    </div>
    <div class="grid">
      ${list.map((p) => card(p, root, true)).join('\n      ')}
    </div>
  </section>

  ${homeCompare(root)}

  <section class="section" id="numbers">
      <h2 style="margin:0 0 16px"><span class="h-en">NUMBERS OF THE MONTH</span> <span class="h-ko">이달의 숫자</span></h2>
      <div class="numbers numbers--wide">
        ${issue.numbers.map((n) => `<div class="number"><b>${esc(n.value)}</b><p>${esc(n.text)}</p><p class="source">출처: ${esc(n.source)}</p></div>`).join('\n        ')}
      </div>
  </section>

  ${followUp(root)}

  ${newsBrief()}

  ${subscribe()}
</main>`;
  write('monthly.html', layout({ title: '월간 리포트', description: '이번 달 중국·한국 소비 트렌드 리포트와 비교표, 이달의 숫자, 핵심 뉴스 다섯 가지를 한곳에 모았습니다.', root, active: 'report', body }));
}

function postPage(p) {
  const root = '../';
  const sameIssue = posts.filter((x) => x.issue === p.issue && x.slug !== p.slug);
  const iss = issues.find((i) => i.id === p.issue);
  const typeLabel = { report: 'COVER STORY', trend: 'TREND', case: 'K-BRAND CASE', brand: 'BRAND LENS' }[p.type] || p.type.toUpperCase();
  const body = `<main class="wrap">
  <section class="post-head">
    <p class="crumbs"><a href="${root || './'}">홈</a> / <a href="${root}archive#${esc(p.category)}">${esc(catLabel(p))}</a> / ${esc(iss ? iss.label : p.issue)}</p>
    <div class="pills"><span class="pill">${typeLabel}</span>${p.tags.map((t) => `<span class="pill">${esc(t)}</span>`).join('')}</div>
    <h1>${esc(p.title)}</h1>
    ${p.dek ? `<p class="dek">${esc(p.dek)}</p>` : ''}
    <p class="byline">글 ${esc(site.author)} · ${esc((p.date || p.issue).replace(/-/g, '.'))}${p.read ? ` · ${esc(p.read)}분 읽기` : ''}</p>
  </section>
  ${fs.existsSync(path.join(P.imagesDir, 'cover', p.slug + '.jpg')) ? `<div class="post-collage" aria-hidden="true"><img class="post-collage__w" src="${root}images/cover/${esc(p.slug)}.jpg?v=20261222" alt="" loading="lazy"><img class="post-collage__s" src="${root}images/thumb/${esc(p.slug)}.jpg?v=20261222" alt="" loading="lazy"></div>` : ''}
  <div class="tile post-cover${tileClass(p)}" style="${tileStyle(p)}" aria-hidden="true">
    ${tileImg(p, root)}
    ${p.coverStat ? `<span class="tile__char" style="font-family:var(--font-display);letter-spacing:-.04em">${esc(p.coverStat)}</span>` : `<span class="tile__char">${esc(p.cover || '')}</span>`}
    ${p.coverLabel ? `<span class="label">${esc(p.coverLabel)}</span>` : ''}
  </div>
  ${p.image && p.imageCredit ? `<p class="photo-credit">${inline(p.imageCredit)}</p>` : ''}
  <div class="post-layout">
    <article class="prose">
${(() => {
  const html = markdown(p.body);
  if (!p.premium) return html;
  // 유료 글 안내 상자: 본문 바로 아래, 참고 자료 위에 둔다
  const box = `<a class="premium-box" href="${esc(p.premium)}" target="_blank" rel="noopener"><span class="premium-box__label">프리미엄콘텐츠</span><strong>${esc(p.premiumTitle || '이 주제를 더 깊게 다룬 글')}</strong><span class="premium-box__text">더 자세한 분석은 네이버 프리미엄콘텐츠(유료)에서 볼 수 있습니다.</span><span class="premium-box__go">이어서 읽기 <span aria-hidden="true">→</span></span></a>`;
  const at = html.lastIndexOf('<div class="refs">');
  return at === -1 ? html + box : html.slice(0, at) + box + html.slice(at);
})()}
    </article>
    <aside class="post-side">
      ${p.keywords.length ? `<div class="box"><h2>KEYWORDS</h2><div class="keywords">${p.keywords.map((k) => `<span>${esc(k)}</span>`).join('')}</div></div>` : ''}
      ${sameIssue.length ? `<div class="box related"><h2>이번 호 다른 글</h2>${sameIssue.map((x) => `<a href="${x.slug}">${esc(x.title)}</a>`).join('')}</div>` : ''}
      <a class="dark-link" href="${root}archive">아카이브 전체 보기 <span class="arrow arrow--accent">${ICON_ARROW}</span></a>
    </aside>
  </div>
  ${subscribe()}
</main>`;
  const base = (site.url || '').replace(/\/?$/, '/');
  const jsonld = site.url ? {
    '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description: p.dek || undefined,
    image: p.image ? [`${base}images/${p.image}`] : undefined, datePublished: p.date || `${p.issue}-01`,
    author: { '@type': 'Person', name: site.author, url: `${base}about` },
    publisher: { '@type': 'Organization', name: site.name, logo: { '@type': 'ImageObject', url: `${base}assets/icons/icon-512.png` } },
    mainEntityOfPage: `${base}posts/${p.slug}`, inLanguage: 'ko', keywords: [...p.tags, ...p.keywords].join(', ') || undefined,
  } : null;
  write(`posts/${p.slug}.html`, layout({ title: p.title, description: p.dek, root, active: p.type === 'report' ? 'report' : '', body, image: p.image, ogType: 'article', jsonld, ogCard: fs.existsSync(path.join(SRC, 'assets', 'og', `${p.slug}.png`)) ? `${p.slug}.png` : '' }));
}

// ---------- 아카이브 ----------
function archive() {
  const root = '';
  const groups = issues.map((is) => {
    const list = posts.filter((p) => p.issue === is.id);
    if (!list.length) return '';
    return `<section class="issue-group" id="issue-${esc(is.id)}" data-issue>
    <h2><span class="h-en">${esc(is.label)}</span><span class="h-ko">Vol.${String(is.vol).padStart(2, '0')} · <span class="han">${esc(is.theme)}</span></span></h2>
    <div class="grid">
      ${list.map((p) => card(p, root, true)).join('\n      ')}
    </div>
  </section>`;
  }).join('\n  ');
  const body = `<main class="wrap">
  <section class="page-title">
    <h1 data-archive-title>ARCHIVE</h1>
    <p>지금까지 발행한 모든 글을 모았습니다.<br>관심 있는 카테고리를 골라 보세요.</p>
  </section>
  ${chips(root, { asButtons: true })}
  ${groups}
  <p class="empty" data-empty hidden>이 카테고리의 글은 준비 중입니다.</p>
</main>`;
  write('archive.html', layout({ title: '아카이브', description: '중국 소비 트렌드, 플랫폼 변화, 한국 브랜드의 중국 마케팅 사례를 월호와 분야별로 모아 봅니다.', root, active: 'archive', body }));
}

// ---------- About ----------
function notFound() {
  const root = '/';
  const body = `<main class="wrap">
  <section class="page-title">
    <h1>404</h1>
    <p>찾는 페이지가 없습니다. 주소가 바뀌었거나 삭제된 글일 수 있습니다.</p>
  </section>
  <p style="display:flex;flex-wrap:wrap;gap:12px;margin:24px 0 96px">
    <a class="btn" href="/">홈으로 <span aria-hidden="true">→</span></a>
    <a class="btn btn--ghost" href="/archive">전체 글 보기</a>
    <a class="btn btn--ghost" href="/daily">데일리 뉴스</a>
  </p>
</main>`;
  write('404.html', layout({ title: '페이지를 찾을 수 없습니다', description: '요청한 페이지를 찾을 수 없습니다.', root, active: '', body }).replace('<!--CANONICAL-->', '<meta name="robots" content="noindex">'));
}
function about() {
  const root = '';
  const body = `<main class="wrap">
  <section class="page-title">
    <h1>ABOUT</h1>
    <p>${esc(site.description)}</p>
  </section>
  <div class="about-body">
    <article class="prose">
${markdown(fs.readFileSync(P.about, 'utf8'))}
    </article>
    <aside class="post-side">
      <div class="box">
        <h2>CONTACT</h2>
        <ul class="list">
          <li><a href="mailto:${esc(site.email)}">이메일 <span>${esc(site.email)}</span></a></li>
          ${site.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} <span aria-hidden="true">↗</span></a></li>`).join('\n          ')}
        </ul>
      </div>
    </aside>
  </div>
${brandSections()}
</main>`;
  write('about.html', layout({ title: '중시그널 소개', description: '中SIGNAL(중시그널)은 브랜드 마케터 sourpick이 중국 소비 시장의 변화를 매달 기록하는 아카이브입니다. 이름과 심볼에 담긴 의미를 소개합니다.', root, active: 'about', body }));
}

// ---------- 브랜드 스토리 ----------
function brandSections() {
  const meanings = [
    ['zhōng', '중국', '우리가 바라보는 시장', '중국 소비자와 플랫폼에서 / 일어나는 변화와 트렌드를 / 매달 기록합니다.'],
    ['zhōng', '가운데', '우리가 서 있는 자리', '한국과 중국 사이, / 양쪽 소비자와 브랜드의 / 이야기를 서로의 언어로 / 전합니다.'],
    ['zhòng', '적중하다', '우리가 일하는 방식', '中에는 ‘맞히다’, ‘적중하다’라는 / 뜻도 있습니다.|시장의 변화를 정확히 포착하고 / 그 안에서 핵심을 짚어낸다는 / 의미를 담았습니다.'],
  ];
  const colors = [
    ['Signal Red', '#C8102E', '중국 시장이 보내는 신호의 색. 주목해야 할 정보와 핵심 메시지를 강조합니다.', '#FFFFFF'],
    ['Ink', '#141414', '기록의 색. 본문과 데이터에 사용해 단단하고 차분한 인상을 전달합니다.', '#FFFFFF'],
    ['Paper', '#FBFAF7', '아카이브의 바탕이 되는 색. 오래 읽어도 눈이 편안한 종이 같은 배경입니다.', '#141414'],
    ['Cream', '#FFF4E6', '빨강 위에 더해지는 색. 심볼과 텍스트에 사용해 선명하면서도 부드러운 대비를 만듭니다.', '#141414'],
  ];
  return `<div id="brand" class="about-brand">
  <section class="brand-hero">
    <div class="brand-hero__mark">${symbol({ label: '中SIGNAL 심볼, 신호를 보내는 말풍선 中' })}</div>
    <div class="brand-hero__text">
      <p class="eyebrow">BRAND STORY</p>
      <h2 class="brand-hero__title">${WORDMARK}</h2>
      <p class="brand-hero__tag">${phr('중국 시장의 / 신호를 읽고,|변화의 흐름 속에서 / 핵심을 짚어냅니다.')}</p>
      <p class="brand-hero__en">Read China First.</p>
    </div>
  </section>

  <section class="brand-sec">
    <div class="brand-sec__head"><span class="num">01</span><h2>이름 · 中 한 글자에 담긴 세 가지 의미</h2></div>
    <div class="meaning-grid">
      ${meanings.map(([py, ko, role, text]) => `<article class="meaning">
        <span class="meaning__han">中</span>
        <p class="meaning__py">${py} · ${ko}</p>
        <h3>${role}</h3>
        <p>${phr(text)}</p>
      </article>`).join('\n      ')}
    </div>
    <p class="brand-quote">${phr('여기에 SIGNAL을 더하면 / 中SIGNAL의 의미가 완성됩니다.')}<br><b>${phr('“중국 시장의 신호를, / 한가운데에서 읽고, / 정확히 짚어낸다.”')}</b></p>
  </section>

  <section class="brand-sec">
    <div class="brand-sec__head"><span class="num">02</span><h2>	심볼 · 목소리와 신호가 만나는 中</h2></div>
    <div class="formula" aria-label="말풍선, 中, 신호가 만나 심볼이 되는 과정">
      <div class="formula__item"><svg viewBox="210 400 735 590" aria-hidden="true">${symPaths([SYM.top, ...SYM.holes, SYM.band, ...SYM.han], '#141414', 8)}</svg><span>말풍선</span><small>중국 소비자의 목소리</small></div>
      <span class="formula__op">+</span>
      <div class="formula__item"><svg viewBox="390 445 500 435" aria-hidden="true">${symPaths(SYM.han, '#141414')}</svg><span>中</span><small>그 목소리가 시작되는 시장</small></div>
      <span class="formula__op">+</span>
      <div class="formula__item"><svg viewBox="780 180 336 336" aria-hidden="true">${symPaths(SYM.arcs, '#141414')}</svg><span>신호</span><small>변화 속에서<br>가장 먼저 포착하는 움직임</small></div>
      <span class="formula__op">=</span>
      <div class="formula__item formula__item--result">${symbol({ color: '#C8102E' })}<span>中SIGNAL</span><small>중국 시장의 목소리가<br>의미 있는 신호가 되는 순간</small></div>
    </div>
    <p class="brand-text">${phr('기울어진 말풍선은 / 세상을 향해 말을 거는 / 중국 소비자의 목소리를 / 상징합니다.|그 안에 담긴 中은 / 목소리가 시작되는 시장을,|오른쪽 위로 뻗어 나가는 곡선은 / 그 목소리가 하나의 신호가 되어 / 퍼져 나가는 순간을 / 표현합니다.')}</p>
    <p class="brand-text">${phr('중국 시장의 목소리에 / 귀 기울이고,|그 안에서 변화의 의미와 핵심을 / 가장 먼저 읽어 낸다는|中SIGNAL의 방향성을 / 담았습니다.')}</p>
  </section>

  <section class="brand-sec">
    <div class="brand-sec__head"><span class="num">03</span><h2>컬러</h2></div>
    <div class="color-grid">
      ${colors.map(([name, hex, text, fg]) => `<div class="color">
        <div class="color__chip" style="background:${hex};color:${fg}"><b>${name}</b><span>${hex}</span></div>
        <p>${text}</p>
      </div>`).join('\n      ')}
    </div>
  </section>

  <section class="brand-sec">
    <div class="brand-sec__head"><span class="num">04</span><h2>로고 사용</h2></div>
    <div class="usage-grid">
      <div class="usage" style="background:#FFFFFF">${symbol({ color: '#C8102E' })}<span class="usage__word" style="color:#141414">${WORDMARK}</span><small>기본 · 밝은 바탕</small></div>
      <div class="usage" style="background:#C8102E;color:#FFF4E6">${symbol({ color: '#FFF4E6' })}<span class="usage__word">${WORDMARK}</span><small>빨강 바탕</small></div>
      <div class="usage" style="background:#141414;color:#F3F2EF">${symbol({ color: '#F3F2EF' })}<span class="usage__word">${WORDMARK}</span><small>어두운 바탕</small></div>
    </div>
  </section>

  <section class="brand-sec brand-mission">
    <div class="brand-sec__head"><span class="num">05</span><h2>왜 만들었나</h2></div>
    <p>${phr('중국 시장을 읽으려고 / 시작했고,|지금은 한국의 소비 트렌드도 / 중국 독자에게 전합니다.')}</p>
    <p>${phr('두 시장 사이에서 매달 / 변화를 읽고,|의미 있는 신호를 / 찾아 기록합니다.')}</p>
    <p>${phr('그것이 中SIGNAL이 / 존재하는 이유입니다.')}</p>
    <a class="btn" href="archive">아카이브 보러 가기</a>
  </section>
</div>`;
}

function brand() {
  // 예전 브랜드 스토리 주소는 About의 브랜드 영역으로 보낸다
  write('brand.html', `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>About · 中SIGNAL</title><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=about#brand"></head><body><a href="about#brand">About 페이지로 이동</a></body></html>\n`);
}

// ---------- 파비콘 ----------
function favicon() {
  // 기본 컬러 심볼을 배경 없이 그대로 쓴다
  const mark = symbol().replace(/class="symbol [^"]*" /, '').replace('aria-hidden="true"', 'x="0" y="0" width="200" height="200"');
  write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${mark}</svg>\n`);
  // 검색엔진(다음·네이버 등)은 /favicon.ico 를 찾는다. 미리 만들어 둔 파일을 사이트 맨 위에 복사한다 (2026-12-12)
  const ico = path.join(SRC, 'assets', 'icons', 'favicon.ico');
  if (fs.existsSync(ico)) fs.copyFileSync(ico, path.join(OUT, 'favicon.ico'));
  // 휴대폰 홈 화면 아이콘 원본(흰 바탕 + 기본 심볼). PNG는 src/assets/icons/ 에 미리 만들어 둔다
  const appMark = symbol().replace(/class="symbol [^"]*" /, '').replace('aria-hidden="true"', 'x="34" y="34" width="132" height="132"');
  write('app-icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#FFFFFF"/>${appMark}</svg>\n`);
  write('manifest.webmanifest', JSON.stringify({
    name: site.name, short_name: site.name, description: site.description, lang: 'ko',
    start_url: './', scope: './', display: 'standalone', background_color: '#FFFFFF', theme_color: '#C8102E',
    icons: [
      { src: 'assets/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: 'assets/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  }, null, 2) + '\n');
}

// ---------- 검색 색인 ----------
function searchIndex() {
  const idx = posts.map((p) => ({
    t: p.title, d: p.dek || '', c: catLabel(p), k: [...p.tags, ...p.keywords].join(' '),
    u: `posts/${p.slug}`, i: p.issue.replace('-', '.'),
  }));
  write('assets/search-index.js', `window.SEARCH_INDEX = ${JSON.stringify(idx)};\n`);
}

// ---------- RSS (네이버·RSS 리더용) ----------
function rss(lang, dict) {
  if (!site.url) return;
  const root0 = site.url.endsWith('/') ? site.url : site.url + '/';
  const base = root0 + (lang ? lang.code + '/' : '');
  const tx = (v) => (dict && dict.get(v)) || v;
  const fieldTx = (v) => tx(v);
  const d822 = (s) => new Date(`${s}T09:00:00+09:00`).toUTCString();
  const items = [
    ...posts.map((p) => ({ title: tx(p.title), link: `${base}posts/${p.slug}`, desc: tx(p.dek || ''), date: p.date || `${p.issue}-01`, cat: tx(catLabel(p)) })),
    ...days.slice(0, 14).map((d) => ({ title: `DAILY SIGNAL ${d.date.replace(/-/g, '.')}`, link: `${base}daily/${d.date}`, desc: d.items.map((x) => `[${fieldTx(x.field)}] ${(lang && x[lang.code] && x[lang.code].title) || x.title}`).join(' / '), date: d.date, cat: lang ? 'Daily' : '데일리' })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  write((lang ? lang.code + '/' : '') + 'rss.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(site.name)}</title>
  <link>${esc(base)}</link>
  <description>${esc(tx(site.description))}</description>
  <language>${lang ? lang.html : 'ko'}</language>
  <atom:link href="${esc(base)}rss.xml" rel="self" type="application/rss+xml"/>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items.map((i) => `  <item>
    <title>${esc(i.title)}</title>
    <link>${esc(i.link)}</link>
    <guid isPermaLink="false">${esc(i.link)}</guid>
    <description>${esc(i.desc)}</description>
    <category>${esc(i.cat)}</category>
    <pubDate>${d822(i.date)}</pubDate>
  </item>`).join('\n')}
</channel>
</rss>
`);
}

// ---------- 사이트맵 (검색엔진 등록용) ----------
function sitemap() {
  if (!site.url) return;
  const base = site.url.endsWith('/') ? site.url : site.url + '/';
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: base, lastmod: today },
    { loc: base + 'monthly', lastmod: today },
    { loc: base + 'archive', lastmod: today },
    { loc: base + 'about', lastmod: today },
    ...(days.length ? [{ loc: base + 'daily', lastmod: days[0].date }] : []),
    ...posts.map((p) => ({ loc: `${base}posts/${p.slug}`, lastmod: p.date || today })),
    ...days.map((d) => ({ loc: `${base}daily/${d.date}`, lastmod: d.date })),
    ...['zh', 'en'].flatMap((c) => ['', 'monthly', 'about', 'archive', ...(days.length ? ['daily'] : []), ...posts.map((p) => `posts/${p.slug}`), ...days.map((d) => `daily/${d.date}`)].map((pg) => ({ loc: `${base}${c}/${pg}`, lastmod: today }))),
  ];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${esc(u.lastmod)}</lastmod></url>`).join('\n')}
</urlset>
`);
  // 맨 아래 줄은 다음(Daum) 웹마스터 도구 사이트 소유 확인용 PIN (2026-12-11)
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${base}sitemap.xml\n#DaumWebMasterTool:9af98fd88850a09f26777ab467b010baafa25bed7d9f4d450ed0aa2f3c1d1e0a:B5EkreSpcB4xXMZcGTwTDQ==\n`);
}

// ---------- 실행 ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
if (NESTED) {
  copyDir(path.join(SRC, 'assets'), path.join(OUT, 'assets'));
} else {
  fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
  for (const f of ['style.css', 'main.js']) fs.copyFileSync(path.join(SRC, f), path.join(OUT, 'assets', f));
}
copyDir(P.imagesDir, path.join(OUT, 'images'));
home();
monthly();
archive();
dailyPage();
dailyDayPages();
about();
notFound();
brand();
favicon();
posts.forEach(postPage);
searchIndex();
i18nPages();
sitemap();
rss();
write('.nojekyll', '');
// ---------- 옮긴 글 주소 (src/redirects.json: "옛 slug": "새 slug") ----------
{
  const rf = path.join(SRC, 'redirects.json');
  const map = fs.existsSync(rf) ? readJSON(rf) : {};
  for (const [from, to] of Object.entries(map)) {
    if (!bySlug[to]) throw new Error(`redirects.json: 없는 글 '${to}'`);
    if (bySlug[from]) continue;
    for (const pre of ['', ...LANGS.map((l) => l.code + '/')]) {
      const url = `${site.url || ''}${pre}posts/${to}`;
      fs.writeFileSync(path.join(OUT, pre, 'posts', `${from}.html`), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>中SIGNAL</title><link rel="canonical" href="${url}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${to}"><script>location.replace(${JSON.stringify(to)} + location.hash)</script></head><body><a href="${to}">${url}</a></body></html>\n`);
    }
  }
}
console.log(`✓ 빌드 완료: 글 ${posts.length}개, 호 ${issues.length}개 → dist/`);
