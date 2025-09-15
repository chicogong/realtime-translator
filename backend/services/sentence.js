class SentenceSegmenter {
  constructor() {
    this.sentenceEnders = /[。！？.!?]/;
    this.chineseSentenceEnders = /[。！？]/;
    this.englishSentenceEnders = /[.!?]/;
    this.pauseWords = /[，、,;；:：]/;
    
    this.maxSentenceLength = 100;
    this.minSentenceLength = 3;
    
    this.lastSegmentTime = Date.now();
    this.silenceThreshold = 800;
    
    this.buffer = '';
  }

  segment(text, forceFinal = false) {
    const result = {
      complete: [],
      incomplete: ''
    };

    if (!text) {
      return result;
    }

    this.buffer = text;
    
    const sentences = this.extractSentences(this.buffer);
    result.complete = sentences.complete;
    result.incomplete = sentences.incomplete;

    if (forceFinal && result.incomplete) {
      result.complete.push(result.incomplete);
      result.incomplete = '';
    } else if (this.shouldForceSegment(result.incomplete)) {
      result.complete.push(result.incomplete);
      result.incomplete = '';
    }

    this.lastSegmentTime = Date.now();
    
    return result;
  }

  extractSentences(text) {
    const result = {
      complete: [],
      incomplete: ''
    };

    let currentPos = 0;
    let lastSentenceEnd = 0;

    while (currentPos < text.length) {
      const char = text[currentPos];
      
      if (this.sentenceEnders.test(char)) {
        const sentence = text.substring(lastSentenceEnd, currentPos + 1).trim();
        
        if (sentence.length >= this.minSentenceLength) {
          result.complete.push(sentence);
          lastSentenceEnd = currentPos + 1;
        }
      }
      
      currentPos++;
    }

    if (lastSentenceEnd < text.length) {
      result.incomplete = text.substring(lastSentenceEnd).trim();
    }

    const processedComplete = [];
    for (const sentence of result.complete) {
      const subSentences = this.checkForSubSentences(sentence);
      processedComplete.push(...subSentences);
    }
    result.complete = processedComplete;

    return result;
  }

  checkForSubSentences(sentence) {
    if (sentence.length <= this.maxSentenceLength) {
      return [sentence];
    }

    const subSentences = [];
    let currentSubSentence = '';
    const parts = sentence.split(this.pauseWords);

    for (const part of parts) {
      if (!part) continue;
      
      if (currentSubSentence.length + part.length > this.maxSentenceLength) {
        if (currentSubSentence) {
          subSentences.push(currentSubSentence.trim());
        }
        currentSubSentence = part;
      } else {
        currentSubSentence += (currentSubSentence ? '，' : '') + part;
      }
    }

    if (currentSubSentence) {
      subSentences.push(currentSubSentence.trim());
    }

    return subSentences.length > 0 ? subSentences : [sentence];
  }

  shouldForceSegment(text) {
    if (!text) return false;

    const timeSinceLastSegment = Date.now() - this.lastSegmentTime;
    if (timeSinceLastSegment > this.silenceThreshold && text.length > this.minSentenceLength) {
      return true;
    }

    if (text.length > this.maxSentenceLength) {
      return true;
    }

    if (this.pauseWords.test(text[text.length - 1]) && text.length > 20) {
      return true;
    }

    const lastWord = this.extractLastWord(text);
    if (this.isCompletePhraseEnding(lastWord)) {
      return true;
    }

    return false;
  }

  extractLastWord(text) {
    const words = text.trim().split(/\s+/);
    return words[words.length - 1] || '';
  }

  isCompletePhraseEnding(word) {
    const phraseEndings = [
      '了', '的', '吗', '吧', '呢', '啊', '呀', '哦', '啦',
      'です', 'ます', 'でした', 'ました',
      'right', 'okay', 'ok', 'thanks', 'please', 'yes', 'no'
    ];

    return phraseEndings.some(ending => 
      word.toLowerCase().endsWith(ending)
    );
  }

  detectLanguage(text) {
    const chinesePattern = /[\u4e00-\u9fa5]/;
    const japanesePattern = /[\u3040-\u309f\u30a0-\u30ff]/;
    const koreanPattern = /[\uac00-\ud7af]/;
    
    if (chinesePattern.test(text)) return 'zh';
    if (japanesePattern.test(text)) return 'ja';
    if (koreanPattern.test(text)) return 'ko';
    
    return 'en';
  }

  reset() {
    this.buffer = '';
    this.lastSegmentTime = Date.now();
  }
}

module.exports = SentenceSegmenter;