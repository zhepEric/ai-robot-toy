import * as THREE from 'three';

/**
 * 机器人面部高清 LED 表情渲染器
 * 通过 HTML Canvas 实时绘制眼睛、腮红、眉毛与口型，并作为 CanvasTexture 映射到 3D 面罩上。
 */
export class FaceRenderer {
  /**
   * 初始化面部画布与 Three.js 贴图
   */
  constructor() {
    this.width = 512;
    this.height = 256;

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.needsUpdate = true;

    this.emotion = 'normal';
    this.lookX = 0;
    this.lookY = 0;
    this.targetLookX = 0;
    this.targetLookY = 0;
    this.mouthOpen = 0;
    this.blinkTimer = 2.6;
    this.blinkProgress = 0; // 0 = 睁眼, 1 = 闭眼
    this.elapsed = 0;
  }

  /**
   * 设置当前面部表情
   * @param {string} emotion 表情标识（normal/happy/love/shy/angry/dizzy/surprised/cool/sleepy/listening）
   */
  setEmotion(emotion) {
    this.emotion = emotion || 'normal';
  }

  /**
   * 设置目标视线偏移方向（范围 [-1, 1]）
   * @param {number} x 水平方向偏移
   * @param {number} y 垂直方向偏移
   */
  setLookTarget(x, y) {
    this.targetLookX = THREE.MathUtils.clamp(x, -1, 1);
    this.targetLookY = THREE.MathUtils.clamp(y, -1, 1);
  }

  /**
   * 设置说话口型开合度（范围 [0, 1]）
   * @param {number} level 音量/张嘴程度
   */
  setMouthOpen(level) {
    this.mouthOpen = THREE.MathUtils.clamp(level, 0, 1);
  }

  /**
   * 每帧更新面部眨眼、视线平滑跟随与像素绘制
   * @param {number} dt 帧间隔秒数
   */
  update(dt) {
    this.elapsed += dt;
    this.lookX = THREE.MathUtils.lerp(this.lookX, this.targetLookX, Math.min(1, dt * 8));
    this.lookY = THREE.MathUtils.lerp(this.lookY, this.targetLookY, Math.min(1, dt * 8));

    // 自动眨眼逻辑
    if (this.emotion === 'normal' || this.emotion === 'listening' || this.emotion === 'shy') {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkProgress += dt * 12;
        if (this.blinkProgress >= Math.PI) {
          this.blinkProgress = 0;
          this.blinkTimer = 2.2 + Math.random() * 2.8;
        }
      }
    } else {
      this.blinkProgress = 0;
    }

    this.draw();
    this.texture.needsUpdate = true;
  }

  /**
   * 根据当前表情与参数绘制完整的 LED 面罩画面
   */
  draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const cx = w / 2;
    const cy = h / 2;
    const lx = this.lookX * 18;
    const ly = this.lookY * 12;

    // 1. 深海蓝渐变背景与轻微屏幕反光感
    const grad = ctx.createRadialGradient(cx, cy - 30, 30, cx, cy, 300);
    if (this.emotion === 'angry') {
      grad.addColorStop(0, '#3a1020');
      grad.addColorStop(1, '#140812');
    } else if (this.emotion === 'love' || this.emotion === 'shy') {
      grad.addColorStop(0, '#2b1536');
      grad.addColorStop(1, '#0e1326');
    } else {
      grad.addColorStop(0, '#142646');
      grad.addColorStop(1, '#091020');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 细微扫光栅格纹理，强化可爱科技感
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 1.5);
    }

    // 主光色按表情切换
    const eyeColorMap = {
      angry: '#ff5d73',
      love: '#ff70b8',
      shy: '#ff8ec7',
      dizzy: '#fde047',
      cool: '#38bdf8',
      sleepy: '#a5b4fc',
      listening: '#34d399',
      happy: '#5eead4',
      surprised: '#7dd3fc',
      normal: '#4ef2ff'
    };
    const mainColor = eyeColorMap[this.emotion] || '#4ef2ff';

    const leftX = cx - 96 + lx;
    const rightX = cx + 96 + lx;
    const eyeY = cy - 12 + ly;
    const blinkScale = 1 - Math.sin(this.blinkProgress) * 0.92;

    // 2. 腮红
    if (['happy', 'love', 'shy', 'normal'].includes(this.emotion)) {
      const alpha = this.emotion === 'shy' ? 0.65 : this.emotion === 'love' ? 0.52 : 0.28;
      ctx.fillStyle = `rgba(255, 110, 165, ${alpha})`;
      this.drawEllipse(leftX - 36, eyeY + 52, 26, 13);
      this.drawEllipse(rightX + 36, eyeY + 52, 26, 13);
      if (this.emotion === 'shy') {
        ctx.strokeStyle = 'rgba(255, 180, 210, 0.75)';
        ctx.lineWidth = 3;
        for (const bx of [leftX - 46, rightX + 26]) {
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(bx + i * 10, eyeY + 47);
            ctx.lineTo(bx + i * 10 - 5, eyeY + 57);
            ctx.stroke();
          }
        }
      }
    }

    // 3. 按表情绘制双眼
    ctx.save();
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = mainColor;
    ctx.strokeStyle = mainColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (this.emotion) {
      case 'happy':
        ctx.lineWidth = 14;
        this.drawArcEye(leftX, eyeY + 8, 34, Math.PI * 1.12, Math.PI * 1.88);
        this.drawArcEye(rightX, eyeY + 8, 34, Math.PI * 1.12, Math.PI * 1.88);
        break;

      case 'love':
        this.drawHeart(leftX, eyeY, 34, '#ff69b4');
        this.drawHeart(rightX, eyeY, 34, '#ff69b4');
        break;

      case 'shy':
        ctx.lineWidth = 12;
        this.drawChevronEye(leftX, eyeY, 1);
        this.drawChevronEye(rightX, eyeY, -1);
        break;

      case 'angry':
        this.drawAngryEye(leftX, eyeY, true, mainColor);
        this.drawAngryEye(rightX, eyeY, false, mainColor);
        break;

      case 'dizzy':
        this.drawSpiral(leftX, eyeY, this.elapsed * 7, mainColor);
        this.drawSpiral(rightX, eyeY, -this.elapsed * 7, mainColor);
        break;

      case 'cool':
        this.drawSunglasses(cx + lx * 0.6, eyeY + 2);
        break;

      case 'sleepy':
        ctx.lineWidth = 12;
        this.drawArcEye(leftX, eyeY - 4, 30, Math.PI * 0.15, Math.PI * 0.85);
        this.drawArcEye(rightX, eyeY - 4, 30, Math.PI * 0.15, Math.PI * 0.85);
        // 飘动 Zzz
        ctx.shadowBlur = 8;
        ctx.font = 'bold 28px sans-serif';
        const drift = (this.elapsed * 18) % 24;
        ctx.fillStyle = `rgba(199,210,254,${1 - drift / 28})`;
        ctx.fillText('Z', cx + 158, 72 - drift * 0.6);
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('z', cx + 185, 92 - drift * 0.4);
        break;

      case 'surprised':
        this.drawRoundEye(leftX, eyeY, 36, 40, 1, mainColor);
        this.drawRoundEye(rightX, eyeY, 36, 40, 1, mainColor);
        break;

      case 'listening': {
        const pulse = 1 + Math.sin(this.elapsed * 10) * 0.08;
        this.drawRoundEye(leftX, eyeY, 32 * pulse, 36 * blinkScale * pulse, blinkScale, mainColor);
        this.drawRoundEye(rightX, eyeY, 32 * pulse, 36 * blinkScale * pulse, blinkScale, mainColor);
        break;
      }

      default:
        this.drawRoundEye(leftX, eyeY, 30, 36 * blinkScale, blinkScale, mainColor);
        this.drawRoundEye(rightX, eyeY, 30, 36 * blinkScale, blinkScale, mainColor);
        break;
    }
    ctx.restore();

    // 4. 嘴巴（说话时根据 mouthOpen 动态张合/声波律动）
    this.drawMouth(cx + lx * 0.45, cy + 56 + ly * 0.4, mainColor);

    // 5. 左上角轻微玻璃高光弧线
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(cx - 110, 38, 120, 22, -0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * 绘制带亮白高光点的圆角大眼睛
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} rx 水平半径
   * @param {number} ry 垂直半径
   * @param {number} blinkScale 睁眼比例
   * @param {string} color 发光颜色
   */
  drawRoundEye(x, y, rx, ry, blinkScale, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, Math.max(4, ry), 0, 0, Math.PI * 2);
    ctx.fill();

    if (blinkScale > 0.45) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x - rx * 0.3, y - ry * 0.3, rx * 0.28, ry * 0.25, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + rx * 0.26, y + ry * 0.24, Math.max(3, rx * 0.14), 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 18;
    }
  }

  /**
   * 绘制弧形笑眼或睡眼
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} r 半径
   * @param {number} start 起始弧度
   * @param {number} end 结束弧度
   */
  drawArcEye(x, y, r, start, end) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(x, y, r, start, end);
    ctx.stroke();
  }

  /**
   * 绘制害羞 > < 眼睛
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} dir 方向（1 左眼，-1 右眼）
   */
  drawChevronEye(x, y, dir) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x - 22 * dir, y - 20);
    ctx.lineTo(x + 20 * dir, y);
    ctx.lineTo(x - 22 * dir, y + 20);
    ctx.stroke();
  }

  /**
   * 绘制生气斜眼
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {boolean} isLeft 是否为左眼
   * @param {string} color 发光颜色
   */
  drawAngryEye(x, y, isLeft, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(isLeft ? 0.28 : -0.28);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-34, -18, 68, 38, 16);
    ctx.fill();
    ctx.restore();
    // 怒眉
    ctx.lineWidth = 10;
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(x - 36, y - 40);
      ctx.lineTo(x + 30, y - 22);
    } else {
      ctx.moveTo(x + 36, y - 40);
      ctx.lineTo(x - 30, y - 22);
    }
    ctx.stroke();
  }

  /**
   * 绘制爱心眼
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} size 爱心尺寸
   * @param {string} color 填充颜色
   */
  drawHeart(x, y, size, color) {
    const ctx = this.ctx;
    const pulse = 1 + Math.sin(this.elapsed * 8) * 0.08;
    ctx.save();
    ctx.translate(x, y + 4);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.72);
    ctx.bezierCurveTo(-size * 1.15, size * 0.1, -size * 0.95, -size * 0.95, 0, -size * 0.28);
    ctx.bezierCurveTo(size * 0.95, -size * 0.95, size * 1.15, size * 0.1, 0, size * 0.72);
    ctx.fill();
    ctx.restore();
  }

  /**
   * 绘制旋转蚊香眼
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} angle 旋转角度
   * @param {string} color 线条颜色
   */
  drawSpiral(x, y, angle, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = 0; i < 42; i++) {
      const t = i * 0.35;
      const r = i * 0.95;
      const px = Math.cos(t) * r;
      const py = Math.sin(t) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 绘制酷炫像素墨镜
   * @param {number} cx 墨镜中心 X
   * @param {number} cy 墨镜中心 Y
   */
  drawSunglasses(cx, cy) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowBlur = 14;
    ctx.shadowColor = '#38bdf8';
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    // 左右镜片与镜桥
    ctx.beginPath();
    ctx.roundRect(cx - 135, cy - 28, 114, 58, 14);
    ctx.roundRect(cx + 21, cy - 28, 114, 58, 14);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 21, cy - 10);
    ctx.lineTo(cx + 21, cy - 10);
    ctx.stroke();
    // 扫光反射条
    const sweep = ((this.elapsed * 90) % 180) - 90;
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(cx - 95 + sweep * 0.3, cy - 22);
    ctx.lineTo(cx - 75 + sweep * 0.3, cy - 22);
    ctx.lineTo(cx - 95 + sweep * 0.3, cy + 22);
    ctx.lineTo(cx - 115 + sweep * 0.3, cy + 22);
    ctx.fill();
    ctx.restore();
  }

  /**
   * 绘制嘴巴或实时说话声波
   * @param {number} x 嘴巴中心 X
   * @param {number} y 嘴巴中心 Y
   * @param {string} color 发光颜色
   */
  drawMouth(x, y, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';

    if (this.mouthOpen > 0.08) {
      // 说话时呈现圆润张开的萌系小嘴
      const openH = 10 + this.mouthOpen * 30;
      const openW = 24 + this.mouthOpen * 22;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, openW, openH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (this.emotion === 'listening') {
      // 倾听状态：跳动的迷你声波条
      for (let i = -2; i <= 2; i++) {
        const barH = 10 + Math.abs(Math.sin(this.elapsed * 9 + i * 0.9)) * 22;
        ctx.beginPath();
        ctx.roundRect(x + i * 16 - 4, y - barH / 2, 8, barH, 4);
        ctx.fill();
      }
    } else if (this.emotion === 'surprised' || this.emotion === 'dizzy') {
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(x, y + 6, 15, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.emotion === 'angry') {
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(x, y + 20, 26, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (this.emotion === 'shy') {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x - 24, y + 2);
      ctx.quadraticCurveTo(x - 12, y + 12, x, y + 2);
      ctx.quadraticCurveTo(x + 12, y + 12, x + 24, y + 2);
      ctx.stroke();
    } else if (this.emotion === 'happy' || this.emotion === 'love') {
      ctx.beginPath();
      ctx.arc(x, y - 6, 28, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#fb7185';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(x, y - 10, 26, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 绘制实心椭圆辅助方法
   * @param {number} x 中心 X
   * @param {number} y 中心 Y
   * @param {number} rx 水平半径
   * @param {number} ry 垂直半径
   */
  drawEllipse(x, y, rx, ry) {
    this.ctx.beginPath();
    this.ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    this.ctx.fill();
  }
}
