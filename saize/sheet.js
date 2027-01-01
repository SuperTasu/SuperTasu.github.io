// シート表示。data.json の中の「シートの形のデータ(book)」を、スプレッドシートと同じ並びで出す。見た目はカレンダーに合わせる。
// 計算はGASが済ませていて、cell.d に画面に出す文字が入っている。セルを直すと、GASが計算し直して保存する。
(function () {
  // 色と文字は、予定のカレンダーと同じ
  // 下のタブ（.bottom-tab-bar, z-index 160以上）はこの上に出したままにするので、スマホは下、PCは右下を空ける
  const CSS = '.sv{position:fixed;inset:0;z-index:155;background:#0a1014;color:#e8edf0;color-scheme:dark;display:flex;flex-direction:column;font-size:13px;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}' +
    'body:has(.sv) #syncStatus{top:auto!important;bottom:calc(120px + env(safe-area-inset-bottom,0px))}' +
    '.sv button,.sv select,.sv input{font:inherit;color:inherit}.sv button{cursor:pointer}' +
    '.sv-head{display:flex;align-items:center;gap:8px;padding:6px 10px;background:#0f171c;border-bottom:1px solid #2a3238}' +
    '.sv-mon{position:relative;font-size:1.25rem;font-weight:800;letter-spacing:.02em;color:#fff;white-space:nowrap}.sv-mon small{font-size:.7rem;color:#aab5bd;margin-left:4px}.sv-mon select{position:absolute;inset:0;width:100%;opacity:0;font-size:16px;cursor:pointer}.sv-mon:focus-within{outline:2px solid #3b9ae1;border-radius:4px}' +
    '.sv .sv-year{background:transparent;border:0;color:#fff;font-size:1.15rem;font-weight:800}.sv option{background:#121c22;color:#e8edf0}' +
    '.sv-head{flex-wrap:wrap;row-gap:4px}.sv-mode{display:flex;background:#121c22;border:1px solid #2a3238;border-radius:8px;padding:2px}.sv-mode button{width:36px;height:30px;display:flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:none;color:#aab5bd}.sv-mode .on{background:#2a3a44;color:#fff}' +
    '.sv-acts{margin-left:auto;display:flex;align-items:center;gap:4px}.sv-upd{font-size:.6rem;line-height:1.15;color:#8a949b;text-align:right;white-space:nowrap}.sv-upd b{color:#c3c8de}.sv-acts .sp-icon{width:34px;height:34px}.sv .sv-new{width:44px;height:32px;border:0;border-radius:12px;background:#8ab4f8;color:#0b1530;font-size:1.4rem;line-height:1}body.ro .sv .sv-new{display:none}' +
    '@media(max-width:600px){.sv-acts{display:contents}.sv-head .nt-bell{margin-left:auto}.sv-head::after{content:"";order:1;flex:0 0 100%}.sv-mode{order:2}.sv-upd{order:3;margin:0 auto}.sv-head .sv-sw{order:4;margin-left:0}.sv-mode button,.sv-sw button{width:40px;height:26px}}' +
    '.sv-sw{display:flex;background:#121c22;border:1px solid #2a3238;border-radius:8px;padding:2px}.sv-sw button{width:36px;height:30px;display:flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:none;color:#aab5bd}.sv-sw .on{background:#2a3a44;color:#fff}' +
    '.sv-bar{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid #2a3238;background:#0f171c}' +
    '.sv-at{min-width:38px;text-align:center;font-weight:800;color:#8ac4f5}.sv-bar input{flex:1;min-width:0;height:36px;font-size:16px;border:1px solid #2a3238;border-radius:6px;padding:0 8px;background:#121c22;color:#fff}.sv-bar input:focus{outline:2px solid #3b9ae1;outline-offset:-1px}' +
    '.sv-bar input[readonly]{background:#0f171c;color:#aab5bd}.sv-bar .sv-ok{height:36px;border:0;border-radius:6px;background:#3b9ae1;color:#fff;font-weight:700;padding:0 14px;white-space:nowrap}.sv-bar button:disabled{opacity:.4;cursor:default}.sv-bar select{height:36px;border:1px solid #2a3238;border-radius:6px;background:#121c22}' +
    '.sv-msg{padding:6px 10px;background:#3a1a1d;color:#fca5a5;font-size:13px}.sv-msg:empty{display:none}' +
    '.sv-gw{flex:1;min-height:0;position:relative;display:flex}.sv-jump{position:absolute;right:12px;bottom:12px;z-index:3;border:0;border-radius:999px;height:36px;padding:0 14px;color:#fff;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.5);background:#c9622f}.sv-jump.up{background:#3d6fd0}.sv-jump[hidden]{display:none}' +
    '.sv-grid{flex:1;min-width:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
    '.sv table{border-collapse:separate;border-spacing:0}.sv th,.sv td{border-right:1px solid #2a3238;border-bottom:1px solid #2a3238;height:30px;padding:0 5px;white-space:nowrap}' +
    '.sv th{background:#0f171c;color:#7d8890;font-weight:700;font-size:11px;text-align:center;position:sticky;z-index:1}.sv thead th{top:0;height:24px}.sv tbody th{left:0;min-width:34px}.sv thead th:first-child{left:0;z-index:2}' +
    '.sv td{min-width:76px;cursor:cell;background:#0a1014;font-variant-numeric:tabular-nums}.sv td.n{text-align:right}.sv td.z{color:#5d6870}.sv td.h{background:#121c22;color:#aab5bd;font-weight:700;font-size:12px}' +
    '.sv td.sat{color:#3b9ae1}.sv td.hol{color:#f87171}.sv td.today span{background:#f2283c;color:#fff;font-weight:800;border-radius:999px;padding:3px 8px;margin-left:-4px}' +
    '.sv td.yuto,.sv td.yuma{padding:0 3px}.sv td.yuto span,.sv td.yuma span{display:block;border-radius:3px;padding:2px 4px;text-align:center;color:#fff;font-weight:700}.sv td.yuto span{background:#3d6fd0}.sv td.yuma span{background:#c9622f}' +
    '.sv td.on{box-shadow:inset 0 0 0 2px #3b9ae1}.sv th.on{background:#1d3444;color:#8ac4f5}' +
    '.sv-tabs{display:flex;align-items:center;gap:4px;border-top:1px solid #2a3238;background:#0f171c;height:62px;padding:0 330px 0 6px}@media(max-width:899px){.sv{padding-bottom:calc(66px + env(safe-area-inset-bottom,0px))}.sv-tabs{height:46px;padding-right:6px}}.sv-tabs button{border:0;background:none;border-radius:999px;height:36px;padding:0 13px;color:#aab5bd;font-weight:700;white-space:nowrap}.sv-tabs .on{background:#173848;color:#5cc3f5}.sv-tabs .sv-plus{font-size:1.3rem;font-weight:400;color:#5cc3f5}' +
    '.sv-list{display:flex;overflow-x:auto;flex:1;scrollbar-width:none}' +
    '.sv-add{display:flex;gap:8px;align-items:center;padding:8px;border-top:1px solid #2a3238;background:#0f171c;flex-wrap:wrap}.sv-add[hidden]{display:none}.sv-add select,.sv-add button{height:36px;border:1px solid #2a3238;border-radius:6px;background:#121c22;padding:0 10px}.sv-add .sv-make{background:#3b9ae1;border-color:#3b9ae1;color:#fff;font-weight:700}';
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

  let watch = null, onData0 = null;
  let el = null, year = 0, name = '', at = 'A1', base = '', dirty = false, busy = false, changed = false;
  const q = function (s) { return el.querySelector(s); };
  const esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  const col = function (c) { return String.fromCharCode(64 + c); };
  const pos = function (a) { const m = a.match(/^([A-Z]+)(\d+)$/); return { c: m[1].length > 1 ? 27 : m[1].charCodeAt(0) - 64, r: Number(m[2]) }; };

  function sheets() { const d = window.siteData(); return (d && d.book && d.book.years[year]) || []; }
  function sheet() { return sheets().find(function (s) { return s.n === name; }); }
  function years() { return Object.keys(window.siteData().book.years).map(Number); }
  // 入力欄に出す内容。GASの cellInput_ と同じ
  function inputOf(cell) { return !cell ? '' : cell.f || (typeof cell.v === 'string' ? cell.v : cell.d); }

  window.openSheetView = function () {
    if (el) return;
    const start = window.sheetStart ? window.sheetStart() : {};
    el = document.createElement('div');
    el.className = 'sv';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'シート表示');
    el.innerHTML = '<style>' + CSS + '</style><div class="sv-head"><span class="sv-mon"><span class="sv-name"></span><small>▾</small><select class="sv-pick" aria-label="シートを選ぶ"></select></span><select class="sv-year" aria-label="年"></select><span class="sv-mode" role="group" aria-label="表示モード"></span><span class="sv-sw" role="group" aria-label="表示切り替え"></span>' +
      '<span class="sv-acts"><span class="sv-upd"></span><button type="button" class="sp-icon sp-refresh sv-reload" aria-label="更新">&#8635;</button><button type="button" class="sv-new" aria-label="シフト追加">+</button></span></div>' +
      '<form class="sv-bar"><span class="sv-at">A1</span>' +
      '<input class="sv-in" autocomplete="off" autocapitalize="off" aria-label="セルの内容"><select class="sv-color" aria-label="文字の色" hidden><option value="">黒</option><option value="#0000ff">青（収入）</option><option value="#ff0000">赤（支出）</option></select><button type="submit" class="sv-ok" disabled>保存</button></form>' +
      '<div class="sv-msg" role="alert"></div><div class="sv-gw"><div class="sv-grid"></div><button type="button" class="sv-jump" hidden></button></div>' +
      '<div class="sv-add" hidden><select class="sv-ay" aria-label="追加する年"></select><select class="sv-am" aria-label="追加する月"></select><button type="button" class="sv-make">この月を追加</button><button type="button" class="sv-noadd">やめる</button></div>' +
      '<div class="sv-tabs"><button type="button" class="sv-plus" aria-label="月を追加">＋</button><div class="sv-list"></div></div>';
    document.body.appendChild(el);
    document.body.style.overflow = 'hidden';
    changed = false;
    // 予定のページと同じ切り替えボタン。カレンダー・リストを押すと閉じる
    ['Calendar', 'List', 'Sheet'].forEach(function (k) {
      const b = document.createElement('button'), src = document.getElementById('viewBtn' + k);
      b.type = 'button'; b.innerHTML = src.innerHTML; b.setAttribute('aria-label', src.getAttribute('aria-label'));
      if (k === 'Sheet') { b.className = 'on'; b.setAttribute('aria-current', 'true'); }
      else { b.className = 'sv-to' + k; b.onclick = function () { close(k.toLowerCase()); }; }
      q('.sv-sw').appendChild(b);
    });
    // 予定のページの上と同じボタンを全部出す: 人間用・AI用、最終更新、お知らせ、更新、＋
    [['Human', 'human'], ['AI', 'ai']].forEach(function (k) {
      const b = document.createElement('button'), src = document.getElementById('mode' + k[0]);
      if (!src) return;
      b.type = 'button'; b.innerHTML = src.innerHTML; b.setAttribute('aria-label', src.getAttribute('aria-label'));
      if (k[1] === 'human') { b.className = 'on'; b.setAttribute('aria-current', 'true'); }
      else { b.className = 'sv-toAI'; b.onclick = function () { close(null, function () { window.setMode('ai'); }); }; }
      q('.sv-mode').appendChild(b);
    });
    const bell = document.querySelector('#pageShiftApp .nt-bell');
    if (bell) q('.sv-acts').insertBefore(bell.cloneNode(true), q('.sv-reload'));
    const upd = document.getElementById('lastUpd');
    const showUpd = function () { if (el) q('.sv-upd').innerHTML = upd ? upd.innerHTML : ''; };
    showUpd();
    watch = upd ? new MutationObserver(showUpd) : null;
    if (watch) watch.observe(upd, { childList: true, subtree: true, characterData: true });
    q('.sv-reload').onclick = function () {
      leave(function () {
        if (window.loadDashboard) window.loadDashboard(true, true);
        window.siteLatest().then(function () { if (el && !dirty && !busy) draw(); }, function (e) { if (el) msg(e.message); });
      });
    };
    q('.sv-new').onclick = function () { leave(function () { window.openModal(); }); };
    // ＋やほかの端末で予定が変わったら、シートも新しくする
    onData0 = window.onData || null;
    window.onData = function (d) {
      if (onData0) onData0(d);
      if (el && d && d.book && year && d.book.years[year] && !dirty && !busy) { if (!sheet()) name = (sheets()[0] || {}).n || ''; draw(); }
    };
    q('.sv-pick').onchange = function () { const n = this.value; this.value = name; leave(function () { name = n; at = 'A1'; draw(); }); };
    q('.sv-in').oninput = mark;
    q('.sv-color').onchange = mark;
    q('.sv-bar').onsubmit = function (e) { e.preventDefault(); saveCell(true); };
    q('.sv-in').onkeydown = function (e) { if (e.key === 'Escape') { e.stopPropagation(); select(at); } };
    // ゆうまの表（2つ目の「日付」の行）へ飛ぶ。そこより下にいるときは、ゆうとの表へ戻る
    q('.sv-jump').onclick = function () {
      const g = q('.sv-grid'), r = yumaRow(), th = r && q('th[data-r="' + r + '"]');
      if (!th) return;
      const top = this.classList.contains('up') ? 0 : th.offsetTop - q('thead').offsetHeight;
      g.scrollTo({ top: top, behavior: 'smooth' });
    };
    q('.sv-grid').onscroll = jumpLabel;
    q('.sv-grid').onclick = function (e) { const td = e.target.closest('td'); if (td) leave(function () { select(td.dataset.a); if (canType() && matchMedia('(pointer:fine)').matches) q('.sv-in').select(); }); };
    q('.sv-year').onchange = function () { const y = Number(this.value); this.value = String(year); leave(function () { year = y; name = (sheets()[0] || {}).n || ''; at = 'A1'; draw(); }); };
    q('.sv-list').onclick = function (e) { const b = e.target.closest('button'); if (b) leave(function () { name = b.dataset.n; at = 'A1'; draw(); }); };
    q('.sv-plus').onclick = showAdd;
    q('.sv-noadd').onclick = function () { q('.sv-add').hidden = true; };
    q('.sv-make').onclick = addMonth;
    q('.sv-grid').textContent = '読み込み中...';
    const ready = function (d) {
      if (!el) return;
      if (!d.book) { q('.sv-grid').textContent = 'シートのデータがまだありません。'; return; }
      if (!year || !d.book.years[year]) {
        year = d.book.years[start.year] ? start.year : years().pop();
        name = start.name;
      }
      if (!sheet()) name = (sheets()[0] || {}).n || '';
      if (!dirty) draw();
    };
    year = 0;
    window.siteLoad().then(function (d) {
      ready(d);
      const t = d.generatedAt;
      window.siteLatest().then(function (n) { if (n && n.generatedAt !== t) ready(n); }, function () {});
    }).catch(function (e) { if (el) q('.sv-grid').textContent = e.message; });
  };

  // ほかのタブへ移るとき（switchTab）にも使う
  window.closeSheetView = function (then) { if (el) close(null, then); else then(); };

  function close(view, then) {
    leave(function () {
      el.remove(); el = null;
      if (watch) { watch.disconnect(); watch = null; }
      window.onData = onData0; onData0 = null;
      document.body.style.overflow = '';
      if (view) window.setScheduleView(view);
      if (window.onSheetClosed) window.onSheetClosed(changed);
      if (then) then();
    });
  }

  // 打ちかけの内容があるときは、消さずに知らせる
  function leave(then) {
    if (busy) return;
    if (dirty) { msg('セル ' + at + ' の変更がまだ保存されていません。「保存」を押すか、もう一度押すと取り消します。'); dirty = false; return; }
    msg('');
    then();
  }
  function msg(t) { q('.sv-msg').textContent = t; }
  function canType() { return window.canEdit() && !busy; }
  function mark() {
    const cell = (sheet() || { c: {} }).c[at];
    dirty = q('.sv-in').value !== base || (!q('.sv-color').hidden && !!q('.sv-in').value && q('.sv-color').value !== colorOf(cell));
    q('.sv-ok').disabled = !dirty || !canType();
  }
  function colorOf(cell) { const k = cell && cell.k; return k === '#0000ff' || k === '#ff0000' ? k : ''; }

  function draw() {
    const s = sheet(), d = window.siteData();
    q('.sv-plus').hidden = !window.canEdit();
    q('.sv-year').innerHTML = years().map(function (y) { return '<option' + (y === year ? ' selected' : '') + '>' + y + '</option>'; }).join('');
    q('.sv-list').innerHTML = sheets().map(function (x) { return '<button type="button" data-n="' + esc(x.n) + '"' + (x.n === name ? ' class="on" aria-current="true"' : '') + '>' + esc(x.n) + '</button>'; }).join('');
    const mon = name.match(/^(\d+)月$/);
    q('.sv-name').textContent = mon ? MONTHS[mon[1] - 1] : name;
    q('.sv-pick').innerHTML = sheets().map(function (x) { return '<option' + (x.n === name ? ' selected' : '') + '>' + esc(x.n) + '</option>'; }).join('');
    const tab = q('.sv-list .on');
    if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!s) { q('.sv-grid').textContent = 'シートがありません。'; return; }
    let rows = 0, cols = 0;
    Object.keys(s.c).forEach(function (a) { const p = pos(a); rows = Math.max(rows, p.r); cols = Math.max(cols, p.c); });
    rows = Math.max(rows + 10, 30); cols = Math.min(26, Math.max(cols + 1, 8));
    const look = lookOf(s);
    let h = '<table><thead><tr><th></th>';
    for (let c = 1; c <= cols; c++) h += '<th data-c="' + c + '">' + col(c) + '</th>';
    h += '</tr></thead><tbody>';
    for (let r = 1; r <= rows; r++) {
      h += '<tr><th data-r="' + r + '">' + r + '</th>';
      for (let c = 1; c <= cols; c++) {
        const a = col(c) + r, x = s.c[a];
        if (!x) { h += '<td data-a="' + a + '"></td>'; continue; }
        const num = typeof x.v === 'number' || (x.f && /^[-\d.,:\/]+(\/[日月火水木金土])?$/.test(x.d));
        const cls = [num ? 'n' : '', look(c, r, x.d)].join(' ').trim(), k = shade(x.k);
        h += '<td data-a="' + a + '"' + (cls ? ' class="' + cls + '"' : '') + (k ? ' style="color:' + k + '"' : '') + '><span>' + esc(x.d) + '</span></td>';
      }
      h += '</tr>';
    }
    const g = q('.sv-grid'), same = g.dataset.key === year + name, top = g.scrollTop, left = g.scrollLeft;
    g.innerHTML = h + '</tbody></table>';
    g.dataset.key = year + name;
    g.scrollTop = same ? top : 0; g.scrollLeft = same ? left : 0;
    select(at);
    jumpLabel();
  }

  // 月のシートで、ゆうまの表の見出し（2つ目の「日付」）がある行
  function yumaRow() {
    const s = sheet();
    if (!s || !/^\d+月$/.test(s.n)) return 0;
    const rows = Object.keys(s.c).filter(function (a) { return /^A\d+$/.test(a) && ((s.c[a] || {}).d || '').trim() === '日付'; }).map(function (a) { return pos(a).r; }).sort(function (x, y) { return x - y; });
    return rows.length > 1 ? rows[1] : 0;
  }
  function jumpLabel() {
    if (!el) return;
    const b = q('.sv-jump'), r = yumaRow(), th = r && q('th[data-r="' + r + '"]');
    b.hidden = !th;
    if (!th) return;
    const below = q('.sv-grid').scrollTop + q('thead').offsetHeight + 4 >= th.offsetTop;
    b.classList.toggle('up', below);
    b.textContent = below ? '↑ ゆうとの表へ' : '↓ ゆうまの表へ';
  }

  // 暗い背景で読めるように、シートの文字色を置き換える
  function shade(k) { return k === '#0000ff' ? '#8ab4f8' : k === '#ff0000' ? '#f87171' : ''; }

  // カレンダーと同じ印を付ける: 勤務時間は人の色、土曜は青、今日は赤い丸
  function lookOf(s) {
    const text = function (a) { return ((s.c[a] || {}).d || '').trim(); };
    const month = /^\d+月$/.test(s.n), heads = [], now = new Date();
    Object.keys(s.c).forEach(function (a) { if (/^A\d+$/.test(a) && text(a) === '日付') heads.push(pos(a).r); });
    heads.sort(function (x, y) { return x - y; });
    const dayOf = function (t) {
      const m = t.match(/^(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})(?:\/|$)/);
      return m ? new Date(Number(m[1] || year), m[2] - 1, Number(m[3])) : null;
    };
    return function (c, r, t) {
      if (!t) return '';
      if (heads.indexOf(r) >= 0 || (!month && r === 1)) return 'h';
      if (!month) return '';
      const day = dayOf(text('A' + r));
      if (day && dayOf(t)) return day.toDateString() === now.toDateString() ? 'today' : window.jpHoliday && jpHoliday(day.getFullYear() + '-' + (day.getMonth() + 1) + '-' + day.getDate()) ? 'hol' : day.getDay() === 6 ? 'sat' : '';
      if (day && /^\d{1,2}:\d{2}$/.test(t)) {
        // 新しい形は上がゆうと、下がゆうま。前の形はゆうまが右側（N・O列）
        if (c === 2 || c === 3) return heads.length > 1 && r > heads[1] ? 'yuma' : 'yuto';
        if (heads.length < 2 && (c === 14 || c === 15)) return 'yuma';
      }
      return /^(0|0:00)$/.test(t) ? 'z' : '';
    };
  }

  function select(a) {
    at = a;
    el.querySelectorAll('.sv-grid .on').forEach(function (x) { x.classList.remove('on'); });
    const p = pos(a), td = q('td[data-a="' + a + '"]'), cell = sheet().c[a];
    if (td) td.classList.add('on');
    [q('th[data-c="' + p.c + '"]'), q('th[data-r="' + p.r + '"]')].forEach(function (x) { if (x) x.classList.add('on'); });
    base = inputOf(cell);
    q('.sv-at').textContent = a;
    q('.sv-in').value = base;
    q('.sv-in').readOnly = !canType();
    q('.sv-color').hidden = name !== '年間支出' || !window.canEdit();
    q('.sv-color').value = colorOf(cell);
    dirty = false;
    q('.sv-ok').disabled = true;
  }

  function work(p) {
    busy = true; msg('');
    q('.sv-ok').disabled = true; q('.sv-in').readOnly = true; q('.sv-make').disabled = true;
    return p.then(function (r) { busy = false; q('.sv-make').disabled = false; q('.sv-in').readOnly = false; return r; },
      function (e) { busy = false; q('.sv-make').disabled = false; q('.sv-in').readOnly = false; return { success: false, message: e.message }; });
  }

  function saveCell(down) {
    mark();
    if (!dirty || !canType()) return;
    const text = q('.sv-in').value, color = q('.sv-color').hidden ? undefined : q('.sv-color').value;
    work(window.siteSave('setCell', [year, name, at, text, color], base)).then(function (res) {
      if (!res.success) {
        msg(res.message);
        if (res.conflict) base = res.now; // もう一度押したら上書きする
        q('.sv-ok').disabled = false; dirty = true;
        return;
      }
      changed = true; dirty = false;
      if (down) { const p = pos(at); if (q('td[data-a="' + col(p.c) + (p.r + 1) + '"]')) at = col(p.c) + (p.r + 1); }
      draw();
    });
  }

  function has(y, m) { return ((window.siteData().book.years[y]) || []).some(function (s) { return parseInt(s.n, 10) === m; }); }
  function showAdd() {
    leave(function () {
      const ys = years(), last = ys[ys.length - 1];
      // いちばん新しい月の次を、最初から選んでおく
      let y = last, m = 12;
      while (m > 0 && !has(y, m)) m--;
      m++; if (m > 12) { y++; m = 1; }
      q('.sv-ay').innerHTML = ys.concat(last + 1).map(function (x) { return '<option value="' + x + '"' + (x === y ? ' selected' : '') + '>' + x + '年</option>'; }).join('');
      q('.sv-am').innerHTML = Array.from({ length: 12 }, function (_, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === m ? ' selected' : '') + '>' + (i + 1) + '月</option>'; }).join('');
      q('.sv-add').hidden = false;
    });
  }
  function addMonth() {
    const y = Number(q('.sv-ay').value), m = Number(q('.sv-am').value);
    if (has(y, m)) { msg(y + '年' + m + '月は、もうあります。'); return; }
    work(window.siteSave('addMonth', [y, m])).then(function (res) {
      if (!res.success) { msg(res.message); return; }
      changed = true;
      q('.sv-add').hidden = true;
      year = y; name = m + '月'; at = 'A1';
      draw();
    });
  }
})();
