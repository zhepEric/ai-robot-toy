import express from 'express';
import http from 'http';
import https from 'https';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { generateRobotReply } from './llm.js';
import { transcribeAudio } from './asr.js';
import { synthesizeEdgeTts, getTtsHealthStatus } from './tts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const CERT_DIR = path.join(ROOT_DIR, 'certs');

const HTTP_PORT = Number(process.env.PORT) || 3000;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;

/**
 * 读取根目录可选的 .env 文件（零额外依赖实现）
 */
function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

/**
 * 获取本机优先可用的局域网 IPv4 地址（便于 Android 手机同一 Wi-Fi 直连）
 * @returns {string} 局域网 IPv4 地址，找不到则返回 127.0.0.1
 */
function getLanIp() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        candidates.push(info.address);
      }
    }
  }
  return (
    candidates.find((ip) => ip.startsWith('192.168.')) ||
    candidates.find((ip) => ip.startsWith('10.')) ||
    candidates[0] ||
    '127.0.0.1'
  );
}

/**
 * 使用 openssl 生成包含局域网 IP SAN 的自签名 HTTPS 证书
 * Android 手机浏览器必须处于 HTTPS 或 localhost 安全上下文才能调用麦克风。
 * @param {string} lanIp 当前局域网 IP
 * @returns {{ key: Buffer, cert: Buffer } | null} 证书内容，失败返回 null
 */
function ensureSelfSignedCert(lanIp) {
  const keyPath = path.join(CERT_DIR, 'server-key.pem');
  const certPath = path.join(CERT_DIR, 'server-cert.pem');
  const ipMarkerPath = path.join(CERT_DIR, 'lan-ip.txt');

  try {
    fs.mkdirSync(CERT_DIR, { recursive: true });
    const cachedIp = fs.existsSync(ipMarkerPath) ? fs.readFileSync(ipMarkerPath, 'utf-8').trim() : '';
    const needRegenerate =
      !fs.existsSync(keyPath) || !fs.existsSync(certPath) || cachedIp !== lanIp;

    if (needRegenerate) {
      const san = `subjectAltName=DNS:localhost,IP:127.0.0.1,IP:${lanIp}`;
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-keyout',
          keyPath,
          '-out',
          certPath,
          '-days',
          '365',
          '-subj',
          `/CN=${lanIp}`,
          '-addext',
          san
        ],
        { stdio: 'pipe' }
      );
      fs.writeFileSync(ipMarkerPath, lanIp, 'utf-8');
    }

    return {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    };
  } catch (err) {
    console.warn('⚠️ 自动生成自签名 HTTPS 证书失败，将仅启动 HTTP 服务:', err?.message || err);
    return null;
  }
}

loadDotEnv();
const lanIp = getLanIp();
const httpUrl = `http://${lanIp}:${HTTP_PORT}`;
const httpsUrl = `https://${lanIp}:${HTTPS_PORT}`;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 }
});

const app = express();
app.use(express.json({ limit: '1mb' }));

/** 健康检查与访问地址接口 */
app.get('/api/health', (_req, res) => {
  const ttsStatus = getTtsHealthStatus();
  res.json({
    ok: true,
    lanIp,
    httpUrl,
    httpsUrl,
    localhostUrl: `http://localhost:${HTTP_PORT}`,
    ttsAvailable: ttsStatus.available,
    ttsLastError: ttsStatus.lastError || null,
    envProviders: {
      zhipu: Boolean(process.env.ZHIPU_API_KEY),
      siliconflow: Boolean(process.env.SILICONFLOW_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY)
    }
  });
});

/** 大脑对话接口（免费 LLM 代理 + 内置演示大脑） */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, history, provider, apiKey, model, baseUrl } = req.body || {};
    const result = await generateRobotReply({
      message,
      history,
      provider,
      apiKey,
      model,
      baseUrl
    });
    res.json(result);
  } catch (err) {
    console.error('[chat] 调用失败:', err?.message || err);
    res.status(502).json({
      error: err?.message || '模型对话调用失败',
      fallbackReply: {
        reply: '哎呀，大模型信号刚才飘走啦，你检查下网络或 Key 再试试哦！',
        emotion: 'dizzy',
        action: 'funny_dizzy',
        bgm: false,
        choreography: null
      }
    });
  }
});

/** 云端免费语音识别（ASR）代理接口 */
app.post('/api/asr', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: '缺少 audio 音频文件' });
      return;
    }
    const provider = String(req.body?.provider || 'siliconflow');
    const apiKey = String(req.body?.apiKey || '');
    const result = await transcribeAudio({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm',
      provider,
      apiKey
    });
    res.json(result);
  } catch (err) {
    const code = err?.statusCode || 502;
    console.error('[asr] 识别失败:', err?.message || err);
    res.status(code).json({ error: err?.message || '语音识别失败' });
  }
});

/** 免费 Edge TTS 语音合成接口 */
app.post('/api/tts', async (req, res) => {
  try {
    const { text, voice } = req.body || {};
    const mp3 = await synthesizeEdgeTts(text, voice);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(mp3);
  } catch (err) {
    console.warn('[tts] Edge TTS 不可用，通知前端降级浏览器语音:', err?.message || err);
    res.status(503).json({
      error: err?.message || 'Edge TTS 暂不可用',
      fallback: 'browser'
    });
  }
});

// 静态托管 Vite 打包产物
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('请先执行 npm run build 生成前端静态文件，或使用 npm run dev 进行开发调试。');
  });
}

// 启动 HTTP 服务（本机预览 & Android adb reverse）
const httpServer = http.createServer(app);
httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`\n🤖 星仔 Nova 3D AI 机器人服务已启动！`);
  console.log(`   💻 本机预览:        http://localhost:${HTTP_PORT}`);
  console.log(`   🔌 USB adb reverse: adb reverse tcp:${HTTP_PORT} tcp:${HTTP_PORT} → http://localhost:${HTTP_PORT}`);
});

// 启动 HTTPS 服务（Android 手机同一 Wi-Fi 安全上下文访问麦克风）
const tlsCreds = ensureSelfSignedCert(lanIp);
if (tlsCreds) {
  const httpsServer = https.createServer(tlsCreds, app);
  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`   📱 Android 无线访问: ${httpsUrl} （首次提示不安全点「高级 → 继续前往」）\n`);
  });
} else {
  console.log(`   📱 局域网 HTTP:      ${httpUrl} （注：非 HTTPS 下手机浏览器会禁用麦克风）\n`);
}
