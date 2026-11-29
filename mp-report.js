// mp-report.js — numbers, findings, text summary, JSON export and A/B diff built from an MPCore summary.
// Shared by the web app (window.MPReport) and the CLI (require). No DOM access here.
(function (root) {
  'use strict';
  const VERSION = '1.2.1';
  const CAT_LABEL = ['Render', 'Bóng đổ', 'GUI', 'Script', 'Vật lý', 'Present', 'Studio/Profiler', 'Khác'];
  const CAT_HELP = ['vẽ cảnh 3D', 'bóng đổ', 'giao diện 2D', 'Luau', 'physics', 'đưa frame lên màn hình, chờ driver/GPU', 'chỉ có trong Studio hoặc khi mở MicroProfiler', 'còn lại'];
  const LEVEL_LABEL = { ok: 'Ổn', info: 'Thông tin', warn: 'Lưu ý', err: 'Vượt mục tiêu' };
  const f2 = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2));
  const f1 = (v) => v.toFixed(1);
  const DEFAULT_TARGETS = { avg: 10, max: 12 };

  // t = { avg, max } targets in ms
  function stats(sum, t = DEFAULT_TARGETS) {
    const ms = sum.frameMs.slice().sort((a, b) => a - b), n = ms.length;
    const avg = ms.reduce((a, b) => a + b, 0) / n;
    const q = (p) => ms[Math.min(n - 1, Math.floor(n * p))];
    let slow = 0;
    sum.frameMs.forEach((v, i) => { if (v > sum.frameMs[slow]) slow = i; });
    const catAvg = sum.catNames.map((_, i) => sum.cats.reduce((a, r) => a + r[i], 0) / n);
    const mainWork = catAvg.reduce((a, b) => a + b, 0);
    const gpu = sum.threads.find((x) => x.gpu);
    return { n, avg, p50: q(0.5), p95: q(0.95), max: ms[n - 1], fps: 1000 / avg, over: sum.frameMs.filter((v) => v > t.max).length,
      slow, catAvg, mainWork, idle: Math.max(0, avg - mainWork), gpu: gpu ? gpu.busy - gpu.sleep : 0 };
  }
  const mainRows = (sum) => { const m = new Map(); for (const r of sum.rows) if (r.tid === sum.mainTid) m.set(r.name, r); return m; };

  // Returns [[level, text], ...] with level in ok | info | warn | err.
  // clickHint: add "click it in the chart" wording; only the web page has a chart to click.
  function findings(sum, meta, t = DEFAULT_TARGETS, { clickHint = false } = {}) {
    const out = [], s = stats(sum, t), m = mainRows(sum);
    const add = (lvl, text) => out.push([lvl, text]);
    const r = (n) => m.get(n);
    const single = sum.frames === 1;
    if (s.avg < t.avg) add('ok', `${single ? 'Frame này' : 'Frame trung bình'} ${f2(s.avg)} ms, đạt mục tiêu < ${t.avg} ms (~${Math.round(s.fps)} FPS).`);
    else add('err', `${single ? 'Frame này' : 'Frame trung bình'} ${f2(s.avg)} ms, vượt mục tiêu ${t.avg} ms.`);
    if (!single) {
      if (s.over) add(s.over > s.n * 0.05 ? 'err' : 'warn', `${s.over}/${s.n} frame vượt trần ${t.max} ms. Chậm nhất là frame ${s.slow + 1} (${f2(sum.frameMs[s.slow])} ms)${clickHint ? ': bấm vào nó trong biểu đồ để xem' : ''}.`);
      else add('ok', `Không frame nào vượt trần ${t.max} ms (chậm nhất ${f2(s.max)} ms).`);
    }
    // Whichever of Main and GPU is busier is the one holding the frame back.
    const share = s.mainWork / s.avg;
    const gpuBound = s.gpu > s.avg * 0.85 && s.gpu >= s.mainWork;
    if (gpuBound) add('warn', `GPU bận ${f2(s.gpu)} ms/frame, gần bằng cả frame và nhiều hơn RBX Main (${f2(s.mainWork)} ms): game đang nghẽn GPU. Giảm việc vẽ (bóng đổ, particle, ViewportFrame, vật trong suốt) sẽ có tác dụng hơn tối ưu CPU.`);
    else if (share > 0.85) add('info', `RBX Main bận ${Math.round(share * 100)}% thời gian frame: luồng Main đang quyết định FPS, tối ưu nên nhắm vào Main.`);
    else if (s.gpu > s.avg * 0.85) add('warn', `GPU bận ${f2(s.gpu)} ms/frame, gần bằng cả frame: có thể đang nghẽn GPU.`);
    const spot = r('ShadowObjectSpot');
    if (spot && spot.calls > 8) add(spot.calls > 20 ? 'err' : 'warn', `ShadowObjectSpot chạy ${f1(spot.calls)} lần/frame (${f2(spot.incl)} ms): nhiều SpotLight/SurfaceLight có Shadows = true đang được tính bóng. Tắt Shadows cho đèn nhỏ hoặc ở xa, hoặc dùng LOD đèn.`);
    const point = r('ShadowObjectPoint');
    if (point && point.calls > 4) add('warn', `ShadowObjectPoint chạy ${f1(point.calls)} lần/frame (${f2(point.incl)} ms): nhiều PointLight có bóng. Bóng PointLight đắt hơn SpotLight.`);
    const draw = r('drawFrustums');
    if (draw && draw.incl > 1) add('warn', `drawFrustums ${f2(draw.incl)} ms: shadow map bị vẽ lại mỗi frame vì có vật đang chuyển động (nhân vật, NPC animate). Bớt đèn có bóng ở gần, hoặc dừng animation NPC ở xa.`);
    const rq = r('updateRenderQueue');
    if (rq && rq.self > 1.5) add('warn', `updateRenderQueue ${f2(rq.self)} ms: nhiều vật trong tầm nhìn. Gộp part thành mesh, giảm StreamingTargetRadius hoặc bớt chi tiết nhỏ.`);
    if (s.catAvg[2] > 0.8) add('warn', `GUI tốn ${f2(s.catAvg[2])} ms/frame trên Main. Kiểm tra ScreenGui đang bật, SurfaceGui (MaxDistance) và chữ cập nhật liên tục.`);
    const text = r('TextRender::render');
    if (text && text.calls > 80) add('info', `TextRender::render chạy ${Math.round(text.calls)} lần/frame: có nhiều khối chữ đang hiển thị.`);
    const tex = r('TextureManager2::processPendingRequests');
    if (tex && tex.self > 0.5) add('info', `Đang tải texture (${f2(tex.self)} ms/frame). Thường chỉ cao lúc mới vào map.`);
    const scriptTotal = sum.rows.filter((x) => x.group === 'Script').reduce((a, x) => a + x.self, 0);
    if (scriptTotal > 1.5) {
      // The same script runs on several worker threads: add its time up per script name.
      const byScript = new Map();
      for (const x of sum.rows) if (x.group === 'Script' && x.name.startsWith('Script_')) byScript.set(x.name.slice(7), (byScript.get(x.name.slice(7)) || 0) + x.self);
      const top = [...byScript].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, v]) => `${n} ${f2(v)} ms`).join(', ');
      add('warn', `Script Luau tốn ${f2(scriptTotal)} ms/frame trên mọi luồng.${top ? ' Nặng nhất: ' + top + '.' : ''}`);
    }
    const phys = sum.rows.filter((x) => x.group === 'Physics').reduce((a, x) => a + x.self, 0);
    if (phys > 2) add('warn', `Vật lý tốn ${f2(phys)} ms/frame. Anchor các part không cần physics.`);
    const mp = ['FrameCheck', 'ProfilerAdorn', 'Detailed View', 'Draw', 'Profiler'].reduce((a, n) => a + (r(n) ? r(n).self : 0), 0);
    if (mp > 0.15) add('info', `MicroProfiler đang mở tự tốn khoảng ${f2(mp)} ms/frame. Khi đóng profiler, game nhanh hơn số đo một chút.`);
    if (meta && meta.Build === 'Studio') add('info', `Dump từ Studio: khoảng ${f2(s.catAvg[6])} ms là của Studio/profiler, Present và khoảng trống cuối frame cũng cao hơn client thật. Đo trên Roblox Client để có số chính xác.`);
    return out;
  }

  // opts: { name, sum, targets, frame (0-based index or null), meta, other: { name, sum } }
  function summaryText({ name, sum, targets: t = DEFAULT_TARGETS, frame = null, meta, other }) {
    const st = stats(sum, t), m = sum.meta || {};
    const machine = m.Build ? `${m.Build} ${m.Version || ''}, ${m.GpuName || ''}, ${m.DisplaySize || ''}` : `.${sum.format || '?'}, không có thông tin máy`;
    const lines = [`MicroProfiler Reader · ${name} (${machine})${frame !== null ? ` · frame ${frame + 1}` : ''}`];
    lines.push(`${st.n} frame | trung bình ${f2(st.avg)} ms | p95 ${f2(st.p95)} | chậm nhất ${f2(st.max)} | ~${Math.round(st.fps)} FPS | mục tiêu < ${t.avg} / ≤ ${t.max} ms`);
    lines.push('RBX Main: ' + st.catAvg.map((v, i) => (v > 0.01 ? `${CAT_LABEL[i]} ${f2(v)}` : '')).filter(Boolean).join(' · ') + ` · Rảnh ${f2(st.idle)} ms`);
    const top = sum.rows.filter((r) => r.tid === sum.mainTid).sort((a, b) => b.self - a.self).slice(0, 8);
    const dup = new Set(top.map((r) => r.name).filter((n, i, a) => a.indexOf(n) !== i)); // e.g. Id_Opaque in Render and ShadowMap
    lines.push('Top self (RBX Main): ' + top.map((r) => `${r.name}${dup.has(r.name) ? ` (${r.group})` : ''} ${f2(r.self)}`).join(' · '));
    if (other && frame === null) { const os = stats(other.sum, t); lines.push(`So với ${other.name}: trung bình ${f2(os.avg)} → ${f2(st.avg)} ms, chậm nhất ${f2(os.max)} → ${f2(st.max)} ms`); }
    for (const [lvl, txt] of findings(sum, meta || sum.meta, t)) lines.push(`[${LEVEL_LABEL[lvl]}] ${txt}`);
    return lines.join('\n');
  }

  // Plain object for JSON export. withFrames adds per-frame times and Main breakdown.
  function report({ name, sum, targets: t = DEFAULT_TARGETS, withFrames = false }) {
    const st = stats(sum, t);
    const threadName = new Map(sum.threads.map((x) => [x.id, x.name]));
    const round = (v) => Math.round(v * 1000) / 1000;
    const cats = {};
    sum.catNames.forEach((c, i) => { cats[c] = round(st.catAvg[i]); });
    const tree = (n) => ({ name: n.name, group: n.group, incl: round(n.incl), self: round(n.self), calls: round(n.calls), children: n.kids.map(tree) });
    const out = {
      tool: 'mp-reader', version: VERSION, file: name, format: sum.format, meta: sum.meta, frames: sum.frames,
      frameRange: sum.from === undefined ? null : [sum.from + 1, sum.to + 1],
      targets: { avgMs: t.avg, maxMs: t.max },
      stats: { avgMs: round(st.avg), p50Ms: round(st.p50), p95Ms: round(st.p95), maxMs: round(st.max), fps: round(st.fps), framesOverMax: st.over,
        slowestFrame: st.slow + 1, mainWorkMs: round(st.mainWork), mainIdleMs: round(st.idle), gpuBusyMs: round(st.gpu) },
      mainByCategoryMs: cats,
      threads: sum.threads.map((x) => ({ name: x.name, gpu: x.gpu, busyMs: round(Math.max(x.busy - x.sleep, 0)), sleepMs: round(x.sleep) })),
      scopes: sum.rows.slice().sort((a, b) => b.self - a.self).map((r) => ({ thread: threadName.get(r.tid) || String(r.tid), name: r.name, group: r.group, selfMs: round(r.self), inclMs: round(r.incl), callsPerFrame: round(r.calls) })),
      callTrees: sum.trees ? Object.fromEntries(Object.entries(sum.trees).map(([tid, roots]) => [threadName.get(Number(tid)) || tid, roots.map(tree)])) : null,
      findings: findings(sum, sum.meta, t).map(([level, text]) => ({ level, text })),
    };
    if (withFrames) out.perFrame = sum.frameMs.map((ms, i) => { const c = {}; sum.catNames.forEach((k, j) => { c[k] = sum.cats[i][j]; }); return { frame: i + 1, ms, main: c }; });
    return out;
  }

  // Path -> inclusive ms for one thread's call tree, e.g. "Scene/UpdateView/updateRenderQueue".
  function treePaths(sum, threadName) {
    const th = sum.threads.find((x) => x.name === threadName);
    const roots = th && sum.trees && sum.trees[th.id];
    const map = new Map();
    const walk = (nodes, prefix) => { for (const n of nodes) { const p = prefix ? `${prefix}/${n.name}` : n.name; map.set(p, (map.get(p) || 0) + n.incl); walk(n.kids, p); } };
    if (roots) walk(roots, '');
    return map;
  }

  // Lookup of A's inclusive time for a path from B's tree. Falls back to matching with one outer wrapper scope
  // removed on either side: Studio dumps nest everything under "Perform", client dumps start at "Scene".
  function pathLookup(sum, threadName) {
    const exact = treePaths(sum, threadName);
    const dropFirst = (p) => { const i = p.indexOf('/'); return i < 0 ? null : p.slice(i + 1); };
    const shorter = new Map();
    for (const [p, v] of exact) { const s = dropFirst(p); if (s !== null && !shorter.has(s)) shorter.set(s, v); }
    return (path) => {
      if (exact.has(path)) return exact.get(path);
      if (shorter.has(path)) return shorter.get(path);
      const s = dropFirst(path);
      return s !== null && exact.has(s) ? exact.get(s) : undefined;
    };
  }

  // Scope self-time changes A -> B on one thread, biggest change first.
  function scopeDiff(sumA, sumB, threadName = 'RBX Main') {
    const pick = (sum) => {
      const th = sum.threads.find((x) => x.name === threadName);
      const m = new Map();
      for (const r of sum.rows) if (th && r.tid === th.id) { const k = `${r.group}:${r.name}`; m.set(k, (m.get(k) || 0) + r.self); }
      return m;
    };
    const a = pick(sumA), b = pick(sumB);
    const keys = new Set([...a.keys(), ...b.keys()]);
    return [...keys].map((k) => ({ scope: k, a: a.get(k) || 0, b: b.get(k) || 0, delta: (b.get(k) || 0) - (a.get(k) || 0) }))
      .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  }

  const api = { VERSION, CAT_LABEL, CAT_HELP, LEVEL_LABEL, DEFAULT_TARGETS, f1, f2, stats, mainRows, findings, summaryText, report, treePaths, pathLookup, scopeDiff };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MPReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
