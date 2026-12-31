/**
 * 自由关键帧编舞剧本库与安全清洗模块
 * 统一定义“多关节关键帧 JSON 剧本（DSL）”结构：
 * - 支持 builtin 高精度剧本（如迈克尔·杰克逊太空步/45°前倾、太极、奥特曼光线、企鹅舞、舞台主唱）
 * - 支持对免费大模型即兴生成的任意 choreography JSON 进行严格白名单校验与关节角度/位移安全钳制
 */

/** 允许的道具白名单 */
export const ALLOWED_PROPS = ['none', 'hat', 'beam', 'mic', 'halo'];

/** 允许的 BGM 风格白名单 */
export const ALLOWED_BGMS = ['none', 'mj', 'disco', 'robot', 'happy', 'spin', 'epic'];

/** 允许的缓动曲线白名单 */
export const ALLOWED_EASES = ['linear', 'easeInOut', 'easeOut', 'step'];

/** 允许的粒子效果白名单 */
export const ALLOWED_PARTICLES = ['none', 'heart', 'music', 'star', 'angry', 'sweat'];

/** 允许的表情白名单 */
export const ALLOWED_CHOREO_EMOTIONS = [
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

/** 关节数组字段列表 */
const JOINT_KEYS = [
  'body',
  'head',
  'lArm',
  'lElbow',
  'rArm',
  'rElbow',
  'lLeg',
  'lKnee',
  'rLeg',
  'rKnee'
];

/**
 * 数值钳制辅助函数
 * @param {unknown} value 待钳制的值
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @param {number} fallback 无效时的默认值
 * @returns {number} 合法数值
 */
function clampNum(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * 清洗三维向量数组 [x, y, z]
 * @param {unknown} arr 原始数组
 * @param {[number, number, number]} mins 各轴最小值
 * @param {[number, number, number]} maxs 各轴最大值
 * @param {[number, number, number]} defaults 默认值
 * @returns {[number, number, number]} 清洗后的三元数组
 */
function sanitizeVec3(arr, mins, maxs, defaults = [0, 0, 0]) {
  if (!Array.isArray(arr)) return defaults;
  return [
    clampNum(arr[0], mins[0], maxs[0], defaults[0]),
    clampNum(arr[1], mins[1], maxs[1], defaults[1]),
    clampNum(arr[2], mins[2], maxs[2], defaults[2])
  ];
}

/**
 * 对单拍姿态对象进行安全校验与弧度范围钳制
 * @param {unknown} rawPose 原始姿态对象
 * @returns {object} 标准化后的姿态对象
 */
function sanitizePose(rawPose) {
  const src = rawPose && typeof rawPose === 'object' ? rawPose : {};
  const pose = {
    pos: sanitizeVec3(src.pos, [-1.2, -0.35, -0.8], [1.2, 0.85, 0.8], [0, 0, 0])
  };

  for (const key of JOINT_KEYS) {
    if (key === 'lKnee' || key === 'rKnee') {
      // 膝关节主要向后弯曲（正值）
      pose[key] = sanitizeVec3(src[key], [-0.4, -0.3, -0.3], [2.2, 0.3, 0.3], [0, 0, 0]);
    } else if (key === 'lElbow' || key === 'rElbow') {
      // 肘关节主要向前屈曲（负值）
      pose[key] = sanitizeVec3(src[key], [-2.5, -0.8, -1.2], [0.6, 0.8, 1.2], [0, 0, 0]);
    } else if (key === 'head') {
      pose[key] = sanitizeVec3(src[key], [-0.8, -1.2, -0.6], [0.8, 1.2, 0.6], [0, 0, 0]);
    } else {
      pose[key] = sanitizeVec3(src[key], [-3.2, -2.5, -2.5], [3.2, 2.5, 2.5], [0, 0, 0]);
    }
  }
  return pose;
}

/**
 * 对内置或 LLM 实时生成的 choreography JSON 进行安全清洗
 * 保证步数、总时长、关节角度、位移、道具及 BGM 均处于安全范围，绝不穿模或报错。
 * @param {unknown} raw 原始编舞对象
 * @returns {object | null} 合法编舞对象，结构无效时返回 null
 */
export function sanitizeChoreography(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps) || raw.steps.length === 0) {
    return null;
  }

  const name = String(raw.name || '即兴自由编舞').trim().slice(0, 24);
  const prop = ALLOWED_PROPS.includes(raw.prop) ? raw.prop : 'none';
  const bgm = ALLOWED_BGMS.includes(raw.bgm) ? raw.bgm : 'none';
  const spotlight = Boolean(raw.spotlight);

  const steps = [];
  let totalDuration = 0;
  for (const rawStep of raw.steps.slice(0, 12)) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const duration = clampNum(rawStep.duration, 0.25, 3.0, 0.8);
    if (totalDuration + duration > 16) break;
    totalDuration += duration;

    steps.push({
      duration,
      ease: ALLOWED_EASES.includes(rawStep.ease) ? rawStep.ease : 'easeInOut',
      emotion: ALLOWED_CHOREO_EMOTIONS.includes(rawStep.emotion) ? rawStep.emotion : 'cool',
      particles: ALLOWED_PARTICLES.includes(rawStep.particles) ? rawStep.particles : 'none',
      spinY: clampNum(rawStep.spinY, -Math.PI * 6, Math.PI * 6, 0),
      pose: sanitizePose(rawStep.pose)
    });
  }

  if (steps.length === 0) return null;
  return { name, prop, bgm, spotlight, steps };
}

/** 内置高精度多关节关键帧剧本库 */
export const BUILTIN_CHOREOGRAPHIES = {
  /** 迈克尔·杰克逊经典秀：压礼帽 → 4拍太空步滑行 → 45°反重力前倾 → 720°疾速旋转 → 单手指天定格 */
  mj_classic: {
    name: '迈克尔·杰克逊经典秀',
    prop: 'hat',
    bgm: 'mj',
    spotlight: true,
    steps: [
      {
        duration: 0.9,
        ease: 'easeOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0.55, 0, 0],
          body: [0.06, -1.05, 0],
          head: [0.16, 0.45, -0.1],
          rArm: [-2.15, 0.25, -0.25],
          rElbow: [-1.15, 0, 0],
          lArm: [-0.25, 0, 0.45],
          lElbow: [-0.6, 0, 0],
          lLeg: [-0.15, 0, 0],
          lKnee: [0.22, 0, 0],
          rLeg: [0.2, 0, 0],
          rKnee: [0.15, 0, 0]
        }
      },
      {
        duration: 0.65,
        ease: 'linear',
        emotion: 'cool',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [0.25, -0.02, 0],
          body: [0.04, -1.25, 0],
          head: [0.14, 0.55, -0.06],
          rArm: [-0.65, 0, -0.28],
          rElbow: [-0.85, 0, 0],
          lArm: [0.45, 0, 0.28],
          lElbow: [-0.55, 0, 0],
          lLeg: [-0.58, 0, 0],
          lKnee: [1.05, 0, 0],
          rLeg: [0.38, 0, 0],
          rKnee: [0.04, 0, 0]
        }
      },
      {
        duration: 0.65,
        ease: 'linear',
        emotion: 'cool',
        particles: 'none',
        spinY: 0,
        pose: {
          pos: [-0.08, 0.02, 0],
          body: [0.04, -1.25, 0],
          head: [0.14, 0.55, 0.06],
          rArm: [0.45, 0, -0.28],
          rElbow: [-0.55, 0, 0],
          lArm: [-0.65, 0, 0.28],
          lElbow: [-0.85, 0, 0],
          lLeg: [0.38, 0, 0],
          lKnee: [0.04, 0, 0],
          rLeg: [-0.58, 0, 0],
          rKnee: [1.05, 0, 0]
        }
      },
      {
        duration: 0.65,
        ease: 'linear',
        emotion: 'cool',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [-0.42, -0.02, 0],
          body: [0.04, -1.25, 0],
          head: [0.14, 0.55, -0.06],
          rArm: [-0.65, 0, -0.28],
          rElbow: [-0.85, 0, 0],
          lArm: [0.45, 0, 0.28],
          lElbow: [-0.55, 0, 0],
          lLeg: [-0.58, 0, 0],
          lKnee: [1.05, 0, 0],
          rLeg: [0.38, 0, 0],
          rKnee: [0.04, 0, 0]
        }
      },
      {
        duration: 0.65,
        ease: 'linear',
        emotion: 'cool',
        particles: 'none',
        spinY: 0,
        pose: {
          pos: [-0.72, 0.02, 0],
          body: [0.04, -1.25, 0],
          head: [0.14, 0.55, 0.06],
          rArm: [0.45, 0, -0.28],
          rElbow: [-0.55, 0, 0],
          lArm: [-0.65, 0, 0.28],
          lElbow: [-0.85, 0, 0],
          lLeg: [0.38, 0, 0],
          lKnee: [0.04, 0, 0],
          rLeg: [-0.58, 0, 0],
          rKnee: [1.05, 0, 0]
        }
      },
      {
        duration: 0.75,
        ease: 'easeInOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, 0, 0],
          body: [0.08, 0.85, 0],
          head: [0.16, -0.5, 0],
          rArm: [-2.1, 0.2, -0.2],
          rElbow: [-1.1, 0, 0],
          lArm: [-0.1, 0, 0.55],
          lElbow: [-0.5, 0, 0],
          lLeg: [0.08, 0, 0],
          lKnee: [0.05, 0, 0],
          rLeg: [-0.12, 0, 0],
          rKnee: [0.15, 0, 0]
        }
      },
      {
        // 经典 45° 反重力前倾定格
        duration: 1.35,
        ease: 'easeOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, -0.18, 0.35],
          body: [0.68, 0, 0],
          head: [-0.28, 0, 0],
          lArm: [0.22, 0, 0.14],
          lElbow: [-0.1, 0, 0],
          rArm: [0.22, 0, -0.14],
          rElbow: [-0.1, 0, 0],
          lLeg: [0.02, 0, 0],
          lKnee: [0, 0, 0],
          rLeg: [0.02, 0, 0],
          rKnee: [0, 0, 0]
        }
      },
      {
        // 疾速 720° 旋转
        duration: 0.95,
        ease: 'easeInOut',
        emotion: 'happy',
        particles: 'music',
        spinY: Math.PI * 4,
        pose: {
          pos: [0, 0.25, 0],
          body: [0, 0, 0],
          head: [0, 0, 0],
          lArm: [-0.9, 0, 0.45],
          lElbow: [-1.1, 0, 0],
          rArm: [-0.9, 0, -0.45],
          rElbow: [-1.1, 0, 0],
          lLeg: [-0.18, 0, 0],
          lKnee: [0.4, 0, 0],
          rLeg: [0.18, 0, 0],
          rKnee: [0.25, 0, 0]
        }
      },
      {
        // 经典踮脚单手指天定格 Pose
        duration: 1.45,
        ease: 'easeOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, 0.08, 0],
          body: [-0.08, 0.35, -0.06],
          head: [-0.12, -0.25, 0.12],
          rArm: [-2.85, 0.1, -0.35],
          rElbow: [-0.15, 0, 0],
          lArm: [-0.25, 0, 0.72],
          lElbow: [-1.1, 0, 0],
          lLeg: [-0.25, 0, 0.08],
          lKnee: [0.55, 0, 0],
          rLeg: [0.12, 0, -0.06],
          rKnee: [0.12, 0, 0]
        }
      }
    ]
  },

  /** 太极宗师：沉肩坠肘、马步起势、左右云手、单鞭定格 */
  tai_chi: {
    name: '太极宗师起势',
    prop: 'none',
    bgm: 'epic',
    spotlight: false,
    steps: [
      {
        duration: 1.1,
        ease: 'easeInOut',
        emotion: 'normal',
        particles: 'none',
        spinY: 0,
        pose: {
          pos: [0, -0.14, 0],
          body: [0.05, 0, 0],
          head: [0, 0, 0],
          lArm: [-1.35, 0, 0.25],
          lElbow: [-0.35, 0, 0],
          rArm: [-1.35, 0, -0.25],
          rElbow: [-0.35, 0, 0],
          lLeg: [-0.32, 0, 0.25],
          lKnee: [0.68, 0, 0],
          rLeg: [-0.32, 0, -0.25],
          rKnee: [0.68, 0, 0]
        }
      },
      {
        duration: 1.25,
        ease: 'easeInOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [-0.18, -0.18, 0],
          body: [0.04, 0.48, 0],
          head: [0, -0.35, 0],
          lArm: [-1.65, -0.3, 0.45],
          lElbow: [-0.95, 0, 0],
          rArm: [-0.75, 0.4, -0.15],
          rElbow: [-1.25, 0, 0],
          lLeg: [-0.45, 0, 0.3],
          lKnee: [0.85, 0, 0],
          rLeg: [0.1, 0, -0.22],
          rKnee: [0.22, 0, 0]
        }
      },
      {
        duration: 1.25,
        ease: 'easeInOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0.18, -0.18, 0],
          body: [0.04, -0.48, 0],
          head: [0, 0.35, 0],
          rArm: [-1.65, 0.3, -0.45],
          rElbow: [-0.95, 0, 0],
          lArm: [-0.75, -0.4, 0.15],
          lElbow: [-1.25, 0, 0],
          rLeg: [-0.45, 0, -0.3],
          rKnee: [0.85, 0, 0],
          lLeg: [0.1, 0, 0.22],
          lKnee: [0.22, 0, 0]
        }
      },
      {
        duration: 1.3,
        ease: 'easeOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, -0.12, 0.1],
          body: [0.06, 0, 0],
          head: [0, 0, 0],
          lArm: [-1.5, 0, 0.85],
          lElbow: [-0.15, 0, 0],
          rArm: [-1.45, 0, -0.22],
          rElbow: [-0.85, 0, 0],
          lLeg: [-0.35, 0, 0.28],
          lKnee: [0.7, 0, 0],
          rLeg: [0.15, 0, -0.2],
          rKnee: [0.18, 0, 0]
        }
      }
    ]
  },

  /** 奥特曼斯派修姆光线：蓄力下蹲 → 腾空变身 → 经典十字发射光线 */
  ultraman_beam: {
    name: '斯派修姆光线',
    prop: 'beam',
    bgm: 'epic',
    spotlight: true,
    steps: [
      {
        duration: 0.75,
        ease: 'easeInOut',
        emotion: 'angry',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, -0.2, 0],
          body: [0.22, 0, 0],
          head: [-0.16, 0, 0],
          lArm: [-0.55, 0, 0.65],
          lElbow: [-1.25, 0, 0],
          rArm: [-0.55, 0, -0.65],
          rElbow: [-1.25, 0, 0],
          lLeg: [-0.5, 0, 0.22],
          lKnee: [1.05, 0, 0],
          rLeg: [-0.5, 0, -0.22],
          rKnee: [1.05, 0, 0]
        }
      },
      {
        duration: 0.7,
        ease: 'easeOut',
        emotion: 'surprised',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, 0.36, 0],
          body: [-0.08, 0, 0],
          head: [-0.08, 0, 0],
          rArm: [-2.75, 0, -0.25],
          rElbow: [-0.2, 0, 0],
          lArm: [-0.2, 0, 0.65],
          lElbow: [-1.05, 0, 0],
          lLeg: [-0.25, 0, 0],
          lKnee: [0.55, 0, 0],
          rLeg: [0.15, 0, 0],
          rKnee: [0.12, 0, 0]
        }
      },
      {
        // 经典双臂十字发射激光
        duration: 1.9,
        ease: 'easeOut',
        emotion: 'cool',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, -0.08, -0.1],
          body: [0.08, 0.2, 0],
          head: [-0.05, -0.15, 0],
          rArm: [-1.55, 0, -0.08],
          rElbow: [-1.25, 0.2, 0],
          lArm: [-1.45, -0.75, 0.4],
          lElbow: [-1.1, 0, -0.55],
          lLeg: [-0.35, 0, 0.26],
          lKnee: [0.62, 0, 0],
          rLeg: [0.22, 0, -0.2],
          rKnee: [0.25, 0, 0]
        }
      },
      {
        duration: 0.8,
        ease: 'easeInOut',
        emotion: 'happy',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [0, 0, 0],
          body: [0, 0, 0],
          head: [0, 0, -0.12],
          rArm: [-1.95, 0, -0.55],
          rElbow: [-0.5, 0, 0],
          lArm: [0, 0, 0.3],
          lElbow: [-0.25, 0, 0],
          lLeg: [0, 0, 0],
          lKnee: [0, 0, 0],
          rLeg: [0, 0, 0],
          rKnee: [0, 0, 0]
        }
      }
    ]
  },

  /** 企鹅摇摆舞：双翅外撇左右晃悠小碎步 */
  penguin_walk: {
    name: '企鹅摇摆舞',
    prop: 'none',
    bgm: 'happy',
    spotlight: false,
    steps: [
      {
        duration: 0.55,
        ease: 'easeInOut',
        emotion: 'happy',
        particles: 'heart',
        spinY: 0,
        pose: {
          pos: [-0.22, 0.04, 0],
          body: [0.05, 0.12, 0.24],
          head: [0, 0.1, -0.18],
          lArm: [0, 0, 0.92],
          lElbow: [-0.1, 0, 0],
          rArm: [0, 0, -0.92],
          rElbow: [-0.1, 0, 0],
          lLeg: [-0.32, 0, 0.12],
          lKnee: [0.35, 0, 0],
          rLeg: [0.18, 0, -0.12],
          rKnee: [0.1, 0, 0]
        }
      },
      {
        duration: 0.55,
        ease: 'easeInOut',
        emotion: 'happy',
        particles: 'none',
        spinY: 0,
        pose: {
          pos: [0.22, 0.04, 0],
          body: [0.05, -0.12, -0.24],
          head: [0, -0.1, 0.18],
          lArm: [0, 0, 0.92],
          lElbow: [-0.1, 0, 0],
          rArm: [0, 0, -0.92],
          rElbow: [-0.1, 0, 0],
          lLeg: [0.18, 0, 0.12],
          lKnee: [0.1, 0, 0],
          rLeg: [-0.32, 0, -0.12],
          rKnee: [0.35, 0, 0]
        }
      },
      {
        duration: 0.55,
        ease: 'easeInOut',
        emotion: 'love',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [-0.22, 0.04, 0],
          body: [0.05, 0.12, 0.24],
          head: [0, 0.1, -0.18],
          lArm: [0, 0, 1.15],
          lElbow: [-0.15, 0, 0],
          rArm: [0, 0, -1.15],
          rElbow: [-0.15, 0, 0],
          lLeg: [-0.32, 0, 0.12],
          lKnee: [0.35, 0, 0],
          rLeg: [0.18, 0, -0.12],
          rKnee: [0.1, 0, 0]
        }
      },
      {
        duration: 0.55,
        ease: 'easeInOut',
        emotion: 'happy',
        particles: 'none',
        spinY: 0,
        pose: {
          pos: [0.22, 0.04, 0],
          body: [0.05, -0.12, -0.24],
          head: [0, -0.1, 0.18],
          lArm: [0, 0, 1.15],
          lElbow: [-0.15, 0, 0],
          rArm: [0, 0, -1.15],
          rElbow: [-0.15, 0, 0],
          lLeg: [0.18, 0, 0.12],
          lKnee: [0.1, 0, 0],
          rLeg: [-0.32, 0, -0.12],
          rKnee: [0.35, 0, 0]
        }
      },
      {
        duration: 0.9,
        ease: 'easeOut',
        emotion: 'happy',
        particles: 'heart',
        spinY: Math.PI * 2,
        pose: {
          pos: [0, 0.18, 0],
          body: [0, 0, 0],
          head: [-0.12, 0, 0],
          lArm: [0, 0, 1.3],
          lElbow: [0, 0, 0],
          rArm: [0, 0, -1.3],
          rElbow: [0, 0, 0],
          lLeg: [-0.2, 0, 0],
          lKnee: [0.4, 0, 0],
          rLeg: [-0.2, 0, 0],
          rKnee: [0.4, 0, 0]
        }
      }
    ]
  },

  /** 舞台主唱 Solo：手持闪亮麦克风深情摇摆献唱 */
  concert_sing: {
    name: '舞台主唱 Solo',
    prop: 'mic',
    bgm: 'disco',
    spotlight: true,
    steps: [
      {
        duration: 0.9,
        ease: 'easeOut',
        emotion: 'happy',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [0, 0, 0],
          body: [-0.05, -0.25, 0.08],
          head: [-0.1, 0.18, -0.12],
          rArm: [-1.45, 0.3, -0.2],
          rElbow: [-1.35, 0, 0],
          lArm: [-0.6, 0, 0.85],
          lElbow: [-0.45, 0, 0],
          lLeg: [-0.18, 0, 0.12],
          lKnee: [0.25, 0, 0],
          rLeg: [0.1, 0, -0.12],
          rKnee: [0.1, 0, 0]
        }
      },
      {
        duration: 1.0,
        ease: 'easeInOut',
        emotion: 'love',
        particles: 'heart',
        spinY: 0,
        pose: {
          pos: [-0.18, 0.04, 0],
          body: [0.06, 0.25, -0.1],
          head: [-0.14, -0.2, 0.14],
          rArm: [-1.55, 0.35, -0.15],
          rElbow: [-1.35, 0, 0],
          lArm: [-2.25, 0, 0.65],
          lElbow: [-0.35, 0, 0],
          lLeg: [0.12, 0, 0.12],
          lKnee: [0.12, 0, 0],
          rLeg: [-0.25, 0, -0.12],
          rKnee: [0.4, 0, 0]
        }
      },
      {
        duration: 1.0,
        ease: 'easeInOut',
        emotion: 'cool',
        particles: 'music',
        spinY: 0,
        pose: {
          pos: [0.18, 0.06, 0],
          body: [-0.12, -0.35, 0.12],
          head: [-0.22, 0.25, -0.08],
          rArm: [-1.45, 0.25, -0.2],
          rElbow: [-1.35, 0, 0],
          lArm: [-1.85, 0, 0.9],
          lElbow: [-0.7, 0, 0],
          lLeg: [-0.2, 0, 0.12],
          lKnee: [0.32, 0, 0],
          rLeg: [0.15, 0, -0.12],
          rKnee: [0.1, 0, 0]
        }
      },
      {
        duration: 1.1,
        ease: 'easeOut',
        emotion: 'love',
        particles: 'star',
        spinY: 0,
        pose: {
          pos: [0, 0, 0.15],
          body: [0.22, 0, 0],
          head: [0.12, 0, 0.08],
          rArm: [-0.9, 0.1, -0.3],
          rElbow: [-1.0, 0, 0],
          lArm: [-2.3, 0, 0.5],
          lElbow: [-0.25, 0, 0],
          lLeg: [0.05, 0, 0.08],
          lKnee: [0.05, 0, 0],
          rLeg: [0.05, 0, -0.08],
          rKnee: [0.05, 0, 0]
        }
      }
    ]
  }
};

/**
 * 获取指定内置剧本的深拷贝副本（避免运行期修改原模板）
 * @param {string} key 剧本键值
 * @returns {object | null} 剧本副本
 */
export function getBuiltinChoreography(key) {
  const tpl = BUILTIN_CHOREOGRAPHIES[key];
  if (!tpl) return null;
  return JSON.parse(JSON.stringify(tpl));
}

/**
 * 根据自然语言意图匹配内置经典多关节编舞剧本（演示模式与小模型兜底共用）
 * @param {string} text 用户输入文本
 * @returns {{ key: string, choreography: object, reply: string, emotion: string } | null} 匹配结果
 */
export function matchBuiltinChoreographyIntent(text) {
  const t = String(text || '').toLowerCase();

  if (/迈克尔|杰克逊|michael|jackson|\bmj\b|太空步|月球漫步|moonwalk|45度|前倾|礼帽/.test(t)) {
    return {
      key: 'mj_classic',
      choreography: getBuiltinChoreography('mj_classic'),
      reply: '灯光聚光灯打起来！看星仔给你表演迈克尔杰克逊经典太空步和四十五度反重力前倾，熬！',
      emotion: 'cool'
    };
  }

  if (/太极|功夫|武术|打拳|咏春|马步/.test(t)) {
    return {
      key: 'tai_chi',
      choreography: getBuiltinChoreography('tai_chi'),
      reply: '吸气，沉肩坠肘！星仔这就给你打一套以柔克刚的太极宗师起势！',
      emotion: 'cool'
    };
  }

  if (/奥特曼|迪迦|光线|激光|发射|变身|斯派修姆/.test(t)) {
    return {
      key: 'ultraman_beam',
      choreography: getBuiltinChoreography('ultraman_beam'),
      reply: '恰！能量充满！星仔变身发射超级斯派修姆光线，哔哔哔！',
      emotion: 'cool'
    };
  }

  if (/企鹅|鸭子|摇摆走|笨笨走/.test(t)) {
    return {
      key: 'penguin_walk',
      choreography: getBuiltinChoreography('penguin_walk'),
      reply: '左摇右摆，星仔秒变南极最圆润可爱的小企鹅来啦！',
      emotion: 'happy'
    };
  }

  if (/唱歌|演唱|主唱|麦霸|来首歌|演唱会|solo|mic/.test(t)) {
    return {
      key: 'concert_sing',
      choreography: getBuiltinChoreography('concert_sing'),
      reply: '把手机亮度调高当作荧光棒！星仔拿着闪亮麦克风给你献唱一曲啦！',
      emotion: 'love'
    };
  }

  return null;
}
