const ASRService = require('../services/asr');
const TranslatorService = require('../services/translator');
const TTSService = require('../services/tts');
const SentenceSegmenter = require('../services/sentence');

class WebSocketHandler {
  constructor(io) {
    this.io = io;
    this.asrService = new ASRService();
    this.translatorService = new TranslatorService();
    this.ttsService = new TTSService();
    this.sentenceSegmenter = new SentenceSegmenter();
    this.sessions = new Map();
  }

  initialize() {
    this.io.on('connection', (socket) => {
      
      this.sessions.set(socket.id, {
        sourceLanguage: 'zh-CN',
        targetLanguage: 'en-US',
        mode: 'push-to-talk',
        audioBuffer: Buffer.alloc(0),
        textBuffer: '',
        isRecording: false
      });

      socket.on('config', (config) => {
        const session = this.sessions.get(socket.id);
        if (session) {
          Object.assign(session, config);
        }
      });

      socket.on('audio-stream', async (audioData) => {
        await this.handleAudioStream(socket, audioData);
      });

      socket.on('start-recording', () => {
        const session = this.sessions.get(socket.id);
        if (session) {
          session.isRecording = true;
          session.audioBuffer = Buffer.alloc(0);
          session.textBuffer = '';
        }
      });

      socket.on('stop-recording', async () => {
        const session = this.sessions.get(socket.id);
        if (session) {
          session.isRecording = false;
          
          if (session.textBuffer) {
            await this.processFinalText(socket, session.textBuffer);
          }
        }
      });

      socket.on('translate-text', async (data) => {
        await this.handleTextTranslation(socket, data);
      });

      socket.on('ping', () => {
        socket.emit('pong');
      });

      socket.on('disconnect', () => {
        this.sessions.delete(socket.id);
      });
    });
  }

  async handleAudioStream(socket, audioData) {
    const session = this.sessions.get(socket.id);
    if (!session || !session.isRecording) return;

    try {
      session.audioBuffer = Buffer.concat([session.audioBuffer, Buffer.from(audioData)]);
      
      const { text, isFinal } = await this.asrService.recognize(
        session.audioBuffer,
        session.sourceLanguage
      );

      if (text) {
        session.textBuffer += text;
        
        socket.emit('transcription', {
          text: session.textBuffer,
          isFinal: false
        });

        const sentences = this.sentenceSegmenter.segment(session.textBuffer);
        
        if (sentences.complete.length > 0) {
          for (const sentence of sentences.complete) {
            await this.processSentence(socket, sentence);
          }
          session.textBuffer = sentences.incomplete;
        }
      }
    } catch (error) {
      console.error('Audio stream processing error:', error);
      socket.emit('error', { message: 'Audio processing failed' });
    }
  }

  async processSentence(socket, sentence) {
    const session = this.sessions.get(socket.id);
    if (!session) return;

    try {
      socket.emit('transcription', {
        text: sentence,
        isFinal: true
      });

      const translation = await this.translatorService.translate(
        sentence,
        session.sourceLanguage,
        session.targetLanguage
      );

      socket.emit('translation', {
        original: sentence,
        translated: translation,
        timestamp: Date.now()
      });

      const audioUrl = await this.ttsService.synthesize(
        translation,
        session.targetLanguage
      );

      socket.emit('audio-output', {
        url: audioUrl,
        text: translation
      });
    } catch (error) {
      console.error('Sentence processing error:', error);
      socket.emit('error', { message: 'Translation or TTS failed' });
    }
  }

  async processFinalText(socket, text) {
    if (!text.trim()) return;
    
    const session = this.sessions.get(socket.id);
    const sentences = this.sentenceSegmenter.segment(text, true);
    
    for (const sentence of [...sentences.complete, sentences.incomplete].filter(s => s)) {
      await this.processSentence(socket, sentence);
    }
  }

  async handleTextTranslation(socket, data) {
    const session = this.sessions.get(socket.id);
    if (!session) return;

    try {
      const translation = await this.translatorService.translate(
        data.text,
        data.sourceLanguage || session.sourceLanguage,
        data.targetLanguage || session.targetLanguage
      );

      socket.emit('translation', {
        original: data.text,
        translated: translation,
        timestamp: Date.now()
      });

      if (data.synthesize) {
        const audioUrl = await this.ttsService.synthesize(
          translation,
          data.targetLanguage || session.targetLanguage
        );

        socket.emit('audio-output', {
          url: audioUrl,
          text: translation
        });
      }
    } catch (error) {
      console.error('Text translation error:', error);
      socket.emit('error', { message: 'Translation failed' });
    }
  }
}

module.exports = WebSocketHandler;