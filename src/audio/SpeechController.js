/**
 * 免费语音交互控制器（整合“听 ASR”与“说 TTS”）
 * - 听：优先使用浏览器原生 Web Speech API；不支持或失败时自动回退至 MediaRecorder + /api/asr 免费云端识别。
 * - 说：支持 Edge TTS 中文萌音 MP3（带 AnalyserNode 实时口型同步）与浏览器原生 speechSynthesis 双栈降级。
 * - 防回声：机器人说话前会自动中止当前收音。
 */
export class SpeechController {
  /**
   * 初始化语音控制器与外部状态回调
   * @param {object} callbacks 回调集合
   * @param {(text: string, isFinal: boolean) => void} [callbacks.onTranscript] 实时/最终识别文本回调
   * @param {(listening: boolean) => void} [callbacks.onListeningChange] 聆听状态变化回调
   * @param {(speaking: boolean) => void} [callbacks.onSpeakingChange] 说话状态变化回调
   * @param {(level: number) => void} [callbacks.onMouthLevel] 口型音量实时回调（0~1）
   * @param {(msg: string) => void} [callbacks.onNotice] 轻提示回调
   */
  constructor(callbacks = {}) {
    this.onTranscript = callbacks.onTranscript || (() => {});
    this.onListeningChange = callbacks.onListeningChange || (() => {});
    this.onSpeakingChange = callbacks.onSpeakingChange || (() => {});
    this.onMouthLevel = callbacks.onMouthLevel || (() => {});
    this.onNotice = callbacks.onNotice || (() => {});

    this.listening = false;
    this.speaking = false;
    this.muted = false;

    this.recognition = null;
    this.mediaRecorder = null;
    this.mediaStream = null;
    this.recordChunks = [];

    this.currentAudio = null;
    this.currentAudioUrl = null;
    this.audioCtx = null;
    this.analyser = null;
    this.mouthRafId = 0;
    this.mouthSimTimer = null;
    this.ttsAbort = null;
  }

  /**
   * 设置是否静音（静音时不发声，仅短暂模拟口型）
   * @param {boolean} muted 是否静音
   */
  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopSpeaking();
    }
  }

  /**
   * 检测当前浏览器是否支持 Web Speech 语音识别
   * @returns {boolean} 是否支持
   */
  hasBrowserAsr() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  /**
   * 开始语音识别（听）
   * @param {object} settings 当前语音设置
   * @param {string} settings.asrProvider auto|browser|siliconflow|groq
   * @param {string} settings.asrApiKey 可选云端 ASR Key
   * @param {string} settings.llmProvider LLM 服务商（用于硅基流动复用 Key）
   * @param {string} settings.llmApiKey LLM Key（用于硅基流动复用）
   */
  async startListening(settings) {
    this.stopSpeaking();
    if (this.listening) {
      this.stopListening();
      return;
    }

    const mode = settings.asrProvider || 'auto';
    if (mode === 'siliconflow' || mode === 'groq') {
      await this.startCloudRecording(mode, settings);
      return;
    }

    if (this.hasBrowserAsr()) {
      this.startBrowserAsr(mode === 'auto', settings);
      return;
    }

    if (mode === 'auto') {
      this.onNotice('当前浏览器不支持原生识别，尝试切换录音识别…');
      await this.startCloudRecording('siliconflow', settings);
    } else {
      this.onNotice('当前浏览器不支持 Web Speech 识别，请改用打字或切换云端免费 ASR');
    }
  }

  /**
   * 启动浏览器原生 Web Speech API 中文识别
   * @param {boolean} allowFallback 失败时是否自动回退云端录音
   * @param {object} settings 用户设置
   */
  startBrowserAsr(allowFallback, settings) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = 'zh-CN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = '';
    let fallbackTriggered = false;

    rec.onstart = () => {
      this.listening = true;
      this.onListeningChange(true);
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalText += chunk;
        } else {
          interim += chunk;
        }
      }
      const display = (finalText + interim).trim();
      if (display) {
        this.onTranscript(display, false);
      }
    };

    rec.onerror = (event) => {
      const code = event?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        this.onNotice('麦克风权限被拒绝，请在浏览器地址栏允许访问（需 HTTPS 或 localhost）');
        return;
      }
      if (code === 'network' && allowFallback && !fallbackTriggered) {
        fallbackTriggered = true;
        this.stopListening();
        this.onNotice('浏览器语音服务连不上，自动切换录音识别…');
        this.startCloudRecording('siliconflow', settings);
        return;
      }
      if (code && code !== 'no-speech' && code !== 'aborted') {
        this.onNotice(`语音识别提示：${code}，也可点「打字」交流`);
      }
    };

    rec.onend = () => {
      const wasFallback = fallbackTriggered;
      this.recognition = null;
      this.listening = false;
      this.onListeningChange(false);
      if (!wasFallback && finalText.trim()) {
        this.onTranscript(finalText.trim(), true);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this.listening = false;
      this.onListeningChange(false);
      this.onNotice('无法启动麦克风，请稍后再试或使用打字输入');
    }
  }

  /**
   * 启动 MediaRecorder 录音，停止后提交给后端 /api/asr 免费识别
   * @param {'siliconflow'|'groq'} provider 云端识别提供商
   * @param {object} settings 用户设置
   */
  async startCloudRecording(provider, settings) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.onNotice('当前浏览器环境不支持麦克风录音（需 HTTPS 或 localhost）');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      this.mediaStream = stream;
      this.recordChunks = [];

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordChunks.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        this.releaseMediaStream();
        this.listening = false;
        this.onListeningChange(false);

        if (this.recordChunks.length === 0) return;
        const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(this.recordChunks, { type: mimeType });
        this.recordChunks = [];

        this.onTranscript('正在识别你说的话…', false);
        const form = new FormData();
        form.append('audio', blob, 'speech.webm');
        form.append('provider', provider);

        const reusedKey =
          settings.asrApiKey || (provider === 'siliconflow' && settings.llmProvider === 'siliconflow' ? settings.llmApiKey : '');
        if (reusedKey) {
          form.append('apiKey', reusedKey);
        }

        try {
          const resp = await fetch('/api/asr', { method: 'POST', body: form });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            this.onTranscript('', false);
            this.onNotice(data?.error || '云端语音识别失败，可先使用打字输入');
            return;
          }
          const text = String(data?.text || '').trim();
          if (text) {
            this.onTranscript(text, true);
          } else {
            this.onTranscript('', false);
            this.onNotice('没听清楚呢，再说一遍好不好？');
          }
        } catch {
          this.onTranscript('', false);
          this.onNotice('语音识别网络异常，可先用打字交流');
        }
      };

      this.mediaRecorder = recorder;
      recorder.start();
      this.listening = true;
      this.onListeningChange(true);
      this.onTranscript('正在聆听…说完再点一次麦克风按钮', false);
    } catch {
      this.releaseMediaStream();
      this.listening = false;
      this.onListeningChange(false);
      this.onNotice('麦克风打开失败，请确认使用 HTTPS/localhost 并已授予权限');
    }
  }

  /**
   * 释放麦克风媒体流轨道
   */
  releaseMediaStream() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
  }

  /**
   * 停止当前语音识别或录音
   */
  stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // 忽略重复停止
      }
      this.recognition = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        this.releaseMediaStream();
      }
      this.mediaRecorder = null;
      return;
    }
    this.releaseMediaStream();
    if (this.listening) {
      this.listening = false;
      this.onListeningChange(false);
    }
  }

  /**
   * 播报机器人回复语音（说），自动防回声并驱动 3D 口型
   * @param {string} text 待朗读文本
   * @param {object} settings 语音设置（ttsProvider, ttsVoice）
   */
  async speak(text, settings = {}) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return;

    this.stopListening();
    this.stopSpeaking();

    if (this.muted) {
      return;
    }

    const provider = settings.ttsProvider || 'edge';
    if (provider === 'edge') {
      const ok = await this.speakViaEdgeTts(cleanText, settings.ttsVoice || 'zh-CN-XiaoyiNeural');
      if (ok) return;
    }

    this.speakViaBrowser(cleanText);
  }

  /**
   * 调用后端 /api/tts 获取免费 Edge TTS MP3 并用 Web Audio AnalyserNode 驱动精准口型
   * @param {string} text 文本
   * @param {string} voice 音色
   * @returns {Promise<boolean>} 是否成功播报
   */
  async speakViaEdgeTts(text, voice) {
    const controller = new AbortController();
    this.ttsAbort = controller;

    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice }),
        signal: controller.signal
      });
      if (!resp.ok) {
        return false;
      }
      const blob = await resp.blob();
      if (blob.size < 256 || controller.signal.aborted) {
        return false;
      }

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.playsInline = true;
      this.currentAudio = audio;
      this.currentAudioUrl = url;

      this.speaking = true;
      this.onSpeakingChange(true);

      // 尝试接入 AnalyserNode 获取实时音量以同步嘴巴开合
      let useAnalyser = false;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!this.audioCtx) this.audioCtx = new AudioCtx();
          if (this.audioCtx.state === 'suspended') {
            await this.audioCtx.resume().catch(() => {});
          }
          const src = this.audioCtx.createMediaElementSource(audio);
          const analyser = this.audioCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          analyser.connect(this.audioCtx.destination);
          this.analyser = analyser;
          useAnalyser = true;
        }
      } catch {
        useAnalyser = false;
      }

      if (useAnalyser) {
        const data = new Uint8Array(this.analyser.frequencyBinCount);
        const pump = () => {
          if (!this.speaking || !this.analyser) return;
          this.analyser.getByteFrequencyData(data);
          let sum = 0;
          const bins = Math.min(24, data.length);
          for (let i = 0; i < bins; i++) sum += data[i];
          const avg = sum / bins / 255;
          this.onMouthLevel(Math.min(1, avg * 2.4));
          this.mouthRafId = requestAnimationFrame(pump);
        };
        this.mouthRafId = requestAnimationFrame(pump);
      } else {
        this.startSimulatedMouth();
      }

      await new Promise((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });

      return true;
    } catch {
      return false;
    } finally {
      this.ttsAbort = null;
      this.cleanupCurrentAudio();
      if (this.speaking) {
        this.speaking = false;
        this.onMouthLevel(0);
        this.onSpeakingChange(false);
      }
    }
  }

  /**
   * 降级方案：使用浏览器原生 speechSynthesis 朗读（呆萌 Q 版机器人音调）
   * @param {string} text 待朗读文本
   */
  speakViaBrowser(text) {
    if (!('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.08;
      utter.pitch = 1.28;

      const voices = window.speechSynthesis.getVoices() || [];
      const zhVoice =
        voices.find((v) => /zh[-_]?CN/i.test(v.lang) && /xiaoyi|xiaoxiao|female|女/i.test(v.name)) ||
        voices.find((v) => /zh[-_]?CN/i.test(v.lang)) ||
        voices.find((v) => /^zh/i.test(v.lang));
      if (zhVoice) utter.voice = zhVoice;

      utter.onstart = () => {
        this.speaking = true;
        this.onSpeakingChange(true);
        this.startSimulatedMouth();
      };

      const finish = () => {
        this.stopSimulatedMouth();
        this.speaking = false;
        this.onMouthLevel(0);
        this.onSpeakingChange(false);
      };
      utter.onend = finish;
      utter.onerror = finish;

      window.speechSynthesis.speak(utter);
    } catch {
      this.onSpeakingChange(false);
    }
  }

  /**
   * 在浏览器原生 TTS 或无 AnalyserNode 时模拟自然说话口型起伏
   */
  startSimulatedMouth() {
    this.stopSimulatedMouth();
    let phase = 0;
    this.mouthSimTimer = setInterval(() => {
      phase += 0.7;
      const lvl = 0.25 + Math.abs(Math.sin(phase)) * 0.65;
      this.onMouthLevel(lvl);
    }, 90);
  }

  /**
   * 停止口型模拟定时器
   */
  stopSimulatedMouth() {
    if (this.mouthSimTimer) {
      clearInterval(this.mouthSimTimer);
      this.mouthSimTimer = null;
    }
  }

  /**
   * 回收当前音频播放资源与 URL 对象
   */
  cleanupCurrentAudio() {
    if (this.mouthRafId) {
      cancelAnimationFrame(this.mouthRafId);
      this.mouthRafId = 0;
    }
    this.stopSimulatedMouth();
    this.analyser = null;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // 忽略清理异常
      }
      this.currentAudio = null;
    }
    if (this.currentAudioUrl) {
      URL.revokeObjectURL(this.currentAudioUrl);
      this.currentAudioUrl = null;
    }
  }

  /**
   * 立即打断当前语音播放
   */
  stopSpeaking() {
    if (this.ttsAbort) {
      this.ttsAbort.abort();
      this.ttsAbort = null;
    }
    this.cleanupCurrentAudio();
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // 忽略取消异常
      }
    }
    if (this.speaking) {
      this.speaking = false;
      this.onMouthLevel(0);
      this.onSpeakingChange(false);
    }
  }
}
