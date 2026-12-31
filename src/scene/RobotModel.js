import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FaceRenderer } from './FaceRenderer.js';

/**
 * 3D Q 版全身多关节机器人模型构建器（星仔 Nova）
 * 升级说明：
 * - 双段手臂关节（肩关节 leftArm/rightArm + 肘关节 leftForearm/rightForearm）
 * - 双段腿部关节（髋关节 leftLeg/rightLeg + 膝关节 leftKnee/rightKnee）
 * - 4 种可动态召唤的 3D 道具：礼帽（hat）、激光束（beam）、复古麦克风（mic）、天使光环（halo）
 * - 各身体部位保留 userData.bodyPart 以便触屏 Raycaster 精准识别
 */
export class RobotModel {
  /**
   * 创建 3D 机器人实例及其全身多关节骨骼节点
   */
  constructor() {
    this.face = new FaceRenderer();
    this.root = new THREE.Group();
    this.root.name = 'NovaRobot';

    // 共享材质（可随情绪/音量动态变色脉冲）
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14
    });

    this.jointMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.55
    });

    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      roughness: 0.25,
      metalness: 0.2,
      emissive: new THREE.Color(0x14b8a6),
      emissiveIntensity: 0.55
    });

    this.coreGlowMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.15,
      roughness: 0.2
    });

    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      roughness: 0.28,
      metalness: 0.35
    });

    this.screenMat = new THREE.MeshStandardMaterial({
      map: this.face.texture,
      emissiveMap: this.face.texture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.92,
      roughness: 0.12,
      metalness: 0.1
    });

    this.glassBezelMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.15,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08
    });

    this.targetAccent = new THREE.Color(0x2dd4bf);
    this.targetEmissive = new THREE.Color(0x14b8a6);
    this.currentAudioLevel = 0;

    this.activeProp = 'none';
    this.propScales = { hat: 0, beam: 0, mic: 0, halo: 0 };
    this.props = {};
    this.parts = {};
    this.elapsed = 0;

    this.buildHierarchy();
  }

  /**
   * 为节点及其所有子网格标记身体部位名称与阴影属性
   * @param {THREE.Object3D} obj 目标节点
   * @param {string} bodyPart 部位标识
   */
  tagBodyPart(obj, bodyPart) {
    obj.userData.bodyPart = bodyPart;
    obj.traverse((child) => {
      child.userData.bodyPart = bodyPart;
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  /**
   * 搭建机器人全身多关节骨骼层级与可召唤虚拟道具
   */
  buildHierarchy() {
    // 骨盆/身体根节点（初始 y=0.95 确保脚底稳稳贴在 y=0 舞台表面）
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.95;
    this.root.add(bodyPivot);
    this.parts.bodyPivot = bodyPivot;

    // --- 躯干 ---
    const torsoGroup = new THREE.Group();
    bodyPivot.add(torsoGroup);
    this.parts.torso = torsoGroup;

    const torsoMesh = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.92, 0.72, 6, 0.26), this.bodyMat);
    torsoMesh.position.y = 0.05;
    torsoGroup.add(torsoMesh);

    const bellyMesh = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.52, 0.12, 4, 0.1), this.glassBezelMat);
    bellyMesh.position.set(0, 0.05, 0.33);
    torsoGroup.add(bellyMesh);

    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 16, 32), this.accentMat);
    coreRing.position.set(0, 0.08, 0.4);
    torsoGroup.add(coreRing);

    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 24), this.coreGlowMat);
    coreOrb.position.set(0, 0.08, 0.39);
    coreOrb.scale.set(1, 1, 0.5);
    torsoGroup.add(coreOrb);
    this.parts.coreOrb = coreOrb;

    const waistBand = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.16, 0.64, 4, 0.07), this.trimMat);
    waistBand.position.set(0, -0.34, 0);
    torsoGroup.add(waistBand);

    // 背后迷你喷气背包
    const backpack = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.52, 0.26, 4, 0.09), this.trimMat);
    backpack.position.set(0, 0.08, -0.4);
    torsoGroup.add(backpack);
    for (const sx of [-0.16, 0.16]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.16, 16), this.jointMat);
      nozzle.position.set(sx, -0.22, -0.4);
      torsoGroup.add(nozzle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 12), this.coreGlowMat);
      flame.rotation.x = Math.PI;
      flame.position.set(sx, -0.32, -0.4);
      torsoGroup.add(flame);
    }

    // 脖子关节
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 20), this.jointMat);
    neck.position.y = 0.54;
    torsoGroup.add(neck);

    this.tagBodyPart(torsoGroup, 'torso');

    // --- 头部 ---
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.62, 0);
    torsoGroup.add(headPivot);
    this.parts.head = headPivot;

    const headShell = new THREE.Mesh(new RoundedBoxGeometry(1.52, 1.18, 1.14, 8, 0.36), this.bodyMat);
    headShell.position.y = 0.56;
    headPivot.add(headShell);
    this.tagBodyPart(headShell, 'head');

    const headCrest = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.1, 0.58, 4, 0.05), this.accentMat);
    headCrest.position.set(0, 1.13, 0);
    headPivot.add(headCrest);
    this.tagBodyPart(headCrest, 'head');

    const bezel = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.82, 0.2, 6, 0.18), this.glassBezelMat);
    bezel.position.set(0, 0.54, 0.49);
    headPivot.add(bezel);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.62), this.screenMat);
    screen.position.set(0, 0.54, 0.6);
    headPivot.add(screen);
    this.tagBodyPart(bezel, 'face');
    this.tagBodyPart(screen, 'face');

    // 左右发光大耳机耳罩
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.78, 0.56, 0);

      const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.18, 24), this.trimMat);
      earCup.rotation.z = Math.PI / 2;
      earGroup.add(earCup);

      const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 12, 24), this.accentMat);
      earRing.rotation.y = Math.PI / 2;
      earRing.position.x = side * 0.095;
      earGroup.add(earRing);

      const earInner = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 20), this.coreGlowMat);
      earInner.rotation.z = Math.PI / 2;
      earInner.position.x = side * 0.095;
      earGroup.add(earInner);

      headPivot.add(earGroup);
      this.tagBodyPart(earGroup, 'head');
    }

    // 头顶弹性小天线
    const antennaPivot = new THREE.Group();
    antennaPivot.position.set(0, 1.15, 0);
    headPivot.add(antennaPivot);
    this.parts.antenna = antennaPivot;

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.34, 14), this.jointMat);
    stem.position.y = 0.17;
    antennaPivot.add(stem);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.115, 22, 22), this.coreGlowMat);
    bulb.position.y = 0.38;
    antennaPivot.add(bulb);
    this.parts.antennaBulb = bulb;
    this.tagBodyPart(antennaPivot, 'antenna');

    // --- 道具 1：经典黑色白带微斜礼帽（MJ Fedora） ---
    const hatGroup = this.buildFedoraHat();
    hatGroup.position.set(0.08, 1.14, 0.04);
    hatGroup.rotation.set(0.14, -0.1, -0.18);
    hatGroup.visible = false;
    hatGroup.scale.setScalar(0.001);
    headPivot.add(hatGroup);
    this.props.hat = hatGroup;

    // --- 道具 2：漂浮金色天使光环 ---
    const haloGroup = new THREE.Group();
    const haloMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.055, 16, 48),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: new THREE.Color(0xfacc15),
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.6
      })
    );
    haloMesh.rotation.x = Math.PI / 2;
    haloGroup.add(haloMesh);
    haloGroup.position.set(0, 1.48, 0);
    haloGroup.visible = false;
    haloGroup.scale.setScalar(0.001);
    headPivot.add(haloGroup);
    this.props.halo = haloGroup;

    // --- 左右双段手臂（肩 + 肘） ---
    const leftArmData = this.buildArm(-1);
    leftArmData.arm.position.set(-0.6, 0.3, 0);
    torsoGroup.add(leftArmData.arm);
    this.parts.leftArm = leftArmData.arm;
    this.parts.leftForearm = leftArmData.forearm;
    this.tagBodyPart(leftArmData.arm, 'leftArm');

    const rightArmData = this.buildArm(1);
    rightArmData.arm.position.set(0.6, 0.3, 0);
    torsoGroup.add(rightArmData.arm);
    this.parts.rightArm = rightArmData.arm;
    this.parts.rightForearm = rightArmData.forearm;
    this.tagBodyPart(rightArmData.arm, 'rightArm');

    // --- 道具 3：炫彩激光能量束（挂在右手前臂） ---
    const beamGroup = this.buildLaserBeam();
    beamGroup.position.set(0.04, -0.32, 0.14);
    beamGroup.visible = false;
    beamGroup.scale.setScalar(0.001);
    this.parts.rightForearm.add(beamGroup);
    this.props.beam = beamGroup;

    // --- 道具 4：复古银色舞台麦克风（挂在右手掌） ---
    const micGroup = this.buildMicrophone();
    micGroup.position.set(0.02, -0.32, 0.12);
    micGroup.rotation.x = -0.35;
    micGroup.visible = false;
    micGroup.scale.setScalar(0.001);
    this.parts.rightForearm.add(micGroup);
    this.props.mic = micGroup;

    // --- 左右双段腿部（髋 + 膝） ---
    const leftLegData = this.buildLeg();
    leftLegData.leg.position.set(-0.24, -0.36, 0);
    bodyPivot.add(leftLegData.leg);
    this.parts.leftLeg = leftLegData.leg;
    this.parts.leftKnee = leftLegData.knee;
    this.tagBodyPart(leftLegData.leg, 'leftLeg');

    const rightLegData = this.buildLeg();
    rightLegData.leg.position.set(0.24, -0.36, 0);
    bodyPivot.add(rightLegData.leg);
    this.parts.rightLeg = rightLegData.leg;
    this.parts.rightKnee = rightLegData.knee;
    this.tagBodyPart(rightLegData.leg, 'rightLeg');

    this.root.position.y = 0;
  }

  /**
   * 构建双段手臂骨骼（大臂 arm + 前臂肘关节 forearm）
   * @param {number} side 左右方向（-1 左，1 右）
   * @returns {{ arm: THREE.Group, forearm: THREE.Group }} 肩与肘骨骼节点
   */
  buildArm(side) {
    const arm = new THREE.Group();

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 20), this.jointMat);
    arm.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.14, 8, 16), this.bodyMat);
    upperArm.position.set(side * 0.03, -0.14, 0);
    arm.add(upperArm);

    // 肘关节子节点
    const forearm = new THREE.Group();
    forearm.position.set(side * 0.03, -0.26, 0);
    arm.add(forearm);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 16), this.jointMat);
    forearm.add(elbow);

    const lowerArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.12, 8, 16), this.bodyMat);
    lowerArm.position.set(0, -0.12, 0);
    forearm.add(lowerArm);

    const wrist = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.024, 10, 20), this.accentMat);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(0, -0.21, 0);
    forearm.add(wrist);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 20), this.trimMat);
    hand.position.set(0, -0.29, 0);
    hand.scale.set(1, 0.92, 0.95);
    forearm.add(hand);

    return { arm, forearm };
  }

  /**
   * 构建双段短腿骨骼（大腿 leg + 膝关节小腿脚掌 knee）
   * 脚底相对 bodyPivot 偏移保持约 -0.95，与初始高度一致。
   * @returns {{ leg: THREE.Group, knee: THREE.Group }} 髋与膝骨骼节点
   */
  buildLeg() {
    const leg = new THREE.Group();

    const hip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 18), this.jointMat);
    leg.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.1, 8, 16), this.bodyMat);
    thigh.position.y = -0.12;
    leg.add(thigh);

    // 膝关节子节点
    const knee = new THREE.Group();
    knee.position.set(0, -0.24, 0);
    leg.add(knee);

    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 16), this.jointMat);
    knee.add(kneeBall);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.1, 8, 16), this.bodyMat);
    shin.position.y = -0.11;
    knee.add(shin);

    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.21, 0.44, 5, 0.09), this.trimMat);
    shoe.position.set(0, -0.245, 0.07);
    knee.add(shoe);

    const sole = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.06, 0.46, 3, 0.03), this.accentMat);
    sole.position.set(0, -0.33, 0.07);
    knee.add(sole);

    return { leg, knee };
  }

  /**
   * 构建迈克尔·杰克逊风格黑金白带礼帽（Fedora）
   * @returns {THREE.Group} 礼帽节点
   */
  buildFedoraHat() {
    const group = new THREE.Group();
    const hatMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.55,
      metalness: 0.18
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xe2e8f0),
      emissiveIntensity: 0.22,
      roughness: 0.3
    });

    // 宽帽檐
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 0.06, 36), hatMat);
    brim.scale.set(1.06, 1, 0.88);
    brim.castShadow = true;
    group.add(brim);

    // 帽筒
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.44, 32), hatMat);
    crown.position.y = 0.24;
    crown.scale.set(1.02, 1, 0.88);
    crown.castShadow = true;
    group.add(crown);

    // 经典白色缎带
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.578, 0.085, 32), bandMat);
    ribbon.position.y = 0.075;
    ribbon.scale.set(1.02, 1, 0.88);
    group.add(ribbon);

    return group;
  }

  /**
   * 构建奥特曼斯派修姆炫彩激光能量束道具
   * @returns {THREE.Group} 激光束节点
   */
  buildLaserBeam() {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95
    });
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55
    });

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.2, 16), coreMat);
    core.rotation.x = Math.PI / 2;
    core.position.z = 2.1;
    group.add(core);

    const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.2, 16), outerMat);
    outer.rotation.x = Math.PI / 2;
    outer.position.z = 2.1;
    group.add(outer);

    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24 + i * 0.05, 0.028, 10, 24), outerMat);
      ring.position.z = 0.4 + i * 0.95;
      group.add(ring);
    }
    return group;
  }

  /**
   * 构建复古闪亮舞台麦克风道具
   * @returns {THREE.Group} 麦克风节点
   */
  buildMicrophone() {
    const group = new THREE.Group();
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.032, 0.34, 14),
      this.jointMat
    );
    handle.position.y = 0.1;
    group.add(handle);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 20, 20),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.9,
        roughness: 0.18,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.25
      })
    );
    head.position.y = 0.3;
    group.add(head);

    return group;
  }

  /**
   * 切换当前激活的虚拟道具（支持 smooth 缩放弹出与收回）
   * @param {'none'|'hat'|'beam'|'mic'|'halo'} propName 道具名
   */
  setProp(propName = 'none') {
    this.activeProp = this.props[propName] ? propName : 'none';
  }

  /**
   * 设置情绪对应的发光主色调
   * @param {number} hex 十六进制颜色值
   */
  setAccentColor(hex) {
    this.targetAccent.setHex(hex);
    this.targetEmissive.setHex(hex);
  }

  /**
   * 更新语音音量脉冲值（驱动核心灯珠与天线球同步闪烁）
   * @param {number} level 0~1 音量值
   */
  setAudioLevel(level) {
    this.currentAudioLevel = THREE.MathUtils.clamp(level, 0, 1);
  }

  /**
   * 每帧更新面部动画、发光色渐变、音频脉冲以及道具弹出动画
   * @param {number} dt 帧间隔秒数
   */
  update(dt) {
    this.elapsed += dt;
    this.face.update(dt);

    const lerpT = Math.min(1, dt * 6);
    this.accentMat.color.lerp(this.targetAccent, lerpT);
    this.accentMat.emissive.lerp(this.targetEmissive, lerpT);
    this.coreGlowMat.color.lerp(this.targetAccent, lerpT);
    this.coreGlowMat.emissive.lerp(this.targetEmissive, lerpT);

    const pulse = 0.75 + this.currentAudioLevel * 1.4;
    this.coreGlowMat.emissiveIntensity = pulse;
    const bulbScale = 1 + this.currentAudioLevel * 0.28;
    this.parts.antennaBulb.scale.setScalar(bulbScale);

    // 道具平滑弹出/收回与动态点缀
    for (const [key, obj] of Object.entries(this.props)) {
      const targetScale = this.activeProp === key ? 1 : 0;
      this.propScales[key] = THREE.MathUtils.lerp(this.propScales[key], targetScale, Math.min(1, dt * 11));
      const s = this.propScales[key];
      if (s < 0.02 && targetScale === 0) {
        obj.visible = false;
      } else {
        obj.visible = true;
        if (key === 'beam') {
          const beamPulse = 0.9 + Math.sin(this.elapsed * 32) * 0.14;
          obj.scale.set(s * beamPulse, s * beamPulse, s);
        } else {
          obj.scale.setScalar(s);
        }
      }
    }
    if (this.props.halo.visible) {
      this.props.halo.rotation.y = this.elapsed * 2;
      this.props.halo.position.y = 1.48 + Math.sin(this.elapsed * 3.5) * 0.04;
    }
  }
}
