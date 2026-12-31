import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

/** 允许的免费中文 Edge TTS 音色列表 */
export const ALLOWED_VOICES = [
  'zh-CN-XiaoyiNeural',
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-YunxiNeural',
  'zh-CN-liaoning-XiaobeiNeural'
];

/** 缓存最近一次 Edge TTS 健康探测结果 */
let lastTtsStatus = {
  available: null,
  checkedAt: 0,
  lastError: ''
};

/**
 * 清理文本中不适合朗读的字符（如多余空白与控制字符）
 * @param {string} text 原始文本
 * @returns {string} 适合 TTS 的文本
 */
function sanitizeSpeechText(text) {
  return String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 220);
}

/**
 * 使用免费 Edge TTS 合成 MP3 音频流缓冲
 * 若当前网络环境或上游接口不可用，快速抛错供上层返回 503 并引导前端回退浏览器 TTS。
 * @param {string} text 要朗读的中文文本
 * @param {string} [voice] 音色名称
 * @returns {Promise<Buffer>} MP3 音频二进制缓冲
 */
export async function synthesizeEdgeTts(text, voice = 'zh-CN-XiaoyiNeural') {
  const cleanText = sanitizeSpeechText(text);
  if (!cleanText) {
    throw new Error('朗读文本为空');
  }

  const targetVoice = ALLOWED_VOICES.includes(voice) ? voice : ALLOWED_VOICES[0];
  const tts = new MsEdgeTTS();

  try {
    await Promise.race([
      tts.setMetadata(targetVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Edge TTS 连接超时')), 6500))
    ]);

    const { audioStream } = tts.toStream(cleanText);
    const chunks = [];

    const audioBuffer = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Edge TTS 合成超时'));
      }, 9000);

      audioStream.on('data', (chunk) => {
        if (chunk && chunk.length > 0) {
          chunks.push(Buffer.from(chunk));
        }
      });

      audioStream.on('end', () => {
        clearTimeout(timer);
        const total = Buffer.concat(chunks);
        if (total.length === 0) {
          reject(new Error('Edge TTS 返回空音频'));
        } else {
          resolve(total);
        }
      });

      audioStream.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    lastTtsStatus = { available: true, checkedAt: Date.now(), lastError: '' };
    return audioBuffer;
  } catch (err) {
    lastTtsStatus = {
      available: false,
      checkedAt: Date.now(),
      lastError: err?.message || String(err)
    };
    throw err;
  } finally {
    try {
      tts.close();
    } catch {
      // 忽略关闭时的次要异常
    }
  }
}

/**
 * 获取当前 Edge TTS 服务可用性快照
 * @returns {{ available: boolean | null, checkedAt: number, lastError: string }} 状态对象
 */
export function getTtsHealthStatus() {
  return { ...lastTtsStatus };
}
