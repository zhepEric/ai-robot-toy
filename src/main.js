import './style.css';
import { SceneManager } from './scene/SceneManager.js';
import { SoundFX } from './audio/SoundFX.js';
import { SpeechController } from './audio/SpeechController.js';
import { AiClient, PROVIDER_LABELS } from './services/AiClient.js';

/** 4 套轮换预设舞蹈配置 */
const DANCE_LIST = [
  { action: 'dance_disco', emotion: 'happy', reply: '复古迪斯科走起！灯光师给星仔打满霓虹灯！' },
  { action: 'dance_robot', emotion: 'cool', reply: '咔咔咔！硬核赛博机械舞模式全开！' },
  { action: 'dance_happy', emotion: 'love', reply: '啦啦啦！开心得在屏幕里原地蹦蹦跳！' },
  { action: 'dance_spin', emotion: 'cool', reply: '看我无敌三百六十度旋转起飞！落地满分！' }
];

/** 轮换触发多关节自由编舞绝活的自然语言指令 */
const TRICK_PROMPTS = [
  '给我打一套太极拳',
  '奥特曼发射斯派修姆光线',
  '学企鹅摇摆走路',
  '拿着麦克风来一段舞台主唱 solo'
];

/** 轮换搞笑动作配置 */
const FUNNY_LIST = [
  { action: 'funny_fall', emotion: 'dizzy', reply: '哎哟喂！刚才地板太滑，摔了个四脚朝天！' },
  { action: 'funny_dizzy', emotion: 'dizzy', reply: '转晕啦转晕啦，我的眼睛变成大蚊香了！' },
  { action: 'funny_shy', emotion: 'shy', reply: '干嘛突然盯着我看，人家会害羞捂脸的嘛！' },
  { action: 'funny_angry', emotion: 'angry', reply: '哼！我要气鼓鼓地在手机里疯狂跺脚！' },
  { action: 'funny_laugh', emotion: 'happy', reply: '哈哈哈哈哈，笑到我的电池都在震动啦！' }
];

/** 各免费大模型提供商的提示文案 */
const LLM_TIPS = {
  demo: '提示：内置演示大脑免 Key，已支持迈克尔·杰克逊、太极、奥特曼光线、企鹅舞、主唱 Solo！',
  zhipu: '智谱 AI 免费模型推荐 glm-4-flash（open.bigmodel.cn），接入后任意脑洞动作都能实时编舞！',
  siliconflow: '硅基流动免费模型推荐 Qwen/Qwen2.5-7B-Instruct（cloud.siliconflow.cn），可与 ASR 共用 Key。',
  gemini: 'Google Gemini Free Tier 推荐 gemini-2.5-flash（aistudio.google.com），自由编舞效果超赞！',
  openrouter: 'OpenRouter 自动免费路由推荐 openrouter/free（openrouter.ai），需海外网络。',
  custom: '自定义 OpenAI 兼容接口，可对接阿里云百炼、火山方舟或本地 Ollama。'
};

/**
 * 星仔 Nova 3D AI 虚拟机器人前端主控制器
 * 串联多关节 3D 场景、自由关键帧编舞引擎、触屏/摇一摇交互、免费“想/听/说”与手机端 UI。
 */
class RobotApp {
  /**
   * 初始化 DOM 引用、子系统与事件绑定
   */
  constructor() {
    this.el = {
      sceneContainer: document.getElementById('scene-container'),
      statusDot: document.getElementById('status-dot'),
      moodEmoji: document.getElementById('mood-emoji'),
      moodValue: document.getElementById('mood-value'),
      providerChip: document.getElementById('provider-chip'),
      btnMute: document.getElementById('btn-mute'),
      btnSettings: document.getElementById('btn-settings'),
      toast: document.getElementById('toast'),
      perfBadge: document.getElementById('perf-badge'),
      userCaption: document.getElementById('user-caption'),
      botBubbleText: document.getElementById('bot-bubble-text'),
      btnToggleInput: document.getElementById('btn-toggle-input'),
      textForm: document.getElementById('text-form'),
      textInput: document.getElementById('text-input'),
      btnMic: document.getElementById('btn-mic'),
      micIcon: document.getElementById('mic-icon'),
      micLabel: document.getElementById('mic-label'),
      wakeOverlay: document.getElementById('wake-overlay'),
      btnWake: document.getElementById('btn-wake'),
      settingsModal: document.getElementById('settings-modal'),
      modalBackdrop: document.getElementById('modal-backdrop'),
      btnCloseSettings: document.getElementById('btn-close-settings'),
      btnSaveSettings: document.getElementById('btn-save-settings'),
      btnResetSettings: document.getElementById('btn-reset-settings'),
      setLlmProvider: document.getElementById('set-llm-provider'),
      setLlmKey: document.getElementById('set-llm-key'),
      setLlmModel: document.getElementById('set-llm-model'),
      setLlmBaseUrl: document.getElementById('set-llm-baseurl'),
      fieldLlmKey: document.getElementById('field-llm-key'),
      fieldLlmModel: document.getElementById('field-llm-model'),
      fieldLlmBaseUrl: document.getElementById('field-llm-baseurl'),
      llmProviderTip: document.getElementById('llm-provider-tip'),
      setAsrProvider: document.getElementById('set-asr-provider'),
      setAsrKey: document.getElementById('set-asr-key'),
      fieldAsrKey: document.getElementById('field-asr-key'),
      setTtsProvider: document.getElementById('set-tts-provider'),
      setTtsVoice: document.getElementById('set-tts-voice'),
      fieldTtsVoice: document.getElementById('field-tts-voice'),
      setBgmEnabled: document.getElementById('set-bgm-enabled'),
      infoHttpsUrl: document.getElementById('info-https-url'),
      infoHttpUrl: document.getElementById('info-http-url'),
      infoTtsStatus: document.getElementById('info-tts-status')
    };

    this.ai = new AiClient();
    this.sfx = new SoundFX();
    this.danceIndex = 0;
    this.trickIndex = 0;
    this.funnyIndex = 0;
    this.toastTimer = null;
    this.busyThinking = false;
    this.legFlip = false;

    this.sceneManager = new SceneManager(this.el.sceneContainer, {
      onPartTouch: (part, isSwipe) => this.handlePartTouch(part, isSwipe),
      onShake: () => this.handleShake(),
      onDanceEnd: () => {
        this.sfx.stopDanceBgm();
        this.hidePerfBadge();
      }
    });

    this.speech = new SpeechController({
      onTranscript: (text, isFinal) => this.handleTranscript(text, isFinal),
      onListeningChange: (listening) => this.updateListeningUI(listening),
      onSpeakingChange: (speaking) => this.updateSpeakingUI(speaking),
      onMouthLevel: (level) => {
        this.sceneManager.robot.face.setMouthOpen(level);
        this.sceneManager.robot.setAudioLevel(level);
      },
      onNotice: (msg) => this.showToast(msg)
    });

    this.applySettingsToUI();
    this.bindUI();
    this.refreshHealthInfo();
  }

  /**
   * 绑定界面按钮、表单、快捷动作与设置弹窗事件
   */
  bindUI() {
    this.el.btnWake.addEventListener('click', () => {
      this.sfx.unlock();
      this.el.wakeOverlay.classList.add('hidden');
      this.sfx.play('wake');
      this.performResponse({
        reply: '哈喽！我是星仔 Nova，升级了多关节自由编舞引擎！试试点「杰克逊」看我跳太空步吧！',
        emotion: 'happy',
        action: 'funny_wave',
        bgm: false
      });
    });

    this.el.btnMute.addEventListener('click', () => {
      const next = !this.ai.settings.muted;
      this.ai.saveSettings({ muted: next });
      this.applySettingsToUI();
      this.showToast(next ? '已静音' : '已开启声音');
    });

    this.el.btnSettings.addEventListener('click', () => this.openSettings());
    this.el.btnCloseSettings.addEventListener('click', () => this.closeSettings());
    this.el.modalBackdrop.addEventListener('click', () => this.closeSettings());

    this.el.setLlmProvider.addEventListener('change', () => this.syncSettingsFieldVisibility());
    this.el.setAsrProvider.addEventListener('change', () => this.syncSettingsFieldVisibility());
    this.el.setTtsProvider.addEventListener('change', () => this.syncSettingsFieldVisibility());

    this.el.btnSaveSettings.addEventListener('click', () => {
      this.ai.saveSettings({
        llmProvider: this.el.setLlmProvider.value,
        llmApiKey: this.el.setLlmKey.value.trim(),
        llmModel: this.el.setLlmModel.value.trim(),
        llmBaseUrl: this.el.setLlmBaseUrl.value.trim(),
        asrProvider: this.el.setAsrProvider.value,
        asrApiKey: this.el.setAsrKey.value.trim(),
        ttsProvider: this.el.setTtsProvider.value,
        ttsVoice: this.el.setTtsVoice.value,
        bgmEnabled: this.el.setBgmEnabled.checked
      });
      this.applySettingsToUI();
      this.closeSettings();
      this.showToast('设置已保存，立即生效！');
    });

    this.el.btnResetSettings.addEventListener('click', () => {
      this.ai.resetSettings();
      this.applySettingsToUI();
      this.fillSettingsForm();
      this.showToast('已恢复默认免费配置');
    });

    // 底部 5 个快捷动作按钮
    document.querySelectorAll('[data-quick]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.sfx.unlock();
        const kind = btn.getAttribute('data-quick');
        if (kind === 'mj') {
          await this.sendToBrain('跳一段迈克尔杰克逊的经典舞蹈');
        } else if (kind === 'dance') {
          const d = DANCE_LIST[this.danceIndex % DANCE_LIST.length];
          this.danceIndex += 1;
          this.adjustMoodAndUI(4);
          this.performResponse({ ...d, bgm: true });
        } else if (kind === 'trick') {
          const prompt = TRICK_PROMPTS[this.trickIndex % TRICK_PROMPTS.length];
          this.trickIndex += 1;
          await this.sendToBrain(prompt);
        } else if (kind === 'funny') {
          const f = FUNNY_LIST[this.funnyIndex % FUNNY_LIST.length];
          this.funnyIndex += 1;
          this.sfx.play(
            f.action === 'funny_fall'
              ? 'fall'
              : f.action === 'funny_angry'
                ? 'angry'
                : f.action === 'funny_dizzy'
                  ? 'dizzy'
                  : 'poke'
          );
          this.performResponse({ ...f, bgm: false });
        }
      });
    });

    // 切换打字输入框
    this.el.btnToggleInput.addEventListener('click', () => {
      const hidden = this.el.textForm.classList.toggle('hidden');
      if (!hidden) {
        this.el.textInput.focus();
      }
    });

    // 文本发送对话
    this.el.textForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.sfx.unlock();
      const text = this.el.textInput.value.trim();
      if (!text) return;
      this.el.textInput.value = '';
      this.el.textInput.blur();
      await this.sendToBrain(text);
    });

    // 中央语音主按钮（支持点击说话、再点停止，说话中点击可打断）
    this.el.btnMic.addEventListener('click', () => {
      this.sfx.unlock();
      if (this.speech.speaking) {
        this.speech.stopSpeaking();
        this.sfx.stopDanceBgm();
        this.sceneManager.animator.setBaseState('idle');
        this.showToast('已打断说话');
        return;
      }
      if (this.speech.listening) {
        this.speech.stopListening();
        return;
      }
      this.sfx.stopDanceBgm();
      this.speech.startListening(this.ai.settings);
    });
  }

  /**
   * 同步当前设置到主界面标签与音视频控制器
   */
  applySettingsToUI() {
    const s = this.ai.settings;
    this.sfx.setMuted(s.muted);
    this.speech.setMuted(s.muted);
    this.el.btnMute.textContent = s.muted ? '🔇' : '🔊';
    this.el.providerChip.textContent = PROVIDER_LABELS[s.llmProvider] || '演示大脑';
    this.updateMoodUI(s.mood ?? 85);
  }

  /**
   * 更新顶部心情数值与表情符号
   * @param {number} mood 心情值（10~100）
   */
  updateMoodUI(mood) {
    this.el.moodValue.textContent = String(mood);
    this.el.moodEmoji.textContent = mood >= 85 ? '🥰' : mood >= 65 ? '😊' : mood >= 40 ? '😐' : '😤';
  }

  /**
   * 调整心情值并刷新界面
   * @param {number} delta 变化量
   */
  adjustMoodAndUI(delta) {
    const next = this.ai.adjustMood(delta);
    this.updateMoodUI(next);
  }

  /**
   * 显示当前自由编舞表演状态徽章
   * @param {string} name 节目名称
   */
  showPerfBadge(name) {
    if (!name) return;
    this.el.perfBadge.textContent = `✨ 正在表演：${name}`;
    this.el.perfBadge.classList.remove('hidden');
  }

  /**
   * 隐藏表演状态徽章
   */
  hidePerfBadge() {
    this.el.perfBadge.classList.add('hidden');
  }

  /**
   * 触发轻提示浮层
   * @param {string} msg 提示文本
   */
  showToast(msg) {
    if (!msg) return;
    this.el.toast.textContent = msg;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.add('hidden');
    }, 3200);
  }

  /**
   * 处理 3D 身体部位触碰/滑动反馈
   * @param {string} part 被触碰的身体部位
   * @param {boolean} isSwipe 是否为头顶滑动抚摸
   */
  handlePartTouch(part, isSwipe = false) {
    this.sfx.unlock();
    if (this.busyThinking) return;

    if (part === 'head' || part === 'antenna') {
      this.sfx.play('pet');
      this.adjustMoodAndUI(isSwipe ? 4 : 3);
      this.performResponse({
        reply: isSwipe
          ? '哇～这样顺着摸头好舒服呀，星仔要变成呼噜呼噜的电子小猫啦！'
          : '嘿嘿，最喜欢你摸我的头啦，感觉天线都变得亮晶晶的！',
        emotion: 'love',
        action: 'happy_pet',
        bgm: false
      });
      return;
    }

    if (part === 'face') {
      this.sfx.play('shy');
      this.adjustMoodAndUI(2);
      this.performResponse({
        reply: '哎呀别戳我的脸蛋屏幕嘛，再戳我就要害羞冒粉红泡泡啦！',
        emotion: 'shy',
        action: 'funny_shy',
        bgm: false
      });
      return;
    }

    if (part === 'torso') {
      this.sfx.play('poke');
      this.sceneManager.animator.triggerSquash();
      this.adjustMoodAndUI(2);
      this.performResponse({
        reply: '哈哈哈好痒好痒！不许挠星仔的肚皮呀，笑得站不稳啦！',
        emotion: 'happy',
        action: 'funny_laugh',
        bgm: false
      });
      return;
    }

    if (part === 'leftArm' || part === 'rightArm') {
      this.sfx.play('wave');
      this.adjustMoodAndUI(2);
      this.performResponse({
        reply: '啪！击掌成功！要不要本大王给你跳一段迈克尔杰克逊？',
        emotion: 'cool',
        action: 'funny_wave',
        bgm: false
      });
      return;
    }

    this.legFlip = !this.legFlip;
    if (this.legFlip) {
      this.sfx.play('fall');
      this.performResponse({
        reply: '哎哟喂！你点我小脚丫，重心不稳摔了个四脚朝天啦！',
        emotion: 'dizzy',
        action: 'funny_fall',
        bgm: false
      });
    } else {
      this.sfx.play('angry');
      this.adjustMoodAndUI(-2);
      this.performResponse({
        reply: '哼！别踩我的酷炫小鞋子，气得我要原地跺脚啦！',
        emotion: 'angry',
        action: 'funny_angry',
        bgm: false
      });
    }
  }

  /**
   * 处理手机摇一摇交互
   */
  handleShake() {
    this.sfx.unlock();
    this.sfx.play('dizzy');
    this.performResponse({
      reply: '哇啊别摇手机啦！星仔的脑瓜子要晃成八宝粥啦！',
      emotion: 'dizzy',
      action: 'funny_dizzy',
      bgm: false
    });
  }

  /**
   * 处理语音识别中间字幕与最终文本
   * @param {string} text 识别文本
   * @param {boolean} isFinal 是否已识别完成
   */
  handleTranscript(text, isFinal) {
    if (!text) {
      this.el.userCaption.classList.add('hidden');
      return;
    }
    this.el.userCaption.textContent = `你：${text}`;
    this.el.userCaption.classList.remove('hidden');
    if (isFinal) {
      this.sendToBrain(text);
    }
  }

  /**
   * 发送文本到免费大脑接口并执行动作/自由编舞+语音回复
   * @param {string} text 用户输入文本
   */
  async sendToBrain(text) {
    if (this.busyThinking) return;
    this.busyThinking = true;
    this.el.userCaption.textContent = `你：${text}`;
    this.el.userCaption.classList.remove('hidden');
    this.el.botBubbleText.textContent = '嗯…让星仔转转小脑瓜编一下动作…';
    this.el.statusDot.className = 'status-dot thinking';
    this.sceneManager.animator.setBaseState('thinking');

    const result = await this.ai.chat(text);
    this.busyThinking = false;
    this.el.statusDot.className = 'status-dot';

    if (result.fallback) {
      this.showToast('未填写该模型 Key，当前自动使用演示大脑');
    }
    if (result.error) {
      this.showToast(result.error);
    }

    this.adjustMoodAndUI(result.emotion === 'angry' ? -1 : 3);
    await this.performResponse(result);
  }

  /**
   * 同步执行自由关键帧编舞或预设动作、表情、表演徽章、字幕、BGM 与免费语音播报
   * @param {{ reply: string, emotion?: string, action?: string, bgm?: boolean, choreography?: object | null }} res 机器人指令
   */
  async performResponse(res) {
    const reply = res.reply || '收到啦！';
    const emotion = res.emotion || 'happy';
    const action = res.action || 'none';
    const choreo = res.choreography || null;

    this.el.botBubbleText.textContent = reply;

    if (choreo && Array.isArray(choreo.steps) && choreo.steps.length > 0) {
      this.sceneManager.animator.playChoreography(choreo, emotion);
      this.showPerfBadge(choreo.name || '自由编舞');
      if (this.ai.settings.bgmEnabled && choreo.bgm && choreo.bgm !== 'none') {
        this.sfx.startDanceBgm(choreo.bgm);
      } else {
        this.sfx.stopDanceBgm();
      }
    } else {
      this.hidePerfBadge();
      this.sceneManager.animator.playAction(action, emotion);
      const playBgm = Boolean((res.bgm || action.startsWith('dance_')) && this.ai.settings.bgmEnabled);
      if (playBgm) {
        this.sfx.startDanceBgm(action);
      } else {
        this.sfx.stopDanceBgm();
      }
    }

    await this.speech.speak(reply, this.ai.settings);
  }

  /**
   * 更新麦克风按钮处于“聆听”时的视觉状态
   * @param {boolean} listening 是否正在聆听
   */
  updateListeningUI(listening) {
    this.el.btnMic.classList.toggle('listening', listening);
    this.el.statusDot.className = listening ? 'status-dot listening' : 'status-dot';
    this.el.micIcon.textContent = listening ? '⏹' : '🎤';
    this.el.micLabel.textContent = listening ? '正在听…点我结束' : '点一下和我说话';
    this.sceneManager.animator.setBaseState(listening ? 'listening' : 'idle');
  }

  /**
   * 更新麦克风按钮与动画处于“说话”时的视觉状态
   * @param {boolean} speaking 是否正在播报语音
   */
  updateSpeakingUI(speaking) {
    this.el.btnMic.classList.toggle('speaking', speaking);
    if (speaking) {
      this.el.micLabel.textContent = '星仔说话中（点我打断）';
      this.sceneManager.animator.setBaseState('talking');
    } else if (!this.speech.listening && !this.busyThinking) {
      this.el.micLabel.textContent = '点一下和我说话';
      this.sceneManager.animator.setBaseState('idle');
    }
  }

  /**
   * 打开设置弹窗并填充当前配置
   */
  openSettings() {
    this.fillSettingsForm();
    this.refreshHealthInfo();
    this.el.settingsModal.classList.remove('hidden');
  }

  /**
   * 关闭设置弹窗
   */
  closeSettings() {
    this.el.settingsModal.classList.add('hidden');
  }

  /**
   * 将当前设置填入弹窗表单控件
   */
  fillSettingsForm() {
    const s = this.ai.settings;
    this.el.setLlmProvider.value = s.llmProvider;
    this.el.setLlmKey.value = s.llmApiKey;
    this.el.setLlmModel.value = s.llmModel;
    this.el.setLlmBaseUrl.value = s.llmBaseUrl;
    this.el.setAsrProvider.value = s.asrProvider;
    this.el.setAsrKey.value = s.asrApiKey;
    this.el.setTtsProvider.value = s.ttsProvider;
    this.el.setTtsVoice.value = s.ttsVoice;
    this.el.setBgmEnabled.checked = s.bgmEnabled !== false;
    this.syncSettingsFieldVisibility();
  }

  /**
   * 根据选择的大脑/ASR/TTS 类型动态显示对应表单项
   */
  syncSettingsFieldVisibility() {
    const p = this.el.setLlmProvider.value;
    const isDemo = p === 'demo';
    this.el.fieldLlmKey.classList.toggle('hidden', isDemo);
    this.el.fieldLlmModel.classList.toggle('hidden', isDemo);
    this.el.fieldLlmBaseUrl.classList.toggle('hidden', p !== 'custom');
    this.el.llmProviderTip.textContent = LLM_TIPS[p] || '';

    const asr = this.el.setAsrProvider.value;
    this.el.fieldAsrKey.classList.toggle('hidden', asr === 'browser');

    const tts = this.el.setTtsProvider.value;
    this.el.fieldTtsVoice.classList.toggle('hidden', tts === 'browser');
  }

  /**
   * 拉取后端健康检查接口以显示 Android 访问地址与 Edge TTS 状态
   */
  async refreshHealthInfo() {
    const info = await this.ai.fetchHealth();
    if (!info) {
      this.el.infoHttpsUrl.textContent = '未检测到后端服务';
      this.el.infoTtsStatus.textContent = '离线（仅使用浏览器原生 TTS）';
      return;
    }
    this.el.infoHttpsUrl.textContent = info.httpsUrl || info.httpUrl || window.location.origin;
    this.el.infoHttpUrl.textContent = info.localhostUrl || 'http://localhost:3000';
    if (info.ttsAvailable === true) {
      this.el.infoTtsStatus.textContent = '✅ Edge TTS 免费萌音在线';
    } else if (info.ttsAvailable === false) {
      this.el.infoTtsStatus.textContent = '⚠️ Edge TTS 暂不可达，已自动降级浏览器 TTS';
    } else {
      this.el.infoTtsStatus.textContent = '待首次播报检测（失败将自动降级浏览器 TTS）';
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__novaApp = new RobotApp();
});
