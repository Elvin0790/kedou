# video\_tools

### 免费视频下载工具：

### 超级推荐流程

`yt-dlp` 这个强大的命令行工具。对于 macOS 用户来说，这是一个免费、功能全面的视频下载利器，能实现从视频、音频到字幕的精细控制。

#### 💻 Mac 安装指南

1. 安装 Homebrew（包管理器）
如果还没有安装，请在「终端」App 中运行以下命令：

```Plain Text
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```



2. 安装 yt\-dlp

```Plain Text
brew install yt-dlp
```

3. 输入 `yt-dlp --version` 检查是否安装成功。

4. 安装 FFmpeg（推荐安装）视频下载和合并必须用到它：

```Plain Text
brew install ffmpeg
```

5. 这样设置后，就可以开始使用 yt\-dlp 了。

> 💡 备用方案：直接下载
> 如果不使用 Homebrew，也可以直接从 GitHub 的 Releases 页面下载 `yt-dlp_macos` 可执行文件并放入系统路径。
> 
> 

#### ⚙️ 常用命令速查

`yt-dlp` 的基础命令格式是 `yt-dlp [参数] [视频链接]`。下面是一些核心操作：

#### 🎯 下载字幕的核心参数

除了视频，`yt-dlp` 下载字幕的功能也很强大。这里有一些核心参数：

- `--write-subs`：下载视频自带的官方字幕。

- `--write-auto-subs`：下载 YouTube 自动生成的字幕。

- `--sub-langs`：指定要下载的字幕语言代码，多个语言用英文逗号隔开。例如 `en,zh-Hans`。

- `--skip-download`：只下载字幕文件，不下载视频。

- `--embed-subs`：将字幕文件嵌入到视频中（需要 FFmpeg）。

#### 🤖 AI 智能添加中文字幕

对于没有现成中文字幕的视频，我们可以借助 AI 的力量。这里有两个不错的思路：

##### 方案一：借助 `yt-dlp-translate` 实现全自动

这是一个开源工具，可以整合 `yt-dlp` 下载视频、提取英文字幕并调用 AI（如 OpenAI）翻译成中文。

优势：实现了从下载到翻译的全流程自动化，特别适合批量处理公开课等长视频。

注意事项：调用 OpenAI 等商用 AI 的 API 通常需要付费。

##### 方案二：用 Whisper 进行本地离线转录

这种方式适合对内容保密性要求高、或不想付费的用户。Whisper 是 OpenAI 开源的高精度语音识别模型，可以在本地运行。

操作步骤：

1. 先用 `yt-dlp -x --audio-format mp3` 下载音频。

2. 再使用 `whisper` 命令行工具，将音频文件转录并翻译成中文字幕文件。

优势：完全免费，且数据无需上传，隐私安全有保障。

#### 📦 完整示例：下载视频并嵌入双语字幕

结合上面的知识，这里分享一个适合 Mac 用户、能最大限度保证兼容性的操作流程：

bash

*1\. 下载最高质量的 MP4 视频，同时下载英文和简体中文字幕，并自动嵌入*

```Plain Text
yt-dlp -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best" \
  --merge-output-format mp4 \
  --write-auto-subs \
  --sub-langs "en,zh-Hans" \
  --embed-subs \
  "https://x.com/terrenoviral/status/2126763945482440753/video/1?a=zRi9yGEZvCY9ShmeI7o&s=46"
```

```Plain Text
yt-dlp -c -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best" \
  --merge-output-format mp4 \
  "https://youtu.be/Ll6bPBlYfDk?si=t2kYEAkQlrSVcoBn"
```

命令解释：

- `-f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best"`：选择最佳画质的 MP4 视频和 M4A 音频。

- `--merge-output-format mp4`：强制将最终文件封装为 `.mp4` 容器，以提高通用兼容性。

- `--write-subs`：下载字幕文件。

- `--sub-langs "en,zh-Hans"`：指定下载英文字幕和简体中文字幕。

- `--embed-subs`：将下载的字幕文件“烧录”进视频文件中，成为视频的一部分。很多播放器会优先识别 MP4 容器内已嵌入的字幕，这样就不需要单独加载字幕文件了。

##### ⚠️ 注意事项与高级技巧

- 解决 YouTube 视频限速问题
为应对 YouTube 的限速机制，可以添加 `--throttled-rate 100K` 参数。它会自动监测，当下载速度低于100KB/s时触发重试，从而有效提升下载速度。

- 为需要登录的视频提供 Cookie
对于会员专属或有年龄限制的视频，需要向 `yt-dlp` 提供你的浏览器 Cookie 文件，命令如下：

- bash

- yt\-dlp \-\-cookies\-from\-browser BROWSER \[其他参数\] "视频链接"

- 将 `BROWSER` 替换成你的浏览器，如 `chrome`, `firefox` 或 `safari`。这是相对安全的方法，因为它不会在终端直接暴露你的登录信息。

- 关于代理
如果你身处需要特殊网络环境才能访问 YouTube 的地区，那么就需要在命令中指定代理，命令如下：

- bash

- yt\-dlp \-\-proxy http://127\.0\.0\.1:你的代理端口号 "视频链接"

- 请将 `你的代理端口号` 替换为代理软件的实际端口（例如 `7890`）。

#### 💎 总结

`yt-dlp` 是一个非常强大的工具，它把视频下载和字幕处理的流程，变成了一系列简洁明了的命令。无论是日常使用还是批量处理，都能让 Mac 用户轻松搞定。





