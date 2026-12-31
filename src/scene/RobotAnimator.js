import * as THREE from 'three';
import { ChoreographyPlayer } from './ChoreographyPlayer.js';

/** 各情绪对应的主光色 */
const EMOTION_COLORS = {
  normal: 0x2dd4bf,
  happy: 0x34d399,
  love: 0xf472b6,
  shy: 0xf9a8d4,
  angry: 0xf43f5e,
  dizzy: 0xfacc15,
  surprised: 0x38bdf8,
  cool: 0x60a5fa,
  sleepy: 0x818cf8,
  listening: 0x10b981
};

/** 各预设一次性动作的默认持续时长（秒） */
const ACTION_DURATIONS = {
  dance_disco: 7.2,
  dance_robot: 7.2,
  dance_happy: 7.0,
  dance_spin: 5.5,
  funny_fall: 3.4,
  funny_dizzy: 3.2,
  funny_shy: 2.8,
  funny_angry: 2.8,
  funny_laugh: 2.9,
  funny_wave: 2.6,
  happy_pet: 2.2
};

/**
 * 3D 机器人全身多关节骨骼动画状态机（星仔 Nova）
 * 集成：
 * - 基础状态（待机、倾听、思考、说话）
 * - 预设动作库（4 套舞蹈 + 7 套搞笑/触碰反应）
 * - 自由关键帧编舞播放器（ChoreographyPlayer，支持肘/膝关节、道具与舞台聚光灯）
 */
export class RobotAnimator {
  /**
   * 绑定机器人模型与粒子系统
   * @param {import('./RobotModel.js').RobotModel} model 机器人模型实例
   * @param {import('./ParticleSystem.js').ParticleSystem} particles 粒子特效系统
   */
  constructor(model, particles) {
    this.model = model;
    this.particles = particles;
    this.choreoPlayer = new ChoreographyPlayer();

    this.baseState = 'idle'; // idle | listening | thinking | talking
    this.baseEmotion = 'normal';
    this.activeAction = null;
    this.actionTime = 0;
    this.actionDuration = 0;
    this.totalTime = 0;
    this.particleCooldown = 0;
    this.squashTimer = 0;
    this.onActionEnd = null;
  }

  /**
   * 当前是否正在跳全身舞蹈或自由编舞
   * @returns {boolean} 是否处于舞蹈/表演状态
   */
  isDancing() {
    return (
      this.choreoPlayer.isActive() ||
      Boolean(this.activeAction && this.activeAction.startsWith('dance_'))
    );
  }

  /**
   * 当前是否需要点亮舞台聚光灯
   * @returns {boolean} 是否开启聚光灯
   */
  isSpotlightActive() {
    return this.choreoPlayer.isSpotlightActive();
  }

  /**
   * 获取当前正在播放的自由编舞名称
   * @returns {string} 节目名，无则返回空串
   */
  getCurrentPerformanceName() {
    return this.choreoPlayer.getName();
  }

  /**
   * 设置基础状态（当没有临时动作/编舞播放时生效）
   * @param {'idle'|'listening'|'thinking'|'talking'} state 状态名
   */
  setBaseState(state) {
    this.baseState = state || 'idle';
    if (!this.activeAction && !this.choreoPlayer.isActive()) {
      if (state === 'listening') {
        this.model.face.setEmotion('listening');
        this.model.setAccentColor(EMOTION_COLORS.listening);
      } else if (state === 'thinking') {
        this.model.face.setEmotion('surprised');
        this.model.setAccentColor(EMOTION_COLORS.cool);
      } else {
        this.model.face.setEmotion(this.baseEmotion);
        this.model.setAccentColor(EMOTION_COLORS[this.baseEmotion] || EMOTION_COLORS.normal);
      }
    }
  }

  /**
   * 启动一套多拍自由关键帧编舞剧本
   * @param {object} choreo 编舞剧本对象
   * @param {string} [fallbackEmotion='cool'] 默认表情
   */
  playChoreography(choreo, fallbackEmotion = 'cool') {
    this.activeAction = null;
    this.actionTime = 0;
    if (!this.choreoPlayer.start(choreo)) {
      this.playAction('dance_disco', fallbackEmotion);
      return;
    }
    this.baseEmotion = fallbackEmotion;
    this.model.face.setEmotion(fallbackEmotion);
    this.model.setAccentColor(EMOTION_COLORS[fallbackEmotion] || EMOTION_COLORS.cool);
    this.model.setProp(this.choreoPlayer.getProp());
    this.squashTimer = 0.28;
  }

  /**
   * 播放指定预设动作与情绪
   * @param {string} action 动作名（dance_* / funny_* / happy_pet / none）
   * @param {string} [emotion] 情绪名
   * @param {number} [durationOverride] 可选自定义时长（秒）
   */
  playAction(action, emotion = 'happy', durationOverride = 0) {
    // 切换预设动作时自动结束自由编舞并收起道具
    if (this.choreoPlayer.isActive()) {
      this.choreoPlayer.stop();
      this.model.setProp('none');
    }

    const safeEmotion = EMOTION_COLORS[emotion] ? emotion : 'happy';
    this.baseEmotion = safeEmotion;
    this.model.face.setEmotion(safeEmotion);
    this.model.setAccentColor(EMOTION_COLORS[safeEmotion]);

    if (!action || action === 'none') {
      this.activeAction = null;
      this.squashTimer = 0.25;
      return;
    }

    this.activeAction = action;
    this.actionTime = 0;
    this.actionDuration = durationOverride || ACTION_DURATIONS[action] || 3.0;
    this.particleCooldown = 0.05;
    this.squashTimer = 0.3;

    const headPos = new THREE.Vector3(0, 2.35, 0.2);
    if (action === 'happy_pet' || safeEmotion === 'love') {
      this.particles.burst('heart', headPos, 7);
    } else if (action.startsWith('dance_')) {
      this.particles.burst('music', headPos, 8);
    } else if (action === 'funny_dizzy' || action === 'funny_fall') {
      this.particles.burst('star', headPos, 7);
    } else if (action === 'funny_angry') {
      this.particles.burst('angry', headPos, 5);
    } else if (action === 'funny_shy') {
      this.particles.burst('sweat', headPos, 5);
    }
  }

  /**
   * 触发轻微 Q 弹果冻挤压效果（如被戳肚子时）
   */
  triggerSquash() {
    this.squashTimer = 0.38;
  }

  /**
   * 强制停止当前动作或自由编舞并收回道具
   */
  stopAction() {
    const hadAny = Boolean(this.activeAction || this.choreoPlayer.isActive());
    this.choreoPlayer.stop();
    this.model.setProp('none');
    this.activeAction = null;
    this.actionTime = 0;
    this.setBaseState(this.baseState);
    if (hadAny && typeof this.onActionEnd === 'function') {
      this.onActionEnd();
    }
  }

  /**
   * 每帧计算目标 11 关节骨骼姿态并平滑插值应用
   * @param {number} dt 帧间隔秒数
   */
  update(dt) {
    this.totalTime += dt;
    const t = this.totalTime;
    const p = this.model.parts;

    const target = {
      bodyPos: new THREE.Vector3(0, 0.95, 0),
      bodyRot: new THREE.Euler(0, 0, 0),
      bodyScale: new THREE.Vector3(1, 1, 1),
      headRot: new THREE.Euler(0, 0, 0),
      antennaRot: new THREE.Euler(0, 0, 0),
      lArmRot: new THREE.Euler(0, 0, 0.14),
      lElbowRot: new THREE.Euler(0, 0, 0),
      rArmRot: new THREE.Euler(0, 0, -0.14),
      rElbowRot: new THREE.Euler(0, 0, 0),
      lLegRot: new THREE.Euler(0, 0, 0),
      lKneeRot: new THREE.Euler(0, 0, 0),
      rLegRot: new THREE.Euler(0, 0, 0),
      rKneeRot: new THREE.Euler(0, 0, 0)
    };

    let choreoJustFinished = false;
    if (this.choreoPlayer.isActive()) {
      const stillRunning = this.choreoPlayer.update(dt, target, (step) => {
        if (step.emotion && EMOTION_COLORS[step.emotion]) {
          this.baseEmotion = step.emotion;
          this.model.face.setEmotion(step.emotion);
          this.model.setAccentColor(EMOTION_COLORS[step.emotion]);
        }
        if (step.particles && step.particles !== 'none') {
          this.particles.burst(step.particles, new THREE.Vector3(0, 2.38, 0.2), 6);
        }
      });
      if (!stillRunning) {
        choreoJustFinished = true;
      }
    } else if (this.activeAction) {
      this.actionTime += dt;
      this.particleCooldown -= dt;
      this.applyActionPose(this.activeAction, this.actionTime, this.actionDuration, target);

      if (this.particleCooldown <= 0) {
        const origin = new THREE.Vector3(0, 2.3, 0.2);
        if (this.activeAction.startsWith('dance_')) {
          this.particles.burst('music', origin, 3);
          this.particleCooldown = 0.65;
        } else if (this.activeAction === 'happy_pet') {
          this.particles.burst('heart', origin, 2);
          this.particleCooldown = 0.55;
        } else if (this.activeAction === 'funny_dizzy') {
          this.particles.burst('star', origin, 2);
          this.particleCooldown = 0.55;
        } else {
          this.particleCooldown = 9;
        }
      }

      if (this.actionTime >= this.actionDuration) {
        this.activeAction = null;
        this.baseEmotion = 'normal';
        this.setBaseState(this.baseState);
        if (typeof this.onActionEnd === 'function') {
          this.onActionEnd();
        }
      }
    } else {
      this.applyBasePose(this.baseState, t, target);
    }

    if (choreoJustFinished) {
      this.model.setProp('none');
      this.baseEmotion = 'happy';
      this.setBaseState(this.baseState);
      if (typeof this.onActionEnd === 'function') {
        this.onActionEnd();
      }
    }

    // 叠加果冻挤压弹性
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const wave = Math.sin(this.squashTimer * 28) * this.squashTimer * 0.42;
      target.bodyScale.set(1 + wave, 1 - wave * 0.85, 1 + wave);
    }

    const speed = this.choreoPlayer.isActive()
      ? 16
      : this.activeAction === 'dance_robot'
        ? 22
        : this.activeAction === 'funny_fall'
          ? 14
          : 11;
    const k = Math.min(1, dt * speed);

    p.bodyPivot.position.lerp(target.bodyPos, k);
    p.bodyPivot.scale.lerp(target.bodyScale, k);
    this.lerpEuler(p.bodyPivot.rotation, target.bodyRot, k);
    this.lerpEuler(p.head.rotation, target.headRot, k);
    this.lerpEuler(p.antenna.rotation, target.antennaRot, k);
    this.lerpEuler(p.leftArm.rotation, target.lArmRot, k);
    this.lerpEuler(p.leftForearm.rotation, target.lElbowRot, k);
    this.lerpEuler(p.rightArm.rotation, target.rArmRot, k);
    this.lerpEuler(p.rightForearm.rotation, target.rElbowRot, k);
    this.lerpEuler(p.leftLeg.rotation, target.lLegRot, k);
    this.lerpEuler(p.leftKnee.rotation, target.lKneeRot, k);
    this.lerpEuler(p.rightLeg.rotation, target.rLegRot, k);
    this.lerpEuler(p.rightKnee.rotation, target.rKneeRot, k);
  }

  /**
   * 欧拉角平滑插值辅助函数
   * @param {THREE.Euler} cur 当前欧拉角
   * @param {THREE.Euler} dst 目标欧拉角
   * @param {number} k 插值因子
   */
  lerpEuler(cur, dst, k) {
    cur.x = THREE.MathUtils.lerp(cur.x, dst.x, k);
    cur.y = THREE.MathUtils.lerp(cur.y, dst.y, k);
    cur.z = THREE.MathUtils.lerp(cur.z, dst.z, k);
  }

  /**
   * 计算基础状态姿态（待机、倾听、思考、说话）
   * @param {string} state 状态名
   * @param {number} t 累计时间
   * @param {object} target 目标姿态对象
   */
  applyBasePose(state, t, target) {
    const breathe = Math.sin(t * 2.4);
    target.bodyPos.y = 0.95 + breathe * 0.032;
    target.antennaRot.z = Math.sin(t * 3.1) * 0.14;
    target.antennaRot.x = Math.cos(t * 2.2) * 0.08;

    if (state === 'listening') {
      target.bodyPos.y = 0.98 + Math.abs(Math.sin(t * 5)) * 0.03;
      target.bodyRot.x = 0.1;
      target.headRot.z = Math.sin(t * 2.6) * 0.12 + 0.16;
      target.lArmRot.set(-0.28, 0, 0.32);
      target.lElbowRot.set(-0.35, 0, 0);
      target.rArmRot.set(-0.28, 0, -0.32);
      target.rElbowRot.set(-0.35, 0, 0);
      target.antennaRot.z = Math.sin(t * 10) * 0.25;
      return;
    }

    if (state === 'thinking') {
      target.headRot.set(-0.14, Math.sin(t * 2) * 0.22, -0.2);
      target.rArmRot.set(-1.1, 0.2, -0.35);
      target.rElbowRot.set(-1.2, 0, 0);
      target.lArmRot.set(-0.2, 0, 0.25);
      target.lElbowRot.set(-0.35, 0, 0);
      target.antennaRot.z = Math.sin(t * 8) * 0.35;
      return;
    }

    if (state === 'talking') {
      target.bodyPos.y = 0.95 + Math.abs(Math.sin(t * 7)) * 0.05;
      target.headRot.set(Math.sin(t * 9) * 0.09, Math.sin(t * 3.8) * 0.14, Math.sin(t * 5) * 0.08);
      target.lArmRot.set(-0.36 + Math.sin(t * 8) * 0.32, 0, 0.32 + Math.sin(t * 5) * 0.15);
      target.lElbowRot.set(-0.45 - Math.abs(Math.sin(t * 7)) * 0.3, 0, 0);
      target.rArmRot.set(-0.36 - Math.sin(t * 8) * 0.32, 0, -0.32 - Math.cos(t * 5) * 0.15);
      target.rElbowRot.set(-0.45 - Math.abs(Math.cos(t * 7)) * 0.3, 0, 0);
      return;
    }

    // 默认俏皮待机呼吸
    target.headRot.z = Math.sin(t * 1.1) * 0.08;
    target.headRot.y = Math.sin(t * 0.7) * 0.12;
    target.lArmRot.set(Math.sin(t * 2.1) * 0.08, 0, 0.18 + breathe * 0.04);
    target.lElbowRot.set(-0.18, 0, 0);
    target.rArmRot.set(-Math.sin(t * 2.1) * 0.08, 0, -0.18 - breathe * 0.04);
    target.rElbowRot.set(-0.18, 0, 0);
  }

  /**
   * 计算预设舞蹈或搞笑动作关键帧姿态（同步利用肘/膝关节提升灵动感）
   * @param {string} action 动作标识
   * @param {number} at 当前动作已播放时间（秒）
   * @param {number} dur 动作总时长（秒）
   * @param {object} target 目标姿态对象
   */
  applyActionPose(action, at, dur, target) {
    const progress = THREE.MathUtils.clamp(at / dur, 0, 1);

    switch (action) {
      case 'dance_disco': {
        const beat = at * 7.2;
        const side = Math.sin(beat * 0.5);
        const step = Math.abs(Math.sin(beat));
        target.bodyPos.x = side * 0.24;
        target.bodyPos.y = 0.95 + step * 0.22;
        target.bodyRot.z = -side * 0.18;
        target.bodyRot.y = side * 0.35;
        target.headRot.z = side * 0.2;
        target.headRot.y = -side * 0.25;
        if (side >= 0) {
          target.rArmRot.set(-2.5, 0, -0.55);
          target.rElbowRot.set(-0.15, 0, 0);
          target.lArmRot.set(-0.4, 0, 0.65);
          target.lElbowRot.set(-0.85, 0, 0);
        } else {
          target.lArmRot.set(-2.5, 0, 0.55);
          target.lElbowRot.set(-0.15, 0, 0);
          target.rArmRot.set(-0.4, 0, -0.65);
          target.rElbowRot.set(-0.85, 0, 0);
        }
        target.lLegRot.x = Math.sin(beat) * 0.45;
        target.lKneeRot.x = Math.max(0, -Math.sin(beat)) * 0.6;
        target.rLegRot.x = -Math.sin(beat) * 0.45;
        target.rKneeRot.x = Math.max(0, Math.sin(beat)) * 0.6;
        target.antennaRot.z = side * 0.45;
        break;
      }

      case 'dance_robot': {
        const q = Math.floor(at * 3.5);
        const phase = q % 4;
        target.bodyPos.y = phase % 2 === 0 ? 0.98 : 0.9;
        target.bodyRot.y = phase === 1 ? 0.42 : phase === 3 ? -0.42 : 0;
        target.headRot.y = phase === 0 ? 0.45 : phase === 2 ? -0.45 : 0;
        target.headRot.z = phase % 2 === 0 ? 0.18 : -0.18;
        target.lArmRot.set(phase === 0 ? -1.55 : phase === 2 ? -0.4 : -1.0, 0, phase === 1 ? 1.35 : 0.25);
        target.lElbowRot.set(phase % 2 === 0 ? -1.35 : -0.2, 0, 0);
        target.rArmRot.set(phase === 1 ? -1.55 : phase === 3 ? -0.4 : -1.0, 0, phase === 2 ? -1.35 : -0.25);
        target.rElbowRot.set(phase % 2 === 1 ? -1.35 : -0.2, 0, 0);
        target.lLegRot.x = phase === 1 ? -0.35 : 0.15;
        target.lKneeRot.x = phase === 1 ? 0.65 : 0.1;
        target.rLegRot.x = phase === 3 ? -0.35 : 0.15;
        target.rKneeRot.x = phase === 3 ? 0.65 : 0.1;
        target.antennaRot.x = phase % 2 === 0 ? 0.35 : -0.35;
        break;
      }

      case 'dance_happy': {
        const w = at * 9.5;
        target.bodyPos.y = 0.95 + Math.abs(Math.sin(w)) * 0.36;
        target.bodyRot.z = Math.sin(w * 0.5) * 0.24;
        target.bodyRot.y = Math.sin(w * 0.25) * 0.45;
        target.headRot.z = -Math.sin(w * 0.5) * 0.26;
        target.lArmRot.set(-2.35 + Math.sin(w) * 0.35, 0, 0.5 + Math.cos(w) * 0.25);
        target.lElbowRot.set(-0.35, 0, 0);
        target.rArmRot.set(-2.35 - Math.sin(w) * 0.35, 0, -0.5 - Math.cos(w) * 0.25);
        target.rElbowRot.set(-0.35, 0, 0);
        target.lLegRot.x = Math.sin(w) * 0.52;
        target.lKneeRot.x = Math.max(0, -Math.sin(w)) * 0.55;
        target.rLegRot.x = -Math.sin(w) * 0.52;
        target.rKneeRot.x = Math.max(0, Math.sin(w)) * 0.55;
        target.antennaRot.z = Math.sin(w) * 0.48;
        break;
      }

      case 'dance_spin': {
        if (progress < 0.72) {
          const sp = progress / 0.72;
          target.bodyPos.y = 0.95 + Math.sin(sp * Math.PI) * 0.65;
          target.bodyRot.y = sp * Math.PI * 6;
          target.lArmRot.set(0, 0, 1.35);
          target.rArmRot.set(0, 0, -1.35);
          target.lLegRot.x = -0.35;
          target.lKneeRot.x = 0.65;
          target.rLegRot.x = 0.25;
        } else {
          target.bodyPos.y = 0.92;
          target.bodyRot.y = 0.28;
          target.headRot.z = -0.15;
          target.rArmRot.set(-2.1, 0.3, -0.5);
          target.rElbowRot.set(-0.4, 0, 0);
          target.lArmRot.set(-0.3, 0, 0.85);
          target.lElbowRot.set(-0.85, 0, 0);
          target.lLegRot.x = -0.25;
          target.lKneeRot.x = 0.4;
          target.rLegRot.x = 0.25;
        }
        break;
      }

      case 'funny_fall': {
        if (progress < 0.22) {
          const f = progress / 0.22;
          target.bodyPos.y = 0.95 + Math.sin(f * Math.PI) * 0.45;
          target.bodyRot.x = -f * 1.45;
          target.lArmRot.set(-2.2, 0, 0.9);
          target.rArmRot.set(-2.2, 0, -0.9);
          target.lLegRot.x = -0.8;
          target.rLegRot.x = 0.7;
        } else if (progress < 0.72) {
          target.bodyPos.y = 0.56;
          target.bodyRot.x = -1.48;
          target.headRot.y = Math.sin(at * 14) * 0.28;
          target.lArmRot.set(-1.1 + Math.sin(at * 18) * 0.45, 0, 0.8);
          target.rArmRot.set(-1.1 - Math.sin(at * 18) * 0.45, 0, -0.8);
          target.lLegRot.x = Math.sin(at * 22) * 0.55;
          target.lKneeRot.x = 0.45;
          target.rLegRot.x = -Math.sin(at * 22) * 0.55;
          target.rKneeRot.x = 0.45;
        } else {
          const up = (progress - 0.72) / 0.28;
          target.bodyPos.y = 0.56 + up * 0.39 + Math.sin(up * Math.PI) * 0.16;
          target.bodyRot.x = -1.48 * (1 - up);
          target.lArmRot.set(-0.4 * (1 - up), 0, 0.2);
          target.rArmRot.set(-0.4 * (1 - up), 0, -0.2);
        }
        break;
      }

      case 'funny_dizzy': {
        const w = at * 8;
        target.bodyPos.x = Math.sin(w * 0.6) * 0.2;
        target.bodyRot.z = Math.sin(w) * 0.28;
        target.bodyRot.x = Math.cos(w) * 0.18;
        target.headRot.z = -Math.sin(w * 1.1) * 0.32;
        target.headRot.y = Math.sin(w * 0.7) * 0.45;
        target.lArmRot.set(-0.6, 0, 0.9 + Math.sin(w) * 0.3);
        target.rArmRot.set(-0.6, 0, -0.9 - Math.sin(w) * 0.3);
        target.antennaRot.z = Math.sin(w * 1.8) * 0.6;
        break;
      }

      case 'funny_shy': {
        const s = at * 7;
        target.bodyRot.y = Math.sin(s * 0.6) * 0.35;
        target.bodyPos.y = 0.92 + Math.abs(Math.sin(s)) * 0.06;
        target.headRot.x = 0.18;
        target.headRot.z = Math.sin(s * 0.6) * 0.18;
        target.lArmRot.set(-1.35, -0.35, -0.25);
        target.lElbowRot.set(-1.45, 0, 0);
        target.rArmRot.set(-1.35, 0.35, 0.25);
        target.rElbowRot.set(-1.45, 0, 0);
        target.lLegRot.z = -0.14;
        target.rLegRot.z = 0.14;
        target.antennaRot.x = 0.25;
        break;
      }

      case 'funny_angry': {
        const f = at * 16;
        target.bodyPos.y = 0.95 + Math.abs(Math.sin(f)) * 0.11;
        target.headRot.x = 0.16;
        target.headRot.y = Math.sin(f * 0.5) * 0.15;
        target.lArmRot.set(-0.15, 0, 0.92);
        target.lElbowRot.set(-1.1, 0, 0);
        target.rArmRot.set(-0.15, 0, -0.92);
        target.rElbowRot.set(-1.1, 0, 0);
        target.lLegRot.x = Math.max(0, Math.sin(f)) * 0.68;
        target.lKneeRot.x = Math.max(0, Math.sin(f)) * 0.55;
        target.rLegRot.x = Math.max(0, -Math.sin(f)) * 0.68;
        target.rKneeRot.x = Math.max(0, -Math.sin(f)) * 0.55;
        target.antennaRot.z = Math.sin(f * 1.5) * 0.4;
        break;
      }

      case 'funny_laugh': {
        const l = at * 14;
        target.bodyPos.y = 0.95 + Math.abs(Math.sin(l * 0.5)) * 0.22;
        target.bodyRot.x = Math.sin(l) * 0.24;
        target.headRot.x = -0.22 + Math.sin(l) * 0.2;
        target.lArmRot.set(-0.65, -0.25, -0.15);
        target.lElbowRot.set(-1.15, 0, 0);
        target.rArmRot.set(-0.65, 0.25, 0.15);
        target.rElbowRot.set(-1.15, 0, 0);
        target.lLegRot.x = Math.sin(l * 0.5) * 0.28;
        target.rLegRot.x = -Math.sin(l * 0.5) * 0.28;
        break;
      }

      case 'funny_wave': {
        const w = at * 10;
        target.bodyPos.y = 0.95 + Math.abs(Math.sin(w * 0.5)) * 0.08;
        target.headRot.z = -0.18;
        target.rArmRot.set(-2.3, 0, -0.5 + Math.sin(w) * 0.35);
        target.rElbowRot.set(-0.45, 0, 0);
        target.lArmRot.set(0.1, 0, 0.28);
        target.antennaRot.z = -Math.sin(w) * 0.25;
        break;
      }

      case 'happy_pet': {
        const p = at * 6.5;
        target.bodyPos.y = 0.92 + Math.sin(p) * 0.05;
        target.bodyScale.set(1.04, 0.95 + Math.sin(p) * 0.03, 1.04);
        target.headRot.z = Math.sin(p) * 0.24;
        target.headRot.x = -0.12;
        target.lArmRot.set(-0.55, 0, 0.65 + Math.sin(p) * 0.15);
        target.lElbowRot.set(-0.6, 0, 0);
        target.rArmRot.set(-0.55, 0, -0.65 - Math.sin(p) * 0.15);
        target.rElbowRot.set(-0.6, 0, 0);
        target.antennaRot.z = Math.sin(p * 1.4) * 0.45;
        break;
      }

      default:
        break;
    }
  }
}
