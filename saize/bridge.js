// GAS版のページをGitHub Pagesで動かすための橋渡し。
// google.script.run の代わりに、
//   読むとき: GASが書き出した data.json を表示し、つながっている端末ではGASの最新の内容で上書きする
//   保存するとき: GASに送ってスプレッドシートに保存し、そのあと data.json を書き出してもらう
// data.json は暗号化してある。アプリは合言葉と引き換えにGASから鍵をもらい、ブラウザはパスワードで鍵を開く。
// パスワードで開く中身には、保存に使うGASのURLも入っている。URL・合言葉・パスワードは公開ファイルに書かない。
(function () {
  const REUSE_MS = 30000;
  const TIMEOUT_MS = 120000;
  const URL_NAME = 'gasUrl';     // 貼り付けたGASのURL
  const PASS_NAME = 'siteSecret'; // パスワードで開いた中身 { k: 鍵, gas: GASのURL }
  const PBKDF2_ITER = 600000;

  /* ---------- 接続先 ---------- */
  function parseUrl(s) {
    try {
      const u = new URL(String(s || '').trim());
      if (u.origin !== 'https://script.google.com' || !/^\/macros\/s\/[\w-]+\/exec$/.test(u.pathname)) return null;
      const key = u.searchParams.get('key');
      return key ? { url: u.origin + u.pathname, key: key, ro: u.searchParams.get('ro') === '1' } : null;
    } catch (e) { return null; }
  }

  function stored(name) {
    try { return sessionStorage.getItem(name) || localStorage.getItem(name); } catch (e) { return null; }
  }
  function store(name, value, remember) {
    try {
      sessionStorage.removeItem(name); localStorage.removeItem(name);
      if (value) (remember ? localStorage : sessionStorage).setItem(name, value);
    } catch (e) {}
  }

  const isApp = !!window.BaitoApp;
  let secret = null;
  try { secret = isApp ? null : JSON.parse(stored(PASS_NAME) || 'null'); } catch (e) {}
  let conn = isApp ? parseUrl(window.BaitoApp.gasUrl()) : secret ? parseUrl(secret.gas) : parseUrl(stored(URL_NAME));
  let dataKey = secret && secret.k;
  window.RO = !!(conn && conn.ro);

  function post(fn, args, base) {
    if (!conn) return Promise.resolve(none('保存するには、パスワードでページを開いてください。'));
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

  /* ---------- 暗号（GithubExport.gs の ghSeal_ と同じ形） ---------- */
  const subtle = window.crypto.subtle;
  const utf8 = function (t) { return new TextEncoder().encode(t); };
  const unb64 = function (t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); };
  const b64 = function (buf) {
    let t = '';
    new Uint8Array(buf).forEach(function (x) { t += String.fromCharCode(x); });
    return btoa(t);
  };

  async function subKey(key, name) {
    const h = await subtle.importKey('raw', unb64(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return subtle.sign('HMAC', h, utf8(name));
  }

  // 鍵が違うときは null
  async function openData(o, key) {
    const iv = unb64(o.iv), ct = unb64(o.ct);
    const both = new Uint8Array(iv.length + ct.length);
    both.set(iv); both.set(ct, iv.length);
    const mk = await subtle.importKey('raw', await subKey(key, 'mac'), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await subtle.verify('HMAC', mk, unb64(o.mac), both)) return null;
    const ek = await subtle.importKey('raw', await subKey(key, 'enc'), 'AES-CTR', false, ['decrypt']);
    return JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-CTR', counter: iv, length: 32 }, ek, ct)));
  }

  async function passKey(password, salt, iter) {
    const base = await subtle.importKey('raw', utf8(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function unwrap(password, w) {
    try {
      const k = await passKey(password, unb64(w.salt), w.iter);
      return JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, k, unb64(w.ct))));
    } catch (e) { return null; }
  }

  async function wrapFor(password, obj) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await passKey(password, salt, PBKDF2_ITER);
    return { salt: b64(salt), iter: PBKDF2_ITER, iv: b64(iv), ct: b64(await subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, utf8(JSON.stringify(obj)))) };
  }

  async function decode(o) {
    if (o.v !== 2) return o; // 暗号化する前の形
    let d = dataKey ? await openData(o, dataKey) : null;
    if (!d && conn && !secret) {
      const res = await post('getDataKey', []);
      if (!res.success) throw new Error(res.message);
      dataKey = res.key;
      d = await openData(o, dataKey);
      if (!d) throw new Error('データの鍵を更新しています。1分ほどたってから開き直してください。');
    }
    if (d) return d;
    // パスワードが変わったときは、この端末に残っている分を消して聞き直す
    if (secret) { store(PASS_NAME, null); secret = null; dataKey = null; conn = null; }
    return askPassword(o);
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
    }).then(decode).then(function (d) { showUpdated(d.generatedAt); return d; });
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
      el.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:10001;background:#1d2a33;color:#e8edf0;border:1px solid #2a3238;border-radius:999px;padding:6px 14px;font-size:12px;pointer-events:none;';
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

  /* ---------- パスワード ---------- */
  function sheet(html) {
    const el = document.createElement('div');
    el.className = 'pw-sheet';
    el.innerHTML = '<style>.pw-sheet{position:fixed;inset:0;z-index:10000;background:#0b1014;color:#e8edf0;display:flex;align-items:center;justify-content:center;padding:20px}' +
      '.pw-sheet form{width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px;font-size:14px}.pw-sheet h2{font-size:20px;margin:0}.pw-sheet p{margin:0;line-height:1.7;opacity:.8}' +
      '.pw-sheet input[type=password]{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border-radius:8px;border:1px solid #2a3238;background:#121c22;color:#fff}' +
      '.pw-sheet label{display:flex;gap:8px;align-items:center}.pw-sheet button{font-size:15px;font-weight:700;padding:12px;border-radius:8px;border:0;background:#38bdf8;color:#06121a;cursor:pointer}' +
      '.pw-sheet button.sub{background:none;color:#8fb8cc;font-weight:400;font-size:13px;padding:6px}.pw-sheet .err{color:#f87171;min-height:1.4em}</style><form>' + html + '</form>';
    document.body.appendChild(el);
    return el;
  }

  let asking = null, lastLocked = null, lockEl = null;
  function askPassword(o) {
    lastLocked = o;
    if (asking) return asking;
    asking = new Promise(function (resolve) {
      const has = !!o.wrap;
      const el = lockEl = sheet('<h2>バイト管理</h2>' + (has
        ? '<p>パスワードを入力してください。</p><input type="password" name="pw" autocomplete="current-password" aria-label="パスワード"><label><input type="checkbox" name="keep"> この端末では次から聞かない</label><button type="submit">開く</button>'
        : '<p>パスワードがまだ決まっていません。アプリの「設定」にある「ウェブのパスワード」で決めてください。</p>') +
        '<div class="err" role="alert"></div><button type="button" class="sub">合言葉の入ったGASのURLで開く</button>');
      const f = el.querySelector('form'), err = el.querySelector('.err');
      const done = function (d) { el.remove(); asking = null; lockEl = null; resolve(d); if (window.onConnected) window.onConnected(); };
      if (has) f.pw.focus();
      f.onsubmit = async function (ev) {
        ev.preventDefault();
        if (!has || !f.pw.value) return;
        const btn = f.querySelector('button[type=submit]');
        btn.disabled = true; err.textContent = '確認中...';
        const sec = await unwrap(f.pw.value, lastLocked.wrap);
        const d = sec && await openData(lastLocked, sec.k);
        btn.disabled = false;
        if (!d) { err.textContent = 'パスワードが違います。'; f.pw.select(); return; }
        secret = sec; dataKey = sec.k; conn = parseUrl(sec.gas); window.RO = !!(conn && conn.ro);
        store(PASS_NAME, JSON.stringify(sec), f.keep.checked);
        done(d);
      };
      f.querySelector('.sub').onclick = function () {
        connectGas(async function () {
          try { done(await decode(lastLocked)); } catch (e) { err.textContent = e.message; }
        });
      };
    });
    return asking;
  }

  // アプリ（またはつながっているブラウザ）からパスワードを決める。パスワードはこの端末の外に送らない
  window.setSitePassword = function () {
    if (!conn || conn.ro) return;
    const el = sheet('<h2>ウェブのパスワード</h2><p>ブラウザで開くときのパスワードです。知っている人は、予定や口座を見ることも、シフトを編集することもできます。</p>' +
      '<input type="password" name="p1" autocomplete="new-password" placeholder="新しいパスワード（10文字以上）" aria-label="新しいパスワード"><input type="password" name="p2" autocomplete="new-password" placeholder="もう一度" aria-label="もう一度">' +
      '<div class="err" role="alert"></div><button type="submit">決める</button><button type="button" class="sub">やめる</button>');
    const f = el.querySelector('form'), err = el.querySelector('.err'), btn = f.querySelector('button[type=submit]');
    f.querySelector('.sub').onclick = function () { el.remove(); };
    f.p1.focus();
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      const p = f.p1.value;
      if (p.length < 10) { err.textContent = '10文字以上にしてください。'; return; }
      if (/^\d+$/.test(p) || /^(.)\1*$/.test(p)) { err.textContent = '数字だけ、同じ文字だけのパスワードは破られやすいので使えません。'; return; }
      if (p !== f.p2.value) { err.textContent = '2つのパスワードが違います。'; return; }
      btn.disabled = true; err.textContent = '保存中...（1分ほどかかることがあります）';
      try {
        const sec = { k: b64(crypto.getRandomValues(new Uint8Array(32))), gas: conn.url + '?key=' + encodeURIComponent(conn.key) };
        const res = await post('setPassword', [sec.k, await wrapFor(p, sec)]);
        if (!res.success) throw new Error(res.message);
        dataKey = sec.k;
        if (secret) { const keep = !!localStorage.getItem(PASS_NAME); secret = sec; store(PASS_NAME, JSON.stringify(sec), keep); }
        el.remove();
        status('パスワードを決めました。ブラウザでは1〜2分後から使えます', 6000);
      } catch (e) { btn.disabled = false; err.textContent = '保存できませんでした: ' + (e.name === 'AbortError' ? '時間がかかりすぎています' : e.message); }
    };
  };

  window.lockSite = function () { store(PASS_NAME, null); store(URL_NAME, null); location.reload(); };
  window.isBaitoApp = isApp;

  /* ---------- GASのURLでつなぐ（パスワードを使わないとき） ---------- */
  window.canEdit = function () { return !!conn && !conn.ro; };

  window.connectGas = function (then) {
    if (isApp) return;
    const s = window.prompt('合言葉の入ったGASのページのURLを貼り付けてください（この端末にだけ保存します）', '');
    if (!s) return;
    const c = parseUrl(s);
    if (!c) { window.alert('URLが違います。「https://script.google.com/macros/s/…/exec?key=…」の形のURLを貼り付けてください。'); return; }
    const old = conn;
    conn = c;
    status('確認中...');
    post('ping', []).then(function (res) {
      if (!res.success) throw new Error(res.message);
      store(URL_NAME, c.url + '?key=' + encodeURIComponent(c.key) + (c.ro ? '&ro=1' : ''), true);
      window.RO = c.ro;
      status(c.ro ? 'つながりました（見る専用のURLです）' : '編集できるようになりました', 3000);
      if (then) then(); // onConnected は予定を読み込み直して一度空にするので、先に編集画面を開く
      if (window.onConnected) window.onConnected();
    }).catch(function (e) {
      conn = old;
      status('つながりませんでした: ' + (e.message || e), 6000);
    });
  };
})();
