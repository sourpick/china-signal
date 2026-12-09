#!/usr/bin/env node
// 그날 데일리 뉴스로 샤오홍슈용 이미지 3장과 글을 만든다 (AI 없이, 데일리의 중국어 번역을 그대로 쓴다).
// 사용: node tools/make-xhs.js            (가장 최근 데일리)
//       node tools/make-xhs.js 2026-12-08 (날짜 지정)
// 결과: newsletter/xhs/YYYY-MM-DD-每日-1~3.png, YYYY-MM-DD-每日.md  (맥의 Chrome 필요)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DAILY = path.join(ROOT, 'src', 'daily');
// XHS_OUT: 저장 폴더(기본 newsletter/xhs), XHS_NAME: 파일 이름에 붙는 말(기본 每日). GitHub 빌드에서는 dist/xhs 에 daily 로 만든다.
const OUT = process.env.XHS_OUT ? path.resolve(process.env.XHS_OUT) : path.join(ROOT, 'newsletter', 'xhs');
const NAME = process.env.XHS_NAME || '每日';
const SRC = path.join(OUT, 'src');
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium'].find((c) => fs.existsSync(c));
if (!CHROME) { console.error('Chrome을 찾지 못했습니다.'); process.exit(1); }
const CI_ARGS = process.env.GITHUB_ACTIONS ? ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] : [];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const date = process.argv[2] || fs.readdirSync(DAILY).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop().replace('.json', '');
const file = path.join(DAILY, `${date}.json`);
if (!fs.existsSync(file)) { console.error(`데일리 파일이 없습니다: src/daily/${date}.json`); process.exit(1); }
const items = JSON.parse(fs.readFileSync(file, 'utf8')).items.filter((x) => x.zh && x.zh.title);
const kr = items.filter((x) => x.origin === 'kr').slice(0, 3);
const cn = items.filter((x) => x.origin !== 'kr').slice(0, 2);
if (!kr.length && !cn.length) { console.error('중국어 번역이 있는 뉴스가 없습니다.'); process.exit(1); }
const md = date.slice(5).replace('-', '.');
const FIELD = { 경제지표: '经济指标', 소비: '消费', 플랫폼: '平台', 브랜드: '品牌', 정책: '政策', 한중: '中韩', 산업: '产业', 엔터: '娱乐' };
const fz = (t, big, mid, small) => (t.length > 34 ? small : t.length > 22 ? mid : big);

const HEAD = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:ital,wght@0,800;0,900;1,900&family=Noto+Sans+SC:wght@500;700;900&family=Noto+Serif+SC:wght@900&display=swap"><style>*{box-sizing:border-box}body{margin:0;width:1080px;height:1440px;font-family:"Noto Sans SC",sans-serif;padding:76px 84px 64px;display:flex;flex-direction:column}.top{display:flex;justify-content:space-between;align-items:center}.logo{font-family:Archivo;font-weight:900;font-style:italic;font-size:44px;display:flex;gap:8px;align-items:center}.logo b{font-family:"Noto Serif SC";font-style:normal;font-size:50px}.tag{font-family:Archivo;font-weight:800;font-size:22px;letter-spacing:.16em;opacity:.8}.foot{margin-top:auto;border-top:3px solid currentColor;padding-top:26px;display:flex;justify-content:space-between;font-weight:700;font-size:28px}.pill{display:inline-block;border:2px solid currentColor;border-radius:999px;padding:4px 18px;font-size:24px;font-weight:700;margin-bottom:12px}.clamp{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}</style>`;
const top = `<div class="top"><div class="logo"><b>中</b>SIGNAL</div><div class="tag">DAILY · ${md}</div></div>`;
const lead = kr[0] || cn[0];

const p1 = `${HEAD}<style>body{background:#C8102E;color:#fff}.d{font-family:Archivo;font-weight:900;font-size:120px;line-height:1;margin:110px 0 0}.k{font-weight:900;font-size:60px;margin:18px 0 60px}h1{font-weight:900;font-size:${fz(lead.zh.title, 84, 70, 58)}px;line-height:1.25;margin:0;-webkit-line-clamp:5}.more{font-size:36px;font-weight:700;margin-top:44px;opacity:.9}</style>
${top}<p class="d">${md}</p><p class="k">今天的韩国 · 中国消费新闻</p>
<h1 class="clamp">${esc(lead.zh.title)}</h1><p class="more">还有 ${items.length - 1} 条 → 往后翻</p>
<div class="foot"><span>韩国品牌营销人每日整理</span><span>1/3</span></div>`;

const cards = (list, bg, fg, ac, title, n, q) => `${HEAD}<style>body{background:${bg};color:${fg}}.logo b{color:${ac}}h2{font-weight:900;font-size:60px;margin:36px 0 22px}.item{border-top:2px solid ${fg}33;padding:22px 0}.item h3{font-weight:900;font-size:${list.length > 2 ? 38 : 44}px;line-height:1.3;margin:0 0 10px;-webkit-line-clamp:3}.item p{font-size:${list.length > 2 ? 27 : 30}px;line-height:1.5;margin:0;font-weight:500;opacity:.85;-webkit-line-clamp:${list.length > 2 ? 3 : 5}}.pill{color:${ac}}.q{margin:18px 0 30px;background:${ac};color:${bg === '#141414' ? '#fff' : '#fff'};border-radius:26px;padding:26px 32px;font-weight:900;font-size:36px;line-height:1.4}</style>
${top}<h2>${title}</h2>
${list.map((x) => `<div class="item"><span class="pill">${FIELD[x.field] || esc(x.field)}</span><h3 class="clamp">${esc(x.zh.title)}</h3><p class="clamp">${esc(x.zh.summary || '')}</p></div>`).join('')}
${q ? `<div class="q">${q}</div>` : ''}<div class="foot"><span>来源见「中SIGNAL」每日新闻</span><span>${n}/3</span></div>`;

const p2 = cards(kr.length ? kr : cn, '#F3F2EF', '#141414', '#C8102E', kr.length ? '今天的韩国' : '今天的中国', 2, '');
const p3 = cards(kr.length && cn.length ? cn : (kr.length ? kr : cn).slice(0, 2), '#141414', '#FFF4E6', '#FF4D5E', kr.length && cn.length ? '韩国人在看的中国新闻' : '再看一眼', 3, '这些变化你注意到了吗？<br>评论区告诉我～');

fs.mkdirSync(SRC, { recursive: true });
[p1, p2, p3].forEach((html, i) => {
  const h = path.join(SRC, `${date}-${NAME}-${i + 1}.html`);
  fs.writeFileSync(h, html);
  const args = ['--headless', ...CI_ARGS, '--hide-scrollbars', `--screenshot=${path.join(OUT, `${date}-${NAME}-${i + 1}.png`)}`, '--window-size=1080,1440', '--virtual-time-budget=9000', `file://${h}`];
  for (let t = 0; t < 3; t++) { // Chrome이 가끔 바로 꺼져서 최대 3번 시도한다
    try { execFileSync(CHROME, args, { stdio: 'ignore' }); break; } catch (e) { if (t === 2) throw e; }
  }
});

const bullet = (x) => `· ${x.zh.title}`;
const body = `我在韩国做品牌营销，每天整理中韩两边的消费新闻📮（${md}）

${kr.length ? `🇰🇷 今天的韩国\n${kr.map(bullet).join('\n')}\n\n` : ''}${cn.length ? `🇨🇳 韩国人在看的中国新闻\n${cn.map(bullet).join('\n')}\n\n` : ''}详细内容和出处都在我的网站「中SIGNAL」的每日新闻里。

这些变化你注意到了吗？评论区告诉我～`;
const title = `${md} 中韩消费新闻速览｜今日${items.length}条`;
// 웨이보용: 첫 줄에 대표 뉴스, 짧게, 해시태그는 앞뒤로 #, 끝에 링크
const rest = items.filter((x) => x !== lead).slice(0, 2);
const weibo = `【${md} 中韩消费新闻】${lead.zh.title}。

${rest.map((x) => `· ${x.zh.title}`).join('\n')}

我在韩国做品牌营销，每天整理中韩两边的消费新闻。全部${items.length}条和出处：https://chinasignal.kr/zh/daily/${date}?utm_source=weibo&utm_medium=social&utm_campaign=daily-${date}

#韩国# #品牌营销# #消费趋势#`;
fs.writeFileSync(path.join(OUT, `${date}-${NAME}.json`), JSON.stringify({ date, title, body, tags: '#韩国生活 #韩国消费 #韩国品牌 #中韩 #品牌营销 #韩国新闻 #韩国人在小红书', weibo, ko: items.map((x) => `[${x.origin === 'kr' ? '한국' : '중국'}] ${x.title}`) }));
fs.writeFileSync(path.join(OUT, `${date}-${NAME}.md`), `# 샤오홍슈 ${date} · 데일리 뉴스

이미지: ${date}-${NAME}-1.png ~ 3.png (원본 HTML은 src/)
원문: https://chinasignal.kr/zh/daily/${date}

## 제목 (샤오홍슈 제목은 20자까지)
${title}

## 본문
${body}

## 해시태그
#韩国生活 #韩国消费 #韩国品牌 #中韩 #品牌营销 #韩国新闻 #韩国人在小红书

## 웨이보용 글
${weibo}

## 한국어로 본 오늘 뉴스 (확인용)
${items.map((x) => `- [${x.origin === 'kr' ? '한국' : '중국'}] ${x.title} — ${x.source}`).join('\n')}
`);
console.log(`✓ 샤오홍슈 ${date}: 이미지 3장 + 글 → ${path.relative(ROOT, OUT)}/`);
