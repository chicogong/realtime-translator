// WebSocket Handler
class WebSocketHandler {
    constructor(app) {
        this.app = app;
        this.socket = null;
        this.connected = false;
    }

    async connect() {
        return new Promise((resolve, reject) => {
            this.socket = io('/', {
                transports: ['websocket'],
                reconnection: true
            });

            this.socket.on('connect', () => {
                this.connected = true;
                this.updateConnectionStatus(true);
                this.sendConfig();
                resolve();
            });

            this.socket.on('disconnect', () => {
                this.connected = false;
                this.updateConnectionStatus(false);
            });

            this.socket.on('transcription', (data) => {
                this.app.onTranscription(data);
            });

            this.socket.on('translation', (data) => {
                this.app.onTranslation(data);
            });

            this.socket.on('audio-output', (data) => {
                this.app.onAudioOutput(data);
            });

            setTimeout(() => {
                if (!this.connected) {
                    reject(new Error('Connection timeout'));
                }
            }, 5000);
        });
    }

    sendConfig() {
        if (!this.connected) return;
        this.socket.emit('config', {
            sourceLanguage: this.app.config.sourceLanguage,
            targetLanguage: this.app.config.targetLanguage,
            mode: this.app.config.mode
        });
    }

    updateConfig(config) {
        this.sendConfig();
    }

    sendAudioData(audioData) {
        console.log('WebSocket发送音频数据:', audioData.length, 'bytes');
        if (!this.connected) {
            console.log('WebSocket未连接，无法发送音频数据');
            return;
        }
        this.socket.emit('audio-stream', audioData);
        console.log('音频数据已发送到服务器');
    }

    startRecording() {
        if (!this.connected) return;
        this.socket.emit('start-recording');
    }

    stopRecording() {
        if (!this.connected) return;
        this.socket.emit('stop-recording');
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
        }
    }

    updateConnectionStatus(connected) {
        const statusDot = document.getElementById('statusDot');
        const statusText = document.getElementById('statusText');
        
        if (connected) {
            statusDot.classList.add('connected');
            statusText.textContent = '已连接';
        } else {
            statusDot.classList.remove('connected');
            statusText.textContent = '未连接';
        }
    }
}

// Audio Handler
class AudioHandler {
    constructor(app) {
        this.app = app;
        this.audioContext = null;
        this.mediaStream = null;
        this.mediaRecorder = null;
        this.isRecording = false;
        this.audioQueue = [];
        this.currentAudio = null;
        this.volume = 0.8;
        this.muted = false;
        this.paused = false;
    }

    async init() {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
                sampleRate: 16000
            }
        });
    }

    async startRecording() {
        console.log('AudioHandler.startRecording 开始');
        if (this.isRecording) return;
        
        this.isRecording = true;
        console.log('设置 isRecording = true');
        
        const options = {
            mimeType: 'audio/webm;codecs=opus',
            audioBitsPerSecond: 128000
        };

        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options.mimeType = 'audio/webm';
            console.log('使用备用音频格式: audio/webm');
        }

        this.mediaRecorder = new MediaRecorder(this.mediaStream, options);
        console.log('MediaRecorder 创建成功');
        
        this.mediaRecorder.ondataavailable = async (event) => {
            console.log('收到音频数据:', event.data.size, 'bytes');
            if (event.data.size > 0) {
                try {
                    const audioData = await this.convertToWav(event.data);
                    console.log('音频转换成功，发送到WebSocket');
                    this.app.wsHandler.sendAudioData(audioData);
                } catch (error) {
                    console.log('音频转换失败，使用备用方法:', error.message);
                    const rawData = new Uint8Array(await event.data.arrayBuffer());
                    const simpleWav = this.createSimpleWav(rawData);
                    this.app.wsHandler.sendAudioData(simpleWav);
                }
            }
        };

        this.mediaRecorder.start(200);
        console.log('MediaRecorder 开始录制，每200ms输出一次数据');
    }

    stopRecording() {
        console.log('AudioHandler.stopRecording 开始');
        if (!this.isRecording) return;
        
        this.isRecording = false;
        console.log('设置 isRecording = false');
        
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            console.log('停止 MediaRecorder');
            this.mediaRecorder.stop();
        }
    }

    async convertToWav(blob) {
        const arrayBuffer = await blob.arrayBuffer();
        const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
        
        const targetSampleRate = 16000;
        const resampledBuffer = this.resampleAudioBuffer(audioBuffer, targetSampleRate);
        
        const length = resampledBuffer.length * 2;
        const buffer = new ArrayBuffer(44 + length);
        const view = new DataView(buffer);
        
        const writeString = (offset, string) => {
            for (let i = 0; i < string.length; i++) {
                view.setUint8(offset + i, string.charCodeAt(i));
            }
        };
        
        writeString(0, 'RIFF');
        view.setUint32(4, 36 + length, true);
        writeString(8, 'WAVE');
        writeString(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, targetSampleRate, true);
        view.setUint32(28, targetSampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeString(36, 'data');
        view.setUint32(40, length, true);
        
        let offset = 44;
        for (let i = 0; i < resampledBuffer.length; i++) {
            const sample = Math.max(-1, Math.min(1, resampledBuffer[i]));
            view.setInt16(offset, sample * 0x7FFF, true);
            offset += 2;
        }
        
        return new Uint8Array(buffer);
    }

    createSimpleWav(rawData) {
        const sampleRate = 16000;
        const dataSize = rawData.length;
        const buffer = new ArrayBuffer(44 + dataSize);
        const view = new DataView(buffer);
        
        const writeString = (offset, string) => {
            for (let i = 0; i < string.length; i++) {
                view.setUint8(offset + i, string.charCodeAt(i));
            }
        };
        
        writeString(0, 'RIFF');
        view.setUint32(4, 36 + dataSize, true);
        writeString(8, 'WAVE');
        writeString(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeString(36, 'data');
        view.setUint32(40, dataSize, true);
        
        const targetView = new Uint8Array(buffer);
        for (let i = 0; i < dataSize && i < rawData.length; i++) {
            targetView[44 + i] = rawData[i];
        }
        
        return new Uint8Array(buffer);
    }

    resampleAudioBuffer(audioBuffer, targetSampleRate) {
        const sourceSampleRate = audioBuffer.sampleRate;
        const sourceLength = audioBuffer.length;
        const targetLength = Math.round(sourceLength * targetSampleRate / sourceSampleRate);
        
        const sourceData = audioBuffer.getChannelData(0);
        const targetData = new Float32Array(targetLength);
        
        for (let i = 0; i < targetLength; i++) {
            const sourceIndex = i * sourceLength / targetLength;
            const index = Math.floor(sourceIndex);
            const fraction = sourceIndex - index;
            
            if (index + 1 < sourceLength) {
                targetData[i] = sourceData[index] * (1 - fraction) + sourceData[index + 1] * fraction;
            } else {
                targetData[i] = sourceData[index] || 0;
            }
        }
        
        return targetData;
    }

    async playAudio(url) {
        if (this.muted || this.paused) return;
        
        this.audioQueue.push(url);
        this.app.updateAudioQueue(this.audioQueue.length);
        
        if (!this.currentAudio) {
            this.playNextAudio();
        }
    }

    async playNextAudio() {
        if (this.audioQueue.length === 0) {
            this.currentAudio = null;
            this.app.updateAudioQueue(0);
            return;
        }
        
        const url = this.audioQueue.shift();
        this.app.updateAudioQueue(this.audioQueue.length);
        
        try {
            this.currentAudio = new Audio(url);
            this.currentAudio.volume = this.volume;
            
            this.currentAudio.addEventListener('ended', () => {
                this.playNextAudio();
            });
            
            await this.currentAudio.play();
        } catch (error) {
            this.playNextAudio();
        }
    }

    setVolume(volume) {
        this.volume = Math.max(0, Math.min(1, volume));
        if (this.currentAudio) {
            this.currentAudio.volume = this.volume;
        }
    }

    setMuted(muted) {
        this.muted = muted;
        if (muted && this.currentAudio) {
            this.currentAudio.pause();
            this.currentAudio = null;
            this.audioQueue = [];
            this.app.updateAudioQueue(0);
        }
    }

    setPaused(paused) {
        this.paused = paused;
    }

    setMode(mode) {
        // Mode switching logic
    }

    destroy() {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        }
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach(track => track.stop());
        }
        if (this.audioContext) {
            this.audioContext.close();
        }
        if (this.currentAudio) {
            this.currentAudio.pause();
        }
    }
}

// UI Handler
class UIHandler {
    constructor(app) {
        this.app = app;
        this.messageHistory = [];
        this.maxHistoryItems = 50;
    }

    init() {
        this.updateStats(this.app.stats);
    }

    setRecordingState(isRecording) {
        const recordBtn = document.getElementById('recordBtn');
        const recordText = recordBtn.querySelector('.record-text');
        
        if (isRecording) {
            recordBtn.classList.add('recording');
            recordText.textContent = '正在录音...';
        } else {
            recordBtn.classList.remove('recording');
            recordText.textContent = '按住说话';
        }
    }

    updateTranscription(text, isFinal) {
        const currentTextEl = document.getElementById('currentText');
        currentTextEl.textContent = text;
        
        if (isFinal) {
            setTimeout(() => {
                currentTextEl.textContent = '';
            }, 2000);
        }
    }

    addMessage(original, translated, timestamp) {
        const message = { original, translated, timestamp: timestamp || Date.now() };
        
        this.messageHistory.unshift(message);
        
        if (this.messageHistory.length > this.maxHistoryItems) {
            this.messageHistory.pop();
        }
        
        this.renderHistory();
    }

    renderHistory() {
        const historyEl = document.getElementById('conversationHistory');
        historyEl.innerHTML = '';
        
        this.messageHistory.forEach(message => {
            const messageEl = document.createElement('div');
            messageEl.className = 'message-item';
            messageEl.innerHTML = `
                <div class="message-original">${message.original}</div>
                <div class="message-translation">${message.translated}</div>
                <div class="message-time">${this.formatTime(message.timestamp)}</div>
            `;
            historyEl.appendChild(messageEl);
        });
    }

    clearHistory() {
        this.messageHistory = [];
        this.renderHistory();
        this.app.stats.translatedCount = 0;
        this.updateStats(this.app.stats);
    }

    updateStats(stats) {
        document.getElementById('translatedCount').textContent = stats.translatedCount;
        document.getElementById('latency').textContent = `${stats.latency}ms`;
        document.getElementById('audioQueue').textContent = stats.audioQueueSize;
    }

    updateMuteButton(isMuted) {
        const muteBtn = document.getElementById('muteBtn');
        muteBtn.classList.toggle('active', isMuted);
    }

    updatePauseButton(isPaused) {
        const pauseBtn = document.getElementById('pauseBtn');
        pauseBtn.classList.toggle('active', isPaused);
    }

    formatTime(timestamp) {
        const date = new Date(timestamp);
        return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
    }
}

// Main Application
class RealtimeTranslator {
    constructor() {
        this.socket = null;
        this.audioHandler = null;
        this.wsHandler = null;
        this.uiHandler = null;
        
        this.config = {
            sourceLanguage: 'zh-CN',
            targetLanguage: 'en-US',
            mode: 'push-to-talk',
            volume: 80,
            muted: false,
            paused: false
        };

        this.stats = {
            translatedCount: 0,
            latency: 0,
            audioQueueSize: 0
        };

        this.init();
    }

    async init() {
        try {
            console.log('开始初始化应用...');
            await this.checkBrowserSupport();
            console.log('浏览器支持检查通过');
            
            await this.requestPermissions();
            console.log('麦克风权限获取成功');
            
            this.audioHandler = new AudioHandler(this);
            this.wsHandler = new WebSocketHandler(this);
            this.uiHandler = new UIHandler(this);
            console.log('处理器创建完成');
            
            await this.wsHandler.connect();
            console.log('WebSocket连接成功');
            
            await this.audioHandler.init();
            console.log('音频处理器初始化完成');
            
            this.uiHandler.init();
            console.log('UI处理器初始化完成');
            
            this.setupEventListeners();
            console.log('事件监听器设置完成');
            
            console.log('应用初始化完成！可以按空格键录音');
        } catch (error) {
            console.error('初始化错误:', error);
            this.showError('初始化失败: ' + error.message);
        }
    }

    async checkBrowserSupport() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('您的浏览器不支持音频录制功能');
        }
        if (!window.AudioContext && !window.webkitAudioContext) {
            throw new Error('您的浏览器不支持Web Audio API');
        }
        if (!window.WebSocket) {
            throw new Error('您的浏览器不支持WebSocket');
        }
    }

    async requestPermissions() {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
    }

    setupEventListeners() {
        document.getElementById('sourceLanguage').addEventListener('change', (e) => {
            this.config.sourceLanguage = e.target.value;
            this.wsHandler.updateConfig(this.config);
        });

        document.getElementById('targetLanguage').addEventListener('change', (e) => {
            this.config.targetLanguage = e.target.value;
            this.wsHandler.updateConfig(this.config);
        });

        document.getElementById('volume').addEventListener('input', (e) => {
            this.config.volume = parseInt(e.target.value);
            document.getElementById('volumeValue').textContent = `${this.config.volume}%`;
            this.audioHandler.setVolume(this.config.volume / 100);
        });

        document.getElementById('muteBtn').addEventListener('click', () => {
            this.config.muted = !this.config.muted;
            this.audioHandler.setMuted(this.config.muted);
            this.uiHandler.updateMuteButton(this.config.muted);
        });

        document.getElementById('pauseBtn').addEventListener('click', () => {
            this.config.paused = !this.config.paused;
            this.audioHandler.setPaused(this.config.paused);
            this.uiHandler.updatePauseButton(this.config.paused);
        });

        document.getElementById('clearHistory').addEventListener('click', () => {
            this.uiHandler.clearHistory();
        });

        const recordBtn = document.getElementById('recordBtn');
        recordBtn.addEventListener('mousedown', () => this.startRecording());
        recordBtn.addEventListener('mouseup', () => this.stopRecording());
        recordBtn.addEventListener('mouseleave', () => this.stopRecording());

        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && !e.repeat) {
                console.log('空格键按下，开始录音');
                e.preventDefault();
                this.startRecording();
            }
        });

        document.addEventListener('keyup', (e) => {
            if (e.code === 'Space') {
                console.log('空格键释放，停止录音');
                e.preventDefault();
                this.stopRecording();
            }
        });
    }

    startRecording() {
        console.log('startRecording 被调用');
        if (!this.audioHandler.isRecording) {
            console.log('开始录音处理流程');
            this.audioHandler.startRecording();
            this.uiHandler.setRecordingState(true);
            this.wsHandler.startRecording();
        } else {
            console.log('已经在录音中，忽略');
        }
    }

    stopRecording() {
        console.log('stopRecording 被调用');
        if (this.audioHandler.isRecording) {
            console.log('停止录音处理流程');
            this.audioHandler.stopRecording();
            this.uiHandler.setRecordingState(false);
            this.wsHandler.stopRecording();
        } else {
            console.log('当前未在录音，忽略');
        }
    }

    onTranscription(data) {
        this.uiHandler.updateTranscription(data.text, data.isFinal);
    }

    onTranslation(data) {
        this.uiHandler.addMessage(data.original, data.translated, data.timestamp);
        this.stats.translatedCount++;
        this.uiHandler.updateStats(this.stats);
    }

    onAudioOutput(data) {
        if (!this.config.muted && !this.config.paused) {
            this.audioHandler.playAudio(data.url);
        }
    }

    updateLatency(latency) {
        this.stats.latency = latency;
        this.uiHandler.updateStats(this.stats);
    }

    updateAudioQueue(size) {
        this.stats.audioQueueSize = size;
        this.uiHandler.updateStats(this.stats);
    }

    showError(message) {
        alert(message);
    }

    destroy() {
        if (this.audioHandler) {
            this.audioHandler.destroy();
        }
        if (this.wsHandler) {
            this.wsHandler.disconnect();
        }
    }
}

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
    window.translator = new RealtimeTranslator();
});