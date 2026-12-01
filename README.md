# Tadpole（蝌蚪）

本地视频下载工具：粘贴链接 · 即刻下载。网页界面 + 本地服务，支持 YouTube、X、Bilibili 等数千个站点。可打包成免安装的单文件程序，对方双击即用，无需安装 Python 等任何环境。

## 功能

- 粘贴链接自动解析：标题、封面、时长、UP 主、可用清晰度
- 清晰度选择：最佳画质 / 1080P / 720P / 480P / 360P / 仅音频 MP3，每个选项标注预估文件大小
- 剪贴板感应：复制链接后切回窗口，自动填入并开始解析
- 任务列表支持按「全部 / 进行中 / 已完成」筛选
- 实时进度条、下载速度、剩余时间，支持中途取消与失败重试
- 自动合并视频音频为 MP4（内置 ffmpeg，无需另装）
- 字幕下载：自动抓取官方 / AI 字幕并统一转为 SRT，与视频同目录保存，完成后可单独下载
- 浏览器登录状态：设置里可选从本地浏览器读取登录状态，解决登录墙、反爬验证与会员清晰度
- 设置里可填写网络代理（访问海外站点时使用），保存后立即生效
- 下载完成的文件保存在程序旁边的 `downloads` 文件夹

## 本地开发

```bash
python -m venv .venv
# Windows:
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python server.py
# macOS / Linux:
.venv/bin/pip install -r requirements.txt
.venv/bin/python server.py
```

打开 http://127.0.0.1:7100/ 使用。

## 本地打包

```bash
python build.py
```

产物在 `dist/` 目录，Windows / macOS / Linux 通用。

## GitHub Actions 自动构建

推送到 `main` 分支后，Actions 会自动构建各平台免安装包，在 Actions 运行记录页的 **Artifacts** 里下载：

- `kedou-windows.exe`（Windows）
- `kedou-macos`（Mac 通用包，Intel 和 M 系列芯片都能用）

打一个 tag 会自动生成正式 Release 下载页：

```bash
git tag v1.0.0
git push origin v1.0.0
```

## 分发给他人时的说明

**Windows**：双击 exe → 若提示"Windows 已保护你的电脑"，点「更多信息 → 仍要运行」→ 浏览器会自动打开下载器界面。程序没有控制台窗口，**点界面左侧边栏底部的「退出」即可关闭**。

**macOS**：
1. 下载后在「终端」里执行一次（解除下载隔离属性）：
   ```bash
   chmod +x kedou-macos
   xattr -d com.apple.quarantine kedou-macos
   ```
2. 之后双击运行即可；若被拦截，到「系统设置 → 隐私与安全性」点「仍要打开」。
3. M 系列芯片的 Mac 首次运行时，系统会提示安装 Rosetta 转译组件，点「安装」即可（一次安装，以后所有同类软件通用）。

**通用**：
- 下载的文件保存在程序同目录的 `downloads` 文件夹
- YouTube / X 等海外站点需要能连通对应网络环境；如有代理软件，在界面左侧「设置」里填写代理地址即可
- 各视频网站规则经常变化，若突然下载失败，更新代码后重新构建（CI 每次都会拉取最新版下载引擎）通常即可恢复
