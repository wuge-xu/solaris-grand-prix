'use strict';

window.Solaris = window.Solaris || {};

(function initRendererModule(ns) {
  const NEAR_Z = 0.75;
  const MAX_DRAW_Z = 330;

  class RaceRenderer {
    constructor(canvas, minimapCanvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.minimapCanvas = minimapCanvas;
      this.miniCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

      // Smooth chase camera state
      this.cam = {
        x: 0,
        y: 5,
        z: -10,
        yaw: 0,
        pitch: -0.14,
        fov: 0.92,
        initialized: false,
      };

      this.confetti = [];
      for (let i = 0; i < 90; i++) {
        this.confetti.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.08,
          vy: 0.14 + Math.random() * 0.22,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          size: 5 + Math.random() * 7,
          color: ['#ff3b30', '#ffcf40', '#22d3ee', '#10d981', '#c084fc', '#ffffff'][i % 6],
        });
      }
    }

    resetCamera(kart) {
      this.cam.yaw = kart.heading;
      this.cam.x = kart.x - Math.sin(kart.heading) * 7.6;
      this.cam.y = kart.y + 3.55;
      this.cam.z = kart.z - Math.cos(kart.heading) * 7.6;
      this.cam.fov = 0.90;
      this.cam.initialized = true;
    }

    updateCamera(world, dt) {
      const kart = world.playerKart;
      if (!kart) return;
      if (!this.cam.initialized) this.resetCamera(kart);

      if (world.phase === 'title') {
        // Sweeping scenic showcase orbit above the starting grid on Title screen
        const t = world.uiTime * 0.28;
        const seg = world.track.segments[world.track.segments.length - 8];
        this.cam.x = seg.x + Math.sin(t) * 24;
        this.cam.z = seg.z - 22 + Math.cos(t) * 10;
        this.cam.y = seg.y + 9.5;
        this.cam.yaw = Math.atan2(seg.x - this.cam.x, (seg.z + 28) - this.cam.z);
        this.cam.pitch = -0.19;
        this.cam.fov = 0.90;
        return;
      }

      // Smooth yaw follow with subtle lag into drifts for juicy sense of cornering
      let yawDiff = kart.heading - this.cam.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.cam.yaw += yawDiff * Math.min(1, dt * 9.5);

      const boostPull = kart.boostTimer > 0 ? 1.1 : 0;
      const dist = 7.45 + boostPull;
      const height = 3.55 + (kart.boostTimer > 0 ? 0.18 : 0);

      let shakeX = 0;
      let shakeY = 0;
      if (world.cameraShake > 0) {
        shakeX = (Math.random() - 0.5) * world.cameraShake * 0.55;
        shakeY = (Math.random() - 0.5) * world.cameraShake * 0.35;
      }

      const targetX = kart.x - Math.sin(this.cam.yaw) * dist + shakeX;
      const targetZ = kart.z - Math.cos(this.cam.yaw) * dist;
      const targetY = kart.y + height + shakeY;

      // Anchor tightly behind kart so hero kart stays bold in foreground even during full turbo!
      const posLerp = Math.min(1, dt * 24);
      this.cam.x += (targetX - this.cam.x) * posLerp;
      this.cam.y += (targetY - this.cam.y) * posLerp;
      this.cam.z += (targetZ - this.cam.z) * posLerp;
      this.cam.pitch = -0.145;

      const targetFov = kart.cometTimer > 0 ? 0.77 : kart.boostTimer > 0 ? 0.82 : 0.90;
      this.cam.fov += (targetFov - this.cam.fov) * Math.min(1, dt * 7);
    }

    buildCameraBasis() {
      const sy = Math.sin(this.cam.yaw);
      const cy = Math.cos(this.cam.yaw);
      const sp = Math.sin(this.cam.pitch);
      const cp = Math.cos(this.cam.pitch);
      return {
        fx: sy * cp,
        fy: sp,
        fz: cy * cp,
        rx: cy,
        ry: 0,
        rz: -sy,
        ux: -sy * sp,
        uy: cp,
        uz: -cy * sp,
      };
    }

    toCamSpace(b, wx, wy, wz) {
      const dx = wx - this.cam.x;
      const dy = wy - this.cam.y;
      const dz = wz - this.cam.z;
      return {
        x: dx * b.rx + dy * b.ry + dz * b.rz,
        y: dx * b.ux + dy * b.uy + dz * b.uz,
        z: dx * b.fx + dy * b.fy + dz * b.fz,
      };
    }

    clipNearPlane(poly) {
      const out = [];
      const len = poly.length;
      for (let i = 0; i < len; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % len];
        const aIn = a.z >= NEAR_Z;
        const bIn = b.z >= NEAR_Z;
        if (aIn && bIn) {
          out.push(b);
        } else if (aIn && !bIn) {
          const t = (NEAR_Z - a.z) / (b.z - a.z);
          out.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: NEAR_Z,
          });
        } else if (!aIn && bIn) {
          const t = (NEAR_Z - a.z) / (b.z - a.z);
          out.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: NEAR_Z,
          });
          out.push(b);
        }
      }
      return out;
    }

    projectPoint(pt, w, h, focal) {
      const inv = focal / pt.z;
      return {
        sx: w * 0.5 + pt.x * inv,
        sy: h * 0.46 - pt.y * inv,
        scale: inv,
      };
    }

    drawProjectedPoly(ctx, camPoly, w, h, focal, fillStyle, strokeStyle, lineWidth) {
      const clipped = this.clipNearPlane(camPoly);
      if (clipped.length < 3) return;
      ctx.beginPath();
      for (let i = 0; i < clipped.length; i++) {
        const p = this.projectPoint(clipped[i], w, h, focal);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth || 1;
        ctx.stroke();
      }
    }

    render(world, dt) {
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const focal = (w * 0.52) / this.cam.fov;
      const theme = world.track.theme;

      this.updateCamera(world, dt);
      const basis = this.buildCameraBasis();

      // 1. Skybox, sun, clouds, horizon water & parallax mountains
      this.drawBackdrop(ctx, w, h, theme, world.uiTime);

      // 2. Gather painter-sorted 3D drawables (track quads, shortcut quads, props, pods, karts, FX)
      const queue = [];
      this.queueTrackGeometry(queue, world.track, basis, theme);
      this.queueBoostPads(queue, world.track, basis, world.uiTime);
      this.queueProps(queue, world.track, basis, theme, world.uiTime);
      this.queueItemPods(queue, world.track, basis, world.uiTime);
      this.queueHazards(queue, world.hazards, basis);
      this.queueProjectiles(queue, world.projectiles, basis);
      this.queueKarts(queue, world, basis);
      this.queueParticles(queue, world.particles, basis);

      queue.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < queue.length; i++) {
        queue[i].draw(ctx, w, h, focal);
      }

      // 3. Speed lines & boost vignette
      const player = world.playerKart;
      if (player && world.phase === 'racing' && (player.boostTimer > 0 || player.speed > 66)) {
        this.drawSpeedLines(ctx, w, h, world.uiTime, player.cometTimer > 0 ? '#c084fc' : '#ffcf40');
      }

      // 4. Victory confetti on finish
      if (world.phase === 'finished' && player && player.rank <= 3) {
        this.drawConfetti(ctx, w, h, dt);
      }

      // 5. Render Minimap
      if (this.miniCtx) {
        this.drawMinimap(world);
      }
    }

    drawBackdrop(ctx, w, h, theme, time) {
      const horizonY = Math.floor(h * 0.44);

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 10);
      skyGrad.addColorStop(0, theme.skyTop);
      skyGrad.addColorStop(0.55, theme.skyMid);
      skyGrad.addColorStop(1, theme.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY + 12);

      // Panoramic horizontal wrap based on camera yaw
      const yawNorm = ((this.cam.yaw / (Math.PI * 2)) % 1 + 1) % 1;
      const sunX = (((theme.sunAzimuth - yawNorm) % 1 + 1.5) % 1 - 0.5) * w * 2.2 + w * 0.5;
      const sunY = horizonY - h * theme.sunElev;

      // Sun halo & disc
      const sunRad = Math.min(w, h) * 0.22;
      const sunGrad = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, sunRad);
      sunGrad.addColorStop(0, theme.sunColor);
      sunGrad.addColorStop(0.28, theme.sunGlow);
      sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(sunX - sunRad, sunY - sunRad, sunRad * 2, sunRad * 2);

      ctx.beginPath();
      ctx.arc(sunX, sunY, Math.min(w, h) * 0.048, 0, Math.PI * 2);
      ctx.fillStyle = theme.sunColor;
      ctx.fill();

      // Stylized drifting clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      for (let i = 0; i < 8; i++) {
        const cx = (((i * 0.16 - yawNorm * 0.9 + time * 0.004) % 1 + 1) % 1) * (w + 260) - 130;
        const cy = h * (0.09 + (i % 3) * 0.065);
        const cw = 90 + (i % 4) * 32;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw, 16, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + cw * 0.35, cy - 8, cw * 0.6, 14, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Far mountain ridge silhouette
      ctx.fillStyle = theme.mountainFar;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 8);
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * w;
        const a = (i / steps) * Math.PI * 2 + this.cam.yaw * 1.15;
        const peak = Math.sin(a * 2.0) * 32 + Math.cos(a * 5.0) * 16 + Math.sin(a * 9.0) * 6;
        ctx.lineTo(x, horizonY - 26 - Math.max(0, peak));
      }
      ctx.lineTo(w, horizonY + 8);
      ctx.closePath();
      ctx.fill();

      // Near coastal hills
      ctx.fillStyle = theme.mountainNear;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 10);
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * w;
        const a = (i / steps) * Math.PI * 2 + this.cam.yaw * 1.85;
        const peak = Math.cos(a * 3.0 + 0.9) * 20 + Math.sin(a * 7.0) * 9;
        ctx.lineTo(x, horizonY - 8 - Math.max(-4, peak));
      }
      ctx.lineTo(w, horizonY + 10);
      ctx.closePath();
      ctx.fill();

      // Ocean / Horizon valley band + sunlit ground plane
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + h * 0.14);
      waterGrad.addColorStop(0, theme.waterColor);
      waterGrad.addColorStop(1, theme.groundBase);
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, w, h * 0.15);

      // Water sun glints
      ctx.fillStyle = theme.waterShimmer;
      ctx.globalAlpha = 0.25;
      for (let i = 0; i < 12; i++) {
        const gy = horizonY + 5 + i * 4;
        const gw = 160 - i * 9;
        const gx = sunX + Math.sin(time * 3 + i * 1.7) * 18 - gw * 0.5;
        ctx.fillRect(gx, gy, Math.max(18, gw), 2);
      }
      ctx.globalAlpha = 1;

      const groundGrad = ctx.createLinearGradient(0, horizonY + h * 0.12, 0, h);
      groundGrad.addColorStop(0, theme.groundBase);
      groundGrad.addColorStop(1, theme.groundAlt);
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY + h * 0.12, w, h);
    }

    queueTrackGeometry(queue, track, basis, theme) {
      const segs = track.segments;
      const n = segs.length;

      // Main circuit quads
      for (let i = 0; i < n; i++) {
        const a = segs[i];
        const b = segs[(i + 1) % n];
        const ca = this.toCamSpace(basis, a.x, a.y, a.z);
        const cb = this.toCamSpace(basis, b.x, b.y, b.z);
        if (ca.z < -8 && cb.z < -8) continue;
        const avgZ = (ca.z + cb.z) * 0.5;
        if (avgZ > MAX_DRAW_Z) continue;
        if (Math.abs(ca.x) > Math.max(48, ca.z * 1.65) && Math.abs(cb.x) > Math.max(48, cb.z * 1.65)) continue;

        const isAlt = Math.floor(i / 2) % 2 === 0;
        const isStartLine = i === 0 || i === 1;
        const isGridZone = i >= n - 10 && i <= n - 1;
        const kerbW = 1.55;
        const shoulderW = 5.5;

        const makeStrip = (wLeft, wRight) => [
          this.toCamSpace(basis, a.x + a.rx * wLeft, a.y + wLeft * a.bank * 0.25, a.z + a.rz * wLeft),
          this.toCamSpace(basis, a.x + a.rx * wRight, a.y + wRight * a.bank * 0.25, a.z + a.rz * wRight),
          this.toCamSpace(basis, b.x + b.rx * wRight, b.y + wRight * b.bank * 0.25, b.z + b.rz * wRight),
          this.toCamSpace(basis, b.x + b.rx * wLeft, b.y + wLeft * b.bank * 0.25, b.z + b.rz * wLeft),
        ];

        const hw = a.halfWidth;
        const shoulderPoly = makeStrip(-(hw + kerbW + shoulderW), hw + kerbW + shoulderW);
        const leftKerbPoly = makeStrip(-(hw + kerbW), -hw);
        const rightKerbPoly = makeStrip(hw, hw + kerbW);
        const roadPoly = makeStrip(-hw, hw);
        const centerLinePoly = isAlt && !isStartLine ? makeStrip(-0.28, 0.28) : null;

        const shColor = isAlt ? theme.shoulderA : theme.shoulderB;
        const rdColor = isAlt ? theme.roadA : theme.roadB;
        const kbColor = isAlt ? theme.kerbA : theme.kerbB;

        queue.push({
          depth: avgZ + 9.0,
          draw: (ctx, w, h, focal) => {
            this.drawProjectedPoly(ctx, shoulderPoly, w, h, focal, shColor);
            this.drawProjectedPoly(ctx, roadPoly, w, h, focal, rdColor);
            this.drawProjectedPoly(ctx, leftKerbPoly, w, h, focal, kbColor);
            this.drawProjectedPoly(ctx, rightKerbPoly, w, h, focal, kbColor);

            if (centerLinePoly) {
              this.drawProjectedPoly(ctx, centerLinePoly, w, h, focal, 'rgba(255, 255, 255, 0.42)');
            }

            // Crisp checkered Start / Finish strip at segment 0-1
            if (isStartLine) {
              const cols = 8;
              const step = (hw * 2) / cols;
              for (let c = 0; c < cols; c++) {
                const l0 = -hw + c * step;
                const l1 = l0 + step;
                const sq = makeStrip(l0, l1);
                const white = (c + i) % 2 === 0;
                this.drawProjectedPoly(ctx, sq, w, h, focal, white ? '#ffffff' : '#0f172a');
              }
            } else if (isGridZone && i % 2 === 0) {
              // Painted starting grid boxes
              const boxSide = (i % 4 === 0) ? -1 : 1;
              const gx = boxSide * 2.4;
              const gridBar = makeStrip(gx - 1.4, gx + 1.4);
              this.drawProjectedPoly(ctx, gridBar, w, h, focal, 'rgba(255, 255, 255, 0.22)');
            }
          },
        });
      }

      // Grand Start / Finish overhead gantry at segment 0
      const gSeg = segs[0];
      const gCam = this.toCamSpace(basis, gSeg.x, gSeg.y, gSeg.z);
      if (gCam.z > NEAR_Z && gCam.z < MAX_DRAW_Z) {
        const hw = gSeg.halfWidth + 2.2;
        const lpBase = this.toCamSpace(basis, gSeg.x - gSeg.rx * hw, gSeg.y, gSeg.z - gSeg.rz * hw);
        const lpTop = this.toCamSpace(basis, gSeg.x - gSeg.rx * hw, gSeg.y + 10.5, gSeg.z - gSeg.rz * hw);
        const rpBase = this.toCamSpace(basis, gSeg.x + gSeg.rx * hw, gSeg.y, gSeg.z + gSeg.rz * hw);
        const rpTop = this.toCamSpace(basis, gSeg.x + gSeg.rx * hw, gSeg.y + 10.5, gSeg.z + gSeg.rz * hw);
        const lpMid = this.toCamSpace(basis, gSeg.x - gSeg.rx * hw, gSeg.y + 7.6, gSeg.z - gSeg.rz * hw);
        const rpMid = this.toCamSpace(basis, gSeg.x + gSeg.rx * hw, gSeg.y + 7.6, gSeg.z + gSeg.rz * hw);

        queue.push({
          depth: gCam.z - 1.5,
          draw: (ctx, w, h, focal) => {
            if (lpBase.z < NEAR_Z || rpBase.z < NEAR_Z) return;
            const pLB = this.projectPoint(lpBase, w, h, focal);
            const pLT = this.projectPoint(lpTop, w, h, focal);
            const pRB = this.projectPoint(rpBase, w, h, focal);
            const pRT = this.projectPoint(rpTop, w, h, focal);
            const pLM = this.projectPoint(lpMid, w, h, focal);
            const pRM = this.projectPoint(rpMid, w, h, focal);

            const pillarW = Math.max(4, pLB.scale * 1.1);
            // Left and right twin gantry towers
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(pLT.sx - pillarW * 0.5, pLT.sy, pillarW, pLB.sy - pLT.sy);
            ctx.fillRect(pRT.sx - pillarW * 0.5, pRT.sy, pillarW, pRB.sy - pRT.sy);
            ctx.fillStyle = '#ff3b30';
            ctx.fillRect(pLT.sx - pillarW * 0.5, pLT.sy, pillarW, (pLB.sy - pLT.sy) * 0.25);
            ctx.fillRect(pRT.sx - pillarW * 0.5, pRT.sy, pillarW, (pRB.sy - pRT.sy) * 0.25);

            // Overhead banner beam
            ctx.beginPath();
            ctx.moveTo(pLT.sx, pLT.sy);
            ctx.lineTo(pRT.sx, pRT.sy);
            ctx.lineTo(pRM.sx, pRM.sy);
            ctx.lineTo(pLM.sx, pLM.sy);
            ctx.closePath();
            const beamGrad = ctx.createLinearGradient(pLT.sx, pLT.sy, pRT.sx, pRT.sy);
            beamGrad.addColorStop(0, '#0f172a');
            beamGrad.addColorStop(0.5, '#1e3a8a');
            beamGrad.addColorStop(1, '#0f172a');
            ctx.fillStyle = beamGrad;
            ctx.fill();
            ctx.strokeStyle = '#ffcf40';
            ctx.lineWidth = Math.max(1.5, pLT.scale * 0.16);
            ctx.stroke();

            // Gantry title lettering when close enough to read
            const spanW = Math.hypot(pRT.sx - pLT.sx, pRT.sy - pLT.sy);
            if (spanW > 95) {
              const cx = (pLT.sx + pRT.sx + pLM.sx + pRM.sx) * 0.25;
              const cy = (pLT.sy + pRT.sy + pLM.sy + pRM.sy) * 0.25;
              const fontSize = Math.max(9, Math.min(30, spanW * 0.082));
              ctx.save();
              ctx.translate(cx, cy);
              ctx.rotate(Math.atan2(pRT.sy - pLT.sy, pRT.sx - pLT.sx));
              ctx.fillStyle = '#ffcf40';
              ctx.font = '900 italic ' + Math.round(fontSize) + 'px "Segoe UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('SOLARIS GRAND PRIX', 0, 0);
              ctx.restore();
            }
          },
        });
      }

      // Shortcut Branch Geometry
      const sc = track.shortcut;
      if (sc) {
        const sSegs = sc.segments;
        for (let i = 0; i < sSegs.length - 1; i++) {
          const a = sSegs[i];
          const b = sSegs[i + 1];
          const ca = this.toCamSpace(basis, a.x, a.y + 0.06, a.z);
          const cb = this.toCamSpace(basis, b.x, b.y + 0.06, b.z);
          if (ca.z < -6 && cb.z < -6) continue;
          const avgZ = (ca.z + cb.z) * 0.5;
          if (avgZ > MAX_DRAW_Z) continue;

          const hw = a.halfWidth;
          const isAlt = i % 2 === 0;
          const deckPoly = [
            this.toCamSpace(basis, a.x - a.rx * hw, a.y + 0.08, a.z - a.rz * hw),
            this.toCamSpace(basis, a.x + a.rx * hw, a.y + 0.08, a.z + a.rz * hw),
            this.toCamSpace(basis, b.x + b.rx * hw, b.y + 0.08, b.z + b.rz * hw),
            this.toCamSpace(basis, b.x - b.rx * hw, b.y + 0.08, b.z - b.rz * hw),
          ];
          const leftTrim = [
            this.toCamSpace(basis, a.x - a.rx * (hw + 0.7), a.y + 0.1, a.z - a.rz * (hw + 0.7)),
            this.toCamSpace(basis, a.x - a.rx * hw, a.y + 0.1, a.z - a.rz * hw),
            this.toCamSpace(basis, b.x - b.rx * hw, b.y + 0.1, b.z - b.rz * hw),
            this.toCamSpace(basis, b.x - b.rx * (hw + 0.7), b.y + 0.1, b.z - b.rz * (hw + 0.7)),
          ];
          const rightTrim = [
            this.toCamSpace(basis, a.x + a.rx * hw, a.y + 0.1, a.z + a.rz * hw),
            this.toCamSpace(basis, a.x + a.rx * (hw + 0.7), a.y + 0.1, a.z + a.rz * (hw + 0.7)),
            this.toCamSpace(basis, b.x + b.rx * (hw + 0.7), b.y + 0.1, b.z + b.rz * (hw + 0.7)),
            this.toCamSpace(basis, b.x + b.rx * hw, b.y + 0.1, b.z + b.rz * hw),
          ];
          const deckColor = isAlt ? theme.shortcutA : theme.shortcutB;
          const trimColor = isAlt ? '#22d3ee' : '#ffcf40';

          queue.push({
            depth: avgZ + 8.6,
            draw: (ctx, w, h, focal) => {
              this.drawProjectedPoly(ctx, deckPoly, w, h, focal, deckColor);
              this.drawProjectedPoly(ctx, leftTrim, w, h, focal, trimColor);
              this.drawProjectedPoly(ctx, rightTrim, w, h, focal, trimColor);
            },
          });
        }
      }
    }

    queueBoostPads(queue, track, basis, time) {
      for (let i = 0; i < track.boostPads.length; i++) {
        const pad = track.boostPads[i];
        const center = this.toCamSpace(basis, pad.x, pad.y + 0.08, pad.z);
        if (center.z < NEAR_Z || center.z > 240) continue;

        const sh = Math.sin(pad.heading);
        const ch = Math.cos(pad.heading);
        const rx = ch;
        const rz = -sh;
        const hw = pad.width * 0.55;
        const hl = pad.length * 0.5;

        const baseQuad = [
          this.toCamSpace(basis, pad.x - rx * hw - sh * hl, pad.y + 0.12, pad.z - rz * hw - ch * hl),
          this.toCamSpace(basis, pad.x + rx * hw - sh * hl, pad.y + 0.12, pad.z + rz * hw - ch * hl),
          this.toCamSpace(basis, pad.x + rx * hw + sh * hl, pad.y + 0.12, pad.z + rz * hw + ch * hl),
          this.toCamSpace(basis, pad.x - rx * hw + sh * hl, pad.y + 0.12, pad.z - rz * hw + ch * hl),
        ];

        const chevPhase = (time * 3.5) % 1;
        const chevOffset = (chevPhase - 0.5) * pad.length * 0.65;
        const chevPoly = [
          this.toCamSpace(basis, pad.x - rx * hw * 0.72 + sh * (chevOffset - 1.2), pad.y + 0.15, pad.z - rz * hw * 0.72 + ch * (chevOffset - 1.2)),
          this.toCamSpace(basis, pad.x + sh * (chevOffset + 1.4), pad.y + 0.15, pad.z + ch * (chevOffset + 1.4)),
          this.toCamSpace(basis, pad.x + rx * hw * 0.72 + sh * (chevOffset - 1.2), pad.y + 0.15, pad.z + rz * hw * 0.72 + ch * (chevOffset - 1.2)),
        ];

        queue.push({
          depth: center.z + 8.2,
          draw: (ctx, w, h, focal) => {
            this.drawProjectedPoly(ctx, baseQuad, w, h, focal, 'rgba(6, 182, 212, 0.85)', '#e0f2fe', 1.5);
            this.drawProjectedPoly(ctx, chevPoly, w, h, focal, '#ffcf40');
          },
        });
      }
    }

    queueProps(queue, track, basis, theme, time) {
      const props = track.props;
      for (let i = 0; i < props.length; i++) {
        const pr = props[i];
        const c = this.toCamSpace(basis, pr.x, pr.y, pr.z);
        if (c.z < NEAR_Z + 0.5 || c.z > MAX_DRAW_Z) continue;
        if (Math.abs(c.x) > c.z * 1.45 + 24) continue;

        if (pr.type === 'shortcut_arch') {
          const hw = pr.halfWidth + 1.1;
          const lpB = this.toCamSpace(basis, pr.x - pr.rx * hw, pr.y, pr.z - pr.rz * hw);
          const lpT = this.toCamSpace(basis, pr.x - pr.rx * hw, pr.y + 6.4, pr.z - pr.rz * hw);
          const rpB = this.toCamSpace(basis, pr.x + pr.rx * hw, pr.y, pr.z + pr.rz * hw);
          const rpT = this.toCamSpace(basis, pr.x + pr.rx * hw, pr.y + 6.4, pr.z + pr.rz * hw);
          queue.push({
            depth: c.z - 0.8,
            draw: (ctx, w, h, focal) => {
              if (lpB.z < NEAR_Z || rpB.z < NEAR_Z) return;
              const a = this.projectPoint(lpB, w, h, focal);
              const b = this.projectPoint(lpT, w, h, focal);
              const d = this.projectPoint(rpB, w, h, focal);
              const e = this.projectPoint(rpT, w, h, focal);
              const pw = Math.max(3, a.scale * 0.75);
              ctx.fillStyle = '#d97706';
              ctx.fillRect(b.sx - pw * 0.5, b.sy, pw, a.sy - b.sy);
              ctx.fillRect(e.sx - pw * 0.5, e.sy, pw, d.sy - e.sy);
              ctx.strokeStyle = '#22d3ee';
              ctx.lineWidth = Math.max(3, a.scale * 1.1);
              ctx.beginPath();
              ctx.moveTo(b.sx, b.sy);
              ctx.lineTo(e.sx, e.sy);
              ctx.stroke();
              const span = Math.hypot(e.sx - b.sx, e.sy - b.sy);
              if (span > 44 && pr.label === 'SHORTCUT') {
                ctx.fillStyle = '#0f172a';
                ctx.font = '900 ' + Math.max(9, Math.min(18, span * 0.14)) + 'px "Segoe UI", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('⚡ SHORTCUT', (b.sx + e.sx) * 0.5, (b.sy + e.sy) * 0.5);
              }
            },
          });
          continue;
        }

        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const s = p.scale * pr.scale;
            if (s < 1.2) return;
            this.drawBillboardProp(ctx, pr, p.sx, p.sy, s, time);
          },
        });
      }
    }

    drawBillboardProp(ctx, pr, sx, sy, s, time) {
      if (pr.type === 'chevron_sign') {
        const bw = s * 2.5;
        const bh = s * 1.65;
        const postH = s * 2.2;
        ctx.fillStyle = '#475569';
        ctx.fillRect(sx - s * 0.16, sy - postH, s * 0.32, postH);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx - bw * 0.5, sy - postH - bh, bw, bh);
        ctx.strokeStyle = '#ffcf40';
        ctx.lineWidth = Math.max(1.5, s * 0.14);
        ctx.strokeRect(sx - bw * 0.5, sy - postH - bh, bw, bh);
        // Bright directional arrow chevron
        ctx.beginPath();
        const midY = sy - postH - bh * 0.5;
        const d = pr.dir;
        ctx.moveTo(sx - d * bw * 0.24, midY - bh * 0.3);
        ctx.lineTo(sx + d * bw * 0.26, midY);
        ctx.lineTo(sx - d * bw * 0.24, midY + bh * 0.3);
        ctx.strokeStyle = '#ffcf40';
        ctx.lineWidth = Math.max(2, s * 0.3);
        ctx.stroke();
        return;
      }

      if (pr.type === 'grandstand') {
        const gw = s * 12.8;
        const gh = s * 5.8;
        // Concrete base & shaded tiers
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx - gw * 0.5, sy - gh, gw, gh);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(sx - gw * 0.5, sy - s * 1.1, gw, s * 1.1);
        // Canopy roof with support pillars
        ctx.fillStyle = pr.color || '#ef4444';
        ctx.fillRect(sx - gw * 0.55, sy - gh - s * 1.35, gw * 1.1, s * 1.35);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - gw * 0.55, sy - gh - s * 0.25, gw * 1.1, s * 0.25);
        // Tiered cheering spectators
        const crowdColors = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#f97316', '#e879f9'];
        for (let r = 0; r < 3; r++) {
          const ry = sy - gh * (0.28 + r * 0.23);
          ctx.fillStyle = r % 2 === 0 ? '#1e293b' : '#334155';
          ctx.fillRect(sx - gw * 0.46, ry, gw * 0.92, s * 0.62);
          if (s > 3.5) {
            for (let c = 0; c < 8; c++) {
              const cx = sx - gw * 0.4 + (c / 7) * gw * 0.8;
              const cheer = Math.sin(time * 7 + c * 1.7 + r) * s * 0.08;
              ctx.fillStyle = crowdColors[(c + r * 3) % crowdColors.length];
              ctx.beginPath();
              ctx.arc(cx, ry - s * 0.1 + cheer, Math.max(1.5, s * 0.24), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        return;
      }

      if (pr.type === 'villa') {
        const vw = s * 8.2;
        const vh = s * 6.4;
        // Warm stucco wall with shaded side
        ctx.fillStyle = pr.tint > 0.5 ? '#fef3c7' : '#ffedd5';
        ctx.fillRect(sx - vw * 0.5, sy - vh, vw, vh);
        ctx.fillStyle = 'rgba(180, 83, 9, 0.14)';
        ctx.fillRect(sx + vw * 0.16, sy - vh, vw * 0.34, vh);
        // Terracotta pitched roof with eaves shadow
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(sx - vw * 0.52, sy - vh, vw * 1.04, s * 0.42);
        ctx.beginPath();
        ctx.moveTo(sx - vw * 0.6, sy - vh);
        ctx.lineTo(sx, sy - vh - s * 2.6);
        ctx.lineTo(sx + vw * 0.6, sy - vh);
        ctx.closePath();
        ctx.fillStyle = '#c2410c';
        ctx.fill();
        ctx.strokeStyle = '#9a3412';
        ctx.lineWidth = Math.max(1, s * 0.12);
        ctx.stroke();
        // Arched windows & Mediterranean doorway
        ctx.fillStyle = '#0c4a6e';
        ctx.fillRect(sx - vw * 0.32, sy - vh * 0.68, vw * 0.18, vh * 0.26);
        ctx.fillRect(sx + vw * 0.14, sy - vh * 0.68, vw * 0.18, vh * 0.26);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(sx - vw * 0.1, sy - vh * 0.36, vw * 0.2, vh * 0.36);
        return;
      }

      if (pr.type === 'cypress') {
        ctx.fillStyle = '#5c4033';
        ctx.fillRect(sx - s * 0.3, sy - s * 2.2, s * 0.6, s * 2.2);
        ctx.beginPath();
        ctx.ellipse(sx, sy - s * 5.2, s * 1.55, s * 4.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = pr.tint > 0.5 ? '#15803d' : '#166534';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(sx - s * 0.35, sy - s * 5.6, s * 0.7, s * 2.8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(134, 239, 172, 0.3)';
        ctx.fill();
        return;
      }

      if (pr.type === 'palm') {
        const sway = Math.sin(time * 2.2 + pr.tint * 8) * s * 0.25;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = Math.max(2, s * 0.65);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + sway * 0.5, sy - s * 3.8, sx + sway, sy - s * 7.2);
        ctx.stroke();
        const tx = sx + sway;
        const ty = sy - s * 7.2;
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(2, s * 0.5);
        for (let f = -2; f <= 2; f++) {
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx + f * s * 1.3, ty - s * 1.1, tx + f * s * 2.2, ty + s * 0.6);
          ctx.stroke();
        }
        return;
      }

      if (pr.type === 'mesa') {
        const mw = s * 11;
        const mh = s * 9.5;
        ctx.beginPath();
        ctx.moveTo(sx - mw * 0.55, sy);
        ctx.lineTo(sx - mw * 0.32, sy - mh);
        ctx.lineTo(sx + mw * 0.32, sy - mh);
        ctx.lineTo(sx + mw * 0.55, sy);
        ctx.closePath();
        ctx.fillStyle = '#9a3412';
        ctx.fill();
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(sx - mw * 0.32, sy - mh, mw * 0.64, s * 1.1);
        return;
      }

      if (pr.type === 'cactus') {
        ctx.fillStyle = '#15803d';
        ctx.fillRect(sx - s * 0.45, sy - s * 4.5, s * 0.9, s * 4.5);
        ctx.fillRect(sx - s * 1.5, sy - s * 3.1, s * 1.1, s * 0.65);
        ctx.fillRect(sx - s * 1.5, sy - s * 4.2, s * 0.6, s * 1.3);
        ctx.fillRect(sx + s * 0.4, sy - s * 2.5, s * 1.1, s * 0.65);
        ctx.fillRect(sx + s * 0.9, sy - s * 3.7, s * 0.6, s * 1.3);
        return;
      }

      if (pr.type === 'neon_tower' || pr.type === 'light_pylon') {
        const tw = pr.type === 'neon_tower' ? s * 3.8 : s * 1.1;
        const th = pr.type === 'neon_tower' ? s * 12 : s * 8.2;
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(sx - tw * 0.5, sy - th, tw, th);
        ctx.fillStyle = pr.tint > 0.5 ? '#22d3ee' : '#f43f5e';
        ctx.fillRect(sx - tw * 0.16, sy - th, tw * 0.32, th);
        ctx.beginPath();
        ctx.arc(sx, sy - th, s * 0.85, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      // Default sculpted boulder / rock
      ctx.beginPath();
      ctx.ellipse(sx, sy - s * 1.2, s * 2.2, s * 1.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#78716c';
      ctx.fill();
    }

    queueItemPods(queue, track, basis, time) {
      for (let i = 0; i < track.itemPods.length; i++) {
        const pod = track.itemPods[i];
        if (pod.respawnTimer > 0) continue;
        const bob = Math.sin(pod.phase) * 0.28;
        const c = this.toCamSpace(basis, pod.x, pod.y + bob, pod.z);
        if (c.z < NEAR_Z || c.z > 230) continue;

        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const r = p.scale * 1.05;
            if (r < 2) return;

            // Ground reflection shadow
            ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
            ctx.beginPath();
            ctx.ellipse(p.sx, p.sy + r * 1.3, r * 0.85, r * 0.26, 0, 0, Math.PI * 2);
            ctx.fill();

            // Radiant glowing rotating crystalline prism
            const rot = time * 2.4 + pod.phase;
            ctx.save();
            ctx.translate(p.sx, p.sy);
            ctx.rotate(Math.sin(rot) * 0.22);

            const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.35);
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.42, '#22d3ee');
            grad.addColorStop(0.75, '#a855f7');
            grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
            ctx.fill();

            // Octahedron diamond silhouette
            ctx.beginPath();
            ctx.moveTo(0, -r * 1.08);
            ctx.lineTo(r * 0.88, 0);
            ctx.lineTo(0, r * 1.08);
            ctx.lineTo(-r * 0.88, 0);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, r * 0.13);
            ctx.strokeStyle = '#ffcf40';
            ctx.stroke();

            if (r > 10) {
              ctx.fillStyle = '#0f172a';
              ctx.font = '900 ' + Math.round(r * 1.05) + 'px "Segoe UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('?', 0, 1);
            }
            ctx.restore();
          },
        });
      }
    }

    queueHazards(queue, hazards, basis) {
      for (let i = 0; i < hazards.length; i++) {
        const hz = hazards[i];
        const c = this.toCamSpace(basis, hz.x, hz.y, hz.z);
        if (c.z < NEAR_Z || c.z > 200) continue;
        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const r = p.scale * 0.92;
            if (r < 2) return;
            const pulse = 1 + Math.sin(hz.pulse) * 0.16;

            // High-visibility warning ring on the asphalt so players read it before impact
            ctx.strokeStyle = '#a3e635';
            ctx.lineWidth = Math.max(1.5, r * 0.16);
            ctx.beginPath();
            ctx.ellipse(p.sx, p.sy + r * 0.35, r * 1.45 * pulse, r * 0.45 * pulse, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Glowing Acid-Lime Gel Mine orb with spikes
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r * 0.82, 0, Math.PI * 2);
            ctx.fillStyle = '#65a30d';
            ctx.fill();
            ctx.strokeStyle = '#ecfccb';
            ctx.lineWidth = Math.max(1.2, r * 0.14);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(p.sx - r * 0.22, p.sy - r * 0.22, r * 0.26, 0, Math.PI * 2);
            ctx.fillStyle = '#fef08a';
            ctx.fill();
          },
        });
      }
    }

    queueProjectiles(queue, projectiles, basis) {
      for (let i = 0; i < projectiles.length; i++) {
        const pr = projectiles[i];
        const c = this.toCamSpace(basis, pr.x, pr.y, pr.z);
        if (c.z < NEAR_Z || c.z > 230) continue;
        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const r = p.scale * 0.95;
            if (r < 2) return;
            const isSeeker = pr.type === 'seeker_bolt';
            const mainCol = isSeeker ? '#f43f5e' : '#22d3ee';
            const coreCol = isSeeker ? '#fef08a' : '#e0f2fe';

            const g = ctx.createRadialGradient(p.sx, p.sy, r * 0.1, p.sx, p.sy, r * 1.6);
            g.addColorStop(0, coreCol);
            g.addColorStop(0.45, mainCol);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r * 1.6, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(1.8, r * 0.2);
            ctx.beginPath();
            ctx.ellipse(p.sx, p.sy, r * 1.05, r * (isSeeker ? 0.65 : 0.42), pr.spin * 0.25, 0, Math.PI * 2);
            ctx.stroke();
          },
        });
      }
    }

    queueKarts(queue, world, basis) {
      for (let i = 0; i < world.karts.length; i++) {
        const kart = world.karts[i];
        const c = this.toCamSpace(basis, kart.x, kart.y + kart.hopOffset, kart.z);
        if (c.z < NEAR_Z || c.z > MAX_DRAW_Z) continue;

        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const s = p.scale;
            if (s < 1.2) return;
            this.drawArticulatedKart(ctx, kart, p.sx, p.sy, s, world.uiTime);
          },
        });
      }
    }

    drawArticulatedKart(ctx, kart, sx, sy, s, time) {
      const r = kart.racer;
      let relYaw = kart.heading + kart.visualYaw - this.cam.yaw;
      while (relYaw > Math.PI) relYaw -= Math.PI * 2;
      while (relYaw < -Math.PI) relYaw += Math.PI * 2;

      const sinY = Math.sin(relYaw);
      const lean = Math.max(-0.24, Math.min(0.24, kart.driftDir * 0.14 + kart.steerVisual * 0.07));
      const bounce = Math.sin(time * 24 + kart.slotIndex) * Math.min(1, kart.speed / 60) * s * 0.04;
      const bodyY = sy - s * 0.62 + bounce;

      ctx.save();
      ctx.translate(sx, bodyY);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(8, 12, 24, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.62, s * 1.55, s * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      // Boost / Comet radiant under-glow
      if (kart.boostTimer > 0 || kart.cometTimer > 0) {
        const glowCol = kart.cometTimer > 0 ? 'rgba(192, 132, 252, 0.65)' : 'rgba(255, 196, 40, 0.58)';
        ctx.fillStyle = glowCol;
        ctx.beginPath();
        ctx.ellipse(0, s * 0.55, s * 1.85, s * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.rotate(lean);
      const shiftX = sinY * s * 0.65;

      // Front tires (tucked forward and visibly turning with steer)
      const ftW = s * 0.42;
      const ftH = s * 0.54;
      const ftShift = shiftX * 0.85 + kart.steerVisual * s * 0.16;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-s * 1.15 + ftShift - ftW * 0.5, -s * 0.28, ftW, ftH, s * 0.1);
      ctx.roundRect(s * 1.15 + ftShift - ftW * 0.5, -s * 0.28, ftW, ftH, s * 0.1);
      ctx.fill();

      // Rear lower chassis diffuser & metallic shadow plate
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-s * 1.12, s * 0.08, s * 2.24, s * 0.3, s * 0.08);
      ctx.fill();

      // Sleek sculpted nosecone & sidepods with gradient lighting
      const bodyGrad = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.32);
      bodyGrad.addColorStop(0, kart.hitFlash > 0 ? '#ffffff' : r.primary);
      bodyGrad.addColorStop(1, kart.hitFlash > 0 ? '#e2e8f0' : '#111827');
      ctx.beginPath();
      ctx.moveTo(-s * 1.22, s * 0.26);
      ctx.quadraticCurveTo(-s * 1.15, -s * 0.25, -s * 0.78 + shiftX * 0.55, -s * 0.45);
      ctx.lineTo(s * 0.78 + shiftX * 0.55, -s * 0.45);
      ctx.quadraticCurveTo(s * 1.15, -s * 0.25, s * 1.22, s * 0.26);
      ctx.closePath();
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.stroke();

      // Secondary racing stripe along fuselage
      ctx.beginPath();
      ctx.moveTo(-s * 0.36, s * 0.24);
      ctx.lineTo(-s * 0.24 + shiftX * 0.5, -s * 0.44);
      ctx.lineTo(s * 0.24 + shiftX * 0.5, -s * 0.44);
      ctx.lineTo(s * 0.36, s * 0.24);
      ctx.closePath();
      ctx.fillStyle = r.secondary;
      ctx.fill();

      // Glowing red LED tail lights
      ctx.fillStyle = '#ff2d55';
      ctx.fillRect(-s * 0.92, s * 0.02, s * 0.3, s * 0.11);
      ctx.fillRect(s * 0.62, s * 0.02, s * 0.3, s * 0.11);

      // Wide slick rear tires with rounded sidewalls & colored alloy rims
      const rtW = s * 0.58;
      const rtH = s * 0.72;
      const treadPhase = (kart.wheelSpin % 1 + 1) % 1;
      for (const side of [-1, 1]) {
        const tx = side < 0 ? -s * 1.52 - shiftX * 0.2 : s * 0.94 - shiftX * 0.2;
        ctx.fillStyle = '#0b1120';
        ctx.beginPath();
        ctx.roundRect(tx, -s * 0.16, rtW, rtH, s * 0.14);
        ctx.fill();
        // Animated tire tread highlight
        ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.fillRect(tx + s * 0.06, -s * 0.1 + treadPhase * s * 0.45, rtW - s * 0.12, s * 0.09);
        // Alloy rim stripe
        ctx.fillStyle = r.accent;
        ctx.fillRect(tx + s * 0.09, s * 0.08, rtW - s * 0.18, s * 0.15);
      }

      // Rear spoiler wing with vertical endplates
      const wingX = -shiftX * 0.24;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-s * 0.65 + wingX, -s * 0.52, s * 0.12, s * 0.3);
      ctx.fillRect(s * 0.53 + wingX, -s * 0.52, s * 0.12, s * 0.3);
      ctx.fillStyle = r.accent;
      ctx.beginPath();
      ctx.roundRect(-s * 1.05 + wingX, -s * 0.66, s * 2.1, s * 0.22, s * 0.06);
      ctx.fill();
      ctx.fillStyle = r.primary;
      ctx.fillRect(-s * 1.08 + wingX, -s * 0.72, s * 0.14, s * 0.34);
      ctx.fillRect(s * 0.94 + wingX, -s * 0.72, s * 0.14, s * 0.34);

      // Dual chrome exhaust pipes + animated boost flame cones
      const exY = s * 0.24;
      const ex1 = -s * 0.42 - shiftX * 0.24;
      const ex2 = s * 0.42 - shiftX * 0.24;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(ex1, exY, s * 0.18, 0, Math.PI * 2);
      ctx.arc(ex2, exY, s * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(ex1, exY, s * 0.1, 0, Math.PI * 2);
      ctx.arc(ex2, exY, s * 0.1, 0, Math.PI * 2);
      ctx.fill();

      if (kart.boostTimer > 0 || kart.cometTimer > 0) {
        const flameLen = s * (1.05 + Math.sin(time * 52) * 0.28);
        const outerCol = kart.cometTimer > 0 ? '#c084fc' : '#ff5500';
        const innerCol = kart.cometTimer > 0 ? '#e0f2fe' : '#fef08a';
        for (const ex of [ex1, ex2]) {
          ctx.beginPath();
          ctx.moveTo(ex - s * 0.22, exY);
          ctx.lineTo(ex, exY + flameLen);
          ctx.lineTo(ex + s * 0.22, exY);
          ctx.closePath();
          ctx.fillStyle = outerCol;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(ex - s * 0.11, exY);
          ctx.lineTo(ex, exY + flameLen * 0.65);
          ctx.lineTo(ex + s * 0.11, exY);
          ctx.closePath();
          ctx.fillStyle = innerCol;
          ctx.fill();
        }
      }

      // Stylized Driver (shoulders, flowing scarf, shaded spherical helmet + glossy curved visor)
      const headX = shiftX * 0.15 + kart.steerVisual * s * 0.18;
      ctx.fillStyle = r.primary;
      ctx.beginPath();
      ctx.ellipse(headX, -s * 0.66, s * 0.5, s * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fluttering scarf tail
      const scarfWave = Math.sin(time * 20 + kart.slotIndex) * s * 0.18;
      ctx.strokeStyle = r.accent;
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headX + s * 0.1, -s * 0.8);
      ctx.quadraticCurveTo(headX + s * 0.52, -s * 0.94 + scarfWave, headX + s * 0.92, -s * 0.74 - scarfWave);
      ctx.stroke();

      // Shaded driver helmet sphere
      const helmY = -s * 1.14;
      const helmR = s * 0.46;
      const helmGrad = ctx.createRadialGradient(headX - helmR * 0.3, helmY - helmR * 0.3, helmR * 0.1, headX, helmY, helmR);
      helmGrad.addColorStop(0, r.secondary);
      helmGrad.addColorStop(0.28, r.helmet);
      helmGrad.addColorStop(1, '#090d16');
      ctx.beginPath();
      ctx.arc(headX, helmY, helmR, 0, Math.PI * 2);
      ctx.fillStyle = helmGrad;
      ctx.fill();
      ctx.strokeStyle = r.primary;
      ctx.lineWidth = Math.max(1.2, s * 0.06);
      ctx.stroke();

      // Glossy helmet racing visor band
      ctx.fillStyle = r.visor;
      ctx.beginPath();
      ctx.ellipse(headX + shiftX * 0.3, helmY + s * 0.02, s * 0.28, s * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(headX - s * 0.12, helmY - s * 0.18, s * 0.12, s * 0.06, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Drift Spark Plumes directly behind rear wheels
      if (kart.driftDir !== 0 && kart.driftTier > 0) {
        const sparkCol = kart.driftTier === 3 ? '#c084fc' : kart.driftTier === 2 ? '#22d3ee' : '#ffcf40';
        for (const side of [-1, 1]) {
          const wx = side * s * 1.2;
          const wy = s * 0.48;
          ctx.strokeStyle = sparkCol;
          ctx.lineWidth = Math.max(2, s * 0.12);
          for (let sp = 0; sp < 4; sp++) {
            const a = (sp * 0.65 + time * 16) % (Math.PI) - Math.PI * 0.5;
            const len = s * (0.45 + kart.driftTier * 0.22);
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(wx + Math.cos(a) * len * -kart.driftDir, wy - Math.abs(Math.sin(a)) * len * 0.8);
            ctx.stroke();
          }
        }
      }

      // Aegis Energy Shield Dome
      if (kart.shieldTimer > 0) {
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.92)';
        ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
        ctx.lineWidth = Math.max(2, s * 0.1);
        ctx.beginPath();
        ctx.arc(0, -s * 0.35, s * 1.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Spin-out dizzy star ring (clearly readable single-spin feedback!)
      if (kart.spinTimer > 0) {
        ctx.strokeStyle = '#ffcf40';
        ctx.lineWidth = Math.max(2, s * 0.1);
        ctx.beginPath();
        ctx.ellipse(0, -s * 1.72, s * 0.95, s * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let st = 0; st < 3; st++) {
          const a = time * 14 + st * (Math.PI * 2 / 3);
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.95, -s * 1.72 + Math.sin(a) * s * 0.28, s * 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Incoming Threat Telegraph Reticle (reads clearly BEFORE item hits!)
      if (kart.incomingThreat) {
        const pulse = 1 + Math.sin(time * 26) * 0.14;
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = Math.max(2, s * 0.12);
        ctx.beginPath();
        ctx.arc(0, -s * 0.6, s * 1.65 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Readable overhead name & position tag for rival karts
      if (!kart.isPlayer && s > 6.5) {
        const tagY = bodyY - s * 1.95;
        const label = kart.rank + ' · ' + r.name.toUpperCase();
        ctx.font = '800 ' + Math.max(10, Math.min(14, Math.round(s * 0.42))) + 'px "Segoe UI", sans-serif';
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(11, 18, 34, 0.78)';
        ctx.beginPath();
        ctx.roundRect(sx - tw * 0.5, tagY - 10, tw, 18, 9);
        ctx.fill();
        ctx.strokeStyle = r.primary;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx, tagY - 1);
      }
    }

    queueParticles(queue, particles, basis) {
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const c = this.toCamSpace(basis, pt.x, pt.y, pt.z);
        if (c.z < NEAR_Z + 1.2 || c.z > 180) continue;
        queue.push({
          depth: c.z,
          draw: (ctx, w, h, focal) => {
            const p = this.projectPoint(c, w, h, focal);
            const r = Math.min(14, Math.max(1.8, p.scale * pt.size));
            ctx.globalAlpha = Math.max(0, Math.min(0.92, pt.life / pt.maxLife));
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r * 0.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          },
        });
      }
    }

    drawSpeedLines(ctx, w, h, time, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.36;
      const cx = w * 0.5;
      const cy = h * 0.48;
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + Math.sin(time * 9 + i) * 0.04;
        const r0 = Math.min(w, h) * (0.34 + ((time * 2.4 + i * 0.37) % 0.16));
        const r1 = Math.max(w, h) * 0.72;
        ctx.lineWidth = 2 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawConfetti(ctx, w, h, dt) {
      ctx.save();
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        c.x = (c.x + c.vx * dt + 1) % 1;
        c.y = (c.y + c.vy * dt) % 1;
        c.rot += c.vrot * dt;
        ctx.save();
        ctx.translate(c.x * w, c.y * h);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size * 0.5, -c.size * 0.3, c.size, c.size * 0.6);
        ctx.restore();
      }
      ctx.restore();
    }

    drawMinimap(world) {
      const mctx = this.miniCtx;
      const mw = this.minimapCanvas.width;
      const mh = this.minimapCanvas.height;
      mctx.clearRect(0, 0, mw, mh);

      const b = world.track.bounds;
      const pad = 16;
      const spanX = Math.max(1, b.maxX - b.minX);
      const spanZ = Math.max(1, b.maxZ - b.minZ);
      const scale = Math.min((mw - pad * 2) / spanX, (mh - pad * 2) / spanZ);
      const offX = (mw - spanX * scale) * 0.5 - b.minX * scale;
      const offY = (mh - spanZ * scale) * 0.5 + b.maxZ * scale;

      const mapX = (wx) => wx * scale + offX;
      const mapY = (wz) => -wz * scale + offY;

      // Shortcut path in dashed gold
      if (world.track.shortcut) {
        const sc = world.track.shortcut.segments;
        mctx.save();
        mctx.setLineDash([4, 3]);
        mctx.strokeStyle = '#ffcf40';
        mctx.lineWidth = 3;
        mctx.beginPath();
        for (let i = 0; i < sc.length; i++) {
          const x = mapX(sc[i].x);
          const y = mapY(sc[i].z);
          if (i === 0) mctx.moveTo(x, y);
          else mctx.lineTo(x, y);
        }
        mctx.stroke();
        mctx.restore();
      }

      // Main circuit loop
      const segs = world.track.segments;
      mctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      mctx.lineWidth = 6.5;
      mctx.lineJoin = 'round';
      mctx.beginPath();
      for (let i = 0; i < segs.length; i += 2) {
        const x = mapX(segs[i].x);
        const y = mapY(segs[i].z);
        if (i === 0) mctx.moveTo(x, y);
        else mctx.lineTo(x, y);
      }
      mctx.closePath();
      mctx.stroke();

      mctx.strokeStyle = '#1e293b';
      mctx.lineWidth = 3.5;
      mctx.stroke();

      // Start/finish marker
      const s0 = segs[0];
      mctx.fillStyle = '#ffcf40';
      mctx.fillRect(mapX(s0.x) - 5, mapY(s0.z) - 2, 10, 4);

      // Kart dots
      for (let i = 0; i < world.karts.length; i++) {
        const k = world.karts[i];
        const kx = mapX(k.x);
        const ky = mapY(k.z);
        mctx.beginPath();
        mctx.arc(kx, ky, k.isPlayer ? 5.2 : 3.6, 0, Math.PI * 2);
        mctx.fillStyle = k.racer.primary;
        mctx.fill();
        if (k.isPlayer) {
          mctx.strokeStyle = '#ffffff';
          mctx.lineWidth = 2;
          mctx.stroke();
        }
      }
    }
  }

  ns.RaceRenderer = RaceRenderer;
})(window.Solaris);
