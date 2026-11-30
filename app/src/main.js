// 视频下载器前端逻辑

const $ = (id) => document.getElementById(id);

const urlInput = $("urlInput");
const parseBtn = $("parseBtn");
const parseHint = $("parseHint");
const infoCard = $("infoCard");
const thumb = $("thumb");
const infoTitle = $("infoTitle");
const infoMeta = $("infoMeta");
const qualityGrid = $("qualityGrid");
const downloadBtn = $("downloadBtn");
const progressCard = $("progressCard");
const progressTitle = $("progressTitle");
const progressPct = $("progressPct");
const barFill = $("barFill");
const statSize = $("statSize");
const statSpeed = $("statSpeed");
const statEta = $("statEta");
const statusLine = $("statusLine");
const fileLink = $("fileLink");
const cancelBtn = $("cancelBtn");
const historyCard = $("historyCard");
const historyList = $("historyList");

let currentInfo = null;   // 解析得到的视频信息
let selectedMode = "best";
let activeTaskId = null;

// ---------- 工具 ----------

function fmtBytes(n) {
  if (!n && n !== 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function fmtSpeed(n) {
  return n ? `${fmtBytes(n)}/s` : "";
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

function addHistory(name, modeLabel) {
  historyCard.hidden = false;
  const li = document.createElement("li");
  li.className = "history-item";
  const span = document.createElement("span");
  span.className = "h-name";
  span.textContent = name;
  const meta = document.createElement("span");
  meta.className = "h-meta";
  const time = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  meta.textContent = `${modeLabel} · ${time}`;
  li.append(span, meta);
  historyList.prepend(li);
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
  infoCard.hidden = true;
  try {
    const resp = await fetch("/api/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "解析失败");
    currentInfo = data;
    renderInfo(data);
    setHint("解析成功，选择清晰度后开始下载");
  } catch (e) {
    setHint(e.message || "解析失败，请检查链接是否有效", true);
  } finally {
    parseBtn.disabled = false;
    parseBtn.textContent = "解析";
  }
}

function renderInfo(info) {
  infoTitle.textContent = info.title;
  const meta = [info.site, info.uploader, info.duration].filter(Boolean);
  infoMeta.textContent = meta.join(" · ");
  if (info.thumbnail) {
    thumb.src = info.thumbnail;
    thumb.hidden = false;
  } else {
    thumb.hidden = true;
  }

  // 清晰度选项
  qualityGrid.innerHTML = "";
  const options = [{ mode: "best", label: "最佳画质" }];
  const heights = info.heights || [];
  for (const std of [2160, 1440, 1080, 720, 480, 360]) {
    if (heights.some((h) => h >= std)) {
      options.push({ mode: String(std), label: std >= 2160 ? "4K" : `${std}P` });
    }
  }
  options.push({ mode: "audio", label: "仅音频 MP3" });

  for (const opt of options) {
    const chip = document.createElement("button");
    chip.className = "chip" + (opt.mode === selectedMode ? " active" : "");
    chip.textContent = opt.label;
    chip.dataset.mode = opt.mode;
    chip.addEventListener("click", () => {
      selectedMode = opt.mode;
      qualityGrid.querySelectorAll(".chip").forEach((c) =>
        c.classList.toggle("active", c.dataset.mode === opt.mode)
      );
    });
    qualityGrid.appendChild(chip);
  }
  infoCard.hidden = false;
}

// ---------- 下载 ----------

function modeLabel() {
  const chip = qualityGrid.querySelector(`.chip[data-mode="${selectedMode}"]`);
  return chip ? chip.textContent : selectedMode;
}

async function startDownload() {
  if (!currentInfo) return;
  downloadBtn.disabled = true;
  try {
    const resp = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: currentInfo.webpage_url, mode: selectedMode }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || "启动下载失败");
    activeTaskId = data.task_id;
    showProgressCard();
    listenProgress(data.task_id);
  } catch (e) {
    setHint(e.message, true);
  } finally {
    downloadBtn.disabled = false;
  }
}

function showProgressCard() {
  progressTitle.textContent = currentInfo.title;
  progressPct.textContent = "—";
  barFill.style.width = "0%";
  barFill.classList.add("indeterminate");
  statSize.textContent = "连接中…";
  statSpeed.textContent = "";
  statEta.textContent = "";
  statusLine.textContent = "";
  statusLine.className = "status-line";
  fileLink.hidden = true;
  cancelBtn.hidden = false;
  cancelBtn.disabled = false;
  progressCard.hidden = false;
  progressCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function listenProgress(taskId) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/api/ws/${taskId}`);

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "progress") {
      barFill.classList.remove("indeterminate");
      if (msg.percent != null) {
        barFill.style.width = `${msg.percent}%`;
        progressPct.textContent = `${msg.percent}%`;
      }
      statSize.textContent = msg.total
        ? `${fmtBytes(msg.downloaded)} / ${fmtBytes(msg.total)}`
        : `已下载 ${fmtBytes(msg.downloaded)}`;
      statSpeed.textContent = fmtSpeed(msg.speed);
      statEta.textContent = fmtEta(msg.eta);
    } else if (msg.type === "status") {
      handleStatus(taskId, msg);
    }
  };
  ws.onerror = () => {
    if (statusLine.textContent === "") {
      statusLine.textContent = "连接中断，请刷新页面查看状态";
      statusLine.className = "status-line err";
    }
  };
}

function handleStatus(taskId, msg) {
  if (msg.status === "postprocessing") {
    statusLine.textContent = "下载完成，正在合并 / 转码…";
    barFill.classList.add("indeterminate");
    statEta.textContent = "";
  } else if (msg.status === "done") {
    const displayName = (msg.filename || "").replace(/^[0-9a-f]{8}_/, "");
    barFill.classList.remove("indeterminate");
    barFill.style.width = "100%";
    progressPct.textContent = "100%";
    statEta.textContent = "";
    statSpeed.textContent = "";
    statusLine.textContent = `完成：${displayName}`;
    statusLine.className = "status-line ok";
    fileLink.href = `/api/file/${taskId}`;
    fileLink.download = displayName;
    fileLink.hidden = false;
    cancelBtn.hidden = true;
    addHistory(displayName, modeLabel());
    activeTaskId = null;
  } else if (msg.status === "cancelled") {
    statusLine.textContent = "已取消下载";
    statusLine.className = "status-line";
    cancelBtn.hidden = true;
    activeTaskId = null;
  } else if (msg.status === "error") {
    barFill.classList.remove("indeterminate");
    statusLine.textContent = `下载失败：${msg.error || "未知错误"}`;
    statusLine.className = "status-line err";
    cancelBtn.hidden = true;
    activeTaskId = null;
  }
}

async function cancelDownload() {
  if (!activeTaskId) return;
  cancelBtn.disabled = true;
  try {
    await fetch(`/api/cancel/${activeTaskId}`, { method: "POST" });
    statusLine.textContent = "正在取消…";
  } catch {
    cancelBtn.disabled = false;
  }
}

// ---------- 事件绑定 ----------

parseBtn.addEventListener("click", parseUrl);
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") parseUrl();
});
urlInput.addEventListener("paste", () => {
  // 粘贴后自动解析
  setTimeout(parseUrl, 0);
});
downloadBtn.addEventListener("click", startDownload);
cancelBtn.addEventListener("click", cancelDownload);
