# 中SIGNAL — 중국 마케팅 트렌드 월간 아카이브

중국 소비 트렌드와 한국 브랜드의 중국 마케팅 사례를 매달 기록하는 정적 사이트입니다.
외부 라이브러리 없이 Node.js만으로 빌드되며, GitHub Pages에 무료로 배포됩니다.

## 폴더 구조

```
china-signal/
├─ src/
│  ├─ site.json          사이트 이름, 내 이름·이메일·링크, 카테고리, 플랫폼 목록
│  ├─ about.md           About 페이지 본문
│  ├─ issues/2026-11.json 월호 설정: 홈 화면에 어떤 글을 어디에 놓을지, 이달의 숫자
│  ├─ posts/*.md         글 (마크다운). _template.md 를 복사해서 씁니다
│  ├─ images/            글에 쓸 사진 (선택)
│  └─ assets/            style.css(디자인), main.js(검색·필터·구독)
├─ build.js              src → dist 로 HTML을 만드는 스크립트
├─ serve.js              내 컴퓨터에서 미리보기
└─ .github/workflows/deploy.yml  GitHub Pages 자동 배포
```

## 처음 한 번: 내 정보 바꾸기

1. `src/site.json` 에서 `author`, `email`, `bio`, `links` 를 내 정보로 바꿉니다.
2. `src/about.md` 의 `[이름]`, `[경력]` 자리를 채웁니다.

## 내 컴퓨터에서 보기

[Node.js](https://nodejs.org) 18 이상을 설치한 뒤, 이 폴더에서:

```bash
npm start
```

브라우저에서 http://localhost:4000 을 엽니다. (설치할 패키지는 없습니다.)

## 매달 새 호 발행하기

1. **글 쓰기** — `src/posts/_template.md` 를 복사해 `2026-12-제목.md` 처럼 저장하고 내용을 씁니다.
   - `issue` 는 `2026-12` 처럼 월호, `type` 은 `report`(커버스토리) / `trend` / `case` 중 하나
   - `category` 는 `site.json` 의 카테고리 id (`trend`, `beauty`, `fashion`, `fnb`, `retail`, `platform`, `inbound`)
   - `slug` 는 주소가 될 영문 이름 (예: `my-post` → `posts/my-post.html`)
2. **월호 설정** — `src/issues/2026-11.json` 을 복사해 `2026-12.json` 으로 만들고,
   `vol`, `label`, `theme`, `ticker`, `cover`, `heroSide`, `trending`, `featureCase`, `cases`, `numbers`, `news` 를 새 글의 slug와 숫자로 바꿉니다.
   가장 최신 월호가 홈에 걸리고, 지난 호는 아카이브에 그대로 남습니다.
3. **확인** — `npm start` 로 미리 봅니다.
4. **발행** — GitHub에 올리면(push) 자동으로 사이트가 갱신됩니다.

### 이달의 뉴스 (NEWS BRIEF)

월호 json의 `news` 에 그달 중국 소비·한국 브랜드에 영향을 준 뉴스를 5개 안팎 적으면 홈의 K-BRAND CASE 아래에 표시됩니다. 비워두면(`[]`) 섹션이 숨겨집니다.

```json
"news": [
  { "date": "11.05", "field": "정책", "title": "내 말로 쓴 한 줄 요약",
    "view": "마케터의 시선 한 줄", "source": "매체명", "url": "https://..." }
]
```

- `date`, `field`, `title`, `source` 는 필수, `view`·`url` 은 선택입니다. 빠지면 빌드가 멈추고 어디가 빠졌는지 알려줍니다.
- `field` 는 정책 / 경제지표 / 플랫폼 / 한중 중 하나를 권장합니다.
- `view` 가 `[작성 필요]` 이면 사이트에는 표시되지 않습니다(초안 상태로 둬도 안전).
- 기사 문장을 그대로 옮기지 말고 내 말로 요약하고, 정치 뉴스는 소비·마케팅과 연결되는 것만 고릅니다.

### 이달의 중국 검색어 (CHINA BUZZ)

월호 json의 `buzz` 에 그달 웨이보·바이두 등에서 화제가 된 말을 3~5개 적으면 NEWS BRIEF 아래에 카드로 표시됩니다. 비워두면 섹션이 숨겨집니다.

```json
"buzz": [
  { "platform": "웨이보", "keyword": "中文 원문", "ko": "한국어 뜻",
    "why": "왜 화제가 됐는지 한 줄", "view": "마케터의 시선", "source": "출처", "url": "https://..." }
]
```

- `platform`, `keyword`, `ko`, `source` 는 필수, `why`·`view`·`url` 은 선택입니다. `view` 가 `[작성 필요]` 이면 표시되지 않습니다.
- 실시간 검색어를 자동으로 가져오지 않습니다. 연예·사건·정치 검색어가 섞이지 않도록 소비·브랜드와 관련된 것만 직접 고릅니다.

### 글에서 쓸 수 있는 블록

| 쓰는 법 | 결과 |
| --- | --- |
| `## 01 소제목` | 번호가 빨간색인 소제목 |
| `> 문장` | 검은 박스 인용구 |
| `:::summary` … `:::` | 3줄 요약 박스 |
| `:::stats` … `:::` | 숫자 카드 (`값 \| 설명`, 마지막 줄 `source: 출처`) |
| `:::checklist` … `:::` | 마케터 체크리스트 |
| `:::compare` … `:::` | 비교표. 첫 줄 `title: 제목`, 이어서 `열1 \| 열2 \| 열3`(첫 행이 머리글), 마지막 `source: 출처` |
| `:::note` … `:::` | 작은 회색 메모 (예: "필자의 해석입니다") |
| `:::refs` … `:::` | 참고 자료 목록 |

### 사진 넣기

지금은 사진 대신 한자를 크게 넣은 커버를 씁니다. 직접 만든 이미지를 쓰려면
`src/images/` 에 파일을 넣고 글 상단에 `image: 파일이름.jpg` 를 추가하세요.

## GitHub Pages로 배포하기 (처음 한 번)

1. GitHub에서 새 저장소를 만들고(예: `china-signal`) 이 폴더 전체를 올립니다.
2. 저장소의 **Settings → Pages → Build and deployment → Source** 를 **GitHub Actions** 로 바꿉니다.
3. `main` 브랜치에 올릴 때마다 자동으로 빌드·배포됩니다.
   주소는 `https://<내아이디>.github.io/china-signal/` 입니다.

모든 링크가 상대 경로라서 하위 폴더 주소에서도 그대로 작동합니다. 개인 도메인을 쓰려면 Settings → Pages → Custom domain 에서 연결하세요.

## 뉴스레터 연결

스티비·메일침프 등에서 구독 페이지를 만든 뒤, `site.json` 의 `newsletterUrl` 에 그 주소를 넣으면
구독 버튼이 그 페이지로 연결됩니다. 비워두면 "준비 중" 안내가 뜹니다.

## 디자인 바꾸기

색과 글꼴은 `src/assets/style.css` 맨 위 변수에서 바꿉니다. 예: 포인트 컬러 `--accent: #C8102E;`

## 월간호 PR 규칙 (발행 전 알림)

월간호 PR(`claude/monthly-YYYY-MM`)을 만들 때는 PR 본문 **맨 위**에 아래 알림을 그대로 넣는다. Merge 전에 sourpick이 확인하는 목록이다.

```
@sourpick 월간 리포트 발행 전 알림이에요. Merge하면 바로 사이트에 올라가요.

발행 전에 확인할 것
- [ ] 각 글의 ‘마케터가 볼 것’과 체크리스트는 Claude가 쓴 초안이에요. 직접 고쳐 쓰면 좋은 대표 글 2~3편: (제목을 적는다)
- [ ] 비교표의 숫자와 출처 링크가 맞는지 확인
- [ ] 뉴스레터 초안의 글 링크가 이번 호와 같은지 확인
- [ ] 발행 뒤 네이버·구글 사이트맵 다시 제출
```

글을 합치거나 지워서 주소가 바뀌면 `src/redirects.json`에 `"옛 slug": "새 slug"`를 추가한다(옛 주소가 새 글로 자동 이동).

## 월간호 TOP 5 NEWS 규칙

- 월호 json의 `news` 5개는 **지난달**(발행 월의 바로 전 달) 한 달을 정리한 것이다. 홈에는 ‘지난 한 달을 정리한 핵심 뉴스 5’로 보인다.
- 지난달 `src/daily/*.json` 에 실린 뉴스 중에서 브랜드·소비 시장에 영향이 큰 순서로 고른다. 데일리에 없던 뉴스는 지난달 발표된 주요 경제지표·정책일 때만 추가하고, 원문을 확인해 출처와 url을 단다.
- 한국 경제지표, 중국 경제지표·정책이 각각 1개 이상 들어가야 한다. 각 항목의 date는 기사 날짜(지난달)여야 한다.

## 월간호: 홈 비교표·흐름 그래프 규칙

- 월호 json의 `featureCompare`에 이번 호에서 가장 대표적인 비교표가 들어 있는 글의 slug를 적는다. 홈 커버 아래 ‘COMPARE · 이달의 비교표’에 그 글의 첫 번째 `:::compare` 표가 보인다.
- `src/series.json`은 홈 ‘TREND LINES’ 그래프의 데이터다. 월간호를 만들 때 각 지표에 새로 발표된 달의 값을 `points` 끝에 한 점씩 추가한다(`{ "period": "YYYY-MM", "value": 숫자 }`). 원문에서 확인한 값만 넣고, 발표되지 않은 달은 건너뛴다. 기존 점은 지우지 않는다. 출처가 바뀌면 `source`·`url`도 최신 발표로 고친다.
- 새 지표를 추가할 때는 매달 발표되는 것만 넣는다(id, name, note, unit, deltaUnit, decimals, source, url, points 2개 이상). name·note·unit·source는 `src/i18n/strings.json`에 번역을 추가한다.
