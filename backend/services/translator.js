const OpenAI = require('openai');
const axios = require('axios');

class TranslatorService {
  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
    });
    
    this.translationCache = new Map();
    this.cacheMaxSize = 1000;
  }

  async translate(text, sourceLanguage, targetLanguage) {
    if (!text || !text.trim()) {
      return '';
    }

    const cacheKey = `${sourceLanguage}-${targetLanguage}-${text}`;
    if (this.translationCache.has(cacheKey)) {
      return this.translationCache.get(cacheKey);
    }

    try {
      const languageNames = {
        'zh-CN': 'Chinese',
        'en-US': 'English',
        'ja-JP': 'Japanese',
        'ko-KR': 'Korean',
        'es-ES': 'Spanish',
        'fr-FR': 'French',
        'de-DE': 'German',
        'ru-RU': 'Russian',
        'ar-SA': 'Arabic',
        'pt-BR': 'Portuguese'
      };

      const sourceLang = languageNames[sourceLanguage] || 'Chinese';
      const targetLang = languageNames[targetLanguage] || 'English';

      const systemPrompt = `You are a professional translator. Translate the following text from ${sourceLang} to ${targetLang}. 
Maintain the original meaning and tone. Only return the translated text without any explanations or notes.
If the text contains technical terms, preserve their accuracy.
For informal speech, maintain the conversational tone.`;

      const response = await this.openai.chat.completions.create({
        model: process.env.TRANSLATION_MODEL || 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: text }
        ],
        temperature: 0.3,
        max_tokens: 500,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0
      });

      const translation = response.choices[0].message.content.trim();
      
      this.addToCache(cacheKey, translation);
      
      return translation;
    } catch (error) {
      console.error('Translation error:', error);
      
      return this.fallbackTranslation(text, sourceLanguage, targetLanguage);
    }
  }

  async fallbackTranslation(text, sourceLanguage, targetLanguage) {
    try {
      if (process.env.BACKUP_TRANSLATION_API) {
        const response = await axios.post(process.env.BACKUP_TRANSLATION_API, {
          text,
          source: sourceLanguage,
          target: targetLanguage
        }, {
          headers: {
            'Authorization': `Bearer ${process.env.BACKUP_TRANSLATION_KEY}`,
            'Content-Type': 'application/json'
          }
        });

        return response.data.translation || text;
      }
    } catch (error) {
      console.error('Fallback translation error:', error);
    }

    return text;
  }

  addToCache(key, value) {
    if (this.translationCache.size >= this.cacheMaxSize) {
      const firstKey = this.translationCache.keys().next().value;
      this.translationCache.delete(firstKey);
    }
    
    this.translationCache.set(key, value);
  }

  async batchTranslate(texts, sourceLanguage, targetLanguage) {
    const translations = [];
    
    for (const text of texts) {
      const translation = await this.translate(text, sourceLanguage, targetLanguage);
      translations.push(translation);
    }
    
    return translations;
  }

  detectLanguage(text) {
    const patterns = {
      'zh-CN': /[\u4e00-\u9fa5]/,
      'ja-JP': /[\u3040-\u309f\u30a0-\u30ff]/,
      'ko-KR': /[\uac00-\ud7af]/,
      'ar-SA': /[\u0600-\u06ff]/,
      'ru-RU': /[\u0400-\u04ff]/
    };

    for (const [lang, pattern] of Object.entries(patterns)) {
      if (pattern.test(text)) {
        return lang;
      }
    }

    return 'en-US';
  }

  clearCache() {
    this.translationCache.clear();
  }
}

module.exports = TranslatorService;