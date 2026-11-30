"""视频下载器后端：基于 yt-dlp 的本地 Web 服务。

功能：
- POST /api/info      解析视频链接，返回标题/封面/时长/可用清晰度
- POST /api/download  启动下载任务，返回 task_id
- WS   /api/ws/{id}   实时推送下载进度
- POST /api/cancel/{id} 取消任务
- GET  /api/file/{id} 取回下载完成的文件
- GET  /              前端静态页面（app/ 目录）
"""

import argparse
import asyncio
import mimetypes
import os
import sys
import threading
import time
import uuid

# Windows 上 mimetypes 可能把 .js 识别为 text/plain，导致浏览器拒绝加载 ES 模块
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
from contextlib import asynccontextmanager
from pathlib import Path

import imageio_ffmpeg
import yt_dlp
from yt_dlp.version import __version__ as YTDLP_VERSION
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    from yt_dlp.utils import DownloadCancelled
except ImportError:  # 旧版本 yt-dlp 没有这个异常
    class DownloadCancelled(Exception):
        pass

ROOT = Path(__file__).resolve().parent
# PyInstaller 打包后，前端等静态资源在临时解压目录 _MEIPASS 里
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", ROOT))
APP_DIR = BUNDLE_DIR / "app"
# 下载目录放在 exe 旁边（可写）；开发时放在项目目录下
BASE_DIR = (
    Path(sys.executable).resolve().parent
    if getattr(sys, "frozen", False)
    else ROOT
)
DL_DIR = BASE_DIR / "downloads"
DL_DIR.mkdir(exist_ok=True)
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# 用户配置（代理等），保存在 exe 旁边的 config.json
CONFIG_PATH = BASE_DIR / "config.json"


def load_config() -> dict:
    """实时读取配置文件（不缓存），保证保存后立即生效、改文件无需重启。"""
    import json

    try:
        return {"proxy": "", **json.loads(CONFIG_PATH.read_text("utf-8"))}
    except Exception:
        return {"proxy": ""}


def save_config(proxy: str):
    import json

    try:
        CONFIG_PATH.write_text(
            json.dumps({"proxy": proxy}, ensure_ascii=False, indent=2), "utf-8"
        )
    except OSError:
        pass


def get_proxy() -> str:
    """代理优先级：设置里填的 > 环境变量 > Windows 系统代理（开启时） > 直连。"""
    manual = (load_config().get("proxy") or "").strip()
    if manual:
        return manual
    # 命令行用户常设的环境变量，控制台 yt-dlp 能用就是因为它
    for var in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy",
                "ALL_PROXY", "all_proxy"):
        v = (os.environ.get(var) or "").strip()
        if v:
            return v
    return detect_system_proxy()


def detect_system_proxy() -> str:
    """读取 Windows 系统代理设置；非 Windows 或未开启时返回空。"""
    if sys.platform != "win32":
        return ""
    try:
        import winreg

        key = winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Internet Settings",
        )
        enabled, _ = winreg.QueryValueEx(key, "ProxyEnable")
        if not enabled:
            return ""
        server, _ = winreg.QueryValueEx(key, "ProxyServer")
        server = server.strip()
        if not server:
            return ""
        # 可能是 "http=1.2.3.4:8080;https=..." 形式，取 http 项
        if "=" in server:
            parts = dict(
                p.split("=", 1) for p in server.split(";") if "=" in p
            )
            server = parts.get("http") or parts.get("https") or ""
        if server and "://" not in server:
            server = "http://" + server
        return server
    except OSError:
        return ""

MAIN_LOOP: asyncio.AbstractEventLoop | None = None
TASKS: dict[str, dict] = {}

TERMINAL = ("done", "error", "cancelled")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global MAIN_LOOP
    MAIN_LOOP = asyncio.get_running_loop()
    yield


app = FastAPI(title="视频下载器", lifespan=lifespan)


class InfoReq(BaseModel):
    url: str


class DLReq(BaseModel):
    url: str
    mode: str = "best"  # best | audio | 数字(最高高度, 如 720)


def fmt_duration(seconds) -> str:
    if not seconds:
        return ""
    s = int(seconds)
    h, s = divmod(s, 3600)
    m, s = divmod(s, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


def broadcast(task: dict, event: dict):
    """从下载线程安全地把事件推给所有订阅的 WebSocket。"""
    task["last"] = event
    if MAIN_LOOP and MAIN_LOOP.is_running():
        MAIN_LOOP.call_soon_threadsafe(_push_to_subs, task, event)


def _push_to_subs(task: dict, event: dict):
    for q in list(task["subs"]):
        q.put_nowait(event)


@app.post("/api/info")
async def api_info(req: InfoReq):
    url = req.url.strip()
    if not url:
        raise HTTPException(400, "链接不能为空")

    def work():
        opts = {
            "quiet": True,
            "no_warnings": True,
            "noplaylist": True,
            "skip_download": True,
        }
        if get_proxy():
            opts["proxy"] = get_proxy()
        with yt_dlp.YoutubeDL(opts) as ydl:
            return ydl.extract_info(url, download=False)

    try:
        info = await asyncio.wait_for(asyncio.to_thread(work), timeout=90)
    except Exception as e:
        msg = f"解析失败：{e}"
        # 连接超时且未配置代理时，引导用户去设置代理
        if not get_proxy() and ("timed out" in msg or "Timeout" in msg):
            msg += "（连接超时，如访问海外站点，请点右上角「设置」填写代理）"
        raise HTTPException(400, msg)

    heights = sorted(
        {
            f["height"]
            for f in info.get("formats", [])
            if f.get("vcodec") not in (None, "none") and f.get("height")
        },
        reverse=True,
    )
    return {
        "title": info.get("title") or "未命名视频",
        "uploader": info.get("uploader") or info.get("channel") or "",
        "thumbnail": info.get("thumbnail") or "",
        "duration": fmt_duration(info.get("duration")),
        "webpage_url": info.get("webpage_url") or url,
        "site": info.get("extractor_key") or "",
        "heights": heights,
    }


def build_opts(task: dict, req: DLReq) -> dict:
    tid8 = task["id"][:8]
    opts = {
        "outtmpl": str(DL_DIR / f"{tid8}_%(title).80s.%(ext)s"),
        "noplaylist": True,
        "ffmpeg_location": FFMPEG,
        "quiet": True,
        "no_warnings": True,
        "continuedl": True,
        "progress_hooks": [make_hook(task)],
    }
    if get_proxy():
        opts["proxy"] = get_proxy()
    if req.mode == "audio":
        opts["format"] = "bestaudio/best"
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "0",
            }
        ]
    elif req.mode == "best":
        opts["merge_output_format"] = "mp4"
        opts["format"] = (
            "bestvideo[ext=mp4]+bestaudio[ext=m4a]"
            "/bestvideo+bestaudio/best[ext=mp4]/best"
        )
    else:
        h = int(req.mode)
        opts["merge_output_format"] = "mp4"
        opts["format"] = (
            f"bestvideo[height<={h}][ext=mp4]+bestaudio[ext=m4a]"
            f"/bestvideo[height<={h}]+bestaudio"
            f"/best[height<={h}][ext=mp4]/best[height<={h}]/best"
        )
    return opts


def make_hook(task: dict):
    def hook(d: dict):
        if task["cancel"].is_set():
            raise DownloadCancelled("用户取消了下载")
        status = d.get("status")
        if status == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            downloaded = d.get("downloaded_bytes") or 0
            broadcast(
                task,
                {
                    "type": "progress",
                    "downloaded": downloaded,
                    "total": total,
                    "percent": round(downloaded / total * 100, 1) if total else None,
                    "speed": d.get("speed"),
                    "eta": d.get("eta"),
                },
            )
        elif status == "finished":
            broadcast(task, {"type": "status", "status": "postprocessing"})

    return hook


def run_download(task: dict, req: DLReq):
    tid8 = task["id"][:8]

    def cleanup():
        for p in DL_DIR.glob(tid8 + "_*"):
            try:
                p.unlink()
            except OSError:
                pass

    try:
        with yt_dlp.YoutubeDL(build_opts(task, req)) as ydl:
            ydl.download([req.url])
        if task["cancel"].is_set():
            raise DownloadCancelled("用户取消了下载")
        files = [
            f
            for f in sorted(
                DL_DIR.glob(tid8 + "_*"), key=lambda p: p.stat().st_mtime
            )
            if f.suffix not in (".part", ".ytdl")
        ]
        if not files:
            raise RuntimeError("未找到下载完成的文件")
        task["file"] = files[-1].name
        task["status"] = "done"
        broadcast(
            task,
            {"type": "status", "status": "done", "filename": files[-1].name},
        )
    except DownloadCancelled:
        task["status"] = "cancelled"
        cleanup()
        broadcast(task, {"type": "status", "status": "cancelled"})
    except Exception as e:
        task["status"] = "error"
        cleanup()
        broadcast(
            task,
            {"type": "status", "status": "error", "error": str(e)[:500]},
        )


@app.post("/api/download")
async def api_download(req: DLReq):
    if not req.url.strip():
        raise HTTPException(400, "链接不能为空")
    if req.mode != "best" and req.mode != "audio":
        try:
            int(req.mode)
        except ValueError:
            raise HTTPException(400, "无效的清晰度参数")
    task = {
        "id": uuid.uuid4().hex,
        "url": req.url.strip(),
        "mode": req.mode,
        "subs": [],
        "status": "downloading",
        "file": None,
        "cancel": threading.Event(),
        "created": time.time(),
        "last": {"type": "status", "status": "starting"},
    }
    TASKS[task["id"]] = task
    asyncio.get_running_loop().run_in_executor(None, run_download, task, req)
    return {"task_id": task["id"]}


@app.post("/api/cancel/{task_id}")
async def api_cancel(task_id: str):
    task = TASKS.get(task_id)
    if not task:
        raise HTTPException(404, "任务不存在")
    task["cancel"].set()
    return {"ok": True}


@app.get("/api/status")
async def api_status():
    return {"ytdlp_version": YTDLP_VERSION, "download_dir": str(DL_DIR)}


class ConfigReq(BaseModel):
    proxy: str = ""


@app.get("/api/config")
async def api_get_config():
    return {
        "proxy": (load_config().get("proxy") or "").strip(),
        "system_proxy": detect_system_proxy(),
    }


@app.post("/api/config")
async def api_set_config(req: ConfigReq):
    proxy = req.proxy.strip()
    save_config(proxy)
    return {"ok": True, "proxy": proxy}


@app.post("/api/shutdown")
async def api_shutdown():
    """退出整个程序（打包成无控制台 exe 后，这是用户退出程序的入口）。"""
    threading.Timer(0.4, os._exit, args=(0,)).start()
    return {"ok": True}


@app.websocket("/api/ws/{task_id}")
async def api_ws(websocket: WebSocket, task_id: str):
    await websocket.accept()
    task = TASKS.get(task_id)
    if not task:
        await websocket.send_json(
            {"type": "status", "status": "error", "error": "任务不存在或已过期"}
        )
        await websocket.close()
        return
    q: asyncio.Queue = asyncio.Queue()
    task["subs"].append(q)
    if task.get("last"):
        await websocket.send_json(task["last"])
    try:
        while True:
            event = await q.get()
            await websocket.send_json(event)
            if event.get("type") == "status" and event.get("status") in TERMINAL:
                break
    except WebSocketDisconnect:
        pass
    finally:
        if q in task["subs"]:
            task["subs"].remove(q)
        try:
            await websocket.close()
        except Exception:
            pass


@app.get("/api/file/{task_id}")
async def api_file(task_id: str):
    task = TASKS.get(task_id)
    if not task or not task.get("file"):
        raise HTTPException(404, "文件不存在")
    path = DL_DIR / task["file"]
    if not path.exists():
        raise HTTPException(404, "文件已被清理")
    # 去掉文件名前缀的任务 id
    display_name = task["file"].split("_", 1)[-1]
    return FileResponse(path, filename=display_name)


app.mount("/", StaticFiles(directory=APP_DIR, html=True), name="app")


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7100)
    args, _ = parser.parse_known_args()
    uvicorn.run(app, host=args.host, port=args.port)
