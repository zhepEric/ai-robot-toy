import * as THREE from 'three';

/**
 * 3D 浮动情绪粒子特效系统
 * 使用 Canvas 绘制可爱符号（爱心、音符、星星、汗滴、怒气符），
 * 在摸头、跳舞、头晕、害羞、生气时围绕机器人喷涌飘散。
 */
export class ParticleSystem {
  /**
   * 初始化粒子容器与纹理缓存
   * @param {THREE.Scene} scene Three.js 场景实例
   */
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.textureCache = new Map();
  }

  /**
   * 获取或创建指定符号的 Sprite 贴图
   * @param {string} symbol 符号文本
   * @param {string} color 符号颜色
   * @returns {THREE.CanvasTexture} 贴图实例
   */
  getTexture(symbol, color) {
    const key = `${symbol}_${color}`;
    if (this.textureCache.has(key)) {
      return this.textureCache.get(key);
    }
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = 'bold 86px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    ctx.fillText(symbol, 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textureCache.set(key, tex);
    return tex;
  }

  /**
   * 在指定位置喷射一组情绪粒子
   * @param {'heart'|'music'|'star'|'angry'|'sweat'} kind 粒子类型
   * @param {THREE.Vector3} origin 起始位置
   * @param {number} [count=6] 粒子数量
   */
  burst(kind, origin, count = 6) {
    const presets = {
      heart: { symbols: ['♥', '❤'], colors: ['#ff6b9d', '#ff99c8', '#f472b6'] },
      music: { symbols: ['♪', '♫', '✦'], colors: ['#38bdf8', '#fde047', '#f472b6', '#34d399'] },
      star: { symbols: ['★', '✦', '✧'], colors: ['#fde047', '#fbbf24', '#fef08a'] },
      angry: { symbols: ['💢', '⚡'], colors: ['#fb7185', '#ef4444'] },
      sweat: { symbols: ['💧', '✦'], colors: ['#60a5fa', '#93c5fd'] }
    };
    const preset = presets[kind] || presets.star;

    for (let i = 0; i < count; i++) {
      const symbol = preset.symbols[i % preset.symbols.length];
      const color = preset.colors[Math.floor(Math.random() * preset.colors.length)];
      const mat = new THREE.SpriteMaterial({
        map: this.getTexture(symbol, color),
        transparent: true,
        opacity: 1,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        origin.x + (Math.random() - 0.5) * 1.1,
        origin.y + Math.random() * 0.4,
        origin.z + (Math.random() - 0.5) * 0.7
      );
      const scale = 0.28 + Math.random() * 0.24;
      sprite.scale.set(scale, scale, 1);

      this.scene.add(sprite);
      this.particles.push({
        sprite,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          0.9 + Math.random() * 1.2,
          (Math.random() - 0.5) * 0.6
        ),
        life: 0,
        maxLife: 1.0 + Math.random() * 0.8,
        spin: (Math.random() - 0.5) * 2.5
      });
    }
  }

  /**
   * 每帧驱动所有粒子上升、淡出与回收
   * @param {number} dt 帧间隔秒数
   */
  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const progress = p.life / p.maxLife;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.y -= dt * 0.45;
      p.sprite.material.rotation += p.spin * dt;
      p.sprite.material.opacity = 1 - Math.pow(progress, 1.8);
    }
  }
}
