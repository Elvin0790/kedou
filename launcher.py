"""免安装 exe 的启动入口：启动本地服务并自动打开浏览器。"""

import os
import socket
import sys
import threading
import webbrowser

import uvicorn

# 无控制台（--noconsole）打包时 sys.stdout 可能为 None，避免 print 崩溃
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

from server import app


def find_port(preferred: int = 7100) -> int:
    """优先使用固定端口；被占用时让系统分配一个空闲端口。"""
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", preferred))
            return preferred
        except OSError:
            pass
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    port = find_port()
    url = f"http://127.0.0.1:{port}/"
    print("=" * 50)
    print("  视频下载器已启动")
    print(f"  地址: {url}")
    print("  浏览器稍后会自动打开；关闭本窗口即退出程序")
    print("=" * 50)
    threading.Timer(1.2, webbrowser.open, args=(url,)).start()
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
