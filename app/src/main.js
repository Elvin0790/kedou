// 蝌蚪前端逻辑（桌面应用风格：侧边栏 + 卡片任务列表）

const $ = (id) => document.getElementById(id);

const urlInput = $("urlInput");
const parseBtn = $("parseBtn");
const parseHint = $("parseHint");
const parsePanel = $("parsePanel");
const parseClose = $("parseClose");
const parseThumb = $("parseThumb");
const parseDuration = $("parseDuration");
const parseTitle = $("parseTitle");
const parseMeta = $("parseMeta");
const qualityChips = $("qualityChips");
const startBtn = $("startBtn");
const taskList = $("taskList");
const tasksCount = $("tasksCount");
const navCount = $("navCount");
const emptyState = $("emptyState");
const segTabs = $("segTabs");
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

let currentInfo = null;   // 当前解析结果
let selectedMode = "best";
let currentFilter = "all"; // 分段筛选：all / run / done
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
  const n = tasks.size;
  tasksCount.textContent = n > 0 ? `${n} 个任务` : "";
  emptyState.hidden = n > 0;
  const running = [...tasks.values()].filter((t) => t.running).length;
  navCount.hidden = running === 0;
  navCount.textContent = running;
}

// ---------- 分段筛选 ----------

function matchFilter(t) {
  if (currentFilter === "all") return true;
  if (currentFilter === "run") return t.running;
  return t.row.classList.contains("done");
}

function applyFilter() {
  for (const t of new Set(tasks.values())) {
    t.row.style.display = matchFilter(t) ? "" : "none";
  }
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
    parseBtn.textContent = "解析";
  }
}

function renderParsePanel(info) {
  parseTitle.textContent = info.title;
  parseMeta.textContent = [info.site, info.uploader].filter(Boolean).join(" · ");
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
  const options = [{ mode: "best", label: "最佳画质", size: null }];
  const heights = info.heights || [];
  for (const std of [2160, 1440, 1080, 720, 480, 360]) {
    if (heights.some((h) => h >= std)) {
      options.push({
        mode: String(std),
        label: std >= 2160 ? "4K" : `${std}P`,
        size: sizes[String(std)] || null,
      });
    }
  }
  options.push({ mode: "audio", label: "仅音频 MP3", size: null });

  if (!options.some((o) => o.mode === selectedMode)) selectedMode = "best";
  for (const opt of options) {
    const chip = document.createElement("button");
    chip.className = "chip" + (opt.mode === selectedMode ? " active" : "");
    chip.dataset.mode = opt.mode;
    const label = document.createElement("span");
    label.textContent = opt.label;
    chip.appendChild(label);
    if (opt.size) {
      const sz = document.createElement("span");
      sz.className = "sz num";
      sz.textContent = `约 ${fmtBytes(opt.size)}`;
      chip.appendChild(sz);
    }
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
  const card = document.createElement("div");
  card.className = "card";

  const wrap = document.createElement("div");
  wrap.className = "thumb-wrap";
  const img = document.createElement("img");
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  if (thumb) img.src = thumb;
  else wrap.hidden = true;
  wrap.appendChild(img);

  const body = document.createElement("div");
  body.className = "card-body";

  const head = document.createElement("div");
  head.style.display = "flex";
  head.style.alignItems = "flex-start";
  head.style.gap = "10px";
  const titleEl = document.createElement("p");
  titleEl.className = "card-title";
  titleEl.style.flex = "1";
  titleEl.style.minWidth = "0";
  titleEl.textContent = title;
  const pill = document.createElement("span");
  pill.className = "pill";
  pill.textContent = "等待中";
  head.append(titleEl, pill);

  const meta = document.createElement("p");
  meta.className = "card-meta num";
  const quality = document.createElement("span");
  quality.textContent = modeLabel(mode);
  const sizeEl = document.createElement("span");
  const speedEl = document.createElement("span");
  const etaEl = document.createElement("span");
  meta.append(quality, sizeEl, speedEl, etaEl);

  const bar = document.createElement("div");
  bar.className = "task-bar";
  const fill = document.createElement("div");
  fill.className = "task-bar-fill indeterminate";
  bar.appendChild(fill);

  const msg = document.createElement("p");
  msg.className = "task-msg";
  msg.hidden = true;

  body.append(head, meta, bar, msg);

  const actions = document.createElement("div");
  actions.className = "task-acts";

  card.append(wrap, body, actions);
  taskList.prepend(card);

  return {
    row: card, pill, fill, meta, sizeEl, speedEl, etaEl, msg, actions,
    url: "", mode, title, running: false,
  };
}

function setPill(t, cls, text) {
  t.pill.className = `pill ${cls}`.trim();
  t.pill.textContent = text;
}

function clearProgressMeta(t) {
  t.sizeEl.textContent = "";
  t.speedEl.textContent = "";
  t.etaEl.textContent = "";
}

function setRowError(t, text) {
  t.row.classList.remove("done");
  t.running = false;
  setPill(t, "err", "失败");
  t.fill.classList.remove("indeterminate");
  clearProgressMeta(t);
  t.msg.hidden = false;
  t.msg.className = "task-msg err";
  t.msg.textContent = text;
  setRowActions(t, [{ label: "重试", cls: "", fn: () => retryTask(t) }]);
  applyFilter();
  updateCount();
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
    applyFilter();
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
  clearProgressMeta(t);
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
  applyFilter();
  updateCount();
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/api/ws/${taskId}`);

  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "progress") {
      t.fill.classList.remove("indeterminate");
      if (m.percent != null) t.fill.style.width = `${m.percent}%`;
      setPill(t, "run", m.percent != null ? `${m.percent}%` : "下载中");
      t.sizeEl.textContent = m.total
        ? `${fmtBytes(m.downloaded)} / ${fmtBytes(m.total)}`
        : `已下载 ${fmtBytes(m.downloaded)}`;
      t.speedEl.textContent = m.speed ? `${fmtBytes(m.speed)}/s` : "";
      t.etaEl.textContent = fmtEta(m.eta);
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
    t.speedEl.textContent = "";
    t.etaEl.textContent = "";
  } else if (m.status === "done") {
    const displayName = (m.filename || "").replace(/^[0-9a-f]{8}_/, "");
    t.row.classList.add("done");
    t.running = false;
    t.fill.classList.remove("indeterminate");
    t.fill.style.width = "100%";
    setPill(t, "done", "完成");
    clearProgressMeta(t);
    t.msg.hidden = true;
    setRowActions(t, [
      {
        label: "保存到电脑",
        cls: "primary",
        href: `/api/file/${taskId}`,
        download: displayName,
      },
    ]);
    applyFilter();
    updateCount();
  } else if (m.status === "cancelled") {
    t.running = false;
    t.fill.classList.remove("indeterminate");
    setPill(t, "", "已取消");
    clearProgressMeta(t);
    setRowActions(t, [{ label: "重试", cls: "", fn: () => retryTask(t) }]);
    applyFilter();
    updateCount();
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

// ---------- 设置（代理） ----------

async function openSettings() {
  try {
    const resp = await fetch("/api/config");
    const data = await resp.json();
    proxyInput.value = data.proxy || "";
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
      body: JSON.stringify({ proxy: proxyInput.value.trim() }),
    });
    if (!resp.ok) throw new Error("save failed");
    settingsOverlay.hidden = true;
    setHint(proxyInput.value.trim() ? "代理已保存，立即生效" : "已保存，跟随系统代理");
  } catch {
    setHint("设置保存失败，请重试", true);
  } finally {
    settingsSave.disabled = false;
  }
}

// ---------- 剪贴板感应 ----------

// 窗口获得焦点时看一眼剪贴板，是视频链接就自动填入并解析
window.addEventListener("focus", async () => {
  try {
    const text = (await navigator.clipboard.readText() || "").trim();
    if (!/^https?:\/\/\S+$/i.test(text)) return;
    if (text === urlInput.value.trim()) return;
    if (!parsePanel.hidden) return; // 有解析结果时不打扰
    urlInput.value = text;
    parseUrl();
  } catch { /* 剪贴板权限被拒等情况，静默忽略 */ }
});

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

updateCount();
