/**
 * 免费云端语音识别（ASR）代理模块
 * 当 Android 浏览器不支持 Web Speech API 时，可将前端录制的音频转发至：
 * - 硅基流动 FunAudioLLM/SenseVoiceSmall（国内直连）
 * - Groq whisper-large-v3-turbo（海外免费）
 */

/**
 * 将上传的音频缓冲转发至免费 ASR 接口并返回识别文本
 * @param {object} params 识别参数
 * @param {Buffer} params.buffer 音频二进制数据
 * @param {string} [params.mimeType] 音频 MIME 类型
 * @param {string} [params.provider] 提供商：siliconflow 或 groq
 * @param {string} [params.apiKey] 前端可选传入的 API Key
 * @returns {Promise<{ text: string, providerUsed: string }>} 识别文本与实际提供商
 */
export async function transcribeAudio({
  buffer,
  mimeType = 'audio/webm',
  provider = 'siliconflow',
  apiKey = ''
}) {
  if (!buffer || buffer.length === 0) {
    throw new Error('没有收到有效的录音数据');
  }

  const targetProvider = provider === 'groq' ? 'groq' : 'siliconflow';
  const envKey =
    targetProvider === 'groq'
      ? process.env.GROQ_API_KEY || ''
      : process.env.SILICONFLOW_API_KEY || '';
  const resolvedKey = (apiKey || envKey).trim();

  if (!resolvedKey) {
    const err = new Error(
      targetProvider === 'groq'
        ? '未配置 Groq API Key，可在设置中填写或改用打字/浏览器原生语音'
        : '未配置硅基流动 API Key，可在设置中填写或改用打字/浏览器原生语音'
    );
    err.statusCode = 400;
    throw err;
  }

  const ext = mimeType.includes('mp4')
    ? 'mp4'
    : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('wav')
        ? 'wav'
        : 'webm';

  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'audio/webm' });
  form.append('file', blob, `speech.${ext}`);

  let url = '';
  if (targetProvider === 'groq') {
    url = 'https://api.groq.com/openai/v1/audio/transcriptions';
    form.append('model', 'whisper-large-v3-turbo');
    form.append('language', 'zh');
  } else {
    url = 'https://api.siliconflow.cn/v1/audio/transcriptions';
    form.append('model', 'FunAudioLLM/SenseVoiceSmall');
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resolvedKey}`
    },
    body: form,
    signal: AbortSignal.timeout(20000)
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`ASR 识别失败 (${resp.status}): ${errText.slice(0, 180)}`);
  }

  const data = await resp.json();
  return {
    text: String(data?.text || '').trim(),
    providerUsed: targetProvider
  };
}
