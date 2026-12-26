// GAS版のページをGitHub Pagesで動かすための橋渡し。
// google.script.run の代わりに、
//   読むとき: GASが書き出した data.json を表示し、つながっている端末ではGASの最新の内容で上書きする
//   保存するとき: GASに送ってスプレッドシートに保存し、そのあと data.json を書き出してもらう
// GASのURLと合言葉は公開ファイルに書かない。アプリから受け取るか、この端末にだけ保存する。
(function () {
  const REUSE_MS = 30000;
  const TIMEOUT_MS = 60000;
  const URL_NAME = 'gasUrl';

  /* ---------- 接続先 ---------- */
  function parseUrl(s) {
    try {
      const u = new URL(String(s || '').trim());
      if (u.origin !== 'https://script.google.com' || !/^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname)) return null;
      const key = u.searchParams.get('key');
      return key ? { url: u.origin + u.pathname, key: key, ro: u.searchParams.get('ro') === '1' } : null;
    } catch (e) { return null; }
  }

  function readConn() {
    try { if (window.BaitoApp) return parseUrl(window.BaitoApp.gasUrl()); } catch (e) {}
    try { return parseUrl(localStorage.getItem(URL_NAME)); } catch (e) { return null; }
  }

  let conn = readConn();
  window.RO = !!(conn && conn.ro);

  function post(fn, args, base) {
    if (!conn) return Promise.resolve(none('保存するには、設定の「編集できるようにする」でGASのページのURLを入れてください。'));
    const ac = new AbortController();
    const timer = setTimeout(function () { ac.abort(); }, TIMEOUT_MS);
    // Content-Type を付けると事前確認(OPTIONS)が必要になり、GASが受け取れない
    return fetch(conn.url, {
      method: 'POST', body: JSON.stringify({ key: conn.key, fn: fn, args: args, base: base }), signal: ac.signal
    }).then(function (r) {
      if (!r.ok) throw new Error('GASにつながりませんでした (' + r.status + ')');
      return r.json();
    }).finally(function () { clearTimeout(timer); });
  }

  /* ---------- 読み込み ---------- */
  let loading = null, loadedAt = 0;
  const fresh = { dashboard: {}, analysis: {}, changeLog: null }; // GASから直接もらった内容 { at, data }

  function load() {
    if (loading && Date.now() - loadedAt < REUSE_MS) return loading;
    loadedAt = Date.now();
    loading = fetch('data.json?t=' + loadedAt, { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) throw new Error('まだデータがありません。GASから書き出してください。');
      if (!r.ok) throw new Error('データを読み込めませんでした (' + r.status + ')');
      return r.json();
    }).then(function (d) { showUpdated(d.generatedAt); return d; });
    loading.catch(function () { loading = null; });
    return loading;
  }

  // GASからもらった内容のほうが data.json より新しければ、そちらを使う
  function newer(slot, d, old) { return slot && slot.at > (d.generatedAt || 0) ? slot.data : old; }

  function keep(res) {
    if (!res || !res.at) return;
    if (res.data && res.data.monthShifts) {
      const a = res.data.monthShifts[0].dateStr.split('-').map(Number);
      fresh.dashboard[a[0] + '-' + a[1]] = { at: res.at, data: res.data };
    }
    if (res.changeLog) fresh.changeLog = { at: res.at, data: res.changeLog };
  }

  function showUpdated(t) {
    const el = document.getElementById('dataUpdated');
    if (el && t) el.textContent = 'データの書き出し: ' + new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  const pad = function (n) { return String(n).padStart(2, '0'); };
  function none(msg) { return { success: false, message: msg }; }

  // 書き出した日ではなく、見ている日を「今日」にする
  function withToday(res) {
    if (!res.success) return res;
    const n = new Date(), today = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate());
    return Object.assign({}, res, {
      monthShifts: res.monthShifts.map(function (s) { return Object.assign({}, s, { isToday: s.dateStr === today }); })
    });
  }

  // 引数の並びは Code.gs / Push.gs の同じ名前の関数と同じ
  const reads = {
    getAvailableYears: function (d) { return d.years; },
    getDashboardData: function (d, year, month) {
      const k = year + '-' + month;
      const res = newer(fresh.dashboard[k], d, d.dashboard[k]);
      return res ? withToday(res) : none(year + '年' + month + '月のデータがありません。');
    },
    getAnalysisData: function (d, year, force, person) {
      const k = year + '-' + (person === 'yuma' ? 'yuma' : 'yuto');
      return newer(fresh.analysis[k], d, d.analysis[k]) || none(year + '年のデータがありません。');
    },
    getAccountData: function (d, year) { return d.account[year] || none(year + '年の口座データがありません。'); },
    getChangeLog: function (d) { return newer(fresh.changeLog, d, d.changeLog); }
  };

  // 先に data.json を表示し、GASの最新の内容が違っていれば、もう一度渡して描き直す
  const live = { getDashboardData: true, getChangeLog: true };

  function read(name, args, ok, ng) {
    let shown = null;
    const first = load().then(function (d) {
      const res = reads[name].apply(null, [d].concat(args));
      shown = JSON.stringify(res);
      if (ok) ok(res);
      return d;
    });
    if (!conn || !live[name]) { first.catch(function (e) { if (ng) ng(e.message || String(e)); }); return; }
    const second = post(name, args).then(function (res) {
      if (!res.success) throw new Error(res.message);
      keep({ at: res.at, data: name === 'getDashboardData' ? res.data : null, changeLog: name === 'getChangeLog' ? res.data : null });
      return name === 'getDashboardData' ? withToday(res.data) : res.data;
    });
    first.then(function () {
      second.then(function (res) { if (ok && JSON.stringify(res) !== shown) ok(res); }, function () {}); // つながらないときは data.json のまま
    }, function (e) {
      second.then(function (res) { if (ok) ok(res); }, function () { if (ng) ng(e.message || String(e)); });
    });
  }

  /* ---------- 保存 ---------- */
  const shiftWrites = { updateShift: 'yuto', deleteShift: 'yuto', updateBroShift: 'yuma', deleteBroShift: 'yuma' };
  let seen = {}; // 編集を始めたときの内容。保存のときにGASが今の内容と比べる

  function snap(s) {
    const pick = function (x) { x = x || {}; return { startTime: x.startTime || '', endTime: x.endTime || '', restTime: x.restTime || '', overtime: x.overtime || '', role: x.role || '' }; };
    return { yuto: pick(s), yuma: pick(s.bro) };
  }
  window.rememberShifts = function (shifts) {
    seen = {};
    shifts.forEach(function (s) { seen[s.dateStr] = snap(s); });
  };

  function write(name, args, ok, ng) {
    const who = shiftWrites[name], ds = args[0];
    const base = who && seen[ds] ? seen[ds][who] : undefined;
    post(name, args, base).then(function (res) {
      if (res.changeLog && !res.at) res.at = Date.now();
      keep(res);
      if (who && res.data && res.data.monthShifts) {
        // 次の保存は、今の内容を見たうえでの保存として扱う
        const day = res.data.monthShifts.find(function (s) { return s.dateStr === ds; });
        if (day) seen[ds] = snap(day);
      }
      if (res.conflict && window.onShiftConflict) window.onShiftConflict();
      if (ok) ok(res);
      if (res.success && who) queueSync(ds);
    }, function (e) {
      if (ng) ng((e.name === 'AbortError' ? '時間がかかりすぎています' : e.message || String(e)) + '。保存できていない場合があります。更新して確認してください。');
    });
  }

  // 保存した月を data.json にも書き出してもらう。失敗しても、GASが5分おきに確認して書き出す
  let syncDates = [], syncing = false, syncTimer = 0;
  function queueSync(ds) {
    if (!syncDates.some(function (x) { return x.slice(0, 7) === ds.slice(0, 7); })) syncDates.push(ds);
    clearTimeout(syncTimer);
    syncTimer = setTimeout(runSync, 1500);
  }
  function runSync() {
    if (syncing || !syncDates.length) return;
    syncing = true;
    const ds = syncDates.shift();
    status('GitHubに保存中...');
    post('sync', [ds]).then(function (res) {
      if (!res.success) throw new Error(res.message);
      const p = res.patch;
      if (p) {
        ['dashboard', 'analysis'].forEach(function (g) {
          Object.keys(p[g]).forEach(function (k) {
            if (!fresh[g][k] || fresh[g][k].at < p.generatedAt) fresh[g][k] = { at: p.generatedAt, data: p[g][k] };
          });
        });
        showUpdated(p.generatedAt);
      }
      status('GitHubに保存しました', 3000);
      if (window.onSynced) window.onSynced();
    }).catch(function () {
      status('GitHubへの反映は数分後に行います', 5000);
    }).then(function () { syncing = false; if (syncDates.length) runSync(); });
  }

  let statusTimer = 0;
  function status(text, hideAfter) {
    let el = document.getElementById('syncStatus');
    if (!el) {
      el = document.createElement('div');
      el.id = 'syncStatus';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:9999;background:#1d2a33;color:#e8edf0;border:1px solid #2a3238;border-radius:999px;padding:6px 14px;font-size:12px;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.display = 'block';
    clearTimeout(statusTimer);
    if (hideAfter) statusTimer = setTimeout(function () { el.style.display = 'none'; }, hideAfter);
  }

  /* ---------- google.script.run の代わり ---------- */
  function runner(ok, ng) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, ng); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        return function () {
          const args = Array.prototype.slice.call(arguments);
          if (reads[name]) read(name, args, ok, ng); else write(name, args, ok, ng);
        };
      }
    });
  }
  window.google = { script: { run: runner(null, null), url: { getLocation: function () {} } } };

  /* ---------- 編集できるようにする（ブラウザで開いたとき） ---------- */
  window.canEdit = function () { return !!conn && !conn.ro; };

  window.connectGas = function (then) {
    if (window.BaitoApp) { window.alert('アプリでは、はじめからつながっています。'); return; }
    const s = window.prompt('合言葉の入ったGASのページのURLを貼り付けてください（この端末にだけ保存します）', '');
    if (!s) return;
    const c = parseUrl(s);
    if (!c) { window.alert('URLが違います。「https://script.google.com/macros/s/…/exec?key=…」の形のURLを貼り付けてください。'); return; }
    const old = conn;
    conn = c;
    status('確認中...');
    post('ping', []).then(function (res) {
      if (!res.success) throw new Error(res.message);
      try { localStorage.setItem(URL_NAME, c.url + '?key=' + encodeURIComponent(c.key) + (c.ro ? '&ro=1' : '')); } catch (e) {}
      window.RO = c.ro;
      status(c.ro ? 'つながりました（見る専用のURLです）' : '編集できるようになりました', 3000);
      if (then && !c.ro) then(); // onConnected は予定を読み込み直して一度空にするので、先に編集画面を開く
      if (window.onConnected) window.onConnected();
    }).catch(function (e) {
      conn = old;
      status('つながりませんでした: ' + (e.message || e), 6000);
    });
  };
})();
