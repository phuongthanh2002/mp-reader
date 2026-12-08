(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const R = MPReport;
  const { f1, f2, CAT_LABEL, CAT_HELP } = R;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  };

  const S = { A: null, B: null, view: 'A', frame: null, threadName: 'RBX Main', sort: 'self', showAll: false };
  $('tAvg').value = store.get('mpr.tAvg', '10');
  $('tMax').value = store.get('mpr.tMax', '12');
  const targets = () => ({ avg: parseFloat($('tAvg').value) || 10, max: parseFloat($('tMax').value) || 12 });

  const viewSlot = () => S[S.view] || S.A || S.B;
  const otherSlot = () => { const v = viewSlot(); const o = v === S.A ? S.B : S.A; return o && v ? o : null; };
  const cur = () => { const v = viewSlot(); return v ? (S.frame !== null && v.fsum ? v.fsum : v.sum) : null; };

  const stats = (sum) => R.stats(sum, targets());
  const findings = (sum, meta) => R.findings(sum, meta, targets(), { clickHint: true });
  const meterHtml = (v, max, hot) => `<div class="meter${hot ? ' hot' : ''}"><span style="width:${Math.min(100, (v / (max || 1)) * 100).toFixed(1)}%"></span></div>`;
  function deltaHtml(b, a, unit = '', lowerIsBetter = true) {
    if (a === undefined || a === null) return '<span class="d-zero">—</span>';
    const d = b - a;
    if (Math.abs(d) < 0.005) return '<span class="d-zero">±0</span>';
    const good = lowerIsBetter ? d < 0 : d > 0;
    const pct = a ? ` (${d > 0 ? '+' : ''}${Math.round((d / a) * 100)}%)` : '';
    return `<span class="${good ? 'd-good' : 'd-bad'}">${d > 0 ? '+' : '−'}${f2(Math.abs(d))}${unit}${pct}</span>`;
  }
  function whyHtml(name, group) {
    const g = MPGlossary.explain(name, group);
    return g ? `<div class="why${g.certain ? '' : ' guess'}">${esc(g.text)}</div>` : '';
  }

  function renderStatus() {
    const chips = [];
    for (const k of ['A', 'B']) {
      const sl = S[k];
      if (!sl) { if (k === 'B' && S.A) chips.push('<span class="chip slotB"><b>B</b> <span class="muted">trống</span> <button type="button" data-open="B">mở dump để so sánh</button></span>'); continue; }
      const st = stats(sl.sum);
      chips.push(`<span class="chip slot${k}${sl.sample ? ' sample' : ''}"><b>${k}${S.A && S.B ? (k === 'A' ? ' · trước' : ' · sau') : ''}</b> ${esc(sl.name)} · ${f2(st.avg)} ms${sl.dump ? '' : ' · từ lịch sử'}</span>`);
    }
    if (S.A && S.B) chips.push(`<span class="seg" role="group" aria-label="Đang xem"><button type="button" data-view="A" aria-pressed="${S.view === 'A'}">Xem A</button><button type="button" data-view="B" aria-pressed="${S.view === 'B'}">Xem B</button></span>`);
    const vs = viewSlot().sum, m = vs.meta || {};
    if (vs.format) chips.push(`<span class="chip"><b>Định dạng</b> .${esc(vs.format)}</span>`);
    const add = (k, label) => m[k] && chips.push(`<span class="chip"><b>${label}</b> ${esc(m[k])}</span>`);
    add('Build', 'Bản'); add('Version', 'Phiên bản'); add('CpuMake', 'CPU'); add('GpuName', 'GPU'); add('DisplaySize', 'Màn hình'); add('QualityLevel', 'Đồ họa');
    if (vs.format === 'gprx' && !m.Build) chips.push('<span class="chip">File .gprx không kèm thông tin máy (bản, CPU, GPU, màn hình)</span>');
    $('status').innerHTML = chips.join('');
  }

  function renderFindings() {
    const items = findings(cur(), viewSlot().sum.meta);
    const lv = { ok: 'Ổn', info: 'Thông tin', warn: 'Lưu ý', err: 'Vượt mục tiêu' };
    $('findings').innerHTML = (S.frame !== null ? `<li><span class="pill frm">Frame ${S.frame + 1}</span><span class="muted">Đang xem riêng frame này. Bấm Esc hoặc "Bỏ chọn" để quay về toàn bộ dump.</span></li>` : '') +
      items.map(([l, t]) => `<li><span class="pill ${l}">${lv[l]}</span><span>${esc(t)}</span></li>`).join('');
  }

  function renderStats() {
    const t = targets(), both = S.A && S.B;
    const V = stats(viewSlot().sum), O = both ? stats(otherSlot().sum) : null;
    const isB = viewSlot() === S.B;
    $('statsHint').textContent = both ? `Đang xem ${isB ? 'B (sau)' : 'A (trước)'}. Dòng nhỏ là số của ${isB ? 'A' : 'B'} và mức thay đổi; xanh là nhanh hơn.` : 'Mở thêm một dump (nút "Mở dump để so sánh") để xem trước/sau.';
    const tiles = [
      ['Frame trung bình', 'avg', 'ms', (v) => (v < t.avg ? 'good' : 'bad')],
      ['p50', 'p50', 'ms', null], ['p95', 'p95', 'ms', (v) => (v <= t.max ? 'good' : 'warn')],
      ['Chậm nhất', 'max', 'ms', (v) => (v <= t.max ? 'good' : 'bad')],
      ['FPS ước tính', 'fps', '', null, false],
      ['Frame vượt trần', 'over', '', (v) => (v ? 'warn' : 'good')],
      ['RBX Main làm việc', 'mainWork', 'ms', null], ['GPU bận', 'gpu', 'ms', null],
    ];
    const txt = (key, v) => (key === 'over' ? String(v) : key === 'fps' ? String(Math.round(v)) : f2(v));
    $('stats').innerHTML = tiles.map(([label, key, unit, cls, lower]) => {

      const cmp = O ? `<div class="cmp">${isB ? 'A' : 'B'}: ${txt(key, O[key])}${unit ? ' ' + unit : ''} · ${isB ? deltaHtml(V[key], O[key], '', lower !== false) : deltaHtml(O[key], V[key], '', lower !== false)}</div>` : '';
      return `<div class="kpi ${cls ? cls(V[key]) : 'plain'}"><div class="label">${label}</div><div class="value">${txt(key, V[key])} <small>${unit}</small></div>${cmp}</div>`;
    }).join('');
  }

  function renderBudget() {
    const st = stats(cur()), t = targets();
    const segs = st.catAvg.map((v, i) => [i, v]).filter(([, v]) => v > 0.005);
    const total = Math.max(t.avg, st.avg);
    let html = segs.map(([i, v]) => `<span class="b${i}" style="width:${(v / total) * 100}%" title="${CAT_LABEL[i]}: ${f2(v)} ms"></span>`).join('');
    html += `<span class="bidle" style="width:${(st.idle / total) * 100}%" title="Main rảnh/chờ: ${f2(st.idle)} ms"></span>`;
    if (st.avg > t.avg) html += `<span class="over" style="left:${(t.avg / total) * 100}%"></span>`;
    $('budget').innerHTML = html;
    $('budget').setAttribute('aria-label', `Main dùng ${f2(st.avg)} trên ${t.avg} ms mục tiêu`);
    $('budgetScale').innerHTML = `<span>0 ms</span><span class="num">${f2(st.avg)} / ${t.avg} ms${st.avg <= t.avg ? ` · còn dư ${f2(t.avg - st.avg)} ms` : ` · vượt ${f2(st.avg - t.avg)} ms`}</span>`;
    $('budgetLegend').innerHTML = segs.map(([i, v]) => `<span title="${CAT_HELP[i]}"><i class="sw b${i}"></i>${CAT_LABEL[i]} <span class="num">${f2(v)}</span></span>`).join('') +
      `<span title="Main không chạy scope nào: đang chờ hoặc việc engine không ghi lại"><i class="sw bidle"></i>Rảnh <span class="num">${f2(st.idle)}</span></span>`;
  }

  function renderChart() {
    const sl = viewSlot(), sum = sl.sum, svg = $('chart');
    const W = Math.max(svg.clientWidth || 800, 320), H = 230, pad = { l: 36, r: 6, t: 8, b: 20 };
    const t = targets(), f = sum.frameMs, n = f.length;
    const top = Math.max(...f, t.max) * 1.08;
    const step = top > 40 ? 10 : top > 20 ? 5 : 2;
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
    const bw = (W - pad.l - pad.r) / n;
    let s = '';
    for (let v = 0; v <= top; v += step) s += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    for (let i = 0; i < n; i++) {
      const x = pad.l + i * bw + bw * 0.1, w = Math.max(bw * 0.8, 1);
      let acc = 0;
      sum.cats[i].forEach((v, k) => { if (v <= 0) return; s += `<rect class="f${k}" x="${x}" y="${y(acc + v)}" width="${w}" height="${Math.max(y(acc) - y(acc + v), 0)}"/>`; acc += v; });
      if (f[i] > acc) s += `<rect class="fidle" x="${x}" y="${y(f[i])}" width="${w}" height="${Math.max(y(acc) - y(f[i]), 0)}"/>`;
      s += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${H - pad.t - pad.b}"><title>Frame ${i + 1}: ${f[i].toFixed(2)} ms</title></rect>`;
    }
    s += `<line class="t-avg" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t.avg)}" y2="${y(t.avg)}"/><line class="t-max" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t.max)}" y2="${y(t.max)}"/>`;
    if (S.frame !== null) s += `<rect class="selbox" x="${pad.l + S.frame * bw}" y="${pad.t}" width="${bw}" height="${H - pad.t - pad.b}"/>`;
    s += `<text x="${pad.l}" y="${H - 5}">frame 1</text><text x="${W - pad.r}" y="${H - 5}" text-anchor="end">frame ${n} · ms</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    $('chartLegend').innerHTML = CAT_LABEL.map((l, i) => `<span><i class="sw b${i}"></i>${l}</span>`).join('') +
      '<span><i class="sw bidle"></i>Rảnh</span><span style="color:var(--good)">- - mục tiêu</span><span style="color:var(--bad)">- - trần</span>';
    if (S.frame === null) {
      $('framebar').innerHTML = `<span class="muted">${sl.dump ? 'Chưa chọn frame. Bấm vào một cột để xem chi tiết.' : 'Dump lấy từ lịch sử chỉ có số tổng. Mở lại file gốc để xem từng frame.'}</span>`;
    } else {
      const c = sum.cats[S.frame];
      $('framebar').innerHTML = `<button type="button" data-step="-1" aria-label="Frame trước">←</button><b>Frame ${S.frame + 1}/${n}</b><span class="num">${f2(sum.frameMs[S.frame])} ms</span>` +
        c.map((x, k) => (x > 0.01 ? `<span><i class="sw b${k}"></i> ${CAT_LABEL[k]} <span class="num">${f2(x)}</span></span>` : '')).join('') +
        '<button type="button" data-step="1" aria-label="Frame sau">→</button><button type="button" data-step="0">Bỏ chọn (Esc)</button>';
    }
  }

  function renderThreads() {
    const sum = cur(), st = stats(sum), o = otherSlot();
    const other = o && S.frame === null ? new Map(o.sum.threads.map((x) => [x.name, x.busy - x.sleep])) : null;
    const rows = sum.threads.map((x) => ({ ...x, work: Math.max(x.busy - x.sleep, 0) })).filter((x) => x.work >= 0.01).slice(0, 14);
    $('threads').innerHTML = `<thead><tr><th>Luồng</th><th class="r">Bận (ms/frame)</th><th>So với frame (${f2(st.avg)} ms)</th>${other ? `<th class="r">Δ so với ${viewSlot() === S.A ? 'B' : 'A'}</th>` : ''}</tr></thead><tbody>` +
      rows.map((x) => `<tr><td class="name">${esc(x.name)}${x.gpu ? ' <span class="tag">GPU</span>' : ''}</td><td class="r num">${f2(x.work)}</td><td>${meterHtml(x.work, st.avg, x.work / st.avg > 0.85)}</td>${other ? `<td class="r num">${deltaHtml(x.work, other.get(x.name))}</td>` : ''}</tr>`).join('') + '</tbody>';
  }

  function threadOptions() {
    const sum = cur();
    const list = sum.threads.filter((x) => sum.rows.some((r) => r.tid === x.id));
    const options = list.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}${x.gpu ? ' (GPU)' : ''}</option>`).join('');
    if (!list.some((x) => x.name === S.threadName)) S.threadName = (list.find((x) => x.name === 'RBX Main') || list[0] || {}).name;

    for (const id of ['thread', 'flameThread']) { $(id).innerHTML = options; $(id).value = S.threadName; }
  }
  function pickThread(name) {
    S.threadName = name; S.showAll = false; FL.zoom = [];
    $('thread').value = name; $('flameThread').value = name;
    renderScopes(); renderTree(); renderFlame();
  }
  const tidOf = (sum, name) => (sum.threads.find((x) => x.name === name) || {}).id;

  function renderScopes() {
    const sum = cur(), tid = tidOf(sum, S.threadName), q = $('search').value.trim().toLowerCase();
    const o = otherSlot();
    let other = null;
    if (o && S.frame === null) {
      const otid = tidOf(o.sum, S.threadName);
      other = new Map(o.sum.rows.filter((r) => r.tid === otid).map((r) => [r.name, r.self]));
    }
    let rows = sum.rows.filter((r) => r.tid === tid && (!q || r.name.toLowerCase().includes(q)));
    rows.sort((a, b) => b[S.sort] - a[S.sort]);
    const total = rows.length;
    if (!S.showAll && !q) rows = rows.slice(0, 30);
    $('topCmd').textContent = `Scope tốn thời gian${S.frame !== null ? ` · frame ${S.frame + 1}` : ''}`;
    const head = (k, label) => `<th class="r"><button type="button" data-sort="${k}" aria-sort="${S.sort === k ? 'descending' : 'none'}">${label}</button></th>`;
    $('scopes').innerHTML = `<thead><tr><th>Scope</th>${head('self', 'Self ms')}${head('incl', 'Gồm con ms')}${head('calls', 'Lần/frame')}${other ? '<th class="r">Δ self</th>' : ''}</tr></thead><tbody>` +
      (rows.length ? rows.map((r) => `<tr><td><div class="name">${esc(r.name)} ${r.group ? `<span class="tag">${esc(r.group)}</span>` : ''}</div>${whyHtml(r.name, r.group)}</td><td class="r num">${f2(r.self)}</td><td class="r num">${f2(r.incl)}</td><td class="r num">${f1(r.calls)}</td>${other ? `<td class="r num">${deltaHtml(r.self, other.get(r.name))}</td>` : ''}</tr>`).join('')
        : `<tr><td colspan="5" class="muted">Không có scope nào khớp "${esc(q)}".</td></tr>`) + '</tbody>';
    $('more').innerHTML = !q && total > 30 ? `<button type="button" class="linkbtn" id="toggleAll">${S.showAll ? 'Chỉ hiện 30 mục đầu' : `Hiện tất cả ${total} scope`}</button>` : '';
  }

  function renderTree() {
    const sl = viewSlot(), sum = cur(), tid = tidOf(sum, S.threadName);
    $('treeCmd').textContent = `Cây lời gọi · ${S.threadName}${S.frame !== null ? ` · frame ${S.frame + 1}` : ''}`;
    const roots = sum.trees && sum.trees[tid];
    if (!roots || !roots.length) {
      $('tree').innerHTML = `<p class="muted">${sl.dump ? 'Luồng này không có scope nào đủ lớn để hiện.' : 'Dump lấy từ lịch sử không lưu cây lời gọi. Mở lại file gốc để xem.'}</p>`;
      return;
    }
    const avg = sum.frameMs.reduce((a, b) => a + b, 0) / sum.frameMs.length;
    const node = (n, depth) => {
      const row = `<span class="row"><span class="name">${esc(n.name)}</span><span class="num">${f2(n.incl)} ms</span><span class="num muted">self ${f2(n.self)} · ×${f1(n.calls)}</span></span><div class="meter" style="max-width:240px"><span style="width:${Math.min(100, (n.incl / avg) * 100).toFixed(1)}%"></span></div>${whyHtml(n.name, n.group)}`;
      if (!n.kids || !n.kids.length) return `<div class="leaf">${row}</div>`;
      return `<details${depth < 2 ? ' open' : ''}><summary>${row}</summary>${n.kids.map((k) => node(k, depth + 1)).join('')}</details>`;
    };
    $('tree').innerHTML = roots.map((r) => node(r, 0)).join('');
  }

  const FL = { mode: 'normal', zoom: [], hits: [], ctx: null };
  const ROW_H = 20;
  const GROUP_CAT = { Render: 0, GPU: 0, FroxelGrid: 0, Shadows: 1, ShadowMap: 1, UI: 2, Script: 3, LuaBridge: 3, Physics: 4, MicroProfiler: 6, Qt: 6, QtUIThread: 6 };
  const catOfNode = (n) => (n.name === 'Present' ? 5 : GROUP_CAT[n.group] ?? 7);
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function flameSource() {
    const canDiff = S.A && S.B && S.frame === null && S.A.sum.trees && S.B.sum.trees;
    if (!canDiff) FL.mode = 'normal';
    $('flameMode').hidden = !canDiff;
    $('flameMode').querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === FL.mode)));
    if (FL.mode === 'diff') {
      const sum = S.B.sum, tid = tidOf(sum, S.threadName);
      return { roots: (sum.trees[tid] || []), other: R.pathLookup(S.A.sum, S.threadName), label: `B so với A · ${S.threadName}` };
    }
    const sum = cur(), tid = tidOf(sum, S.threadName);
    return { roots: (sum.trees && sum.trees[tid]) || [], other: null, label: `${S.threadName}${S.frame !== null ? ` · frame ${S.frame + 1}` : ''}` };
  }

  function renderFlame() {
    const src = flameSource(), canvas = $('flame');
    $('flameTitle').textContent = `Flamegraph · ${src.label}`;

    const chain = [];
    let level = src.roots;
    for (const name of FL.zoom) { const n = level.find((x) => x.name === name); if (!n) { chain.length = 0; FL.zoom = []; break; } chain.push(n); level = n.kids; }
    $('flameReset').hidden = !chain.length;
    if (!src.roots.length) {
      canvas.hidden = true; $('flameLegend').innerHTML = '';
      $('flameHint').textContent = viewSlot().dump ? 'Luồng này không có scope nào đủ lớn để vẽ.' : 'Dump lấy từ lịch sử không lưu cây lời gọi. Mở lại file gốc để xem flamegraph.';
      return;
    }
    canvas.hidden = false;
    $('flameHint').textContent = FL.mode === 'diff'
      ? 'Vẽ cây lời gọi của B. Màu cho biết từng nhánh thay đổi so với A: xanh là nhanh hơn, đỏ là chậm hơn, càng đậm càng chênh nhiều. Nhánh chỉ có trong A không hiện ở đây.'
      : 'Mỗi thanh là một scope, bề rộng tỉ lệ với thời gian (gồm con), scope con nằm ngay dưới scope cha. Bấm vào thanh để phóng to nhánh đó, rê chuột để xem chi tiết. Đổi luồng ở ô chọn bên phải tiêu đề.';

    const W = Math.max(canvas.parentElement.clientWidth, 300);
    const total = chain.length ? chain[chain.length - 1].incl : src.roots.reduce((a, n) => a + n.incl, 0);
    const bars = [];
    chain.forEach((n, d) => bars.push({ n, x: 0, w: W, depth: d, path: FL.zoom.slice(0, d + 1).join('/'), ancestor: d < chain.length - 1 }));
    const lay = (nodes, x0, width, parentIncl, depth, prefix) => {
      let x = x0;
      for (const n of nodes) {
        const w = width * (n.incl / (parentIncl || 1));
        const path = prefix ? `${prefix}/${n.name}` : n.name;
        if (w >= 1) { bars.push({ n, x, w, depth, path }); if (n.kids.length) lay(n.kids, x, w, n.incl, depth + 1, path); }
        x += w;
      }
    };
    if (chain.length) { const f = chain[chain.length - 1]; lay(f.kids, 0, W, f.incl, chain.length, FL.zoom.join('/')); }
    else lay(src.roots, 0, W, total, 0, '');

    const depth = bars.reduce((a, b) => Math.max(a, b.depth), 0) + 1;
    const H = depth * ROW_H, dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = `12px ${cssVar('--f-mono') || 'monospace'}`;
    ctx.textBaseline = 'middle';
    const cat = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cssVar(`--c${i}`));
    const neutral = cssVar('--idle'), good = cssVar('--good'), bad = cssVar('--bad'), text = cssVar('--fg'), panel = cssVar('--panel');
    for (const b of bars) {
      const y = b.depth * ROW_H;
      if (FL.mode === 'diff') {
        const before = src.other(b.path);
        const delta = b.n.incl - (before || 0);
        const ratio = before === undefined ? 1 : Math.min(1, Math.abs(delta) / Math.max(b.n.incl, before, 0.01));
        ctx.globalAlpha = 1; ctx.fillStyle = neutral; ctx.fillRect(b.x, y, b.w - 1, ROW_H - 1);
        if (Math.abs(delta) >= 0.01) { ctx.globalAlpha = 0.25 + 0.75 * ratio; ctx.fillStyle = delta < 0 ? good : bad; ctx.fillRect(b.x, y, b.w - 1, ROW_H - 1); }
        b.delta = delta; b.before = before;
      } else {
        ctx.globalAlpha = b.ancestor ? 0.45 : 0.85; ctx.fillStyle = cat[catOfNode(b.n)]; ctx.fillRect(b.x, y, b.w - 1, ROW_H - 1);
      }
      ctx.globalAlpha = 1;
      if (b.w > 36) {
        const label = `${b.n.name} ${f2(b.n.incl)}`;
        let s = label;
        while (s.length > 1 && ctx.measureText(s).width > b.w - 8) s = s.slice(0, -2);
        if (s !== label) s = s.slice(0, -1) + '…';
        ctx.fillStyle = FL.mode === 'diff' ? text : panel;
        ctx.fillText(s, b.x + 4, y + ROW_H / 2);
      }
    }
    FL.hits = bars; FL.total = total;
    $('flameLegend').innerHTML = FL.mode === 'diff'
      ? '<span><i class="sw d-good"></i>Nhanh hơn A</span><span><i class="sw d-bad"></i>Chậm hơn A (đậm nhất: chỉ có trong B)</span><span><i class="sw bidle"></i>Gần như không đổi</span>'
      : CAT_LABEL.map((l, i) => `<span><i class="sw b${i}"></i>${l}</span>`).join('');
  }

  function flameHit(e) {
    const r = $('flame').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const depth = Math.floor(y / ROW_H);
    return FL.hits.find((b) => b.depth === depth && x >= b.x && x < b.x + b.w);
  }
  function flameTip(e) {
    const b = flameHit(e), tip = $('flameTip');
    if (!b) { tip.hidden = true; return; }
    const pct = FL.total ? Math.round((b.n.incl / FL.total) * 100) : 0;
    let diff = '';
    if (FL.mode === 'diff') diff = b.before === undefined ? '<div class="d-bad">Chỉ có trong B</div>' : `<div>A: ${f2(b.before)} ms → B: ${f2(b.n.incl)} ms · ${deltaHtml(b.n.incl, b.before, ' ms')}</div>`;
    tip.innerHTML = `<span class="name">${esc(b.n.name)}${b.n.group ? ` <span class="tag">${esc(b.n.group)}</span>` : ''}</span>` +
      `<div class="num">${f2(b.n.incl)} ms gồm con · self ${f2(b.n.self)} · ×${f1(b.n.calls)} · ${pct}% của phần đang xem</div>${diff}${whyHtml(b.n.name, b.n.group)}`;
    tip.hidden = false;
    const wrap = $('flameWrap').getBoundingClientRect();
    const left = Math.min(e.clientX - wrap.left + 12, wrap.width - tip.offsetWidth - 4);
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${e.clientY - wrap.top + 14}px`;
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(`Đã tạo file ${name}.`);
  }

  function exportJson() {
    const sl = viewSlot();
    if (!sl) return;
    const data = R.report({ name: sl.name, sum: cur(), targets: targets(), withFrames: $('jsonFrames').checked });
    download(`${sl.name.replace(/(\.x)?\.(html?|gprx|txt)$/i, '')}${S.frame !== null ? `-frame${S.frame + 1}` : ''}.mp-reader.json`, JSON.stringify(data, null, 2), 'application/json');
  }

  const BT = { items: [], sort: 'file', desc: false };

  async function loadMany(files) {
    BT.items = [];
    $('empty').hidden = true; $('batchPanel').hidden = false;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      say(`Đang đọc ${i + 1}/${files.length}: ${f.name}…`);
      try { BT.items.push({ file: f, sum: MPCore.summarize(MPCore.parseDump(new Uint8Array(await f.arrayBuffer()))) }); }
      catch (e) { BT.items.push({ file: f, error: e && e.message ? e.message : 'Không đọc được.' }); }
      renderBatch();
      await new Promise((r) => setTimeout(r, 0));
    }
    say(`Đã đọc ${files.length} dump.`);
    $('batchPanel').scrollIntoView({ block: 'start' });
  }

  function batchRows() {
    const t = targets();
    const rows = BT.items.map((it, i) => (it.error ? { i, file: it.file.name, error: it.error } : { i, ...R.batchRow(it.file.name, it.sum, t) }));
    const k = BT.sort;
    rows.sort((a, b) => {
      const x = a[k] ?? '', y = b[k] ?? '';
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return BT.desc ? -c : c;
    });
    return rows;
  }

  function renderBatch() {
    const t = targets(), rows = batchRows();
    const ok = rows.filter((r) => !r.error).length;
    $('batchTitle').textContent = `Nhiều dump · ${ok}/${BT.items.length} đọc được`;
    const cols = [['file', 'Dump'], ['build', 'Bản'], ['frames', 'Frame'], ['avg_ms', 'TB ms'], ['p95_ms', 'p95'], ['max_ms', 'Chậm nhất'], ['fps', 'FPS'], ['over_max', 'Vượt trần'], ['main_ms', 'Main'], ['gpu_ms', 'GPU']];
    const head = cols.map(([k, l]) => `<th${k === 'file' || k === 'build' ? '' : ' class="r"'}><button type="button" data-bsort="${k}" aria-sort="${BT.sort === k ? (BT.desc ? 'descending' : 'ascending') : 'none'}">${l}</button></th>`).join('');
    $('batchTable').innerHTML = `<thead><tr>${head}<th>Vấn đề chính</th><th></th></tr></thead><tbody>` + rows.map((r) => r.error
      ? `<tr><td class="name">${esc(r.file)}</td><td colspan="10" class="muted">${esc(r.error)}</td><td></td></tr>`
      : `<tr><td class="name">${esc(r.file)}</td><td>${esc(r.build || '.' + r.format)}</td><td class="r num">${r.frames}</td>` +
        `<td class="r num ${r.avg_ms < t.avg ? 'd-good' : 'd-bad'}">${f2(r.avg_ms)}</td><td class="r num">${f2(r.p95_ms)}</td>` +
        `<td class="r num ${r.max_ms <= t.max ? '' : 'd-bad'}">${f2(r.max_ms)}</td><td class="r num">${r.fps}</td><td class="r num">${r.over_max}</td>` +
        `<td class="r num">${f2(r.main_ms)}</td><td class="r num">${f2(r.gpu_ms)}</td><td class="why">${esc(r.top_issue)}</td>` +
        `<td class="r"><button type="button" class="linkbtn" data-bopen="${r.i}" data-to="A">A</button> <button type="button" class="linkbtn" data-bopen="${r.i}" data-to="B">B</button></td></tr>`).join('') + '</tbody>';
  }

  function exportCsv() {
    const rows = batchRows().filter((r) => !r.error);
    if (rows.length) download('mp-reader-batch.csv', '﻿' + R.toCsv(rows), 'text/csv');
  }

  const HKEY = 'mpr.history.v1';
  const readHist = () => { try { return JSON.parse(store.get(HKEY, '[]')) || []; } catch (e) { return []; } };
  function remember(slot) {
    const s = slot.sum;
    const keepTids = new Set(s.threads.slice(0, 12).map((x) => x.id));
    const rows = [];
    for (const tid of keepTids) rows.push(...s.rows.filter((r) => r.tid === tid).sort((a, b) => b.self - a.self).slice(0, tid === s.mainTid ? 150 : 25));
    const item = { id: Date.now(), name: slot.name, savedAt: new Date().toISOString(),
      sum: { format: s.format, meta: s.meta, frames: s.frames, mainTid: s.mainTid, frameMs: s.frameMs, cats: s.cats, catNames: s.catNames, threads: s.threads.slice(0, 12), rows, trees: null } };
    let list = readHist().filter((h) => h.name !== slot.name);
    list.unshift(item);
    list = list.slice(0, 8);
    while (list.length && !store.set(HKEY, JSON.stringify(list))) list.pop();
    renderHistory();
  }
  function renderHistory() {
    const list = readHist();
    $('history').innerHTML = list.length ? list.map((h) => {
      const st = stats(h.sum), d = new Date(h.savedAt);
      return `<li><span class="muted num">${d.toLocaleDateString('vi-VN')} ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span><span class="name">${esc(h.name)}</span><span class="muted">${esc((h.sum.meta || {}).Build || ('.' + (h.sum.format || '?')))} · trung bình ${f2(st.avg)} ms · chậm nhất ${f2(st.max)} ms</span><span><button type="button" data-hist="${h.id}" data-to="A">Nạp vào A</button> <button type="button" data-hist="${h.id}" data-to="B">Nạp vào B</button> <button type="button" data-hist="${h.id}" data-to="del">Xóa</button></span></li>`;
    }).join('') : '<li class="muted">Chưa có. Mỗi file bạn mở sẽ được ghi lại ở đây, chỉ trong trình duyệt này.</li>';
  }

  function renderMan() {
    const order = ['Perform', 'Scene', 'updateRenderQueue', 'sortObjects', 'RenderView', 'Present', 'SceneUpdater::computeLightingPerform', 'buildFrustums', 'drawFrustums', 'renderShadowQueue', 'ShadowObjectSpot', 'ShadowObjectPoint', 'ShadowObjectDirectional', 'Fill tiled casters', 'queryFrustum', 'VisibleQuery', 'uploadBufferData', 'Prepare2dWindow', 'TextRender::render', 'TextureManager2::processPendingRequests', 'updatePlaneEffect', 'StandardAdorns', 'FrameCheck', 'ProfilerAdorn', 'Sleep'];
    $('man').innerHTML = order.map((k) => { const g = MPGlossary.SCOPES[k]; return `<dt>${esc(k)}</dt><dd>${g.certain ? '' : '<em>Phỏng đoán · </em>'}${esc(g.text)}</dd>`; }).join('') +
      `<dt>Nhóm việc trên Main</dt><dd>${CAT_LABEL.map((l, i) => `${l}: ${CAT_HELP[i]}`).join(' · ')} · Rảnh: Main không chạy scope nào (đang chờ, hoặc việc engine không ghi lại).</dd>`;
  }

  function renderAll() {
    if (!viewSlot()) return;
    renderStatus(); renderFindings(); renderStats(); renderBudget(); renderChart(); renderThreads(); threadOptions(); renderScopes(); renderTree(); renderFlame();
  }

  function say(text, err) { const m = $('msg'); m.textContent = text; m.className = 'status' + (err ? ' err' : ''); }

  function setSlot(k, slot) {
    S[k] = slot;
    S.view = k; S.frame = null; S.showAll = false;
    $('empty').hidden = true;
    $('data').hidden = false;
    renderAll();
  }
  function loadFile(file, k) {
    say(`Đang đọc ${file.name}…`);
    const reader = new FileReader();
    reader.onerror = () => say('Không đọc được file này. Thử mở lại.', true);
    reader.onload = () => setTimeout(() => {
      try {
        const t0 = performance.now();
        const dump = MPCore.parseDump(new Uint8Array(reader.result));
        const slot = { name: file.name, sample: false, dump, sum: MPCore.summarize(dump), fsum: null };
        if (k === 'B' && !S.A) k = 'A';
        setSlot(k, slot);
        remember(slot);
        say(`Đã mở ${file.name} vào ${k} (${((performance.now() - t0) / 1000).toFixed(1)} giây).`);
      } catch (e) { say(e && e.message ? e.message : 'File này không phải dump MicroProfiler hợp lệ.', true); }
    }, 20);
    reader.readAsArrayBuffer(file);
  }
  function selectFrame(i) {
    const sl = viewSlot();
    if (!sl || !sl.dump) return;
    if (i === null) { S.frame = null; sl.fsum = null; }
    else {
      S.frame = Math.max(0, Math.min(sl.sum.frameMs.length - 1, i));
      sl.fsum = MPCore.summarize(sl.dump, { from: S.frame, to: S.frame });
    }
    S.showAll = false;
    renderFindings(); renderBudget(); renderChart(); renderThreads(); threadOptions(); renderScopes(); renderTree(); renderFlame();
  }
  function summaryText() {
    const sl = viewSlot(), o = otherSlot();
    return R.summaryText({ name: sl.name, sum: cur(), targets: targets(), frame: S.frame, meta: sl.sum.meta, other: o ? { name: o.name, sum: o.sum } : null });
  }
  function copySummary() {
    if (!viewSlot()) return;
    const text = summaryText(), box = $('copybox');
    const fallback = () => { box.hidden = false; box.value = text; box.focus(); box.select(); say('Trình duyệt không cho chép tự động: đoạn tóm tắt đã được bôi đen bên dưới, bấm Ctrl+C.'); };
    try { navigator.clipboard.writeText(text).then(() => { box.hidden = true; say('Đã chép tóm tắt vào clipboard.'); }, fallback); }
    catch (e) { fallback(); }
  }

  $('kOpen').addEventListener('click', () => $('fileA').click());
  $('kOpenEmpty').addEventListener('click', () => $('fileA').click());
  $('kCompare').addEventListener('click', () => $('fileB').click());
  $('kCopy').addEventListener('click', copySummary);
  $('kHistory').addEventListener('click', () => $('historyPanel').scrollIntoView({ block: 'start' }));
  $('kJson').addEventListener('click', exportJson);
  $('kMany').addEventListener('click', () => $('fileMany').click());
  $('fileMany').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) loadMany(fs); });
  $('kCsv').addEventListener('click', exportCsv);
  $('kBatchClose').addEventListener('click', () => { $('batchPanel').hidden = true; BT.items = []; if (!viewSlot()) $('empty').hidden = false; });
  $('batchTable').addEventListener('click', (e) => {
    const s = e.target.closest('[data-bsort]');
    if (s) { BT.desc = BT.sort === s.dataset.bsort ? !BT.desc : s.dataset.bsort !== 'file'; BT.sort = s.dataset.bsort; renderBatch(); return; }
    const o = e.target.closest('[data-bopen]');
    if (o) { loadFile(BT.items[Number(o.dataset.bopen)].file, o.dataset.to); $('status').scrollIntoView({ block: 'start' }); }
  });
  $('flame').addEventListener('click', (e) => { const b = flameHit(e); if (!b) return; FL.zoom = b.path.split('/'); $('flameTip').hidden = true; renderFlame(); });
  $('flame').addEventListener('mousemove', flameTip);
  $('flame').addEventListener('mouseleave', () => { $('flameTip').hidden = true; });
  $('flameReset').addEventListener('click', () => { FL.zoom = []; renderFlame(); });
  $('flameMode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { FL.mode = b.dataset.mode; FL.zoom = []; renderFlame(); } });
  $('fileA').addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0], 'A'); e.target.value = ''; });
  $('fileB').addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0], 'B'); e.target.value = ''; });
  ['tAvg', 'tMax'].forEach((id) => $(id).addEventListener('input', () => { store.set('mpr.' + id, $(id).value); renderAll(); renderHistory(); if (BT.items.length) renderBatch(); }));
  $('status').addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]'); if (v) { S.view = v.dataset.view; S.frame = null; renderAll(); return; }
    if (e.target.closest('[data-open]')) $('fileB').click();
  });
  $('chart').addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) selectFrame(Number(r.dataset.i)); });
  $('framebar').addEventListener('click', (e) => { const b = e.target.closest('[data-step]'); if (!b) return; const d = Number(b.dataset.step); selectFrame(d === 0 ? null : S.frame + d); });
  $('thread').addEventListener('change', (e) => pickThread(e.target.value));
  $('flameThread').addEventListener('change', (e) => pickThread(e.target.value));
  $('search').addEventListener('input', renderScopes);
  $('scopes').addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) { S.sort = b.dataset.sort; renderScopes(); } });
  $('more').addEventListener('click', (e) => { if (e.target.id === 'toggleAll') { S.showAll = !S.showAll; renderScopes(); } });
  $('history').addEventListener('click', (e) => {
    const b = e.target.closest('[data-hist]'); if (!b) return;
    const list = readHist(), h = list.find((x) => String(x.id) === b.dataset.hist); if (!h) return;
    if (b.dataset.to === 'del') { store.set(HKEY, JSON.stringify(list.filter((x) => x !== h))); renderHistory(); return; }
    setSlot(b.dataset.to, { name: h.name, sample: false, dump: null, sum: h.sum, fsum: null });
    say(`Đã nạp ${h.name} từ lịch sử vào ${b.dataset.to}.`);
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (e.key === 'Escape') { if (typing) e.target.blur(); if (S.frame !== null) selectFrame(null); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'o') $('fileA').click();
    else if (e.key === 'b') $('fileB').click();
    else if (e.key === 'c') copySummary();
    else if (e.key === 'j') exportJson();
    else if (e.key === 'm') $('fileMany').click();
    else if (e.key === '/') { e.preventDefault(); $('search').focus(); }
    else if (e.key === 'ArrowRight' && viewSlot()) selectFrame(S.frame === null ? 0 : S.frame + 1);
    else if (e.key === 'ArrowLeft' && viewSlot() && S.frame !== null) selectFrame(S.frame - 1);
  });
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault(); document.body.classList.remove('dragging');
    const files = [...e.dataTransfer.files];
    if (files.length >= 3) { loadMany(files); return; }
    if (files.length === 2) { loadFile(files[0], 'A'); setTimeout(() => loadFile(files[1], 'B'), 50); return; }
    if (files[0]) loadFile(files[0], !S.A || S.A.sample ? 'A' : 'B');
  });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (viewSlot()) { renderChart(); renderFlame(); } }, 150); });

  renderMan(); renderHistory();
})();
