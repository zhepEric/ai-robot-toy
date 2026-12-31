/**
 * 纯 Web Audio API 零素材音效与跳舞律动 BGM 合成器
 * 负责生成触碰交互音效（摸头、戳肚、摔倒、生气、招手、唤醒）及 4 套跳舞循环节奏。
 */
export class SoundFX {
  /**
   * 初始化音效合成器状态
   */
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmActive = false;
  }

  /**
   * 解锁并初始化 AudioContext（必须在用户点击/触摸事件内调用）
   */
  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * 返回当前可复用的 AudioContext 实例
   * @returns {AudioContext | null} 音频上下文
   */
  getContext() {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * 设置静音状态，静音时同时停止跳舞背景节奏
   * @param {boolean} muted 是否静音
   */
  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopDanceBgm();
    }
  }

  /**
   * 播放单个音调滑音辅助方法
   * @param {object} opts 音调参数
   */
  playTone({ freq = 440, endFreq = null, duration = 0.14, type = 'sine', gain = 0.14, delay = 0 }) {
    const ctx = this.getContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + duration);
    }
    vol.gain.setValueAtTime(0.0001, start);
    vol.gain.linearRampToValueAtTime(gain, start + 0.015);
    vol.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /**
   * 播放指定类型的触碰或状态反馈音效
   * @param {'wake'|'pet'|'poke'|'fall'|'angry'|'wave'|'dizzy'|'shy'|'click'} name 音效名称
   */
  play(name) {
    if (this.muted) return;
    switch (name) {
      case 'wake':
        this.playTone({ freq: 523.25, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0 });
        this.playTone({ freq: 659.25, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0.09 });
        this.playTone({ freq: 783.99, duration: 0.22, type: 'sine', gain: 0.14, delay: 0.18 });
        break;
      case 'pet':
        this.playTone({ freq: 660, endFreq: 880, duration: 0.15, type: 'sine', gain: 0.1, delay: 0 });
        this.playTone({ freq: 880, endFreq: 1175, duration: 0.18, type: 'sine', gain: 0.1, delay: 0.11 });
        break;
      case 'poke':
        this.playTone({ freq: 320, endFreq: 690, duration: 0.12, type: 'triangle', gain: 0.13 });
        break;
      case 'fall':
        this.playTone({ freq: 620, endFreq: 140, duration: 0.34, type: 'sawtooth', gain: 0.08 });
        this.playTone({ freq: 110, endFreq: 55, duration: 0.18, type: 'square', gain: 0.09, delay: 0.32 });
        break;
      case 'angry':
        this.playTone({ freq: 240, endFreq: 180, duration: 0.12, type: 'square', gain: 0.07, delay: 0 });
        this.playTone({ freq: 210, endFreq: 150, duration: 0.15, type: 'square', gain: 0.07, delay: 0.13 });
        break;
      case 'dizzy':
        for (let i = 0; i < 4; i++) {
          this.playTone({
            freq: 520 + (i % 2 === 0 ? 180 : -110),
            endFreq: 420 + (i % 2 === 0 ? -90 : 190),
            duration: 0.13,
            type: 'sine',
            gain: 0.08,
            delay: i * 0.11
          });
        }
        break;
      case 'shy':
        this.playTone({ freq: 740, endFreq: 620, duration: 0.12, type: 'sine', gain: 0.09 });
        this.playTone({ freq: 660, endFreq: 990, duration: 0.16, type: 'sine', gain: 0.09, delay: 0.12 });
        break;
      case 'wave':
        this.playTone({ freq: 587, endFreq: 784, duration: 0.1, type: 'triangle', gain: 0.1 });
        break;
      default:
        this.playTone({ freq: 520, duration: 0.07, type: 'sine', gain: 0.07 });
        break;
    }
  }

  /**
   * 开启与舞蹈动作风格匹配的轻快循环背景节奏（Chiptune/Funky）
   * @param {string} style 舞蹈动作标识
   */
  startDanceBgm(style = 'dance_happy') {
    this.stopDanceBgm();
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.bgmActive = true;
    this.bgmStep = 0;

    const presets = {
      mj: {
        bpm: 117,
        bass: [123.5, 0, 138.6, 146.8, 123.5, 0, 164.8, 146.8],
        lead: [493.9, 0, 587.3, 659.3, 0, 587.3, 493.9, 440],
        wave: 'sawtooth'
      },
      epic: {
        bpm: 108,
        bass: [110, 110, 130.8, 146.8, 164.8, 146.8, 130.8, 110],
        lead: [440, 0, 523.3, 659.3, 784, 0, 659.3, 523.3],
        wave: 'triangle'
      },
      dance_disco: { bpm: 126, bass: [130.8, 130.8, 164.8, 196, 174.6, 174.6, 196, 146.8], lead: [523.3, 0, 659.3, 784, 659.3, 0, 784, 880], wave: 'triangle' },
      dance_robot: { bpm: 118, bass: [110, 0, 110, 146.8, 130.8, 0, 123.5, 98], lead: [440, 0, 523.3, 440, 659.3, 0, 587.3, 440], wave: 'square' },
      dance_happy: { bpm: 132, bass: [146.8, 146.8, 196, 196, 220, 220, 196, 164.8], lead: [587.3, 740, 880, 0, 784, 740, 659.3, 587.3], wave: 'triangle' },
      dance_spin: { bpm: 138, bass: [164.8, 196, 220, 261.6, 220, 196, 164.8, 146.8], lead: [659.3, 784, 987.8, 1046.5, 987.8, 784, 659.3, 587.3], wave: 'sine' }
    };
    const keyMap = {
      disco: 'dance_disco',
      robot: 'dance_robot',
      happy: 'dance_happy',
      spin: 'dance_spin'
    };
    const p = presets[style] || presets[keyMap[style]] || presets.dance_happy;
    const stepMs = (60 / p.bpm / 2) * 1000;

    const tick = () => {
      if (!this.bgmActive || this.muted) return;
      const i = this.bgmStep % 8;
      // 轻柔低频鼓点
      if (i % 2 === 0) {
        this.playTone({ freq: 135, endFreq: 48, duration: 0.11, type: 'sine', gain: 0.11 });
      }
      // 贝斯线
      const b = p.bass[i];
      if (b > 0) {
        this.playTone({ freq: b, duration: 0.15, type: 'triangle', gain: 0.055 });
      }
      // 俏皮旋律音
      const l = p.lead[i];
      if (l > 0) {
        this.playTone({ freq: l, duration: 0.12, type: p.wave, gain: 0.032 });
      }
      this.bgmStep += 1;
    };

    tick();
    this.bgmTimer = setInterval(tick, stepMs);
  }

  /**
   * 停止跳舞背景节奏
   */
  stopDanceBgm() {
    this.bgmActive = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
