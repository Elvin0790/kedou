// 视频下载器前端逻辑（Motrix 风格：侧边栏 + 任务列表 + 底部状态栏）

const $ = (id) => document.getElementById(id);

const urlInput = $("urlInput");
const parseBtn = $("parseBtn");
const parseHint = $("parseHint");
const parsePanel = $("parsePanel");
const parseClose = $("parseClose");
const parseThumb = $("parseThumb");
const parseTitle = $("parseTitle");
const parseMeta = $("parseMeta");
const qualityChips = $("qualityChips");
const startBtn = $("startBtn");
const taskList = $("taskList");
const tasksCount = $("tasksCount");
const emptyState = $("emptyState");
const statusDot = $("statusDot");
const statusText = $("statusText");
const globalSpeed = $("globalSpeed");
const quitBtn = $("quitBtn");
const quitOverlay = $("quitOverlay");
const quitText = $("quitText");
const quitCancel = $("quitCancel");
const quitConfirm = $("quitConfirm");

let currentInfo = null;   // 当前解析结果
let selectedMode = "best";
const tasks = new Map();  // taskId -> rowState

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
  return m > 0 ? `剩余约 ${m} 分 ${sec} 秒` : `剩余约 ${sec} 秒`;
}

function setHint(msg, isError = false) {
  parseHint.textContent = msg;
  parseHint.classList.toggle("error", isError);
}

function modeLabel(mode) {
  if (mode === "best") return "最佳画质";
  if (mode === "audio") return "音频 MP3";
  return Number(mode) >= 2160 ? "4K" : `${mode}P`;
}

function updateCount() {
  tasksCount.textContent = String(tasks.size);
  emptyState.hidden = tasks.size > 0;
}

function updateStatusbar() {
  let active = 0;
  let speed = 0;
  for (const t of tasks.values()) {
    if (t.running) {
      active++;
      speed += t.speed || 0;
    }
  }
  if (active > 0) {
    statusDot.className = "status-dot busy";
    statusText.textContent = `下载中 · ${active} 个任务`;
    globalSpeed.textContent = speed > 0 ? `↓ ${fmtBytes(speed)}/s` : "";
  } else {
    statusDot.className = "status-dot";
    statusText.textContent = "就绪";
    globalSpeed.textContent = "";
  }
}

// ---------- 解析 ----------

async function parseUrl() {
  const url = urlInput.value.trim();
  if (!url) {
    setHint("请先粘贴一个视频链接", true);
    urlInput.focus();
    return;
  }
  parseBtn.disabled = true;
  parseBtn.textContent = "解析中…";
  setHint("正在解析视频信息，请稍候…");
  parsePanel.hidden = true;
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
    setHint("解析成功，选择清晰度后开始下载");
  } catch (e) {
    setHint(e.message || "解析失败，请检查链接是否有效", true);
  } finally {
    parseBtn.disabled = false;
    parseBtn.textContent = "解析链接";
  }
}

function renderParsePanel(info) {
  parseTitle.textContent = info.title;
  parseMeta.textContent = [info.site, info.uploader, info.duration]
    .filter(Boolean)
    .join(" · ");
  if (info.thumbnail) {
    parseThumb.src = info.thumbnail;
    parseThumb.hidden = false;
  } else {
    parseThumb.hidden = true;
  }

  qualityChips.innerHTML = "";
  const options = [{ mode: "best", label: "最佳画质" }];
  const heights = info.heights || [];
  for (const std of [2160, 1440, 1080, 720, 480, 360]) {
    if (heights.some((h) => h >= std)) {
      options.push({ mode: String(std), label: std >= 2160 ? "4K" : `${std}P` });
    }
  }
  options.push({ mode: "audio", label: "仅音频 MP3" });

  if (!options.some((o) => o.mode === selectedMode)) selectedMode = "best";
  for (const opt of options) {
    const chip = document.createElement("button");
    chip.className = "chip" + (opt.mode === selectedMode ? " active" : "");
    chip.textContent = opt.label;
    chip.dataset.mode = opt.mode;
    chip.addEventListener("click", () => {
      selectedMode = opt.mode;
      qualityChips.querySelectorAll(".chip").forEach((c) =>
        c.classList.toggle("active", c.dataset.mode === opt.mode)
      );
    });
    qualityChips.appendChild(chip);
  }
  parsePanel.hidden = false;
}

// ---------- 下载任务 ----------

function createTaskRow(taskId, title, thumb, mode) {
  const li = document.createElement("li");
  li.className = "task-row";

  const img = document.createElement("img");
  img.className = "task-thumb";
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  if (thumb) img.src = thumb;
  else img.hidden = true;

  const body = document.createElement("div");
  body.className = "task-body";

  const titleEl = document.createElement("p");
  titleEl.className = "task-title";
  titleEl.textContent = title;

  const sub = document.createElement("div");
  sub.className = "task-sub";
  const pill = document.createElement("span");
  pill.className = "pill";
  pill.textContent = "等待中";
  const quality = document.createElement("span");
  quality.textContent = modeLabel(mode);
  sub.append(pill, quality);

  const bar = document.createElement("div");
  bar.className = "task-bar";
  const fill = document.createElement("div");
  fill.className = "task-bar-fill indeterminate";
  bar.appendChild(fill);

  const stats = document.createElement("div");
  stats.className = "task-stats num";
  stats.hidden = true;
  const sizeEl = document.createElement("span");
  const speedEl = document.createElement("span");
  const etaEl = document.createElement("span");
  stats.append(sizeEl, speedEl, etaEl);

  const msg = document.createElement("p");
  msg.className = "task-msg";
  msg.hidden = true;

  body.append(titleEl, sub, bar, stats, msg);

  const actions = document.createElement("div");
  actions.className = "task-actions";

  li.append(img, body, actions);
  taskList.prepend(li);

  return {
    row: li, pill, fill, stats, sizeEl, speedEl, etaEl, msg, actions,
    url: "", mode, title, running: false, speed: 0,
  };
}

function setPill(t, cls, text) {
  t.pill.className = `pill ${cls}`.trim();
  t.pill.textContent = text;
}

function setRowError(t, text) {
  t.row.classList.remove("done");
  t.running = false;
  setPill(t, "err", "失败");
  t.fill.classList.remove("indeterminate");
  t.stats.hidden = true;
  t.msg.hidden = false;
  t.msg.className = "task-msg err";
  t.msg.textContent = text;
  setRowActions(t, [{ label: "重试", cls: "", fn: () => retryTask(t) }]);
  updateStatusbar();
}

function setRowActions(t, list) {
  t.actions.innerHTML = "";
  for (const { label, cls, fn, href, download } of list) {
    let el;
    if (href) {
      el = document.createElement("a");
      el.href = href;
      if (download) el.download = download;
    } else {
      el = document.createElement("button");
      el.addEventListener("click", fn);
    }
    el.className = `act ${cls || ""}`.trim();
    el.textContent = label;
    t.actions.appendChild(el);
  }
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

    const t = createTaskRow(data.task_id, info.title, info.thumbnail, selectedMode);
    t.url = info.webpage_url;
    tasks.set(data.task_id, t);
    updateCount();
    setRowActions(t, [
      { label: "取消", cls: "danger", fn: () => cancelTask(data.task_id, t) },
    ]);
    parsePanel.hidden = true;
    listenProgress(data.task_id, t);
  } catch (e) {
    setHint(e.message, true);
  } finally {
    startBtn.disabled = false;
  }
}

async function cancelTask(taskId, t) {
  try {
    await fetch(`/api/cancel/${taskId}`, { method: "POST" });
    setPill(t, "", "取消中");
  } catch { /* 忽略，WS 会推送最终状态 */ }
}

async function retryTask(t) {
  setPill(t, "", "等待中");
  t.msg.hidden = true;
  t.stats.hidden = true;
  t.fill.style.width = "0%";
  t.fill.classList.add("indeterminate");
  setRowActions(t, []);
  try {
    const resp = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: t.url, mode: t.mode }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "启动下载失败");
    tasks.set(data.task_id, t);
    updateCount();
    setRowActions(t, [
      { label: "取消", cls: "danger", fn: () => cancelTask(data.task_id, t) },
    ]);
    listenProgress(data.task_id, t);
  } catch (e) {
    setRowError(t, e.message);
  }
}

function listenProgress(taskId, t) {
  t.running = true;
  updateStatusbar();
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/api/ws/${taskId}`);

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "progress") {
      t.fill.classList.remove("indeterminate");
      if (m.percent != null) t.fill.style.width = `${m.percent}%`;
      setPill(t, "run", m.percent != null ? `${m.percent}%` : "下载中");
      t.stats.hidden = false;
      t.sizeEl.textContent = m.total
        ? `${fmtBytes(m.downloaded)} / ${fmtBytes(m.total)}`
        : `已下载 ${fmtBytes(m.downloaded)}`;
      t.speedEl.textContent = m.speed ? `${fmtBytes(m.speed)}/s` : "";
      t.etaEl.textContent = fmtEta(m.eta);
      t.speed = m.speed || 0;
      updateStatusbar();
    } else if (m.type === "status") {
      handleStatus(taskId, t, m);
    }
  };
  ws.onerror = () => {
    if (!t.row.classList.contains("done")) {
      setRowError(t, "连接中断，请刷新页面或重试");
    }
  };
}

function handleStatus(taskId, t, m) {
  if (m.status === "postprocessing") {
    setPill(t, "proc", "合并转码中");
    t.fill.classList.add("indeterminate");
    t.etaEl.textContent = "";
    t.speed = 0;
    updateStatusbar();
  } else if (m.status === "done") {
    const displayName = (m.filename || "").replace(/^[0-9a-f]{8}_/, "");
    t.row.classList.add("done");
    t.running = false;
    t.fill.classList.remove("indeterminate");
    t.fill.style.width = "100%";
    setPill(t, "done", "完成");
    t.stats.hidden = true;
    t.msg.hidden = true;
    setRowActions(t, [
      {
        label: "保存到电脑",
        cls: "primary",
        href: `/api/file/${taskId}`,
        download: displayName,
      },
    ]);
    updateStatusbar();
  } else if (m.status === "cancelled") {
    t.running = false;
    t.fill.classList.remove("indeterminate");
    setPill(t, "", "已取消");
    t.stats.hidden = true;
    setRowActions(t, [{ label: "重试", cls: "", fn: () => retryTask(t) }]);
    updateStatusbar();
  } else if (m.status === "error") {
    setRowError(t, m.error || "未知错误");
  }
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

// ---------- 事件绑定 ----------

parseBtn.addEventListener("click", parseUrl);
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") parseUrl();
});
urlInput.addEventListener("paste", () => setTimeout(parseUrl, 0));
parseClose.addEventListener("click", () => {
  parsePanel.hidden = true;
});
startBtn.addEventListener("click", startDownload);
quitBtn.addEventListener("click", openQuitModal);
quitCancel.addEventListener("click", () => {
  quitOverlay.hidden = true;
});
quitConfirm.addEventListener("click", confirmQuit);
quitOverlay.addEventListener("click", (e) => {
  if (e.target === quitOverlay) quitOverlay.hidden = true;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !quitOverlay.hidden) quitOverlay.hidden = true;
});

updateCount();
updateStatusbar();
