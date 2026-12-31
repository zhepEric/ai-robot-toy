const STORAGE_KEY = 'nova_ai_robot_settings_v1';

/** 默认应用配置（全链路免费起步） */
export const DEFAULT_SETTINGS = {
  llmProvider: 'demo',
  llmApiKey: '',
  llmModel: '',
  llmBaseUrl: '',
  asrProvider: 'auto',
  asrApiKey: '',
  ttsProvider: 'edge',
  ttsVoice: 'zh-CN-XiaoyiNeural',
  bgmEnabled: true,
  muted: false,
  mood: 85
};

/** 大脑服务商展示名称映射 */
export const PROVIDER_LABELS = {
  demo: '演示大脑',
  zhipu: '智谱 Flash',
  siliconflow: '硅基流动',
  gemini: 'Gemini Flash',
  openrouter: 'OpenRouter',
  custom: '自定义 LLM'
};

/**
 * AI 客户端与本地状态管理类
 * 负责持久化免费模型/语音设置、维护近期对话记忆并调用后端代理接口。
 */
export class AiClient {
  /**
   * 初始化配置与对话历史
   */
  constructor() {
    this.settings = this.loadSettings();
    this.history = [];
  }

  /**
   * 从 localStorage 读取持久化配置
   * @returns {typeof DEFAULT_SETTINGS} 合并默认项后的配置对象
   */
  loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  /**
   * 保存并更新局部设置
   * @param {Partial<typeof DEFAULT_SETTINGS>} patch 需要更新的字段
   * @returns {typeof DEFAULT_SETTINGS} 更新后的完整设置
   */
  saveSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // 忽略无痕模式存储限制
    }
    return this.settings;
  }

  /**
   * 重置为默认设置（保留当前心情值）
   * @returns {typeof DEFAULT_SETTINGS} 重置后的设置
   */
  resetSettings() {
    const mood = this.settings.mood ?? 85;
    this.settings = { ...DEFAULT_SETTINGS, mood };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // 忽略存储异常
    }
    return this.settings;
  }

  /**
   * 增减机器人心情值并钳制在 [10, 100]
   * @param {number} delta 变化量
   * @returns {number} 最新心情值
   */
  adjustMood(delta) {
    const next = Math.max(10, Math.min(100, (this.settings.mood ?? 85) + delta));
    this.saveSettings({ mood: next });
    return next;
  }

  /**
   * 获取服务端健康状态与 Android 手机连接地址
   * @returns {Promise<object | null>} 健康检查数据
   */
  async fetchHealth() {
    try {
      const resp = await fetch('/api/health');
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    }
  }

  /**
   * 向后端 /api/chat 发送对话并记录上下文记忆
   * @param {string} message 用户消息文本
   * @returns {Promise<{ reply: string, emotion: string, action: string, bgm: boolean, providerUsed?: string, fallback?: boolean }>} 机器人指令
   */
  async chat(message) {
    const text = String(message || '').trim();
    if (!text) {
      return { reply: '你刚才好像没说话呀，再说一遍嘛！', emotion: 'surprised', action: 'none', bgm: false };
    }

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: this.history.slice(-10),
          provider: this.settings.llmProvider,
          apiKey: this.settings.llmApiKey,
          model: this.settings.llmModel,
          baseUrl: this.settings.llmBaseUrl
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (data?.fallbackReply) {
          return { ...data.fallbackReply, providerUsed: 'fallback', error: data.error };
        }
        throw new Error(data?.error || `请求失败 (${resp.status})`);
      }

      this.history.push({ role: 'user', content: text });
      this.history.push({ role: 'assistant', content: data.reply || '' });
      if (this.history.length > 20) {
        this.history = this.history.slice(-20);
      }

      return data;
    } catch (err) {
      return {
        reply: `哎呀，连接大脑失败啦（${err?.message || '网络异常'}），先陪你做个鬼脸吧！`,
        emotion: 'dizzy',
        action: 'funny_dizzy',
        bgm: false,
        providerUsed: 'fallback'
      };
    }
  }
}
