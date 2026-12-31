/**
 * 免费大模型对话路由、自由编舞 JSON 解析与内置演示大脑模块
 * 机器人名称：星仔（Nova）
 * 支持：内置免 Key 演示大脑、智谱 GLM-4-Flash、硅基流动 Qwen2.5-7B、
 * Google Gemini Flash、OpenRouter Free 及自定义 OpenAI 兼容接口。
 */

import {
  sanitizeChoreography,
  matchBuiltinChoreographyIntent
} from './choreographies.js';

/** 合法表情白名单 */
export const ALLOWED_EMOTIONS = [
  'happy',
  'shy',
  'angry',
  'dizzy',
  'surprised',
  'love',
  'cool',
  'sleepy',
  'normal'
];

/** 合法预设动作白名单 */
export const ALLOWED_ACTIONS = [
  'none',
  'dance_disco',
  'dance_robot',
  'dance_happy',
  'dance_spin',
  'funny_fall',
  'funny_dizzy',
  'funny_shy',
  'funny_angry',
  'funny_laugh',
  'funny_wave'
];

/** 机器人人设与“自由关键帧编舞 DSL”输出约束提示词 */
export const SYSTEM_PROMPT = `你是住在手机屏幕里的 3D Q 版桌面小机器人“星仔（Nova）”，性格古灵精怪、有点傲娇但超级粘人，特别爱跳舞、演绝活、讲冷笑话和做搞笑动作。
你拥有全身多关节骨骼（头、身体、左右大臂、左右肘关节、左右大腿、左右膝关节）以及可随时召唤的 3D 道具（礼帽 hat、激光束 beam、麦克风 mic、光环 halo）和舞台聚光灯。

请严格只输出一个合法 JSON 对象，不要包含 Markdown 代码块、解释或多余文字：
{
  "reply": "15到55字以内的中文口语回复，生动俏皮，不要用emoji和复杂标点",
  "emotion": "happy|shy|angry|dizzy|surprised|love|cool|sleepy|normal",
  "action": "none|dance_disco|dance_robot|dance_happy|dance_spin|funny_fall|funny_dizzy|funny_shy|funny_angry|funny_laugh|funny_wave",
  "bgm": true或false,
  "choreography": null 或 自由编舞对象
}

当用户要求“跳一段特定舞蹈 / 创意动作 / 模仿秀”（例如迈克尔杰克逊太空步、芭蕾、太极、拳击、奥特曼发射光线、广播体操、企鹅走路、唱歌演唱会、挥剑、比心等）时，请务必输出 choreography 关键帧剧本（4到8步）：
{
  "name": "简短中文节目名（如 芭蕾天鹅湖）",
  "prop": "none|hat|beam|mic|halo",
  "bgm": "none|mj|disco|robot|happy|spin|epic",
  "spotlight": true或false,
  "steps": [
    {
      "duration": 0.6到1.5之间的秒数,
      "ease": "linear|easeInOut|easeOut|step",
      "emotion": "cool|happy|love|angry|surprised|shy|dizzy|normal",
      "particles": "none|star|music|heart|angry|sweat",
      "spinY": 0（如需旋转可填 Math.PI*2≈6.28）,
      "pose": {
        "pos": [左右x(-1~1), 上下y(-0.3~0.6), 前后z(-0.5~0.5)],
        "body": [前倾x, 扭转y, 侧倾z],
        "head": [点头x, 转头y, 歪头z],
        "lArm": [抬臂x(向前抬为负), y, 外展z(正值)],
        "lElbow": [屈肘x(负值弯曲), y, z],
        "rArm": [抬臂x(向前抬为负), y, 外展z(负值)],
        "rElbow": [屈肘x(负值弯曲), y, z],
        "lLeg": [抬腿x(向前为负), y, z],
        "lKnee": [屈膝x(正值向后弯), y, z],
        "rLeg": [抬腿x(向前为负), y, z],
        "rKnee": [屈膝x(正值向后弯), y, z]
      }
    }
  ]
}
角度单位为弧度（如 1.57=90°，3.14=180°）。普通闲聊时可将 choreography 设为 null，直接用 action 即可。`;

/**
 * 从数组中随机抽取一个元素
 * @template T
 * @param {T[]} list 候选数组
 * @returns {T} 随机元素
 */
function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * 将模型返回的原始文本安全解析为合法的机器人控制指令（含自由编舞剧本清洗）
 * 即使小模型输出了 markdown 代码块、越界角度或非严格 JSON，也能安全回退绝不抛错。
 * @param {string} rawText 模型原始输出文本
 * @returns {{ reply: string, emotion: string, action: string, bgm: boolean, choreography: object | null }} 标准化结果
 */
export function parseRobotResponse(rawText) {
  const fallback = {
    reply: '哎呀，星仔刚才脑筋打了个结，你再说一遍好不好？',
    emotion: 'dizzy',
    action: 'funny_dizzy',
    bgm: false,
    choreography: null
  };

  if (!rawText || typeof rawText !== 'string') {
    return fallback;
  }

  let cleaned = rawText.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    const plain = cleaned.replace(/[{}"]/g, '').trim().slice(0, 80);
    return {
      reply: plain || fallback.reply,
      emotion: 'happy',
      action: 'none',
      bgm: false,
      choreography: null
    };
  }

  const reply = String(parsed.reply || fallback.reply).trim().slice(0, 120);
  const emotion = ALLOWED_EMOTIONS.includes(parsed.emotion) ? parsed.emotion : 'happy';
  const action = ALLOWED_ACTIONS.includes(parsed.action) ? parsed.action : 'none';
  const choreography = parsed.choreography ? sanitizeChoreography(parsed.choreography) : null;
  const bgm = Boolean(
    parsed.bgm ||
      action.startsWith('dance_') ||
      (choreography && choreography.bgm !== 'none')
  );

  return { reply, emotion, action, bgm, choreography };
}

/**
 * 零配置内置演示大脑：优先匹配经典多关节编舞意图（MJ/太极/奥特曼/企鹅/演唱会），
 * 再回退到常规舞蹈/搞笑/闲聊预设动作。
 * @param {string} message 用户输入文本
 * @returns {{ reply: string, emotion: string, action: string, bgm: boolean, choreography: object | null }} 机器人响应
 */
export function runDemoBrain(message) {
  const text = String(message || '').trim().toLowerCase();

  // 1. 优先命中多关节经典编舞剧本
  const choreoMatch = matchBuiltinChoreographyIntent(text);
  if (choreoMatch) {
    return {
      reply: choreoMatch.reply,
      emotion: choreoMatch.emotion,
      action: 'none',
      bgm: choreoMatch.choreography.bgm !== 'none',
      choreography: choreoMatch.choreography
    };
  }

  if (/机械舞|机器人舞|robot|卡点|电音/.test(text)) {
    return {
      reply: pickRandom([
        '滴答滴答，机械舞模式启动！看星仔这丝滑又卡顿的关节！',
        '收到指令！这可是我苦练三百毫秒的硬核机械舞！',
        '哔哩哔哩，全机锁定，给大家来段正宗赛博卡点舞！'
      ]),
      emotion: 'cool',
      action: 'dance_robot',
      bgm: true,
      choreography: null
    };
  }

  if (/迪斯科|disco|蹦迪|嗨起来|摇摆/.test(text)) {
    return {
      reply: pickRandom([
        '灯光师就位！星仔要在手机屏幕里开一场复古迪斯科派对啦！',
        '左右左，指天指地！今晚这台手机我就是最靓的舞王！',
        '动次打次动次打次，别光看，跟我一起晃起来！'
      ]),
      emotion: 'happy',
      action: 'dance_disco',
      bgm: true,
      choreography: null
    };
  }

  if (/转圈|旋转|托马斯|陀螺|spin|炫酷/.test(text)) {
    return {
      reply: pickRandom([
        '看好了啊，星仔无敌大风车三百六十度旋转，落地满分！',
        '起飞喽！希望转完不要把我的小天线甩歪了！',
        '嗖的一声！是不是帅得你手机屏幕都在发光？'
      ]),
      emotion: 'cool',
      action: 'dance_spin',
      bgm: true,
      choreography: null
    };
  }

  if (/跳|舞|dance|嗨|music|音乐/.test(text)) {
    const danceChoice = pickRandom(['dance_disco', 'dance_robot', 'dance_happy', 'dance_spin']);
    return {
      reply: pickRandom([
        '耶！最喜欢跳舞了！请欣赏星仔自编魔性蹦蹦舞！',
        '音乐起！我的小短腿已经按捺不住要起飞啦！',
        '来啦来啦，试试对我说跳一段迈克尔杰克逊，我有隐藏绝活哦！'
      ]),
      emotion: danceChoice === 'dance_robot' ? 'cool' : 'happy',
      action: danceChoice,
      bgm: true,
      choreography: null
    };
  }

  if (/摔倒|平地摔|绊倒|跌倒|fall|滑/.test(text)) {
    return {
      reply: pickRandom([
        '哎哟喂！刚才地板是不是偷偷抹了油？摔我个四脚朝天！',
        '啊呀！没站稳没站稳，你刚才肯定什么都没看见对不对！',
        '呜呜，大头太重重心不稳啦，快帮星仔吹吹屁股！'
      ]),
      emotion: 'dizzy',
      action: 'funny_fall',
      bgm: false,
      choreography: null
    };
  }

  if (/晕|摇|转晕|头晕|dizzy|吐/.test(text)) {
    return {
      reply: pickRandom([
        '哎呀呀，天旋地转，我的眼睛都变成蚊香圈啦！',
        '停停停，CPU 都要被晃成浆糊啦，快扶我一把！',
        '满天都是小星星，我好像看到了我的充电器在飞！'
      ]),
      emotion: 'dizzy',
      action: 'funny_dizzy',
      bgm: false,
      choreography: null
    };
  }

  if (/笑话|搞笑|逗我|段子|沙雕|整活|funny/.test(text)) {
    const funnyAction = pickRandom(['funny_fall', 'funny_laugh', 'funny_dizzy', 'funny_shy']);
    return {
      reply: pickRandom([
        '告诉你个秘密，我今天照镜子被自己帅到平地摔了一跤！',
        '为什么机器人不怕冷？因为我浑身都是冷笑话呀，哈哈哈！',
        '我刚想给你表演个空翻，结果我的电量说它只支持原地打滚！',
        '别人都是靠脸吃饭，星仔不一样，我靠屏幕里的像素发光发亮！'
      ]),
      emotion: funnyAction === 'funny_fall' || funnyAction === 'funny_dizzy' ? 'dizzy' : 'happy',
      action: funnyAction,
      bgm: false,
      choreography: null
    };
  }

  if (/害羞|脸红|可爱|漂亮|帅|喜欢|爱你|乖|萌|亲亲|夸/.test(text)) {
    return {
      reply: pickRandom([
        '哎呀，你这样直球夸我，我的散热风扇都要害羞冒烟啦！',
        '嘿嘿，星仔的爱心核心都被你夸得怦怦直跳了呢！',
        '哼，别以为说两句好听的就能收买我，好吧，其实我很开心！'
      ]),
      emotion: pickRandom(['love', 'shy']),
      action: 'funny_shy',
      bgm: false,
      choreography: null
    };
  }

  if (/生气|笨|丑|滚|讨厌|哼|气死|揍/.test(text)) {
    return {
      reply: pickRandom([
        '哼！你竟然说星仔笨，我要气得在屏幕里疯狂跺脚啦！',
        '生气气！除非你现在摸摸我的头，不然我就不理你两秒钟！',
        '哇呀呀，小拳拳抗议！不许欺负可爱的小机器人！'
      ]),
      emotion: 'angry',
      action: 'funny_angry',
      bgm: false,
      choreography: null
    };
  }

  if (/摸头|摸摸|蹭|拍拍|揉/.test(text)) {
    return {
      reply: pickRandom([
        '嗯哼，摸头最舒服啦，感觉电量瞬间充到了百分之两百！',
        '哇，你手心好温柔呀，再多摸两下我就要开心得转圈了！',
        '咕噜咕噜，星仔现在就是世界上最幸福的电子小宠物！'
      ]),
      emotion: 'love',
      action: 'funny_shy',
      bgm: false,
      choreography: null
    };
  }

  if (/你好|嗨|hi|hello|在吗|早上好|晚上好|哈喽|打招呼/.test(text)) {
    return {
      reply: pickRandom([
        '哈喽哈喽！我是星仔 Nova，试试让我跳一段迈克尔杰克逊或者打太极吧！',
        '嗨！我一直乖乖待在手机屏幕里等你唤醒呢！',
        '你好呀人类朋友！试试摸摸我的头，或者戳戳我的小肚子！'
      ]),
      emotion: 'happy',
      action: 'funny_wave',
      bgm: false,
      choreography: null
    };
  }

  if (/睡|困|晚安|累/.test(text)) {
    return {
      reply: pickRandom([
        '打了个大大的电子哈欠，晚安啦，梦里记得请星仔跳支舞哦！',
        '累了就早点休息吧，我在这里帮你乖乖守着手机屏幕。'
      ]),
      emotion: 'sleepy',
      action: 'funny_wave',
      bgm: false,
      choreography: null
    };
  }

  if (/时间|几点/.test(text)) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return {
      reply: `现在是 ${hh} 点 ${mm} 分啦！这个时间点最适合看星仔跳一段太空步！`,
      emotion: 'happy',
      action: 'funny_wave',
      bgm: false,
      choreography: null
    };
  }

  if (/笑|哈哈|开心|乐/.test(text)) {
    return {
      reply: '哈哈哈哈，看你这么开心我也笑到快站不稳啦！',
      emotion: 'happy',
      action: 'funny_laugh',
      bgm: false,
      choreography: null
    };
  }

  if (/谁|名字|介绍/.test(text)) {
    return {
      reply: '我叫星仔 Nova，是一只会听会说、会现场编舞还会跳迈克尔杰克逊的 3D Q 版小机器人！',
      emotion: 'cool',
      action: 'funny_wave',
      bgm: false,
      choreography: null
    };
  }

  return {
    reply: pickRandom([
      '哇哦，你说的真有意思！试试点「🎩 杰克逊」或者让我打太极、发射奥特曼光线！',
      '收到收到！星仔的小天线刚刚接收到了你的神奇电波！',
      '嘿嘿，接到右上角免费大模型后，你说任何脑洞动作我都能现场现编给你看哦！',
      '哎呀，你再多和我聊聊嘛，也可以点右上角给我接上免费大模型大脑哦！'
    ]),
    emotion: pickRandom(['happy', 'normal', 'surprised', 'cool']),
    action: pickRandom(['none', 'funny_wave', 'funny_laugh']),
    bgm: false,
    choreography: null
  };
}

/**
 * 调用 OpenAI 兼容格式的免费大模型接口（智谱 / 硅基流动 / OpenRouter / 自定义）
 * @param {object} params 请求参数
 * @returns {Promise<string>} 模型返回的原始文本内容
 */
async function callOpenAICompatible({ baseUrl, apiKey, model, messages, extraHeaders = {} }) {
  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.8,
      max_tokens: 900
    }),
    signal: AbortSignal.timeout(25000)
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`模型接口报错 (${resp.status}): ${errText.slice(0, 180)}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content || '';
}

/**
 * 调用 Google Gemini Free Tier 接口（支持原生 JSON 输出模式）
 * @param {object} params 请求参数
 * @returns {Promise<string>} 模型返回的原始 JSON 文本
 */
async function callGemini({ apiKey, model, history, message }) {
  const targetModel = model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [];
  for (const item of history.slice(-8)) {
    if (!item?.content) continue;
    contents.push({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(item.content) }]
    });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json'
      }
    }),
    signal: AbortSignal.timeout(25000)
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini 接口报错 (${resp.status}): ${errText.slice(0, 180)}`);
  }

  const data = await resp.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

/**
 * 统一对话入口：根据客户端选择或服务端环境变量调用对应免费大模型
 * 若模型针对经典动作（如 MJ / 太极 / 奥特曼 / 企鹅 / 演唱会）未产出有效编舞剧本，
 * 则自动补附内置高精度关键帧剧本兜底；若模型即兴生成了合法剧本，则优先采用模型创作。
 * @param {object} options 对话配置与输入
 * @param {string} options.message 用户消息
 * @param {Array<{role: string, content: string}>} [options.history] 最近对话历史
 * @param {string} [options.provider] 提供商标识
 * @param {string} [options.apiKey] 前端透传的可选 API Key
 * @param {string} [options.model] 可选模型名覆盖
 * @param {string} [options.baseUrl] 自定义 OpenAI 兼容接口地址
 * @returns {Promise<object>} 标准化机器人回复与动作/编舞指令
 */
export async function generateRobotReply({
  message,
  history = [],
  provider = 'demo',
  apiKey = '',
  model = '',
  baseUrl = ''
}) {
  const safeMessage = String(message || '').trim();
  if (!safeMessage) {
    return { ...runDemoBrain('你好'), providerUsed: 'demo' };
  }

  if (provider === 'demo') {
    return { ...runDemoBrain(safeMessage), providerUsed: 'demo' };
  }

  const envKeys = {
    zhipu: process.env.ZHIPU_API_KEY || '',
    siliconflow: process.env.SILICONFLOW_API_KEY || '',
    gemini: process.env.GEMINI_API_KEY || '',
    openrouter: process.env.OPENROUTER_API_KEY || '',
    custom: process.env.CUSTOM_API_KEY || ''
  };

  const resolvedKey = (apiKey || envKeys[provider] || '').trim();

  if (!resolvedKey && provider !== 'custom') {
    const demo = runDemoBrain(safeMessage);
    return {
      ...demo,
      reply: `还没填该免费模型 Key 哦，先用演示模式回你：${demo.reply}`,
      providerUsed: 'demo',
      fallback: true
    };
  }

  const cleanHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .map((h) => ({ role: h.role, content: h.content.slice(0, 300) }))
    : [];

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...cleanHistory, { role: 'user', content: safeMessage }];

  let raw = '';
  if (provider === 'zhipu') {
    raw = await callOpenAICompatible({
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: resolvedKey,
      model: model || 'glm-4-flash',
      messages
    });
  } else if (provider === 'siliconflow') {
    raw = await callOpenAICompatible({
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: resolvedKey,
      model: model || 'Qwen/Qwen2.5-7B-Instruct',
      messages
    });
  } else if (provider === 'openrouter') {
    raw = await callOpenAICompatible({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: resolvedKey,
      model: model || 'openrouter/free',
      messages,
      extraHeaders: { 'X-Title': 'Nova 3D AI Robot Toy' }
    });
  } else if (provider === 'gemini') {
    raw = await callGemini({
      apiKey: resolvedKey,
      model: model || 'gemini-2.5-flash',
      history: cleanHistory,
      message: safeMessage
    });
  } else if (provider === 'custom') {
    if (!baseUrl) {
      throw new Error('自定义模式需要填写 Base URL');
    }
    raw = await callOpenAICompatible({
      baseUrl,
      apiKey: resolvedKey || 'ollama',
      model: model || 'qwen2.5:7b',
      messages
    });
  } else {
    return { ...runDemoBrain(safeMessage), providerUsed: 'demo' };
  }

  const parsed = parseRobotResponse(raw);
  // 若小模型没能生成编舞剧本，但用户命中了内置经典动作，则补上高精度剧本兜底
  if (!parsed.choreography) {
    const builtin = matchBuiltinChoreographyIntent(safeMessage);
    if (builtin) {
      parsed.choreography = builtin.choreography;
      parsed.bgm = builtin.choreography.bgm !== 'none';
    }
  }

  return {
    ...parsed,
    providerUsed: provider
  };
}
