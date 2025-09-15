const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');

class TTSService {
  constructor() {
    this.minimaxApiKey = process.env.MINIMAX_API_KEY;
    this.minimaxGroupId = process.env.MINIMAX_GROUP_ID;
    this.baseURL = process.env.MINIMAX_TTS_API_URL || 'https://api.minimax.chat/v1/text_to_speech';
    this.model = process.env.MINIMAX_TTS_MODEL || 'speech-01';
    this.voiceType = process.env.MINIMAX_TTS_VOICE_TYPE || 'Chinese (Mandarin)_IntellectualGirl';
    
    this.audioDir = path.join(__dirname, '../../frontend/assets/audio');
    this.ensureAudioDir();
    
    this.voiceMap = {
      'zh-CN': 'zh-CN-XiaoxiaoNeural',
      'en-US': 'en-US-JennyNeural',
      'ja-JP': 'ja-JP-NanamiNeural',
      'ko-KR': 'ko-KR-SunHiNeural',
      'es-ES': 'es-ES-ElviraNeural',
      'fr-FR': 'fr-FR-DeniseNeural',
      'de-DE': 'de-DE-KatjaNeural',
      'ru-RU': 'ru-RU-SvetlanaNeural',
      'ar-SA': 'ar-SA-ZariahNeural',
      'pt-BR': 'pt-BR-FranciscaNeural'
    };

    this.audioCache = new Map();
    this.cacheMaxSize = 100;
  }

  async ensureAudioDir() {
    try {
      await fs.mkdir(this.audioDir, { recursive: true });
    } catch (error) {
      console.error('Failed to create audio directory:', error);
    }
  }

  async synthesize(text, language = 'en-US', voice = null) {
    if (!text || !text.trim()) {
      return null;
    }

    const cacheKey = `${language}-${voice || 'default'}-${text}`;
    if (this.audioCache.has(cacheKey)) {
      return this.audioCache.get(cacheKey);
    }

    try {
      const selectedVoice = voice || this.voiceMap[language] || 'en-US-JennyNeural';
      
      const response = await axios.post(
        this.baseURL,
        {
          text: text,
          model: this.model,
          voice_setting: {
            voice_id: this.voiceType,
            speed: 1.0,
            vol: 1.0,
            pitch: 0
          },
          audio_setting: {
            format: 'mp3',
            sample_rate: 24000,
            bitrate: 128000,
            channel: 1
          },
          group_id: this.minimaxGroupId
        },
        {
          headers: {
            'Authorization': `Bearer ${this.minimaxApiKey}`,
            'Content-Type': 'application/json'
          },
          responseType: 'arraybuffer'
        }
      );

      const audioBuffer = Buffer.from(response.data);
      const filename = `${uuidv4()}.mp3`;
      const filePath = path.join(this.audioDir, filename);
      
      await fs.writeFile(filePath, audioBuffer);
      
      const audioUrl = `/assets/audio/${filename}`;
      
      this.addToCache(cacheKey, audioUrl);
      
      setTimeout(() => this.cleanupAudioFile(filePath), 300000);
      
      return audioUrl;
    } catch (error) {
      console.error('TTS synthesis error:', error);
      
      return this.fallbackTTS(text, language);
    }
  }

  async fallbackTTS(text, language) {
    try {
      const edgeTTSEndpoint = process.env.EDGE_TTS_ENDPOINT;
      if (!edgeTTSEndpoint) {
        return null;
      }

      const voice = this.getEdgeVoice(language);
      
      const response = await axios.post(
        edgeTTSEndpoint,
        {
          text: text,
          voice: voice,
          rate: '+0%',
          pitch: '+0Hz'
        },
        {
          responseType: 'arraybuffer',
          headers: {
            'Content-Type': 'application/json'
          }
        }
      );

      const audioBuffer = Buffer.from(response.data);
      const filename = `${uuidv4()}.mp3`;
      const filePath = path.join(this.audioDir, filename);
      
      await fs.writeFile(filePath, audioBuffer);
      
      const audioUrl = `/assets/audio/${filename}`;
      
      setTimeout(() => this.cleanupAudioFile(filePath), 300000);
      
      return audioUrl;
    } catch (error) {
      console.error('Fallback TTS error:', error);
      return null;
    }
  }

  getEdgeVoice(language) {
    const edgeVoiceMap = {
      'zh-CN': 'zh-CN-XiaoxiaoNeural',
      'en-US': 'en-US-AriaNeural',
      'ja-JP': 'ja-JP-NanamiNeural',
      'ko-KR': 'ko-KR-SunHiNeural',
      'es-ES': 'es-ES-ElviraNeural',
      'fr-FR': 'fr-FR-DeniseNeural',
      'de-DE': 'de-DE-KatjaNeural',
      'ru-RU': 'ru-RU-SvetlanaNeural',
      'pt-BR': 'pt-BR-FranciscaNeural'
    };

    return edgeVoiceMap[language] || 'en-US-AriaNeural';
  }

  async cleanupAudioFile(filePath) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      console.error('Failed to cleanup audio file:', error);
    }
  }

  addToCache(key, value) {
    if (this.audioCache.size >= this.cacheMaxSize) {
      const firstKey = this.audioCache.keys().next().value;
      this.audioCache.delete(firstKey);
    }
    
    this.audioCache.set(key, value);
  }

  async batchSynthesize(texts, language = 'en-US') {
    const audioUrls = [];
    
    for (const text of texts) {
      const url = await this.synthesize(text, language);
      audioUrls.push(url);
    }
    
    return audioUrls;
  }

  clearCache() {
    this.audioCache.clear();
  }

  async cleanupOldFiles() {
    try {
      const files = await fs.readdir(this.audioDir);
      const now = Date.now();
      
      for (const file of files) {
        const filePath = path.join(this.audioDir, file);
        const stats = await fs.stat(filePath);
        const age = now - stats.mtimeMs;
        
        if (age > 3600000) {
          await fs.unlink(filePath);
        }
      }
    } catch (error) {
      console.error('Failed to cleanup old audio files:', error);
    }
  }
}

module.exports = TTSService;