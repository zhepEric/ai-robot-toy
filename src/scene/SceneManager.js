import * as THREE from 'three';
import { RobotModel } from './RobotModel.js';
import { ParticleSystem } from './ParticleSystem.js';
import { RobotAnimator } from './RobotAnimator.js';

/**
 * Three.js 场景总控与全屏触碰/摇一摇交互引擎
 * 负责搭建舞台、灯光、迪斯科舞池彩灯、自适应手机竖屏相机，
 * 并通过 Raycaster 识别用户摸头、戳脸、戳肚子、点手、点脚、拖拽旋转及摇一摇手机。
 */
export class SceneManager {
  /**
   * 初始化渲染器、舞台与交互监听器
   * @param {HTMLElement} container 画布挂载容器
   * @param {object} callbacks 交互回调集合
   * @param {(part: string, isSwipe?: boolean) => void} [callbacks.onPartTouch] 触碰身体部位回调
   * @param {() => void} [callbacks.onShake] 摇一摇手机回调
   * @param {() => void} [callbacks.onDanceEnd] 舞蹈/动作自然结束回调
   */
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onPartTouch = callbacks.onPartTouch || null;
    this.onShake = callbacks.onShake || null;
    this.onDanceEnd = callbacks.onDanceEnd || null;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0b1530, 0.055);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);

    this.particles = new ParticleSystem(this.scene);
    this.robot = new RobotModel();
    this.scene.add(this.robot.root);
    this.animator = new RobotAnimator(this.robot, this.particles);
    this.animator.onActionEnd = () => {
      if (this.onDanceEnd) this.onDanceEnd();
    };

    // 旋转视角与拖拽状态
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.orbitAngle = 0;
    this.targetOrbitAngle = 0;
    this.lastInteractTime = 0;
    this.lastPetSwipeTime = 0;
    this.lastShakeTime = 0;

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.rafId = 0;

    this.setupLights();
    this.setupStage();
    this.handleResize();
    this.bindEvents();
    this.startLoop();
  }

  /**
   * 搭建三点照明与跳舞动态霓虹射灯
   */
  setupLights() {
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
    hemiLight.position.set(0, 8, 0);
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(3.5, 6.2, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.radius = 3;
    this.scene.add(keyLight);
    this.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-4, 3.5, -4);
    this.scene.add(rimLight);

    // 跳舞派对彩灯
    this.discoLightA = new THREE.PointLight(0xff4db8, 0, 14);
    this.discoLightA.position.set(2.8, 3.4, 2.2);
    this.scene.add(this.discoLightA);

    this.discoLightB = new THREE.PointLight(0x22d3ee, 0, 14);
    this.discoLightB.position.set(-2.8, 3.4, 2.2);
    this.scene.add(this.discoLightB);

    // 表演聚光灯（MJ 经典秀 / 奥特曼光线 / 演唱会 Solo 激活）
    this.spotLight = new THREE.SpotLight(0xfffbeb, 0, 18, Math.PI / 6.5, 0.48, 1.0);
    this.spotLight.position.set(0, 7.2, 2.6);
    this.spotLight.target = this.robot.root;
    this.scene.add(this.spotLight);
  }

  /**
   * 搭建科技感圆形发光舞台底座与星空背景点缀
   */
  setupStage() {
    // 中心圆台
    const stageGeo = new THREE.CylinderGeometry(1.85, 2.15, 0.24, 48);
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x16223c,
      roughness: 0.32,
      metalness: 0.55
    });
    const stage = new THREE.Mesh(stageGeo, stageMat);
    stage.position.y = -0.12;
    stage.receiveShadow = true;
    this.scene.add(stage);

    // 舞台边缘霓虹光环
    this.stageRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 1.0,
      roughness: 0.2
    });
    this.stageRing = new THREE.Mesh(new THREE.TorusGeometry(1.84, 0.045, 16, 64), this.stageRingMat);
    this.stageRing.rotation.x = Math.PI / 2;
    this.stageRing.position.y = 0.01;
    this.scene.add(this.stageRing);

    // 外圈扩散波纹光环
    this.pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    this.pulseRing = new THREE.Mesh(new THREE.RingGeometry(1.92, 2.08, 64), this.pulseRingMat);
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.position.y = 0.005;
    this.scene.add(this.pulseRing);

    // 背景漂浮星点
    const starCount = 120;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 1] = Math.random() * 8 + 0.5;
      positions[i * 3 + 2] = -2.5 - Math.random() * 7;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.065,
      transparent: true,
      opacity: 0.75
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);
  }

  /**
   * 绑定窗口尺寸变更、触控/鼠标与 Android 摇一摇事件
   */
  bindEvents() {
    this._onResize = () => this.handleResize();
    window.addEventListener('resize', this._onResize);

    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';

    this._onPointerDown = (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.lastInteractTime = this.elapsed;
      this.updatePointerLook(e.clientX, e.clientY);
    };

    this._onPointerMove = (e) => {
      this.updatePointerLook(e.clientX, e.clientY);
      if (!this.isDragging) return;

      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.hypot(dx, dy) > 10) {
        this.dragMoved = true;
      }

      // 检测是否在头顶区域左右来回滑动（连续摸头）
      const hit = this.raycastRobot(e.clientX, e.clientY);
      if (hit && (hit.part === 'head' || hit.part === 'antenna') && Math.abs(dx) > 16) {
        if (this.elapsed - this.lastPetSwipeTime > 0.65) {
          this.lastPetSwipeTime = this.elapsed;
          this.dragStartX = e.clientX;
          if (this.onPartTouch) this.onPartTouch('head', true);
        }
        return;
      }

      // 在空白处水平拖拽旋转舞台观察机器人全身
      if (!hit && this.dragMoved) {
        this.targetOrbitAngle += dx * 0.012;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.lastInteractTime = this.elapsed;
      }
    };

    this._onPointerUp = (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved) {
        const hit = this.raycastRobot(e.clientX, e.clientY);
        if (hit && this.onPartTouch) {
          this.onPartTouch(hit.part, false);
        }
      }
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);

    // Android 设备加速度计摇一摇检测
    this._onDeviceMotion = (e) => {
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      if (mag > 24 && this.elapsed - this.lastShakeTime > 2.4) {
        this.lastShakeTime = this.elapsed;
        if (this.onShake) this.onShake();
      }
    };
    window.addEventListener('devicemotion', this._onDeviceMotion);
  }

  /**
   * 根据屏幕指针位置更新机器人眼球跟随方向
   * @param {number} clientX 视口 X
   * @param {number} clientY 视口 Y
   */
  updatePointerLook(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.robot.face.setLookTarget(nx, -ny * 0.8);
  }

  /**
   * 对机器人全身进行 Raycaster 射线命中检测
   * @param {number} clientX 视口 X
   * @param {number} clientY 视口 Y
   * @returns {{ part: string, point: THREE.Vector3 } | null} 命中部位与坐标
   */
  raycastRobot(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.robot.root, true);
    if (hits.length === 0) return null;

    const hit = hits[0];
    const part = hit.object?.userData?.bodyPart || 'torso';
    return { part, point: hit.point };
  }

  /**
   * 自适应手机竖屏与桌面横屏视口，保证机器人全身居中留出 UI 空间
   */
  handleResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const aspect = width / height;

    this.camera.aspect = aspect;
    if (aspect < 0.75) {
      // 典型手机竖屏：稍微拉远让全身跳舞动作不会出框
      this.camera.position.set(0, 2.05, 7.2);
      this.camera.lookAt(0, 1.15, 0);
    } else if (aspect < 1.1) {
      this.camera.position.set(0, 1.9, 6.2);
      this.camera.lookAt(0, 1.18, 0);
    } else {
      // 宽屏/横屏
      this.camera.position.set(0, 1.85, 5.4);
      this.camera.lookAt(0, 1.25, 0);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * 启动主渲染循环
   */
  startLoop() {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      // 松手 4 秒后缓慢回正正面视角
      if (!this.isDragging && this.elapsed - this.lastInteractTime > 4.0) {
        this.targetOrbitAngle = THREE.MathUtils.lerp(this.targetOrbitAngle, 0, Math.min(1, dt * 1.4));
      }
      this.orbitAngle = THREE.MathUtils.lerp(this.orbitAngle, this.targetOrbitAngle, Math.min(1, dt * 8));
      this.robot.root.rotation.y = this.orbitAngle;

      // 跳舞与自由编舞灯光联动（支持演唱会/MJ 聚光灯压暗环境效果）
      const dancing = this.animator.isDancing();
      const spotOn = this.animator.isSpotlightActive();
      if (spotOn) {
        this.spotLight.intensity = THREE.MathUtils.lerp(this.spotLight.intensity, 42, dt * 5);
        this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 0.36, dt * 5);
        this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, 0.65, dt * 5);
      } else {
        this.spotLight.intensity = THREE.MathUtils.lerp(this.spotLight.intensity, 0, dt * 4);
        this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 0.95, dt * 4);
        this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, 1.55, dt * 4);
      }

      if (dancing) {
        this.discoLightA.intensity = 2.6 + Math.sin(this.elapsed * 9) * 1.1;
        this.discoLightB.intensity = 2.6 + Math.cos(this.elapsed * 9) * 1.1;
        this.discoLightA.position.set(Math.cos(this.elapsed * 3.2) * 3.2, 3.2, Math.sin(this.elapsed * 3.2) * 2.4 + 1);
        this.discoLightB.position.set(Math.cos(this.elapsed * 3.2 + Math.PI) * 3.2, 3.2, Math.sin(this.elapsed * 3.2 + Math.PI) * 2.4 + 1);
        this.discoLightA.color.setHSL((this.elapsed * 0.6) % 1, 0.9, 0.6);
        this.discoLightB.color.setHSL((this.elapsed * 0.6 + 0.5) % 1, 0.9, 0.6);
        this.stageRingMat.emissive.setHSL((this.elapsed * 0.55) % 1, 0.9, 0.5);
        this.stageRingMat.emissiveIntensity = 1.65;

        const beatScale = 1 + ((this.elapsed * 2.2) % 1) * 0.48;
        this.pulseRing.scale.set(beatScale, beatScale, 1);
        this.pulseRingMat.opacity = 0.6 * (1 - ((this.elapsed * 2.2) % 1));
      } else {
        this.discoLightA.intensity = THREE.MathUtils.lerp(this.discoLightA.intensity, 0, dt * 4);
        this.discoLightB.intensity = THREE.MathUtils.lerp(this.discoLightB.intensity, 0, dt * 4);
        this.stageRingMat.emissive.lerp(new THREE.Color(0x0ea5e9), dt * 4);
        this.stageRingMat.emissiveIntensity = 0.85;
        const idlePulse = 1 + Math.sin(this.elapsed * 2.2) * 0.04;
        this.pulseRing.scale.set(idlePulse, idlePulse, 1);
        this.pulseRingMat.opacity = 0.25 + Math.sin(this.elapsed * 2.2) * 0.1;
      }

      // 星空缓慢漂移
      this.stars.rotation.y = this.elapsed * 0.02;

      this.animator.update(dt);
      this.robot.update(dt);
      this.particles.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  /**
   * 销毁场景并清理事件监听与 WebGL 资源
   */
  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('devicemotion', this._onDeviceMotion);
    this.renderer.dispose();
  }
}
