// 日本の祝日。法律の決まりから計算するので、毎年の更新はいらない（2007年以降の決まり。春分・秋分は2099年までの計算式）。
// jpHoliday('2027-01-11') → '成人の日'、祝日でなければ ''
(function () {
  const memo = {};
  function nth(y, m, n) { const w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7; } // 第n月曜
  function equinox(y, base) { return Math.floor(base + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4)); }
  function list(y) {
    if (memo[y]) return memo[y];
    const h = {}, key = function (m, d) { return m * 100 + d; }, add = function (m, d, n) { h[key(m, d)] = n; };
    add(1, 1, '元日'); add(1, nth(y, 1, 2), '成人の日'); add(2, 11, '建国記念の日');
    if (y >= 2020) add(2, 23, '天皇誕生日');
    add(3, equinox(y, 20.8431), '春分の日'); add(4, 29, '昭和の日');
    add(5, 3, '憲法記念日'); add(5, 4, 'みどりの日'); add(5, 5, 'こどもの日');
    add(7, nth(y, 7, 3), '海の日'); add(8, 11, '山の日'); add(9, nth(y, 9, 3), '敬老の日');
    add(9, equinox(y, 23.2488), '秋分の日'); add(10, nth(y, 10, 2), 'スポーツの日');
    add(11, 3, '文化の日'); add(11, 23, '勤労感謝の日');
    // 国民の休日: 前後の日がどちらも祝日のふつうの日（9月の敬老の日と秋分の日のあいだ）
    Object.keys(h).map(Number).forEach(function (k) {
      const m = Math.floor(k / 100), d = k % 100, next = new Date(y, m - 1, d + 2);
      const k2 = key(next.getMonth() + 1, next.getDate()), mid = new Date(y, m - 1, d + 1);
      if (h[k2] && next.getFullYear() === y && !h[key(mid.getMonth() + 1, mid.getDate())] && mid.getDay() !== 0) h[key(mid.getMonth() + 1, mid.getDate())] = '国民の休日';
    });
    // 振替休日: 祝日が日曜なら、その後のいちばん近い祝日でない日
    Object.keys(h).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
      const m = Math.floor(k / 100), d = k % 100;
      if (new Date(y, m - 1, d).getDay() !== 0 || h[k] === '振替休日') return;
      let t = new Date(y, m - 1, d + 1);
      while (h[key(t.getMonth() + 1, t.getDate())]) t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
      if (t.getFullYear() === y) h[key(t.getMonth() + 1, t.getDate())] = '振替休日';
    });
    return (memo[y] = h);
  }
  window.jpHoliday = function (ds) {
    const p = String(ds || '').match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
    if (!p) return '';
    return list(Number(p[1]))[Number(p[2]) * 100 + Number(p[3])] || '';
  };
})();
