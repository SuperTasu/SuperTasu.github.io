// お知らせ。シフトの追加・変更・削除の記録（data.json の changeLog）を、新しい順に一覧で見せる。
// ホームに最新の3件、ベルを押すと全部。どこまで見たかは、この端末にだけ覚える。
(function () {
  const SEEN = 'noticeSeen', FIRST_MS = 3 * 24 * 3600 * 1000, WEEK = '日月火水木金土';
  const KIND = { '追加': 'add', '変更': 'mod', '削除': 'del' };
  let list = [], seen = 0;
  try { seen = Number(localStorage.getItem(SEEN)) || 0; } catch (e) {}
  if (!seen) seen = Date.now() - FIRST_MS; // 初めて開いたときに、昔の分まで未読にしない

  const $ = function (id) { return document.getElementById(id); };
  const esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  const day = function (d) { return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '/') + (d.getMonth() + 1) + '/' + d.getDate() + '（' + WEEK[d.getDay()] + '）'; };
  const clock = function (d) { return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };

  function when(t) {
    const d = new Date(t), y = new Date();
    if (d.toDateString() === y.toDateString()) return '今日';
    y.setDate(y.getDate() - 1);
    return d.toDateString() === y.toDateString() ? '昨日' : day(d);
  }

  function row(e, from, withDay) {
    const p = String(e.d).split('-').map(Number), who = e.o === 'yuma' ? 'yuma' : 'yuto';
    // y は「時間 A → B / 休憩 C → D」の形。古い記録には無いので、通知の文から取り出す
    const lines = (e.y || String(e.x || '').replace(/^\S+\s+\S+\s+/, '')).split(' / ');
    return '<div class="nt-row' + (e.t > from ? ' new' : '') + '"><div class="nt-top"><span class="nt-who ' + who + '">' + (who === 'yuma' ? 'ゆうま' : 'ゆうと') + '</span>' +
      '<b>' + esc(day(new Date(p[0], p[1] - 1, p[2]))) + '</b><span class="chg-k k-' + (KIND[e.k] || 'mod') + '">' + esc(e.k) + '</span>' +
      '<span class="nt-at">' + (withDay ? when(e.t) + ' ' : '') + clock(new Date(e.t)) + '</span></div>' +
      lines.map(function (x) { return '<div class="nt-line">' + esc(x) + '</div>'; }).join('') +
      (e.b ? '<div class="nt-by">入力: ' + esc(e.b) + '</div>' : '') + '</div>';
  }

  function draw() {
    const n = list.filter(function (e) { return e.t > seen; }).length;
    document.querySelectorAll('.nt-bell').forEach(function (b) {
      const c = b.querySelector('i');
      c.textContent = n > 99 ? '99+' : n;
      c.hidden = !n;
      b.setAttribute('aria-label', n ? 'お知らせ 未読' + n + '件' : 'お知らせ');
    });
    $('homeNotice').innerHTML = list.length
      ? list.slice(0, 3).map(function (e) { return row(e, seen, true); }).join('') + '<button type="button" class="nt-all" onclick="openNotices()">すべて見る（' + list.length + '件）</button>'
      : '<div class="home-empty">シフトの追加や変更があると、ここに出ます。</div>';
  }

  function fill(from) {
    let last = '';
    $('noticeList').innerHTML = list.map(function (e) {
      const h = when(e.t), head = h === last ? '' : '<div class="nt-day">' + h + '</div>';
      last = h;
      return head + row(e, from, false);
    }).join('') || '<div class="home-empty">シフトの追加や変更があると、ここに出ます。</div>';
  }

  window.setNotices = function (log) {
    list = (log || []).slice().sort(function (a, b) { return b.t - a.t; });
    draw();
  };
  window.openNotices = function () {
    fill(seen); // 今回初めて見る分には、開いている間だけ印を付けておく
    $('noticeOverlay').style.display = 'flex';
    $('noticeList').scrollTop = 0;
    if (list.length && list[0].t > seen) {
      seen = list[0].t;
      try { localStorage.setItem(SEEN, String(seen)); } catch (e) {}
      draw();
    }
  };
  window.closeNotices = function () { $('noticeOverlay').style.display = 'none'; };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('noticeOverlay').style.display === 'flex') window.closeNotices(); });
})();
