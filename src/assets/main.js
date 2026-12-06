/* 中SIGNAL — 검색, 카테고리 필터, 구독 폼 */
(function () {
  var root = window.SITE_ROOT || '';

  // ---------- 검색 ----------
  var toggle = document.querySelector('[data-search-toggle]');
  var panel = document.getElementById('search');
  var input = document.getElementById('search-input');
  var results = document.querySelector('[data-search-results]');
  var index = window.SEARCH_INDEX || [];
  var lang = (document.documentElement.lang || 'ko').slice(0, 2);
  var langDir = lang === 'zh' || lang === 'en' ? lang + '/' : '';

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function render(q) {
    q = q.trim().toLowerCase();
    if (!q) { results.innerHTML = ''; return; }
    var hits = index.filter(function (p) {
      return (p.t + ' ' + p.d + ' ' + p.c + ' ' + p.k).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 8);
    results.innerHTML = hits.length
      ? hits.map(function (p) {
          return '<li><a href="' + root + (/^posts\//.test(p.u) ? langDir : '') + p.u + '">' + escapeHTML(p.t) + '<small>' + escapeHTML(p.c) + ' · ' + escapeHTML(p.i) + '</small></a></li>';
        }).join('')
      : '<li><a>' + ({ zh: '没有搜索结果。', en: 'No results.' }[lang] || '검색 결과가 없습니다.') + '</a></li>';
  }

  if (toggle && panel) {
    toggle.addEventListener('click', function () {
      var open = panel.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) input.focus();
    });
    input.addEventListener('input', function () { render(input.value); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { panel.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
    });
  }

  // ---------- 휴대폰 메뉴 버튼 ----------
  var menuBtn = document.querySelector('[data-menu-toggle]');
  var header = document.querySelector('.site-header');
  if (menuBtn && header) {
    var setMenu = function (open) { header.classList.toggle('is-menu-open', open); menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false'); };
    menuBtn.addEventListener('click', function () { setMenu(!header.classList.contains('is-menu-open')); });
    header.querySelectorAll('.nav a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }

  // ---------- 휴대폰 메뉴: 오른쪽에 더 있으면 흐리게, 끝까지 밀면 흐림 제거 ----------
  var nav = document.querySelector('.nav');
  if (nav) {
    var navEnd = function () { nav.classList.toggle('is-end', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4); };
    nav.addEventListener('scroll', navEnd, { passive: true });
    window.addEventListener('resize', navEnd);
    navEnd();
  }

  // ---------- 새 글 표시: 안 본 데일리·월간 리포트가 있으면 메뉴에 NEW ----------
  // 처음 온 방문자는 오늘(데일리)·이번 달(월간호, 한국 시간) 것일 때만 표시
  var kstToday = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  document.querySelectorAll('[data-new-key]').forEach(function (a) {
    var key = a.dataset.newKey, latest = a.dataset.newLatest, seen = '';
    try { seen = localStorage.getItem(key) || ''; } catch (e) {}
    var here = a.pathname.replace(/\.html$/, '') === location.pathname.replace(/\.html$/, '');
    if (here) {
      try { localStorage.setItem(key, latest); } catch (e) {}
      return;
    }
    var isNew = seen ? latest > seen : latest === kstToday.slice(0, latest.length);
    var badge = a.querySelector('.nav-new');
    if (badge && isNew) badge.hidden = false;
    if (isNew) showToast(a, key, latest);
  });
  // 미리보기: 주소 끝에 ?toast 를 붙이면 기록과 상관없이 데일리 팝업을 띄운다
  if (/[?&]toast\b/.test(location.search)) {
    var dl = document.querySelector('[data-new-key="dailySeen"]');
    if (dl) { try { localStorage.removeItem('dailySeenToast'); } catch (e) {} showToast(dl, 'dailySeen', 'preview'); }
  }

  // 새 글 팝업: 오른쪽 위에 작게, 같은 글은 한 번만, 6초 뒤 자동으로 사라짐
  var toastShown = false;
  function showToast(a, key, latest) {
    if (toastShown) return;
    var tkey = key + 'Toast', told = '';
    try { told = localStorage.getItem(tkey) || ''; } catch (e) {}
    if (told === latest) return;
    toastShown = true;
    if (latest !== 'preview') { try { localStorage.setItem(tkey, latest); } catch (e) {} }
    var L = { zh: ['新一期月度报告已发布', '今日每日资讯已更新', '查看 →', '关闭提醒'], en: ['A new monthly report is out', "Today's daily news is up", 'View →', 'Close'] }[(document.documentElement.lang || 'ko').slice(0, 2)] || ['새 월간 리포트가 나왔습니다', '오늘의 데일리 뉴스가 올라왔습니다', '보기 →', '알림 닫기'];
    var label = key === 'reportSeen' ? L[0] : L[1];
    var t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.innerHTML = '<a class="toast__link" href="' + a.getAttribute('href') + '"><span class="toast__dot" aria-hidden="true"></span>' + label + '<span class="toast__go">' + L[2] + '</span></a><button type="button" class="toast__close" aria-label="' + L[3] + '">×</button>';
    document.body.appendChild(t);
    var hide = function () { t.classList.remove('is-in'); setTimeout(function () { t.remove(); }, 300); };
    t.querySelector('.toast__close').addEventListener('click', hide);
    setTimeout(function () { t.classList.add('is-in'); }, 600);
    setTimeout(hide, latest === 'preview' ? 15600 : 6600);
  }

  // ---------- 아카이브 카테고리 필터 (#beauty 같은 주소로 바로 열림) ----------
  var filters = document.querySelectorAll('[data-filter]');
  if (filters.length) {
    var empty = document.querySelector('[data-empty]');
    var title = document.querySelector('[data-archive-title]');
    var apply = function (id) {
      // #type-trend 처럼 글 종류로 거르기 (상단 '트렌드' 메뉴)
      var type = id.indexOf('type-') === 0 ? id.slice(5) : '';
      if (title) title.textContent = type ? type.toUpperCase() : 'ARCHIVE';
      var valid = type || Array.prototype.some.call(filters, function (b) { return b.dataset.filter === id; });
      if (!valid) id = 'all';
      filters.forEach(function (b) {
        var on = b.dataset.filter === id;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var shown = 0;
      document.querySelectorAll('[data-issue]').forEach(function (group) {
        var n = 0;
        group.querySelectorAll('[data-cat]').forEach(function (card) {
          var show = type ? card.dataset.type === type : (id === 'all' || card.dataset.cat === id);
          card.hidden = !show;
          if (show) n++;
        });
        group.hidden = n === 0;
        shown += n;
      });
      if (empty) empty.hidden = shown !== 0;
    };
    filters.forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.dataset.filter;
        try { history.replaceState(null, '', id === 'all' ? location.pathname : '#' + id); } catch (e) {}
        apply(id);
      });
    });
    var fromHash = function () {
      var h = location.hash.replace('#', '');
      if (h.indexOf('issue-') === 0) { apply('all'); return; }
      apply(h || 'all');
    };
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  // ---------- KOREA NOW 더보기 ----------
  document.querySelectorAll('[data-korea-more]').forEach(function (btn) {
    var list = document.getElementById(btn.getAttribute('aria-controls'));
    btn.addEventListener('click', function () {
      var open = list.classList.toggle('is-collapsed') === false;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open) list.scrollIntoView({ block: 'nearest' });
    });
  });

  // ---------- 데일리 달력: 날짜를 누르면 그날 뉴스만 보여 줌 ----------
  var cal = document.querySelector('[data-cal]');
  if (cal) {
    var months = cal.querySelectorAll('[data-cal-month]');
    var days = document.querySelectorAll('.daily--page');
    var allBtn = cal.querySelector('[data-cal-all]');
    var cur = months.length - 1;
    var showMonth = function (i) {
      cur = Math.max(0, Math.min(months.length - 1, i));
      months.forEach(function (m, j) {
        m.hidden = j !== cur;
        m.querySelector('[data-cal-step="-1"]').disabled = j === 0;
        m.querySelector('[data-cal-step="1"]').disabled = j === months.length - 1;
      });
    };
    var pager = document.querySelector('[data-pager]');
    var PER = 5, page = 1;
    var renderPager = function (date) {
      var n = Math.ceil(days.length / PER);
      if (date || n < 2) { pager.innerHTML = ''; return; }
      var h = '<button type="button" data-page="' + (page - 1) + '"' + (page === 1 ? ' disabled' : '') + ' aria-label="Previous page">‹</button>';
      for (var i = 1; i <= n; i++) h += '<button type="button" data-page="' + i + '"' + (i === page ? ' class="is-active" aria-current="page"' : '') + '>' + i + '</button>';
      h += '<button type="button" data-page="' + (page + 1) + '"' + (page === n ? ' disabled' : '') + ' aria-label="Next page">›</button>';
      pager.innerHTML = h;
    };
    if (pager) pager.addEventListener('click', function (e) {
      var b = e.target.closest('[data-page]');
      if (!b || b.disabled) return;
      page = Number(b.dataset.page);
      pick('');
      document.querySelector('.page-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    var pick = function (date) {
      days.forEach(function (d, i) { d.hidden = date ? d.id !== 'd-' + date : Math.floor(i / PER) !== page - 1; });
      if (pager) renderPager(date);
      cal.querySelectorAll('[data-cal-day]').forEach(function (a) { a.classList.toggle('is-active', a.dataset.calDay === date); });
      allBtn.hidden = !date;
    };
    cal.addEventListener('click', function (e) {
      var step = e.target.closest('[data-cal-step]');
      if (step) { showMonth(cur + Number(step.dataset.calStep)); return; }
      var day = e.target.closest('[data-cal-day]');
      if (day) {
        e.preventDefault();
        pick(day.dataset.calDay);
        try { history.replaceState(null, '', '#d-' + day.dataset.calDay); } catch (err) {}
        var sec = document.getElementById('d-' + day.dataset.calDay);
        if (sec && window.innerWidth < 900) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (e.target.closest('[data-cal-all]')) {
        page = 1;
        pick('');
        try { history.replaceState(null, '', location.pathname); } catch (err) {}
      }
    });
    var h = /^#d-(\d{4}-\d\d-\d\d)$/.exec(location.hash);
    if (h && document.getElementById('d-' + h[1])) {
      months.forEach(function (m, j) { if (m.dataset.calMonth === h[1].slice(0, 7)) cur = j; });
      pick(h[1]);
    } else pick('');
    showMonth(cur);
  }

  // ---------- 구독 폼 ----------
  document.querySelectorAll('[data-subscribe]').forEach(function (form) {
    var sl = (document.documentElement.lang || 'ko').slice(0, 2);
    var M = {
      zh: ['请确认邮箱地址。', '请同意收集和使用个人信息。', '正在提交…', '订阅申请已完成。请查收邮件。', '未能直接提交，将前往订阅页面。', '电子报正在准备中，开放后可在此直接订阅。'],
      en: ['Please check your email address.', 'Please agree to the collection and use of personal information.', 'Submitting…', 'You are subscribed. Please check your inbox.', 'Could not submit here. Taking you to the subscription page.', 'The newsletter is coming soon. You will be able to sign up right here.']
    }[sl] || ['이메일 주소를 확인해 주세요.', '개인정보 수집·이용에 동의해 주세요.', '신청하는 중입니다…', '구독 신청이 완료됐습니다. 메일함을 확인해 주세요.', '바로 신청하지 못했습니다. 구독 페이지로 이동합니다.', '뉴스레터는 준비 중입니다. 오픈하면 이 자리에서 바로 신청할 수 있습니다.'];
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = form.querySelector('.form-msg');
      var url = form.dataset.url;
      var api = form.dataset.api;
      if (api) {
        var email = form.querySelector('input[name=email]').value.trim();
        var consent = form.querySelector('input[name=consent]');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = M[0]; return; }
        if (consent && !consent.checked) { msg.textContent = M[1]; return; }
        var btn = form.querySelector('button[type=submit]');
        btn.disabled = true;
        msg.textContent = M[2];
        fetch(api, { method: 'POST', body: new URLSearchParams({ email: email }) })
          .then(function (res) {
            if (!res.ok) throw new Error(res.status);
            return res.text();
          })
          .then(function (text) {
            var err = /@ERROR_MSG:([^>]*?)-->/.exec(text || '');
            if (err) { msg.textContent = err[1].trim(); return; }
            msg.textContent = M[3];
            form.reset();
          })
          .catch(function () {
            msg.textContent = M[4];
            if (url) window.location.href = url;
          })
          .then(function () { btn.disabled = false; });
        return;
      }
      if (url) {
        window.location.href = url;
        return;
      }
      msg.textContent = M[5];
    });
  });
})();

// 인사 팝업: 방문(탭)마다 한 번. ‘일주일간 보지 않기’를 누르면 7일 동안 안 뜬다. 미리보기는 주소 끝에 ?welcome
(function () {
  var w = document.getElementById('welcome');
  if (!w) return;
  var force = /[?&]welcome\b/.test(location.search), WEEK = 7 * 24 * 60 * 60 * 1000;
  var skip = false;
  try { skip = Date.now() < Number(localStorage.getItem('cs_welcome_until') || 0) || sessionStorage.getItem('cs_welcome') === '1'; } catch (e) {}
  if (skip && !force) return;
  function close(forToday) {
    w.hidden = true;
    document.removeEventListener('keydown', onKey);
    try {
      sessionStorage.setItem('cs_welcome', '1');
      if (forToday) localStorage.setItem('cs_welcome_until', String(Date.now() + WEEK));
    } catch (e) {}
  }
  function onKey(e) { if (e.key === 'Escape') close(false); }
  w.hidden = false;
  w.addEventListener('click', function (e) {
    if (e.target.closest('[data-welcome-today]')) close(true);
    else if (e.target === w || e.target.closest('[data-welcome-close]')) close(false);
  });
  document.addEventListener('keydown', onKey);
  var ok = w.querySelector('.welcome__ok'); if (ok) ok.focus();
})();

// 의견 메일(팝업·푸터) 제목을 페이지 언어에 맞춘다
(function () {
  var lang = (document.documentElement.lang || 'ko').toLowerCase();
  var subj = lang.indexOf('zh') === 0 ? '中SIGNAL 意见反馈' : lang.indexOf('en') === 0 ? '中SIGNAL feedback' : '中SIGNAL 의견';
  document.querySelectorAll('a[data-feedback]').forEach(function (a) {
    a.href = a.href.split('?')[0] + '?subject=' + encodeURIComponent(subj);
  });
})();
