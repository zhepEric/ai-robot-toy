import * as THREE from 'three';

/**
 * 自由关键帧编舞播放器
 * 接收后端返回的 choreography 多拍关键帧 JSON，按每拍的 duration/ease/pose/spinY
 * 在双段多关节骨骼上平滑插值，并联动表情、粒子爆发、道具切换与舞台聚光灯。
 */
export class ChoreographyPlayer {
  /**
   * 初始化编舞播放器状态
   */
  constructor() {
    this.choreo = null;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.fromPose = null;
    this.cumulativeSpinY = 0;
    this.stepStartSpinY = 0;
    this.enteredStepIndex = -1;
  }

  /**
   * 生成默认站立姿态快照
   * @returns {object} 默认多关节姿态
   */
  createNeutralPose() {
    return {
      pos: [0, 0, 0],
      body: [0, 0, 0],
      head: [0, 0, 0],
      lArm: [0, 0, 0.14],
      lElbow: [0, 0, 0],
      rArm: [0, 0, -0.14],
      rElbow: [0, 0, 0],
      lLeg: [0, 0, 0],
      lKnee: [0, 0, 0],
      rLeg: [0, 0, 0],
      rKnee: [0, 0, 0]
    };
  }

  /**
   * 启动一套多拍关键帧编舞剧本
   * @param {object} choreo 经过后端清洗的编舞对象
   * @returns {boolean} 是否成功启动
   */
  start(choreo) {
    if (!choreo || !Array.isArray(choreo.steps) || choreo.steps.length === 0) {
      return false;
    }
    this.choreo = choreo;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.fromPose = this.createNeutralPose();
    this.cumulativeSpinY = 0;
    this.stepStartSpinY = 0;
    this.enteredStepIndex = -1;
    return true;
  }

  /**
   * 停止当前编舞播放
   */
  stop() {
    this.choreo = null;
    this.stepIndex = 0;
    this.stepElapsed = 0;
    this.enteredStepIndex = -1;
  }

  /**
   * 当前是否正在播放自由编舞
   * @returns {boolean} 是否活跃
   */
  isActive() {
    return Boolean(this.choreo);
  }

  /**
   * 当前编舞是否启用舞台聚光灯
   * @returns {boolean} 是否开启聚光灯
   */
  isSpotlightActive() {
    return Boolean(this.choreo && this.choreo.spotlight);
  }

  /**
   * 获取当前激活的道具名
   * @returns {string} 道具名称（none/hat/beam/mic/halo）
   */
  getProp() {
    return this.choreo?.prop || 'none';
  }

  /**
   * 获取当前表演名称
   * @returns {string} 节目名
   */
  getName() {
    return this.choreo?.name || '';
  }

  /**
   * 计算缓动曲线进度
   * @param {number} t 线性进度 [0, 1]
   * @param {string} ease 缓动类型
   * @returns {number} 缓动后进度
   */
  applyEase(t, ease) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    switch (ease) {
      case 'easeOut':
        return 1 - Math.pow(1 - x, 3);
      case 'easeInOut':
        return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      case 'step':
        return x < 0.25 ? 0 : 1;
      default:
        return x;
    }
  }

  /**
   * 插值两个三维数组并写入目标 THREE.Vector3 或 THREE.Euler
   * @param {THREE.Vector3|THREE.Euler} out 目标对象
   * @param {number[]} a 起始三元组
   * @param {number[]} b 结束三元组
   * @param {number} k 插值进度
   * @param {number} [offsetY=0] Y 轴基准偏移
   */
  lerpVec3(out, a, b, k, offsetY = 0) {
    const ax = a?.[0] || 0;
    const ay = a?.[1] || 0;
    const az = a?.[2] || 0;
    const bx = b?.[0] || 0;
    const by = b?.[1] || 0;
    const bz = b?.[2] || 0;
    out.x = THREE.MathUtils.lerp(ax, bx, k);
    out.y = THREE.MathUtils.lerp(ay, by, k) + offsetY;
    out.z = THREE.MathUtils.lerp(az, bz, k);
  }

  /**
   * 每帧推进关键帧进度并将插值结果写入 target 姿态对象
   * @param {number} dt 帧间隔秒数
   * @param {object} target 目标骨骼姿态对象
   * @param {(step: object) => void} [onStepEnter] 进入新关键帧时的回调（用于切换表情与粒子）
   * @returns {boolean} 是否仍在播放（返回 false 表示刚自然结束）
   */
  update(dt, target, onStepEnter) {
    if (!this.choreo) return false;

    const steps = this.choreo.steps;
    const step = steps[this.stepIndex];
    if (!step) {
      this.stop();
      return false;
    }

    // 首次进入该拍时通知外部切换表情和粒子
    if (this.enteredStepIndex !== this.stepIndex) {
      this.enteredStepIndex = this.stepIndex;
      if (typeof onStepEnter === 'function') {
        onStepEnter(step);
      }
    }

    this.stepElapsed += dt;
    const dur = Math.max(0.25, Number(step.duration) || 0.8);
    const linearT = THREE.MathUtils.clamp(this.stepElapsed / dur, 0, 1);
    const k = this.applyEase(linearT, step.ease);

    const a = this.fromPose || this.createNeutralPose();
    const b = step.pose || this.createNeutralPose();

    this.lerpVec3(target.bodyPos, a.pos, b.pos, k, 0.95);
    this.lerpVec3(target.bodyRot, a.body, b.body, k);
    this.lerpVec3(target.headRot, a.head, b.head, k);
    this.lerpVec3(target.lArmRot, a.lArm, b.lArm, k);
    this.lerpVec3(target.lElbowRot, a.lElbow, b.lElbow, k);
    this.lerpVec3(target.rArmRot, a.rArm, b.rArm, k);
    this.lerpVec3(target.rElbowRot, a.rElbow, b.rElbow, k);
    this.lerpVec3(target.lLegRot, a.lLeg, b.lLeg, k);
    this.lerpVec3(target.lKneeRot, a.lKnee, b.lKnee, k);
    this.lerpVec3(target.rLegRot, a.rLeg, b.rLeg, k);
    this.lerpVec3(target.rKneeRot, a.rKnee, b.rKnee, k);

    // 叠加本拍的旋转圈数（spinY）
    const spinDelta = Number(step.spinY) || 0;
    const currentSpin = this.stepStartSpinY + spinDelta * k;
    target.bodyRot.y += currentSpin;

    // 天线随节奏轻微摆动
    target.antennaRot.z = Math.sin(this.stepElapsed * 10) * 0.25;

    // 当前拍结束，进入下一拍
    if (this.stepElapsed >= dur) {
      this.fromPose = b;
      this.stepStartSpinY = this.cumulativeSpinY + spinDelta;
      this.cumulativeSpinY = this.stepStartSpinY;
      this.stepIndex += 1;
      this.stepElapsed = 0;

      if (this.stepIndex >= steps.length) {
        this.stop();
        return false;
      }
    }

    return true;
  }
}
