const tencentcloud = require("tencentcloud-sdk-nodejs");
const AsrClient = tencentcloud.asr.v20190614.Client;

class ASRService {
  constructor() {
    const clientConfig = {
      credential: {
        secretId: process.env.TENCENT_SECRET_ID,
        secretKey: process.env.TENCENT_SECRET_KEY,
      },
      region: process.env.TENCENT_REGION || "ap-shanghai",
      profile: {
        httpProfile: {
          endpoint: "asr.tencentcloudapi.com",
        },
      },
    };
    
    this.client = new AsrClient(clientConfig);
    this.sessionId = null;
    this.audioCache = Buffer.alloc(0);
  }

  async recognize(audioBuffer, language = 'zh-CN') {
    try {
      const languageMap = {
        'zh-CN': '16',
        'en-US': '1', 
        'ja-JP': '5',
        'ko-KR': '3'
      };

      const params = {
        EngSerViceType: languageMap[language] || '16',
        SourceType: 1,
        VoiceFormat: '1',  // '1'=wav, '2'=mp3, '3'=silk
        Data: audioBuffer.toString('base64'),
        DataLen: audioBuffer.length
      };

      const response = await this.client.SentenceRecognition(params);
      
      return {
        text: response.Result || '',
        isFinal: true
      };
    } catch (error) {
      console.error('ASR recognition error:', error);
      
      return {
        text: '',
        isFinal: false
      };
    }
  }

  async startRealTimeSession(language = 'zh-CN') {
    try {
      const languageMap = {
        'zh-CN': '16',
        'en-US': '1',
        'ja-JP': '5',
        'ko-KR': '3'
      };

      const params = {
        EngSerViceType: languageMap[language] || '16',
        SourceType: 1,
        VoiceFormat: '1',
        FilterDirty: 0,
        FilterModal: 0,
        FilterPunc: 0,
        ConvertNumMode: 1,
        WordInfo: 0,
        VadSilenceTime: 800,
        NeedSentenceDetect: 1
      };

      const response = await this.client.CreateAsyncRecognitionTask(params);
      this.sessionId = response.TaskId;
      
      return this.sessionId;
    } catch (error) {
      console.error('Failed to start ASR session:', error);
      throw error;
    }
  }

  async sendAudioChunk(audioChunk) {
    if (!this.sessionId) {
      throw new Error('No active ASR session');
    }

    try {
      this.audioCache = Buffer.concat([this.audioCache, audioChunk]);
      
      if (this.audioCache.length >= 3200) {
        const chunkToSend = this.audioCache.slice(0, 3200);
        this.audioCache = this.audioCache.slice(3200);

        const params = {
          TaskId: this.sessionId,
          RequestId: Date.now().toString(),
          Data: chunkToSend.toString('base64'),
          DataLen: chunkToSend.length
        };

        const response = await this.client.DescribeAsyncRecognitionTasks(params);
        
        if (response.Data && response.Data.Result) {
          return {
            text: response.Data.Result,
            isFinal: response.Data.Status === 2
          };
        }
      }

      return { text: '', isFinal: false };
    } catch (error) {
      console.error('Failed to send audio chunk:', error);
      return { text: '', isFinal: false };
    }
  }

  async endSession() {
    if (this.sessionId) {
      try {
        if (this.audioCache.length > 0) {
          await this.sendAudioChunk(Buffer.alloc(0));
        }
        
        this.sessionId = null;
        this.audioCache = Buffer.alloc(0);
      } catch (error) {
        console.error('Failed to end ASR session:', error);
      }
    }
  }
}

module.exports = ASRService;