// GAS版のページをGitHub Pagesで動かすための橋渡し。
// google.script.run の代わりに、GASが書き出した data.json を読む（見る専用）。
(function () {
  const REUSE_MS = 30000;
  const URL_NAME = 'gasUrl';

  let loading = null, loadedAt = 0;

  function load(force) {
    if (loading && !force && Date.now() - loadedAt < REUSE_MS) return loading;
    loadedAt = Date.now();
    loading = fetch('data.json?t=' + loadedAt, { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) throw new Error('まだデータがありません。GASから書き出してください。');
      if (!r.ok) throw new Error('データを読み込めませんでした (' + r.status + ')');
      return r.json();
    }).then(function (d) { showUpdated(d.generatedAt); return d; });
    loading.catch(function () { loading = null; });
    return loading;
  }

  function showUpdated(t) {
    const el = document.getElementById('dataUpdated');
    if (el && t) el.textContent = 'データの書き出し: ' + new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  const pad = function (n) { return String(n).padStart(2, '0'); };
  const none = function (msg) { return { success: false, message: msg }; };

  // 引数の並びは Code.gs / Push.gs の同じ名前の関数と同じ
  const api = {
    getAvailableYears: function (d) { return d.years; },
    getDashboardData: function (d, year, month) {
      const res = d.dashboard[year + '-' + month];
      if (!res) return none(year + '年' + month + '月のデータがありません。');
      if (!res.success) return res;
      // 書き出した日ではなく、見ている日を「今日」にする
      const n = new Date(), today = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
      return Object.assign({}, res, {
        monthShifts: res.monthShifts.map(function (s) { return Object.assign({}, s, { isToday: s.dateStr === today }); })
      });
    },
    getAnalysisData: function (d, year, force, person) {
      return d.analysis[year + '-' + (person === 'yuma' ? 'yuma' : 'yuto')] || none(year + '年のデータがありません。');
    },
    getAccountData: function (d, year) { return d.account[year] || none(year + '年の口座データがありません。'); },
    getChangeLog: function (d) { return d.changeLog; }
  };

  function runner(ok, ng) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, ng); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        return function () {
          const args = Array.prototype.slice.call(arguments);
          const fn = api[name];
          const work = fn
            ? load(false).then(function (d) { return fn.apply(null, [d].concat(args)); })
            : Promise.resolve(none('このページは見る専用です。変更はGASのページで行ってください。'));
          work.then(
            function (res) { if (ok) ok(res); },
            function (e) { if (ng) ng(e.message || String(e)); }
          );
        };
      }
    });
  }

  window.google = { script: { run: runner(null, null), url: { getLocation: function () {} } } };

  // 編集はGASのページで行う。URLには合言葉が入っているので、公開ファイルには書かず、この端末にだけ保存する
  window.openGas = function (change) {
    let url = '';
    try { url = localStorage.getItem(URL_NAME) || ''; } catch (e) {}
    if (!url || change) {
      url = (window.prompt('GASのページのURLを貼り付けてください（この端末にだけ保存します）', url) || '').trim();
      if (!url) return;
      if (url.indexOf('https://script.google.com/') !== 0) { window.alert('https://script.google.com/ で始まるURLを貼り付けてください'); return; }
      try { localStorage.setItem(URL_NAME, url); } catch (e) {}
    }
    window.open(url, '_blank', 'noopener');
  };
})();
