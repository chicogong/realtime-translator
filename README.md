# 实时翻译语音同传 Web App

一个简洁的实时翻译和语音同传Web应用，支持多语言实时翻译、语音识别和语音合成。

## 功能特点

- 🎙️ **实时语音识别** - 使用腾讯云ASR实时转换语音为文本
- 🌐 **智能翻译** - 集成LLM大模型提供准确的翻译
- 🔊 **语音合成** - 使用Minimax TTS将翻译结果转换为语音
- ✂️ **智能切句** - 自动识别句子边界，优化翻译效果
- 👥 **双模式支持**
  - Push-to-Talk模式：按住说话，适合对话场景
  - 连续监听模式：持续录音翻译，适合听课场景

## 技术栈

- **前端**: HTML5, CSS3, JavaScript (原生)
- **后端**: Node.js, Express, Socket.io
- **语音识别**: 腾讯云ASR
- **翻译服务**: OpenAI GPT / Claude API
- **语音合成**: Minimax TTS

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

创建 `.env` 文件：

```env
# 腾讯云ASR配置
TENCENT_SECRET_ID=your_tencent_secret_id
TENCENT_SECRET_KEY=your_tencent_secret_key
TENCENT_REGION=ap-shanghai

# LLM翻译配置
OPENAI_API_KEY=your_openai_api_key
OPENAI_BASE_URL=https://api.openai.com/v1

# Minimax TTS配置
MINIMAX_API_KEY=your_minimax_api_key
MINIMAX_GROUP_ID=your_minimax_group_id
```

### 3. 启动服务器

```bash
npm start
```

或使用开发模式（自动重启）：

```bash
npm run dev
```

### 4. 访问应用

打开浏览器访问：http://localhost:3000

## 项目结构

```
realtime-translator/
├── frontend/
│   ├── index.html     # 主页面
│   ├── style.css      # 样式文件
│   └── app.js         # 前端逻辑
├── backend/
│   ├── server.js      # Express服务器
│   └── services/
│       ├── asr.js         # 腾讯ASR服务
│       ├── translator.js  # LLM翻译服务
│       ├── tts.js         # Minimax TTS服务
│       ├── sentence.js    # 智能切句算法
│       └── websocket.js   # WebSocket处理
├── package.json       # 项目依赖
└── .env              # 环境变量
```

## 支持的语言

中文、英语、日语、韩语、西班牙语、法语、德语、俄语、葡萄牙语

## 使用说明

### Push-to-Talk 模式

1. 选择源语言和目标语言
2. 按住录音按钮开始说话
3. 松开按钮停止录音
4. 系统会自动识别、翻译并播放翻译后的语音

### 连续监听模式

1. 切换到"连续监听"模式
2. 点击录音按钮开始监听
3. 系统会持续识别和翻译
4. 再次点击停止监听

## 许可证

MIT License