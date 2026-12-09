/* 天河助手 — API client + UI logic */
(function () {
  'use strict';

  var DEFAULT_HOSTS = ['https://skyriver.icu', 'https://www.skyriver.top', 'https://yyds.skyriver.top'];
  var LS_SETTINGS = 'th_settings';
  var LS_ACCOUNTS = 'th_accounts';

  var settings = load(LS_SETTINGS, { uid: '', key: '', platform: '', host: '' });
  var accounts = load(LS_ACCOUNTS, []);
  var workingHost = settings.host || '';
  var busy = {};

  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? def : v; } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }
  function setBusy(name, on) {
    busy[name] = on;
    var btn = $('btn' + name);
    if (btn) {
      btn.disabled = on;
      if (on) { btn.dataset.label = btn.textContent; btn.innerHTML = '<span class="spin"></span>' + btn.textContent; }
      else if (btn.dataset.label) btn.textContent = btn.dataset.label;
    }
  }

  /* ---------------- API ---------------- */
  function hosts() {
    var list = [];
    if (workingHost) list.push(workingHost);
    DEFAULT_HOSTS.forEach(function (h) { if (list.indexOf(h) === -1) list.push(h); });
    return list;
  }

  function api(act, data, opts) {
    opts = opts || {};
    var body = new URLSearchParams();
    Object.keys(data || {}).forEach(function (k) {
      if (data[k] !== undefined && data[k] !== null) body.append(k, data[k]);
    });
    if (opts.auth) {
      body.append('uid', settings.uid || '');
      body.append('key', settings.key || '');
    }
    var tried = 0;
    function attempt() {
      var host = hosts()[tried];
      if (!host) return Promise.resolve({ code: -1, msg: '网络错误，请稍后再试' });
      return fetch(host + '/api.php?act=' + encodeURIComponent(act), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      }).then(function (res) {
        return res.json().catch(function () { throw new Error('bad json'); });
      }).then(function (j) {
        if (j && typeof j.code !== 'undefined') {
          workingHost = host;
          $('hostChip').textContent = host.replace(/^https:\/\//, '');
          return j;
        }
        throw new Error('bad payload');
      }).catch(function () {
        tried += 1;
        return attempt();
      });
    }
    return attempt();
  }

  /* ---------------- tabs ---------------- */
  var tabs = document.querySelectorAll('.tab');
  Array.prototype.forEach.call(tabs, function (tab) {
    tab.addEventListener('click', function () {
      Array.prototype.forEach.call(tabs, function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      ['progress', 'deal', 'settings'].forEach(function (name) {
        $('view-' + name).hidden = name !== tab.dataset.view;
      });
      if (tab.dataset.view === 'deal') refreshDeal();
      if (tab.dataset.view === 'settings') fillSettings();
    });
  });

  /* ---------------- 查进度 ---------------- */
  function renderAccounts() {
    var box = $('savedChips');
    box.innerHTML = accounts.map(function (a, i) {
      return '<span class="tag" data-i="' + i + '">' + esc(a.user) + '<span class="x" data-del="' + i + '">✕</span></span>';
    }).join('');
  }
  $('savedChips').addEventListener('click', function (e) {
    var del = e.target.getAttribute && e.target.getAttribute('data-del');
    if (del != null) {
      accounts.splice(+del, 1);
      save(LS_ACCOUNTS, accounts);
      renderAccounts();
      return;
    }
    var tag = e.target.closest && e.target.closest('.tag');
    if (tag) {
      var a = accounts[+tag.getAttribute('data-i')];
      if (a) { $('qUser').value = a.user; $('qPass').value = a.pass; }
    }
  });

  function statusBadge(status) {
    var s = String(status || '');
    if (/完成|成功|已交|已满/.test(s)) return 'ok';
    if (/暂停|停止|待/.test(s)) return 'warn';
    if (/失败|错误|异常|退/.test(s)) return 'bad';
    return '';
  }
  function orderCard(o) {
    var st = o.status || '';
    return '<div class="item">' +
      '<div class="item-head"><span class="item-title">' + esc(o.kcname || o.name || '课程') + '</span>' +
      '<span class="badge ' + statusBadge(st) + '">' + esc(st || '未知') + '</span></div>' +
      '<div class="kv">' +
      (o.ptname ? '平台：<b>' + esc(o.ptname) + '</b><br>' : '') +
      '账号：<b>' + esc(o.user || '') + '</b>' + (o.school ? ' · ' + esc(o.school) : '') + '<br>' +
      '下单时间：<b>' + esc(o.addtime || '-') + '</b><br>' +
      '详情：<b>' + esc(o.process || '—') + '</b><br>' +
      '备注：<b>' + esc(o.remarks || '—') + '</b>' +
      '</div>' +
      '<div class="item-foot"><button class="btn small" data-refresh="' + esc(o.id) + '" type="button">重刷</button></div>' +
      '</div>';
  }

  function query() {
    if (busy.Query) return;
    var user = $('qUser').value.trim(), pass = $('qPass').value;
    if (!user || !pass) { toast('请输入网课账号和密码'); return; }
    setBusy('Query', true);
    api('chadan', { username: user, pass: pass }).then(function (j) {
      setBusy('Query', false);
      var arr = (j.code === 1 && Array.isArray(j.data)) ? j.data : [];
      if (!arr.length) {
        $('resultArea').innerHTML = '<div class="card glass"><div class="empty">' + esc(j.msg || '未查询到相关订单') + '</div></div>';
        return;
      }
      var exist = accounts.some(function (a) { return a.user === user && a.pass === pass; });
      if (!exist) { accounts.unshift({ user: user, pass: pass }); accounts = accounts.slice(0, 8); save(LS_ACCOUNTS, accounts); renderAccounts(); }
      $('resultArea').innerHTML = '<div class="card glass"><div class="card-title">订单 <span class="muted">' + arr.length + ' 条</span></div><div class="list">' +
        arr.map(orderCard).join('') + '</div></div>';
    }).catch(function () { setBusy('Query', false); toast('网络错误，请稍后再试'); });
  }
  $('btnQuery').addEventListener('click', query);
  $('qPass').addEventListener('keydown', function (e) { if (e.key === 'Enter') query(); });

  $('resultArea').addEventListener('click', function (e) {
    var id = e.target.getAttribute && e.target.getAttribute('data-refresh');
    if (!id) return;
    confirmBox('申请补刷', '确认向平台申请重刷此订单？请勿反复提交。', function () {
      setBusy('Refresh', true);
      api('public_budan', { id: id, username: $('qUser').value.trim(), pass: $('qPass').value, confirmed: '1' }).then(function (j) {
        setBusy('Refresh', false);
        toast(j.msg || (j.code === 1 ? '已提交' : '提交失败'));
      });
    });
  });

  /* ---------------- 确认弹窗 ---------------- */
  var modalYes = null;
  function confirmBox(title, text, onYes) {
    $('modalTitle').textContent = title;
    $('modalText').textContent = text;
    $('modal').hidden = false;
    modalYes = onYes;
  }
  $('modalNo').addEventListener('click', function () { $('modal').hidden = true; modalYes = null; });
  $('modalYes').addEventListener('click', function () { $('modal').hidden = true; if (modalYes) modalYes(); });

  /* ---------------- 接单 ---------------- */
  function hasAuth() { return !!(settings.uid && settings.key); }
  function refreshDeal() {
    $('dealAuthCard').hidden = hasAuth();
    $('dealBody').hidden = !hasAuth();
    $('oPlatform').value = settings.platform || '';
    if (hasAuth()) fetchMoney();
    renderClasses();
  }
  $('btnGoSettings').addEventListener('click', function () {
    document.querySelector('[data-view="settings"]').click();
  });

  function fetchMoney() {
    if (!hasAuth()) return;
    api('getmoney', {}, { auth: true }).then(function (j) {
      if (j.code === 1) {
        $('dealMoney').textContent = j.data != null ? j.data : (j.money != null ? j.money : '--');
        $('balanceChip').hidden = false;
        $('balanceChip').textContent = '余额 ' + (j.data != null ? j.data : j.money);
      } else {
        $('dealMoney').textContent = '--';
        toast(j.msg || '余额查询失败');
      }
    });
  }
  $('btnMoney').addEventListener('click', fetchMoney);

  /* ---------------- 商品：搜索 + 分类 + 动态下单表单 ---------------- */
  var classes = [];
  var currentProduct = null;
  var fenLists = {}, currentFen = null, searchTimer = null;

  function stripHtml(x) { return String(x || '').replace(/<br\s*\/?>/gi, ' · ').replace(/<[^>]+>/g, ''); }
  function parseJson(v) { if (!v || v === '[]') return null; try { return JSON.parse(v); } catch (e) { return null; } }
  function tokensOf(q) { return q.toLowerCase().split(/\s+/).filter(Boolean); }
  function productText(c) {
    var cfg = parseJson(c.config);
    var labels = Array.isArray(cfg) ? cfg.map(function (f) { return f.label + ' ' + (f.option_items || []).map(function (o) { return o.label; }).join(' '); }).join(' ') : '';
    return [c.name, c.fenleiname, c.content, c.content2, c.remarks, c.cid, labels].join(' ').toLowerCase();
  }
  /* fuzzy search: every whitespace-separated token must appear somewhere in the product text */
  function searchProducts(q) {
    var toks = tokensOf(q);
    if (!toks.length) return null;
    return classes.filter(function (c) { var t = productText(c); return toks.every(function (k) { return t.indexOf(k) !== -1; }); });
  }
  function highlight(text, q) {
    var html = esc(text);
    tokensOf(q).forEach(function (k) {
      if (!k) return;
      var re = new RegExp('(' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      html = html.replace(re, '<mark>$1</mark>');
    });
    return html;
  }
  function productItem(c, q) {
    var name = q ? highlight(c.name || c.cid, q) : esc(c.name || c.cid);
    var sub = stripHtml(c.content || '');
    if (q && sub) sub = highlight(sub.slice(0, 90), q);
    return '<div class="item"><div class="item-head"><span class="item-title">' + name + '</span>' +
      '<span class="badge">¥' + esc(c.price != null ? c.price : '?') + '</span></div>' +
      '<div class="kv">' + (q ? '分类：<b>' + esc(c.fenleiname || '未分类') + '</b> · ' : '') + 'ID <b>' + esc(c.cid) + '</b>' +
      (sub ? '<br>' + sub : '') + '</div>' +
      '<div class="item-foot"><button class="btn small" data-use="' + esc(c.cid) + '" type="button">填入下单</button></div></div>';
  }

  function renderClasses() {
    var q = $('searchBox').value.trim();
    var box = $('classList');
    $('searchClear').hidden = !q;
    if (q) {
      var res = searchProducts(q) || [];
      $('classChips').innerHTML = '';
      var limit = 80;
      box.innerHTML = (res.length ? res.slice(0, limit).map(function (c) { return productItem(c, q); }).join('') : '<div class="empty">没有匹配「' + esc(q) + '」的商品</div>') +
        (res.length > limit ? '<div class="empty">共 ' + res.length + ' 条，仅显示前 ' + limit + ' 条，请输入更精确的关键词</div>' : '');
      return;
    }
    if (!classes.length) { box.innerHTML = '<div class="empty">尚未拉取商品</div>'; $('classChips').innerHTML = ''; return; }
    fenLists = {};
    classes.forEach(function (c) { var f = c.fenleiname || '未分类'; (fenLists[f] = fenLists[f] || []).push(c); });
    $('classChips').innerHTML = Object.keys(fenLists).map(function (f) {
      return '<span class="tag" data-fen="' + esc(f) + '">' + esc(f) + ' (' + fenLists[f].length + ')</span>';
    }).join('');
    if (!fenLists[currentFen]) currentFen = Object.keys(fenLists)[0];
    showFen(currentFen);
  }
  function showFen(fen) {
    currentFen = fen;
    var list = fenLists[fen] || [];
    $('classList').innerHTML = list.slice(0, 200).map(function (c) { return productItem(c, ''); }).join('') +
      (list.length > 200 ? '<div class="empty">共 ' + list.length + ' 条，仅显示前 200 条，可用搜索缩小范围</div>' : '');
  }
  $('searchBox').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(renderClasses, 160); });
  $('searchClear').addEventListener('click', function () { $('searchBox').value = ''; renderClasses(); });
  $('classChips').addEventListener('click', function (e) {
    var fen = e.target.getAttribute && e.target.getAttribute('data-fen');
    if (fen) showFen(fen);
  });
  $('classList').addEventListener('click', function (e) {
    var cid = e.target.getAttribute && e.target.getAttribute('data-use');
    if (!cid) return;
    var c = classes.filter(function (x) { return String(x.cid) === String(cid); })[0];
    if (c) pickProduct(c);
  });

  var courses = [], selected = {}, manualMode = false, platformAuto = '';

  function pickProduct(c) {
    currentProduct = c;
    $('productPick').hidden = false;
    $('ppHint').hidden = true;
    $('ppName').textContent = c.name || c.cid;
    $('ppPrice').textContent = '¥' + (c.price != null ? c.price : '?');
    $('ppFen').textContent = c.fenleiname || '';
    $('ppContent').textContent = stripHtml(c.content || c.remarks || '');
    renderExtraFields(c);
    // 查课/交单的 platform 对应商品所在分类（fenlei），用户手动改过则不覆盖
    if (c.fenlei && ($('oPlatform').value.trim() === '' || $('oPlatform').value.trim() === String(platformAuto))) {
      $('oPlatform').value = c.fenlei;
    }
    platformAuto = c.fenlei || '';
    updateSummary();
    $('productPick').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('已选择：' + (c.name || c.cid) + '，请填写账号和学校查课');
  }

  /* extra order fields come from the product's `config` JSON (input-number / input / input-pair / slider / select) */
  function renderExtraFields(c) {
    var box = $('extraFields');
    box.innerHTML = '';
    var schools = parseJson(c.school);
    if (Array.isArray(schools) && schools.length) {
      $('schoolField').innerHTML = '<span>学校</span><select id="oSchool">' + schools.map(function (sc) {
        return '<option value="' + esc(sc.value) + '">' + esc(sc.label) + '</option>';
      }).join('') + '</select>';
    } else {
      $('schoolField').innerHTML = '<span>学校</span><input id="oSchool" type="text" autocomplete="off" placeholder="选填">';
    }
    var cfg = parseJson(c.config);
    if (!Array.isArray(cfg)) return;
    cfg.forEach(function (f) {
      if (f.type === 'select' && f.option_items) {
        var wrap = document.createElement('div');
        wrap.innerHTML = '<div class="opt-label">' + esc(f.label || '') + (f.required ? ' *' : '') + '</div><div class="opt-chips" data-value="' + esc(f.value || 'remark') + '"></div>';
        var chips = wrap.querySelector('.opt-chips');
        f.option_items.forEach(function (o) {
          var b = document.createElement('span');
          b.className = 'opt-chip';
          b.textContent = o.label;
          b.setAttribute('data-flag', o.flag_id);
          b.addEventListener('click', function () { b.classList.toggle('on'); });
          chips.appendChild(b);
        });
        box.appendChild(wrap);
        return;
      }
      if (f.type === 'input-pair') {
        box.insertAdjacentHTML('beforeend', '<label class="field"><span>' + esc(f.label) + '</span><input class="extra" data-key="' + esc(f.value) + '" type="text" placeholder="如 1-4"></label>');
        return;
      }
      var num = f.type === 'input-number' || f.type === 'slider';
      var attrs = num ? 'type="number" inputmode="numeric"' + (f.min != null ? ' min="' + esc(f.min) + '"' : '') + (f.max != null ? ' max="' + esc(f.max) + '"' : '') : 'type="text"';
      var def = f.defaultValue != null ? f.defaultValue : (f.type === 'slider' && f.min != null ? f.min : '');
      var range = num && f.min != null ? ' <small class="muted">(' + esc(f.min) + '-' + (f.max != null ? esc(f.max) : '∞') + ')</small>' : '';
      box.insertAdjacentHTML('beforeend', '<label class="field"><span>' + esc(f.label) + (f.required ? ' *' : '') + range + '</span><input class="extra" data-key="' + esc(f.value) + '" ' + attrs + ' value="' + esc(def) + '"></label>');
    });
  }
  function collectExtra() {
    var out = {};
    document.querySelectorAll('#extraFields input.extra').forEach(function (i) { if (i.value !== '') out[i.getAttribute('data-key')] = i.value; });
    document.querySelectorAll('#extraFields .opt-chips').forEach(function (g) {
      var on = g.querySelectorAll('.opt-chip.on');
      if (on.length) out[g.getAttribute('data-value')] = Array.prototype.map.call(on, function (b) { return b.getAttribute('data-flag'); }).join(',');
    });
    return out;
  }

  $('btnClass').addEventListener('click', function () {
    if (!hasAuth()) { toast('请先在设置里填写 UID 和密钥'); return; }
    setBusy('Class', true);
    api('getclass', {}, { auth: true }).then(function (j) {
      setBusy('Class', false);
      if (j.code === 1 && Array.isArray(j.data)) {
        classes = j.data;
        $('classCount').textContent = classes.length + ' 个';
        renderClasses();
      } else toast(j.msg || '拉取失败');
    });
  });

  /* ---------------- 第 2 步：查课 ---------------- */
  function renderCourses() {
    var n = courses.length;
    $('courseList').innerHTML = '<div class="opt-label">共 ' + n + ' 门课程，点选要交单的课程 <span class="tag" id="selAll">' +
      (Object.keys(selected).length === n ? '全不选' : '全选') + '</span></div>' +
      courses.map(function (c, i) {
        return '<div class="item course' + (selected[i] ? ' on' : '') + '" data-i="' + i + '"><div class="item-head">' +
          '<span class="checkbox' + (selected[i] ? ' on' : '') + '"></span>' +
          '<span class="item-title">' + esc(c.name || c.kcname || ('课程 ' + (c.id || c.kcid || ''))) + '</span>' +
          '<span class="badge">ID ' + esc(c.id != null ? c.id : (c.kcid != null ? c.kcid : '-')) + '</span></div></div>';
      }).join('');
    updateSummary();
  }
  $('courseList').addEventListener('click', function (e) {
    if (e.target.id === 'selAll') {
      var all = Object.keys(selected).length === courses.length;
      selected = {};
      if (!all) courses.forEach(function (_, i) { selected[i] = true; });
      renderCourses();
      return;
    }
    var row = e.target.closest && e.target.closest('.item.course');
    if (!row) return;
    var i = +row.getAttribute('data-i');
    if (selected[i]) delete selected[i]; else selected[i] = true;
    row.classList.toggle('on', !!selected[i]);
    row.querySelector('.checkbox').classList.toggle('on', !!selected[i]);
    $('selAll').textContent = Object.keys(selected).length === courses.length ? '全不选' : '全选';
    updateSummary();
  });
  $('btnGet').addEventListener('click', function () {
    if (busy.Get) return;
    if (!currentProduct) { toast('请先在第 1 步选择商品'); return; }
    var d = {
      user: $('oUser').value.trim(), pass: $('oPass').value,
      platform: $('oPlatform').value.trim() || settings.platform || '',
      school: ($('oSchool') && $('oSchool').value.trim()) || '',
    };
    if (!d.user || !d.pass) { toast('请填写网课账号和密码'); return; }
    if (!d.school) { toast('请填写学校（查课必须提供学校名）'); if ($('oSchool')) $('oSchool').focus(); return; }
    if (!d.platform) { toast('请填写对接ID（可用商品分类ID）'); return; }
    setBusy('Get', true);
    $('courseList').innerHTML = '<div class="empty"><span class="spin"></span>正在查课…</div>';
    api('get', d, { auth: true }).then(function (j) {
      setBusy('Get', false);
      courses = (j.code === 1 && Array.isArray(j.data)) ? j.data : [];
      selected = {};
      if (!courses.length) {
        $('courseList').innerHTML = '<div class="empty">' + esc(j.msg || '未查询到课程，可手动填写') + '</div>';
        updateSummary();
        return;
      }
      renderCourses();
      $('courseList').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () { setBusy('Get', false); toast('网络错误，请稍后再试'); });
  });
  $('btnManual').addEventListener('click', function () {
    manualMode = !manualMode;
    $('manualBox').hidden = !manualMode;
    $('btnManual').textContent = manualMode ? '收起手动填写' : '查不到？手动填写课程';
    updateSummary();
  });

  /* ---------------- 第 3 步：交单 ---------------- */
  function selectedCourses() {
    if (manualMode) {
      var n = $('oKcname').value.trim(), id = $('oKcid').value.trim();
      return (n || id) ? [{ name: n || id, id: id || n }] : [];
    }
    return Object.keys(selected).map(function (i) { return courses[+i]; }).filter(Boolean);
  }
  function updateSummary() {
    var list = selectedCourses();
    var price = currentProduct && currentProduct.price != null ? parseFloat(currentProduct.price) || 0 : null;
    var html = '商品：<b>' + esc(currentProduct ? (currentProduct.name || currentProduct.cid) : '未选择') + '</b><br>';
    if (price != null) html += '单价：¥' + esc(currentProduct.price) + '<br>';
    html += '课程：<b>' + list.length + '</b> 门' + (price != null ? '，合计 <b>¥' + (price * list.length).toFixed(4) + '</b>' : '');
    $('orderSummary').innerHTML = html;
    $('btnAdd').disabled = !list.length || !currentProduct;
  }
  $('manualBox').addEventListener('input', updateSummary);

  $('btnAdd').addEventListener('click', function () {
    if (busy.Add) return;
    var list = selectedCourses();
    if (!currentProduct) { toast('请先选择商品'); return; }
    if (!list.length) { toast('请先查课并选择课程，或手动填写课程'); return; }
    var base = {
      user: $('oUser').value.trim(), pass: $('oPass').value,
      school: ($('oSchool') && $('oSchool').value.trim()) || '',
      platform: $('oPlatform').value.trim() || settings.platform || '',
    };
    if (!base.user || !base.pass) { toast('请填写网课账号和密码'); return; }
    var extra = collectExtra();
    var price = currentProduct.price != null ? parseFloat(currentProduct.price) || 0 : 0;
    confirmBox('提交交单', '共 ' + list.length + ' 门课程' + (price ? '，预计合计 ¥' + (price * list.length).toFixed(4) : '') +
      '。\n账号：' + base.user + '\n确认提交？', function () { submitOrders(list, base, extra); });
  });

  function submitOrders(list, base, extra) {
    setBusy('Add', true);
    var results = [];
    var i = 0;
    function next() {
      if (i >= list.length) {
        setBusy('Add', false);
        var ok = results.filter(function (r) { return r.ok; }).length;
        toast('交单完成：成功 ' + ok + ' / ' + results.length);
        fetchMoney();
        return;
      }
      var c = list[i++];
      var d = Object.assign({}, base, extra, { kcname: c.name || '', kcid: c.id != null ? c.id : (c.kcid || '') });
      $('addResult').insertAdjacentHTML('beforeend',
        '<div class="item" id="addRow' + i + '"><div class="kv"><span class="spin"></span>' + esc(c.name || c.id) + ' 提交中…</div></div>');
      api('add', d, { auth: true }).then(function (j) {
        var ok = j.code === 1;
        var yid = ok ? (j.data && j.data.id != null ? j.data.id : (j.id != null ? j.id : '')) : '';
        results.push({ ok: ok });
        $('addRow' + i).innerHTML = '<div class="kv"><span class="' + (ok ? 'add-ok' : 'add-bad') + '">' + (ok ? '✔' : '✘') + '</span> ' +
          esc(c.name || c.id) + (yid !== '' ? ' · 订单号 <b>' + esc(yid) + '</b>' : '') +
          '<br><span class="muted">' + esc(j.msg || (ok ? '成功' : '失败')) + '</span></div>';
        next();
      }).catch(function () {
        results.push({ ok: false });
        $('addRow' + i).innerHTML = '<div class="kv"><span class="add-bad">✘</span> ' + esc(c.name || c.id) + '<br><span class="muted">网络错误</span></div>';
        next();
      });
    }
    $('addResult').innerHTML = '';
    next();
  }

  $('btnJdtb').addEventListener('click', function () {
    if (busy.Jdtb) return;
    var d = {
      pass: $('jPass').value, username: $('jUser').value.trim(),
      kcid: $('jKcid').value.trim(), kcname: $('jKcname').value.trim(), noun: settings.platform || '',
    };
    if (!d.username || !d.kcid) { toast('请填写账号和课程ID'); return; }
    setBusy('Jdtb', true);
    api('jdtb', d, { auth: true }).then(function (j) {
      setBusy('Jdtb', false);
      if (j.code === 1) {
        var o = j.data && !Array.isArray(j.data) ? j.data : (j.data && j.data[0]) || j;
        $('jdtbResult').innerHTML = orderCard({
          kcname: o.kcname || d.kcname, status: o.status, process: o.process,
          remarks: o.remarks, id: o.id || d.kcid, addtime: o.addtime || '-', user: d.username, school: o.school,
        });
      } else $('jdtbResult').innerHTML = '<div class="empty">' + esc(j.msg || '查询失败') + '</div>';
    });
  });

  document.querySelectorAll('[data-op]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var op = btn.getAttribute('data-op');
      var yid = $('mYid').value.trim();
      if (!yid) { toast('请填写订单号 yid'); return; }
      if (op === 'zt') {
        confirmBox('暂停订单', '确认暂停订单 ' + yid + '？', function () {
          api('zt', { id: yid }, { auth: true }).then(function (j) { toast(j.msg || (j.code === 1 ? '已暂停' : '操作失败')); });
        });
      } else if (op === 'tj') {
        if (!$('mExam').value.trim()) { toast('请填写 exam_id'); return; }
        api('tj', { school: $('oSchool').value.trim(), user: $('oUser').value.trim(), password: $('oPass').value, exam_id: $('mExam').value.trim(), yid: yid }, { auth: true })
          .then(function (j) { toast(j.msg || (j.code === 1 ? '提卷成功' : '操作失败')); });
      } else if (op === 'xgmm') {
        var np = $('mNewpass').value;
        if (!np) { toast('请填写新密码'); return; }
        confirmBox('修改密码', '确认把订单 ' + yid + ' 的网课密码改为 ' + np + '？', function () {
          api('xgmm', { id: yid, newpass: np }, { auth: true }).then(function (j) { toast(j.msg || (j.code === 1 ? '修改成功' : '操作失败')); });
        });
      }
    });
  });

  /* ---------------- 设置 ---------------- */
  function fillSettings() {
    $('sUid').value = settings.uid || '';
    $('sKey').value = settings.key || '';
    $('sPlatform').value = settings.platform || '';
    $('sHost').value = settings.host || DEFAULT_HOSTS[0];
  }
  $('btnSave').addEventListener('click', function () {
    settings = {
      uid: $('sUid').value.trim(), key: $('sKey').value.trim(),
      platform: $('sPlatform').value.trim(), host: $('sHost').value,
    };
    save(LS_SETTINGS, settings);
    workingHost = settings.host || '';
    toast('已保存');
    refreshDeal();
  });
  $('btnTest').addEventListener('click', function () {
    settings = {
      uid: $('sUid').value.trim(), key: $('sKey').value.trim(),
      platform: $('sPlatform').value.trim(), host: $('sHost').value,
    };
    save(LS_SETTINGS, settings);
    workingHost = settings.host || '';
    api('getmoney', {}, { auth: true }).then(function (j) {
      toast((j.code === 1 ? '连接成功，余额 ' : (j.msg || '连接失败')) + (j.code === 1 ? (j.data != null ? j.data : '') : ''));
      if (j.code === 1) { $('hostChip').textContent = (workingHost || hosts()[0]).replace(/^https:\/\//, ''); }
    });
  });
  $('btnClear').addEventListener('click', function () {
    confirmBox('清除本地记录', '将清除保存的网课账号与对接配置，确定？', function () {
      accounts = []; save(LS_ACCOUNTS, accounts); renderAccounts();
      settings = { uid: '', key: '', platform: '', host: '' }; save(LS_SETTINGS, settings);
      fillSettings(); toast('已清除');
    });
  });

  /* ---------------- init ---------------- */
  renderAccounts();
  if (hasAuth()) { $('hostChip').textContent = (workingHost || hosts()[0]).replace(/^https:\/\//, ''); refreshDeal(); }
  else $('hostChip').textContent = '查进度可用';
})();
