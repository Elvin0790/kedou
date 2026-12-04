// Drop 前端逻辑（三栏桌面应用风格：侧栏 + 任务列表 + 详情面板）

const $ = (id) => document.getElementById(id);

// 输入区（空状态 hero 与底部 dock 各一套）
const hero = $("hero");
const urlInputHero = $("urlInputHero");
const parseBtnHero = $("parseBtnHero");
const topbar = $("topbar");
const scroll = $("scroll");
const dock = $("dock");
const urlInput = $("urlInput");
const parseBtn = $("parseBtn");
const parseHint = $("parseHint");

// 解析卡片
const parsePanel = $("parsePanel");
const parseClose = $("parseClose");
const parseThumb = $("parseThumb");
const parseDuration = $("parseDuration");
const parseTitle = $("parseTitle");
const parseSite = $("parseSite");
const parseUrlEl = $("parseUrl");
const qualityChips = $("qualityChips");
const startBtn = $("startBtn");
const parseHint2 = $("parseHint2");

// 任务区
const taskList = $("taskList");
const tasksCount = $("tasksCount");
const navCount = $("navCount");
const segTabs = $("segTabs");
const segRun = $("segRun");
const segDone = $("segDone");
const segErr = $("segErr");
const runningLabel = $("runningLabel");
const runningList = $("runningList");

// 详情面板
const detail = $("detail");
const dPreview = $("dPreview");
const dTitle = $("dTitle");
const dLink = $("dLink");
const dActs = $("dActs");
const dSteps = $("dSteps");
const dExt = $("dExt");
const dFileName = $("dFileName");

// 弹窗
const quitBtn = $("quitBtn");
const quitOverlay = $("quitOverlay");
const quitText = $("quitText");
const quitCancel = $("quitCancel");
const quitConfirm = $("quitConfirm");
const settingsBtn = $("settingsBtn");
const settingsOverlay = $("settingsOverlay");
const proxyInput = $("proxyInput");
const settingsCancel = $("settingsCancel");
const settingsSave = $("settingsSave");

let currentInfo = null;      // 当前解析结果
let selectedMode = "best";
let currentFilter = "run";   // run / done / err
let selectedTaskId = null;   // 详情面板选中的任务（"__parse__" 表示解析卡片）
const tasks = new Map();     // taskId -> rowState

// ---------- 工具 ----------

function fmtBytes(n) {
  if (!n && n !== 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function fmtEta(s) {
  if (s == null) return "";
  s = Math.max(0, Math.round(s));
  const m = Math.floor(s / 60), sec = s % 60;
  return m > 0 ? `剩余 ${m} 分 ${sec} 秒` : `剩余 ${sec} 秒`;
}

function shortUrl(u) {
  return (u || "").replace(/^https?:\/\//, "");
}

function modeLabel(mode) {
  if (mode === "best") return "最清晰";
  if (mode === "audio") return "音频 MP3";
  return Number(mode) >= 2160 ? "2160p" : `${mode}p`;
}

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
}

// ---------- 布局切换（空状态 / 任务模式） ----------

function updateLayout() {
  const hasAny = tasks.size > 0 || !parsePanel.hidden;
  hero.hidden = hasAny;
  topbar.hidden = !hasAny;
  scroll.hidden = !hasAny;
  dock.hidden = !hasAny;
}

// ---------- 计数与筛选 ----------

function taskGroup(t) {
  if (t.error) return "err";
  if (t.done) return "done";
  return "run";
}

function refreshCounts() {
  let run = 0, done = 0, err = 0;
  for (const t of new Set(tasks.values())) {
    const g = taskGroup(t);
    if (g === "run") run++;
    else if (g === "done") done++;
    else err++;
  }
  if (!parsePanel.hidden) run++;
  segRun.textContent = run;
  segDone.textContent = done;
  segErr.textContent = err;
  navCount.hidden = run === 0;
  navCount.textContent = run;

  const speedSum = [...new Set(tasks.values())]
    .reduce((s, t) => s + (t.lastSpeed || 0), 0);
  tasksCount.textContent = run > 0
    ? `${run} 个下载中${speedSum ? " · " + fmtBytes(speedSum) + "/s" : ""}`
    : "";

  // 侧栏进行中列表
  runningLabel.hidden = run === 0;
  runningList.innerHTML = "";
  for (const t of new Set(tasks.values())) {
    if (taskGroup(t) !== "run") continue;
    const item = document.createElement("button");
    item.className = "side-task";
    const ring = document.createElement("span");
    ring.className = "ring" + (t.running ? " run" : "");
    const name = document.createElement("span");
    name.textContent = t.title;
    item.append(ring, name);
    item.addEventListener("click", () => selectTask(t.id));
    runningList.appendChild(item);
  }

  applyFilter();
}

function matchFilter(t) {
  const g = taskGroup(t);
  if (currentFilter === "run") return g === "run";
  if (currentFilter === "done") return g === "done";
  return g === "err";
}

function applyFilter() {
  for (const t of new Set(tasks.values())) {
    t.row.style.display = matchFilter(t) ? "" : "none";
  }
  if (parsePanel.hidden) parsePanel.style.display = "";
  else parsePanel.style.display = currentFilter === "run" ? "" : "none";
}

segTabs.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  currentFilter = btn.dataset.filter;
  segTabs.querySelectorAll("button").forEach((b) =>
    b.classList.toggle("active", b === btn)
  );
  applyFilter();
});

// ---------- 上手清单 ----------

const CHECK_KEY = "kedou_checklist";
const checklist = (() => {
  try { return JSON.parse(localStorage.getItem(CHECK_KEY)) || {}; }
  catch { return {}; }
})();

function renderChecklist() {
  const box = $("checklist");
  if (checklist.hidden) { box.hidden = true; return; }
  const c1 = $("check1"), c2 = $("check2");
  c1.classList.toggle("done", !!checklist.c1);
  c2.classList.toggle("done", !!checklist.c2);
  const n = (checklist.c1 ? 1 : 0) + (checklist.c2 ? 1 : 0);
  $("checkProgress").textContent = `${n}/2`;
}

function checkDone(key) {
  if (checklist[key]) return;
  checklist[key] = true;
  localStorage.setItem(CHECK_KEY, JSON.stringify(checklist));
  renderChecklist();
}

$("checklistClose").addEventListener("click", () => {
  checklist.hidden = true;
  localStorage.setItem(CHECK_KEY, JSON.stringify(checklist));
  renderChecklist();
});

// ---------- 输入框联动 ----------

function syncSendBtn(input, btn) {
  btn.classList.toggle("ready", !!input.value.trim());
}
urlInput.addEventListener("input", () => syncSendBtn(urlInput, parseBtn));
urlInputHero.addEventListener("input", () => syncSendBtn(urlInputHero, parseBtnHero));

function setHint(msg, isError = false) {
  parseHint.textContent = msg;
  parseHint.style.color = isError ? "var(--red)" : "";
}

// ---------- 解析 ----------

let parsing = false;

async function parseUrl(rawUrl) {
  const url = (rawUrl ?? urlInput.value ?? urlInputHero.value).trim();
  if (!url || parsing) return;
  parsing = true;
  parseBtn.classList.remove("ready");
  parseBtnHero.classList.remove("ready");
  setHint("正在解析视频…");
  urlInputHero.value = url;
  urlInput.value = url;

  // 解析中也展示成一张任务卡（进行中）
  parsePanel.hidden = false;
  parseTitle.textContent = shortUrl(url);
  parseSite.textContent = hostOf(url);
  parseUrlEl.textContent = "";
  parseThumb.closest(".thumb-wrap").hidden = true;
  parseDuration.hidden = true;
  qualityChips.innerHTML = "";
  parseHint2.textContent = "正在解析视频…";
  startBtn.hidden = true;
  updateLayout();
  refreshCounts();
  selectTask("__parse__");
  renderDetail();

  try {
    const resp = await fetch("/api/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "解析失败");
    currentInfo = data;
    renderParsePanel(data);
    setHint("回车开始解析");
  } catch (e) {
    parsePanel.hidden = true;
    selectedTaskId = null;
    renderDetail();
    setHint(e.message || "解析失败，请检查链接是否有效", true);
    updateLayout();
    refreshCounts();
  } finally {
    parsing = false;
  }
}

function renderParsePanel(info) {
  parseTitle.textContent = info.title;
  parseSite.textContent = info.site || hostOf(info.webpage_url);
  parseUrlEl.textContent = shortUrl(info.webpage_url);
  const wrap = parseThumb.closest(".thumb-wrap");
  if (info.thumbnail) {
    parseThumb.src = info.thumbnail;
    wrap.hidden = false;
  } else {
    wrap.hidden = true;
  }
  if (info.duration) {
    parseDuration.textContent = info.duration;
    parseDuration.hidden = false;
  } else {
    parseDuration.hidden = true;
  }

  qualityChips.innerHTML = "";
  const sizes = info.sizes || {};
  const options = [{ mode: "best", label: "最清晰", size: null }];
  const heights = info.heights || [];
  for (const std of [2160, 1440, 1080, 720, 480, 360]) {
    if (heights.some((h) => h >= std)) {
      options.push({
        mode: String(std),
        label: std >= 2160 ? "2160p" : `${std}p`,
        size: sizes[String(std)] || null,
      });
    }
  }
  options.push({ mode: "audio", label: "音频", size: null });

  if (!options.some((o) => o.mode === selectedMode)) selectedMode = "best";
  for (const opt of options) {
    const chip = document.createElement("button");
    chip.className = "chip num" + (opt.mode === selectedMode ? " active" : "");
    chip.dataset.mode = opt.mode;
    const label = document.createElement("span");
    label.textContent = opt.label;
    chip.appendChild(label);
    if (opt.size) {
      const sz = document.createElement("span");
      sz.className = "sz";
      sz.textContent = fmtBytes(opt.size);
      chip.appendChild(sz);
    }
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      selectedMode = opt.mode;
      qualityChips.querySelectorAll(".chip").forEach((c) =>
        c.classList.toggle("active", c.dataset.mode === opt.mode)
      );
      renderDetail();
    });
    qualityChips.appendChild(chip);
  }
  parseHint2.textContent = "选一档清晰度";
  startBtn.hidden = false;
  renderDetail();
}

// ---------- 任务卡片 ----------

function createTaskRow(taskId, info, mode) {
  const card = document.createElement("div");
  card.className = "task";

  const wrap = document.createElement("div");
  wrap.className = "thumb-wrap";
  if (info.thumbnail) {
    const img = document.createElement("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.src = info.thumbnail;
    wrap.appendChild(img);
    if (info.duration) {
      const badge = document.createElement("span");
      badge.className = "duration-badge";
      badge.textContent = info.duration;
      wrap.appendChild(badge);
    }
  } else {
    wrap.innerHTML = '<svg class="ph" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
  }

  const main = document.createElement("div");
  main.className = "task-main";

  const titleEl = document.createElement("p");
  titleEl.className = "task-title";
  titleEl.textContent = info.title;

  const src = document.createElement("p");
  src.className = "task-src";
  const site = document.createElement("span");
  site.textContent = info.site || hostOf(info.webpage_url);
  const sep = document.createElement("span");
  sep.textContent = "·";
  sep.style.color = "var(--ink-3)";
  const fmt = document.createElement("span");
  fmt.textContent = mode === "audio" ? "MP3" : "MP4";
  const sep2 = sep.cloneNode(true);
  const urlEl = document.createElement("span");
  urlEl.className = "url";
  urlEl.textContent = shortUrl(info.webpage_url);
  src.append(site, sep, fmt, sep2, urlEl);

  const status = document.createElement("div");
  status.className = "task-status num";
  const stText = document.createElement("span");
  stText.textContent = "排队中";
  status.appendChild(stText);

  const bar = document.createElement("div");
  bar.className = "task-bar";
  const fill = document.createElement("div");
  fill.className = "task-bar-fill indeterminate";
  bar.appendChild(fill);

  main.append(titleEl, src, status, bar);

  const side = document.createElement("div");
  side.className = "task-side";

  card.append(wrap, main, side);
  card.addEventListener("click", () => selectTask(taskId));
  taskList.prepend(card);

  return {
    id: taskId, row: card, fill, stText, status, side,
    title: info.title, thumb: info.thumbnail, duration: info.duration,
    site: info.site || hostOf(info.webpage_url),
    url: info.webpage_url, mode,
    running: false, done: false, error: null,
    lastSpeed: 0, filename: "", stage: 2,
  };
}

function setSideActions(t, list) {
  t.side.innerHTML = "";
  for (const { label, cls, fn, href, download } of list) {
    let el;
    if (href) {
      el = document.createElement("a");
      el.href = href;
      if (download) el.download = download;
      el.style.textDecoration = "none";
      el.style.color = "inherit";
    } else {
      el = document.createElement("button");
      el.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    }
    el.className = `icon-btn ${cls || ""}`.trim();
    el.innerHTML = label;
    el.title = { close: "取消", retry: "重试", save: "保存到电脑" }[cls] || "";
    t.side.appendChild(el);
  }
}

const ICONS = {
  close: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  retry: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  save: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/></svg>',
};

function setRowError(t, text) {
  t.running = false;
  t.error = text;
  t.done = false;
  t.row.classList.remove("done");
  t.fill.classList.remove("indeterminate");
  t.stText.textContent = text;
  t.status.classList.add("err-text");
  t.lastSpeed = 0;
  setSideActions(t, [
    { label: ICONS.retry, cls: "retry", fn: () => retryTask(t) },
  ]);
  refreshCounts();
  if (selectedTaskId === t.id) renderDetail();
}

async function startDownload() {
  if (!currentInfo) return;
  const info = currentInfo;
  startBtn.disabled = true;
  try {
    const resp = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: info.webpage_url, mode: selectedMode }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "启动下载失败");

    const t = createTaskRow(data.task_id, info, selectedMode);
    tasks.set(data.task_id, t);
    parsePanel.hidden = true;
    selectedTaskId = data.task_id;
    setSideActions(t, [
      { label: ICONS.close, cls: "close danger", fn: () => cancelTask(data.task_id, t) },
    ]);
    updateLayout();
    listenProgress(data.task_id, t);
    refreshCounts();
    renderDetail();
  } catch (e) {
    setHint(e.message, true);
  } finally {
    startBtn.disabled = false;
  }
}

async function cancelTask(taskId, t) {
  try {
    await fetch(`/api/cancel/${taskId}`, { method: "POST" });
    t.stText.textContent = "取消中…";
  } catch { /* 忽略，WS 会推送最终状态 */ }
}

async function retryTask(t) {
  t.error = null;
  t.cancelled = false;
  t.stage = 2;
  t.status.classList.remove("err-text");
  t.stText.textContent = "排队中";
  t.fill.style.width = "0%";
  t.fill.classList.add("indeterminate");
  setSideActions(t, []);
  refreshCounts();
  try {
    const resp = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: t.url, mode: t.mode }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "启动下载失败");
    tasks.set(data.task_id, t);
    t.id = data.task_id;
    if (selectedTaskId) selectedTaskId = data.task_id;
    setSideActions(t, [
      { label: ICONS.close, cls: "close danger", fn: () => cancelTask(data.task_id, t) },
    ]);
    listenProgress(data.task_id, t);
    renderDetail();
  } catch (e) {
    setRowError(t, e.message);
  }
}

function listenProgress(taskId, t) {
  t.running = true;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/api/ws/${taskId}`);

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "progress") {
      t.fill.classList.remove("indeterminate");
      if (m.percent != null) t.fill.style.width = `${m.percent}%`;
      t.lastSpeed = m.speed || 0;
      const parts = [];
      if (m.percent != null) parts.push(`<b class="pct">${m.percent}%</b>`);
      parts.push(m.total
        ? `${fmtBytes(m.downloaded)} / ${fmtBytes(m.total)}`
        : `已下载 ${fmtBytes(m.downloaded)}`);
      if (m.speed) parts.push(`${fmtBytes(m.speed)}/s`);
      if (m.eta != null) parts.push(fmtEta(m.eta));
      t.stText.innerHTML = parts.join("　");
      refreshCounts();
      if (selectedTaskId === t.id) renderDetail();
    } else if (m.type === "status") {
      handleStatus(taskId, t, m);
    }
  };
  ws.onerror = () => {
    if (!t.done) setRowError(t, "连接中断，请刷新页面或重试");
  };
}

function handleStatus(taskId, t, m) {
  if (m.status === "postprocessing") {
    t.stage = 3;
    t.stText.textContent = "正在合并音视频…";
    t.fill.classList.add("indeterminate");
    t.lastSpeed = 0;
    refreshCounts();
  } else if (m.status === "done") {
    const displayName = (m.filename || "").replace(/^[0-9a-f]{8}_/, "");
    t.filename = displayName;
    t.stage = 4;
    t.row.classList.add("done");
    t.done = true;
    t.running = false;
    t.lastSpeed = 0;
    t.fill.classList.remove("indeterminate");
    t.fill.style.width = "100%";
    t.hasSub = !!m.has_sub;
    t.stText.innerHTML =
      `<b class="pct" style="color:var(--green)">完成</b>` +
      (t.hasSub ? '<span>· 字幕已保存</span>' : "");
    setSideActions(t, [
      {
        label: ICONS.save, cls: "save",
        href: `/api/file/${taskId}`, download: displayName,
      },
    ]);
    checkDone("c1");
    // 正在「进行中」段且没有别的进行中任务时，自动切到「已完成」，免得文件"消失"
    if (currentFilter === "run") {
      const stillRunning = [...new Set(tasks.values())].some((x) => taskGroup(x) === "run");
      if (!stillRunning && parsePanel.hidden) {
        currentFilter = "done";
        segTabs.querySelectorAll("button").forEach((b) =>
          b.classList.toggle("active", b.dataset.filter === "done")
        );
      }
    }
    refreshCounts();
  } else if (m.status === "cancelled") {
    t.running = false;
    t.cancelled = true;
    t.lastSpeed = 0;
    t.fill.classList.remove("indeterminate");
    t.stText.textContent = "已取消";
    setSideActions(t, [
      { label: ICONS.retry, cls: "retry", fn: () => retryTask(t) },
    ]);
    refreshCounts();
  } else if (m.status === "error") {
    setRowError(t, m.error || "未知错误");
  }
  if (selectedTaskId === t.id) renderDetail();
}

// ---------- 详情面板 ----------

const STEP_NAMES = ["解析链接", "选择清晰度", "下载文件", "合并音视频", "写入 downloads"];

function selectTask(id) {
  selectedTaskId = id;
  document.querySelectorAll(".task").forEach((el) => el.classList.remove("selected"));
  if (id === "__parse__") {
    parsePanel.classList.add("selected");
  } else {
    const t = tasks.get(id);
    if (t) t.row.classList.add("selected");
  }
  renderDetail();
}

function findSelected() {
  if (selectedTaskId === "__parse__" && !parsePanel.hidden) return { kind: "parse" };
  if (selectedTaskId && tasks.has(selectedTaskId)) return { kind: "task", t: tasks.get(selectedTaskId) };
  return null;
}

function renderDetail() {
  const sel = findSelected();
  if (!sel) { detail.hidden = true; return; }
  detail.hidden = false;

  let title, url, thumb, mode, stage, stageSub, acts, fileName, ext;

  if (sel.kind === "parse") {
    const info = currentInfo;
    title = info ? info.title : shortUrl(urlInput.value);
    url = info ? info.webpage_url : urlInput.value;
    thumb = info ? info.thumbnail : "";
    mode = selectedMode;
    if (!info) { stage = 0; stageSub = "正在打开网页…"; }
    else { stage = 1; stageSub = "点选一档"; }
    fileName = "解析后确定";
    acts = info
      ? [{ label: "开始下载", cls: "primary", fn: () => startDownload() },
         { label: "取消", cls: "text", fn: () => { parsePanel.hidden = true; selectedTaskId = null; updateLayout(); refreshCounts(); renderDetail(); } }]
      : [{ label: "取消", cls: "text", fn: () => { parsePanel.hidden = true; selectedTaskId = null; updateLayout(); refreshCounts(); renderDetail(); } }];
  } else {
    const t = sel.t;
    title = t.title;
    url = t.url;
    thumb = t.thumb;
    mode = t.mode;
    fileName = t.filename || "下载后显示";
    if (t.error) { stage = t.stage; stageSub = t.error; }
    else if (t.done) { stage = 4; stageSub = ""; }
    else if (t.stage === 3) { stage = 3; stageSub = "合并视频和音频"; }
    else { stage = 2; stageSub = t.stText.textContent || "下载中"; }
    if (t.done) {
      acts = [{
        label: "保存到电脑", cls: "primary",
        href: `/api/file/${t.id}`, download: t.filename,
        fn: () => checkDone("c2"),
      }];
      if (t.hasSub) {
        acts.push({ label: "下载字幕", href: `/api/sub/${t.id}` });
      }
    } else if (t.error || t.cancelled) {
      acts = [{ label: "重试", cls: "primary", fn: () => retryTask(t) }];
    } else {
      acts = [{ label: "取消", cls: "text", fn: () => cancelTask(t.id, t) }];
    }
  }

  dTitle.textContent = title;
  dLink.textContent = shortUrl(url);
  dLink.href = url || "#";
  dPreview.innerHTML = "";
  if (thumb) {
    const img = document.createElement("img");
    img.src = thumb;
    img.referrerPolicy = "no-referrer";
    img.alt = "";
    dPreview.appendChild(img);
  } else {
    dPreview.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" opacity=".5"><path d="M8 5.5v13l11-6.5z"/></svg>';
  }

  dActs.innerHTML = "";
  for (const a of acts) {
    let el;
    if (a.href) {
      el = document.createElement("a");
      el.href = a.href;
      if (a.download) el.download = a.download;
    } else {
      el = document.createElement("button");
    }
    el.className = `d-btn ${a.cls || ""}`.trim();
    el.textContent = a.label;
    if (a.fn) el.addEventListener("click", a.fn);
    dActs.appendChild(el);
  }

  ext = mode === "audio" ? "MP3" : "MP4";
  dExt.textContent = ext;
  dFileName.textContent = fileName === "解析后确定" || fileName === "下载后显示"
    ? `${ext} · ${fileName}` : fileName;

  dSteps.innerHTML = "";
  STEP_NAMES.forEach((name, i) => {
    const step = document.createElement("div");
    step.className = "step" + (i < stage ? " ok" : i === stage ? " now" : "");
    const dot = document.createElement("span");
    dot.className = "dot";
    const txt = document.createElement("div");
    const nm = document.createElement("div");
    nm.className = "st-name";
    nm.textContent = name;
    txt.appendChild(nm);
    if (i === stage && stageSub) {
      const sub = document.createElement("div");
      sub.className = "st-sub";
      sub.textContent = stageSub;
      txt.appendChild(sub);
    }
    step.append(dot, txt);
    dSteps.appendChild(step);
  });
}

// ---------- 退出程序 ----------

function openQuitModal() {
  const running = [...tasks.values()].filter((t) => t.running).length;
  quitText.textContent =
    running > 0
      ? `还有 ${running} 个任务正在进行，退出后将被中断。`
      : "退出后需要重新双击程序图标才能再次使用。";
  quitOverlay.hidden = false;
  quitCancel.focus();
}

async function confirmQuit() {
  quitConfirm.disabled = true;
  try {
    const resp = await fetch("/api/shutdown", { method: "POST" });
    if (!resp.ok) throw new Error("shutdown failed");
    quitText.textContent = "已退出，本页面可以直接关闭。";
    $("quitTitle").textContent = "程序已退出";
    quitConfirm.hidden = true;
    quitCancel.textContent = "知道了";
  } catch {
    quitText.textContent = "退出失败，服务可能已停止。";
    quitConfirm.disabled = false;
  }
}

// ---------- 设置（代理） ----------

async function openSettings() {
  try {
    const resp = await fetch("/api/config");
    const data = await resp.json();
    proxyInput.value = data.proxy || "";
    $("cookieBrowser").value = data.cookies_browser || "";
    const tip = $("proxyTip");
    if (data.system_proxy) {
      tip.textContent = `已检测到系统代理 ${data.system_proxy}，留空即自动使用；手动填写则覆盖系统代理。`;
    } else {
      tip.textContent = "访问 YouTube、X 等海外站点时填写，留空表示跟随系统代理。常见默认端口：v2ray 填 http://127.0.0.1:10808，Clash 填 http://127.0.0.1:7890，Shadowsocks 填 socks5://127.0.0.1:1080，端口以你的软件设置为准。保存后立即生效。";
    }
  } catch { /* 读取失败就留空 */ }
  settingsOverlay.hidden = false;
  proxyInput.focus();
}

async function saveSettings() {
  settingsSave.disabled = true;
  try {
    const resp = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        proxy: proxyInput.value.trim(),
        cookies_browser: $("cookieBrowser").value,
      }),
    });
    if (!resp.ok) throw new Error("save failed");
    settingsOverlay.hidden = true;
    setHint("设置已保存，立即生效");
  } catch {
    setHint("设置保存失败，请重试", true);
  } finally {
    settingsSave.disabled = false;
  }
}

// ---------- 剪贴板感应 ----------

window.addEventListener("focus", async () => {
  try {
    const text = (await navigator.clipboard.readText() || "").trim();
    if (!/^https?:\/\/\S+$/i.test(text)) return;
    if (text === urlInput.value.trim()) return;
    if (!parsePanel.hidden || parsing) return;
    urlInput.value = text;
    urlInputHero.value = text;
    parseUrl(text);
  } catch { /* 剪贴板权限被拒等情况，静默忽略 */ }
});

// ---------- 事件绑定 ----------

parseBtn.addEventListener("click", () => parseUrl());
parseBtnHero.addEventListener("click", () => parseUrl(urlInputHero.value));
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") parseUrl();
});
urlInputHero.addEventListener("keydown", (e) => {
  if (e.key === "Enter") parseUrl(urlInputHero.value);
});
urlInput.addEventListener("paste", () => setTimeout(() => parseUrl(), 0));
urlInputHero.addEventListener("paste", () => setTimeout(() => parseUrl(urlInputHero.value), 0));
document.querySelectorAll(".sample").forEach((s) =>
  s.addEventListener("click", () => {
    urlInputHero.value = s.dataset.url;
    urlInput.value = s.dataset.url;
    parseUrl(s.dataset.url);
  })
);
parseClose.addEventListener("click", (e) => {
  e.stopPropagation();
  parsePanel.hidden = true;
  if (selectedTaskId === "__parse__") selectedTaskId = null;
  updateLayout();
  refreshCounts();
  renderDetail();
});
parsePanel.addEventListener("click", () => selectTask("__parse__"));
startBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  startDownload();
});
quitBtn.addEventListener("click", openQuitModal);
quitCancel.addEventListener("click", () => {
  quitOverlay.hidden = true;
});
quitConfirm.addEventListener("click", confirmQuit);
quitOverlay.addEventListener("click", (e) => {
  if (e.target === quitOverlay) quitOverlay.hidden = true;
});
settingsBtn.addEventListener("click", openSettings);
settingsCancel.addEventListener("click", () => {
  settingsOverlay.hidden = true;
});
settingsSave.addEventListener("click", saveSettings);
settingsOverlay.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) settingsOverlay.hidden = true;
});
proxyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") saveSettings();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!quitOverlay.hidden) quitOverlay.hidden = true;
    if (!settingsOverlay.hidden) settingsOverlay.hidden = true;
  }
});

renderChecklist();
updateLayout();
refreshCounts();
