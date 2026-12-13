#!/usr/bin/env node
// 다음(Daum) 검색에서 우리 사이트가 검색어별로 몇 번째에 나오는지 확인한다.
// 사용: npm run rank            (tools/search-keywords.txt 의 검색어 전부)
//       npm run rank -- 중시그널 "광군제 성장률"   (지정한 검색어만)
// 키: 프로젝트 폴더의 .env.local 에  KAKAO_REST_KEY=발급받은키  한 줄 (git에 올라가지 않음)
// 결과 기록: newsletter/search-rank/YYYY-MM-DD.csv (git에 올라가지 않음)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SITE = 'chinasignal.kr';
const DEPTH = 100; // 위에서 몇 번째까지 볼지 (한 번에 50개씩)

const envFile = path.join(ROOT, '.env.local');
const env = fs.existsSync(envFile) ? Object.fromEntries(fs.readFileSync(envFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])) : {};
const KEY = process.env.KAKAO_REST_KEY || env.KAKAO_REST_KEY;
if (!KEY) { console.error('키가 없습니다. 프로젝트 폴더의 .env.local 파일에 KAKAO_REST_KEY=발급받은키 를 한 줄 넣어 주세요.'); process.exit(1); }

const args = process.argv.slice(2);
const kwFile = path.join(__dirname, 'search-keywords.txt');
const keywords = args.length ? args : fs.readFileSync(kwFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

async function search(kind, query, page) {
  const url = `https://dapi.kakao.com/v2/search/${kind}?query=${encodeURIComponent(query)}&size=50&page=${page}`;
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${KEY}` } });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function rank(query) {
  let pos = 0;
  for (let page = 1; page <= DEPTH / 50; page += 1) {
    const data = await search('web', query, page);
    for (const d of data.documents || []) {
      pos += 1;
      if ((d.url || '').includes(SITE)) return { pos, url: d.url, total: data.meta && data.meta.total_count };
    }
    if (!data.meta || data.meta.is_end) return { pos: 0, total: data.meta && data.meta.total_count };
  }
  return { pos: 0 };
}

(async () => {
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const rows = [];
  console.log(`다음 웹문서 검색 · ${today} · 위에서 ${DEPTH}번째까지 확인\n`);
  for (const q of keywords) {
    try {
      const r = await rank(q);
      rows.push([today, q, r.pos || '', r.url || '']);
      console.log(`${r.pos ? String(r.pos).padStart(3) + '위' : ' 없음'}  ${q}${r.url ? '  →  ' + r.url.replace(/^https?:\/\//, '') : ''}`);
    } catch (e) {
      console.log(` 오류  ${q}  (${e.message})`);
      if (/^(401|403)/.test(e.message)) { console.error('\n키가 틀렸거나 카카오 개발자 사이트에서 검색 기능 사용 설정이 안 된 상태입니다.'); process.exit(1); }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  const dir = path.join(ROOT, 'newsletter', 'search-rank');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${today}.csv`);
  fs.writeFileSync(out, '﻿날짜,검색어,다음 순위,나온 주소\n' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n');
  const hit = rows.filter((r) => r[2]).length;
  console.log(`\n${keywords.length}개 중 ${hit}개 검색어에서 노출. 기록: ${path.relative(ROOT, out)}`);
})();
