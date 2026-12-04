"""一键打包脚本：在当前平台构建免安装单文件程序，产物在 dist/ 目录。

用法：python build.py
"""

import subprocess
import sys

sep = ";" if sys.platform == "win32" else ":"
cmd = [
    sys.executable, "-m", "PyInstaller",
    "--noconfirm", "--clean", "--onefile",
    "--name", "Tadpole",
    "--icon", "assets/icon.ico",
    "--collect-all", "yt_dlp",
    "--collect-all", "uvicorn",
    "--collect-all", "imageio_ffmpeg",
    "--add-data", f"app{sep}app",
    "launcher.py",
]
if sys.platform == "win32":
    cmd.insert(5, "--noconsole")  # Windows 不显示控制台黑窗口

print(" ".join(cmd))
raise SystemExit(subprocess.call(cmd))
