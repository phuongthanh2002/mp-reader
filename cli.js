#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const core = require('./mp-core.js');
const R = require('./mp-report.js');

const USAGE = `MicroProfiler Reader ${R.VERSION} (CLI)

Cách dùng:
  node cli.js summary <dump>              In bản tóm tắt (giống nút "Chép tóm tắt")
  node cli.js json <dump> [--frames]      Xuất JSON (giống nút "Tải JSON")
  node cli.js diff <dump A> <dump B>      So sánh hai dump: B so với A
  node cli.js batch <thư mục|dump...>     Bảng tổng hợp nhiều dump, thêm --csv để ra CSV

<dump> là file microprofile-*.x.html hoặc .gprx.

Tùy chọn:
  --out <file>        Ghi kết quả ra file thay vì in ra màn hình
  --frames            (json) Kèm thời gian và phân nhóm của từng frame
  --csv               (batch) Xuất CSV
  --target-avg <ms>   Mục tiêu frame trung bình, mặc định 10
  --target-max <ms>   Trần cho một frame, mặc định 12
  --thread <tên>      (diff) Luồng để so scope, mặc định "RBX Main"
  --top <n>           (diff) Số scope thay đổi nhiều nhất cần in, mặc định 15
`;

function parseArgs(argv) {
  const opts = { _: [], frames: false, csv: false, out: null, targetAvg: 10, targetMax: 12, thread: 'RBX Main', top: 15 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new Error(`Thiếu giá trị cho ${a}.`); return argv[++i]; };
    const num = () => { const v = Number(val()); if (!Number.isFinite(v) || v <= 0) throw new Error(`${a} cần một số dương.`); return v; };
    if (a === '--frames') opts.frames = true;
    else if (a === '--csv') opts.csv = true;
    else if (a === '--out') opts.out = val();
    else if (a === '--target-avg') opts.targetAvg = num();
    else if (a === '--target-max') opts.targetMax = num();
    else if (a === '--thread') opts.thread = val();
    else if (a === '--top') opts.top = Math.round(num());
    else if (a === '-h' || a === '--help') opts.help = true;
    else if (a.startsWith('--')) throw new Error(`Không hiểu tùy chọn ${a}.`);
    else opts._.push(a);
  }
  return opts;
}

function load(file) {
  let bytes;
  try { bytes = fs.readFileSync(file); } catch (e) { throw new Error(`Không mở được ${file}: ${e.code === 'ENOENT' ? 'không có file này' : e.message}`); }
  const sum = core.summarize(core.parseDump(bytes));
  return { name: path.basename(file), sum };
}

const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
function delta(b, a, lowerIsBetter = true) {
  const d = b - a;
  if (Math.abs(d) < 0.005) return '±0';
  const pct = a ? ` (${d > 0 ? '+' : ''}${Math.round((d / a) * 100)}%)` : '';
  const mark = (lowerIsBetter ? d < 0 : d > 0) ? 'tốt hơn' : 'kém hơn';
  return `${d > 0 ? '+' : '−'}${R.f2(Math.abs(d))}${pct} ${mark}`;
}

function diffText(A, B, t, thread, top) {
  const a = R.stats(A.sum, t), b = R.stats(B.sum, t);
  const lines = [`So sánh B với A (Δ = B − A)`, `  A: ${A.name} (.${A.sum.format})`, `  B: ${B.name} (.${B.sum.format})`, ''];
  lines.push(`${pad('', 22)}${lpad('A', 10)}${lpad('B', 10)}   Δ`);
  const row = (label, k, lower = true, fmt = R.f2) => lines.push(`${pad(label, 22)}${lpad(fmt(a[k]), 10)}${lpad(fmt(b[k]), 10)}   ${delta(b[k], a[k], lower)}`);
  row('Frame trung bình (ms)', 'avg'); row('p50 (ms)', 'p50'); row('p95 (ms)', 'p95'); row('Chậm nhất (ms)', 'max');
  row('FPS ước tính', 'fps', false, (v) => String(Math.round(v)));
  row('RBX Main làm việc', 'mainWork'); row('GPU bận (ms)', 'gpu');
  lines.push('', `Thay đổi self lớn nhất trên "${thread}" (ms/frame):`);
  const changes = R.scopeDiff(A.sum, B.sum, thread).filter((c) => Math.abs(c.delta) >= 0.005).slice(0, top);
  if (!changes.length) lines.push('  (không có thay đổi đáng kể, hoặc không có luồng này)');
  for (const c of changes) lines.push(`  ${lpad((c.delta > 0 ? '+' : '−') + R.f2(Math.abs(c.delta)), 8)}  ${pad(c.scope, 48)} ${R.f2(c.a)} → ${R.f2(c.b)}`);
  return lines.join('\n');
}

function dumpsIn(args) {
  const out = [];
  for (const a of args) {
    let st;
    try { st = fs.statSync(a); } catch (e) { throw new Error(`Không thấy ${a}.`); }
    if (!st.isDirectory()) { out.push(a); continue; }
    out.push(...fs.readdirSync(a).filter((f) => /\.(x\.html|gprx)$/i.test(f)).sort().map((f) => path.join(a, f)));
  }
  return out;
}

function batch(args, t, csv) {
  const files = dumpsIn(args);
  if (!files.length) throw new Error('Không có file .x.html hay .gprx nào.');
  const rows = [];
  for (const f of files) {
    try { const d = load(f); rows.push(R.batchRow(d.name, d.sum, t)); }
    catch (e) { process.stderr.write(`Bỏ qua ${path.basename(f)}: ${e.message}\n`); }
  }
  if (csv) return R.toCsv(rows);
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const lines = [`${pad('Dump', 40)}${lpad('TB', 8)}${lpad('p95', 8)}${lpad('Max', 8)}${lpad('FPS', 6)}${lpad('Main', 8)}${lpad('GPU', 8)}  Vấn đề chính`];
  for (const r of rows) lines.push(`${pad(cut(r.file, 39), 40)}${lpad(R.f2(r.avg_ms), 8)}${lpad(R.f2(r.p95_ms), 8)}${lpad(R.f2(r.max_ms), 8)}${lpad(r.fps, 6)}${lpad(R.f2(r.main_ms), 8)}${lpad(R.f2(r.gpu_ms), 8)}  ${cut(r.top_issue, 70)}`);
  lines.push(`${rows.length}/${files.length} dump`);
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [cmd, ...files] = opts._;
  if (opts.help || !cmd) { process.stdout.write(USAGE); return 0; }
  const t = { avg: opts.targetAvg, max: opts.targetMax };
  let output;
  if (cmd === 'summary' || cmd === 'json') {
    if (files.length !== 1) throw new Error(`Lệnh ${cmd} cần đúng một file dump.`);
    const d = load(files[0]);
    output = cmd === 'summary'
      ? R.summaryText({ name: d.name, sum: d.sum, targets: t })
      : JSON.stringify(R.report({ name: d.name, sum: d.sum, targets: t, withFrames: opts.frames }), null, 2);
  } else if (cmd === 'diff') {
    if (files.length !== 2) throw new Error('Lệnh diff cần đúng hai file dump: A (trước) và B (sau).');
    output = diffText(load(files[0]), load(files[1]), t, opts.thread, opts.top);
  } else if (cmd === 'batch') {
    if (!files.length) throw new Error('Lệnh batch cần một thư mục hoặc vài file dump.');
    output = batch(files, t, opts.csv);
  } else {
    throw new Error(`Không có lệnh "${cmd}". Chạy "node cli.js --help" để xem các lệnh.`);
  }
  if (opts.out) { fs.writeFileSync(opts.out, (opts.csv ? '﻿' : '') + output + '\n', 'utf8'); process.stderr.write(`Đã ghi ${opts.out}\n`); }
  else process.stdout.write(output + '\n');
  return 0;
}

try { process.exitCode = main(); }
catch (e) { process.stderr.write(`Lỗi: ${e.message}\n`); process.exitCode = 1; }
