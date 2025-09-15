const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const WebSocketHandler = require('./services/websocket');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/test-apis', async (req, res) => {
  const ASRService = require('./services/asr');
  const TranslatorService = require('./services/translator');
  const TTSService = require('./services/tts');
  
  const results = {
    tencent_asr: 'not configured',
    llm_translation: 'not configured', 
    minimax_tts: 'not configured'
  };
  
  try {
    if (process.env.TENCENT_SECRET_ID) {
      results.tencent_asr = 'configured';
    }
    
    if (process.env.OPENAI_API_KEY) {
      const translator = new TranslatorService();
      const testTranslation = await translator.translate('你好', 'zh-CN', 'en-US');
      results.llm_translation = testTranslation ? 'working' : 'error';
    }
    
    if (process.env.MINIMAX_API_KEY) {
      results.minimax_tts = 'configured';
    }
  } catch (error) {
    console.error('API test error:', error);
    results.error = error.message;
  }
  
  res.json({
    status: 'ok',
    services: results,
    timestamp: new Date().toISOString()
  });
});

const wsHandler = new WebSocketHandler(io);
wsHandler.initialize();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});