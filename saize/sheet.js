// シート表示。data.json の中の「シートの形のデータ(book)」を、スプレッドシートと同じ見た目で出す。
// 計算はGASが済ませていて、cell.d に画面に出す文字が入っている。セルを直すと、GASが計算し直して保存する。
(function () {
  const CSS = '.sv{position:fixed;inset:0;z-index:9000;background:#fff;color:#202124;display:flex;flex-direction:column;font:13px Arial,"Hiragino Sans","Noto Sans JP",sans-serif;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}' +
    'body:has(.sv) #syncStatus{top:auto!important;bottom:calc(56px + env(safe-area-inset-bottom,0px))}' +
    '.sv button,.sv select,.sv input{font:inherit;color:inherit}' +
    '.sv-bar{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid #c7c7c7;background:#f9fbfd}' +
    '.sv-at{min-width:38px;text-align:center;font-weight:700}.sv-bar input{flex:1;min-width:0;height:36px;font-size:16px;border:1px solid #c7c7c7;border-radius:6px;padding:0 8px;background:#fff}' +
    '.sv-bar input[readonly]{background:#f1f3f4}.sv-bar button{height:36px;border:1px solid #c7c7c7;border-radius:6px;background:#fff;padding:0 12px;cursor:pointer;white-space:nowrap}' +
    '.sv-bar .sv-ok{background:#0b57d0;border-color:#0b57d0;color:#fff;font-weight:700}.sv-bar button:disabled{opacity:.45;cursor:default}.sv-bar select{height:36px;border:1px solid #c7c7c7;border-radius:6px;background:#fff}' +
    '.sv-msg{padding:6px 10px;background:#fce8e6;color:#a50e0e;font-size:13px}.sv-msg:empty{display:none}' +
    '.sv-grid{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
    '.sv table{border-collapse:separate;border-spacing:0}.sv th,.sv td{border-right:1px solid #e1e1e1;border-bottom:1px solid #e1e1e1;height:24px;padding:0 4px;white-space:nowrap}' +
    '.sv th{background:#f8f9fa;color:#444746;font-weight:400;font-size:11px;text-align:center;position:sticky;z-index:1}.sv thead th{top:0;border-bottom-color:#c0c0c0}.sv tbody th{left:0;min-width:40px;border-right-color:#c0c0c0}.sv thead th:first-child{left:0;z-index:2}' +
    '.sv td{min-width:92px;cursor:cell;background:#fff}.sv td.n{text-align:right}.sv td.on{outline:2px solid #0b57d0;outline-offset:-2px}.sv th.on{background:#d3e3fd;color:#041e49}' +
    '.sv-tabs{display:flex;align-items:stretch;border-top:1px solid #c7c7c7;background:#f9fbfd;height:44px}.sv-tabs button{border:0;background:none;padding:0 14px;cursor:pointer;white-space:nowrap}.sv-tabs .on{background:#e1e9f7;color:#0b57d0;font-weight:700}' +
    '.sv-list{display:flex;overflow-x:auto;flex:1}.sv-tabs select{border:0;background:none;padding:0 6px;font-weight:700}' +
    '.sv-add{display:flex;gap:8px;align-items:center;padding:8px;border-top:1px solid #c7c7c7;flex-wrap:wrap}.sv-add[hidden]{display:none}.sv-add select,.sv-add button{height:36px;border:1px solid #c7c7c7;border-radius:6px;background:#fff;padding:0 10px}';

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
    el.innerHTML = '<style>' + CSS + '</style><form class="sv-bar"><button type="button" class="sv-x" aria-label="シート表示を閉じる">✕</button><span class="sv-at">A1</span>' +
      '<input class="sv-in" autocomplete="off" autocapitalize="off" aria-label="セルの内容"><select class="sv-color" aria-label="文字の色" hidden><option value="">黒</option><option value="#0000ff">青（収入）</option><option value="#ff0000">赤（支出）</option></select><button type="submit" class="sv-ok" disabled>保存</button></form>' +
      '<div class="sv-msg" role="alert"></div><div class="sv-grid"></div>' +
      '<div class="sv-add" hidden><select class="sv-ay" aria-label="追加する年"></select><select class="sv-am" aria-label="追加する月"></select><button type="button" class="sv-make">この月を追加</button><button type="button" class="sv-noadd">やめる</button></div>' +
      '<div class="sv-tabs"><button type="button" class="sv-plus" aria-label="月を追加">＋</button><select class="sv-year" aria-label="年"></select><div class="sv-list"></div></div>';
    document.body.appendChild(el);
    document.body.style.overflow = 'hidden';
    changed = false;
    q('.sv-x').onclick = close;
    q('.sv-in').oninput = mark;
    q('.sv-color').onchange = mark;
    q('.sv-bar').onsubmit = function (e) { e.preventDefault(); saveCell(true); };
    q('.sv-in').onkeydown = function (e) { if (e.key === 'Escape') { e.stopPropagation(); select(at); } };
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

  function close() {
    leave(function () {
      el.remove(); el = null;
      document.body.style.overflow = '';
      if (window.onSheetClosed) window.onSheetClosed(changed);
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
    const tab = q('.sv-list .on');
    if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!s) { q('.sv-grid').textContent = 'シートがありません。'; return; }
    let rows = 0, cols = 0;
    Object.keys(s.c).forEach(function (a) { const p = pos(a); rows = Math.max(rows, p.r); cols = Math.max(cols, p.c); });
    rows = Math.max(rows + 10, 30); cols = Math.min(26, Math.max(cols + 1, 8));
    let h = '<table><thead><tr><th></th>';
    for (let c = 1; c <= cols; c++) h += '<th data-c="' + c + '">' + col(c) + '</th>';
    h += '</tr></thead><tbody>';
    for (let r = 1; r <= rows; r++) {
      h += '<tr><th data-r="' + r + '">' + r + '</th>';
      for (let c = 1; c <= cols; c++) {
        const a = col(c) + r, x = s.c[a];
        if (!x) { h += '<td data-a="' + a + '"></td>'; continue; }
        const num = typeof x.v === 'number' || (x.f && /^[-\d.,:\/]+(\/[日月火水木金土])?$/.test(x.d));
        h += '<td data-a="' + a + '"' + (num ? ' class="n"' : '') + (/^#[0-9a-f]{6}$/.test(x.k || '') ? ' style="color:' + x.k + '"' : '') + '>' + esc(x.d) + '</td>';
      }
      h += '</tr>';
    }
    const g = q('.sv-grid'), same = g.dataset.key === year + name, top = g.scrollTop, left = g.scrollLeft;
    g.innerHTML = h + '</tbody></table>';
    g.dataset.key = year + name;
    g.scrollTop = same ? top : 0; g.scrollLeft = same ? left : 0;
    select(at);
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
