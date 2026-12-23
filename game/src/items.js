'use strict';

window.Solaris = window.Solaris || {};

(function initItemsModule(ns) {
  const { CONFIG, ITEMS } = ns;

  function rollWeightedItem(rank, totalRacers) {
    // Comeback weighting: trailing positions receive stronger catch-up items
    const table =
      rank <= 1
        ? [
            ['gel_mine', 0.34],
            ['aegis_pulse', 0.28],
            ['ricochet_disc', 0.22],
            ['solar_surge', 0.16],
          ]
        : rank <= 3
        ? [
            ['seeker_bolt', 0.30],
            ['solar_surge', 0.28],
            ['ricochet_disc', 0.24],
            ['aegis_pulse', 0.10],
            ['gel_mine', 0.08],
          ]
        : [
            ['slipstream_comet', 0.32],
            ['solar_surge', 0.32],
            ['seeker_bolt', 0.24],
            ['aegis_pulse', 0.12],
          ];

    const r = Math.random();
    let acc = 0;
    for (let i = 0; i < table.length; i++) {
      acc += table[i][1];
      if (r <= acc) return table[i][0];
    }
    return table[0][0];
  }

  function spawnParticles(world, x, y, z, color, count, speed, life) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      world.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * sp,
        vy: 2.2 + Math.random() * 5.2,
        vz: Math.sin(a) * sp,
        color,
        size: 0.25 + Math.random() * 0.35,
        life: life * (0.7 + Math.random() * 0.5),
        maxLife: life,
      });
    }
  }

  function triggerSpinHit(world, targetKart, attackerKart, sourceLabel) {
    if (targetKart.finished) return;
    if (targetKart.shieldTimer > 0) {
      targetKart.shieldTimer = 0;
      targetKart.boostTimer = Math.max(targetKart.boostTimer, 0.55);
      targetKart.boostSpeed = Math.max(targetKart.boostSpeed, 18);
      spawnParticles(world, targetKart.x, targetKart.y + 1.0, targetKart.z, '#60a5fa', 16, 12, 0.55);
      if (targetKart.isPlayer) {
        ns.audio.playShieldDeflect();
        world.bannerText = 'AEGIS DEFLECTED!';
        world.bannerTimer = 1.2;
      }
      return;
    }
    if (targetKart.cometTimer > 0 || targetKart.invulnTimer > 0 || targetKart.spinTimer > 0) {
      return;
    }

    // Exact single 360-degree spin out
    targetKart.spinTimer = CONFIG.SPIN_DURATION;
    targetKart.spinStartHeading = targetKart.heading;
    targetKart.invulnTimer = CONFIG.SPIN_DURATION + CONFIG.INVULN_AFTER_SPIN;
    targetKart.speed *= CONFIG.SPIN_SPEED_KEEP;
    targetKart.driftDir = 0;
    targetKart.driftCharge = 0;
    targetKart.driftTier = 0;
    targetKart.boostTimer = 0;
    targetKart.hitFlash = 0.45;
    spawnParticles(world, targetKart.x, targetKart.y + 1.1, targetKart.z, '#ffcf40', 18, 14, 0.65);

    if (targetKart.isPlayer) {
      ns.audio.playSpinHit();
      world.cameraShake = 0.48;
      world.bannerText = 'SPIN OUT! (' + sourceLabel + ')';
      world.bannerTimer = 1.3;
    } else if (attackerKart && attackerKart.isPlayer) {
      ns.audio.playHitConfirm();
      world.bannerText = 'DIRECT HIT ON ' + targetKart.racer.name.toUpperCase() + '!';
      world.bannerTimer = 1.4;
    }
  }

  function activateKartItem(world, kart) {
    if (!kart.item || kart.rouletteTimer > 0 || kart.finished) return false;
    const itemId = kart.item;
    kart.item = null;

    if (itemId === 'solar_surge') {
      kart.boostTimer = Math.max(kart.boostTimer, CONFIG.SOLAR_SURGE_DURATION);
      kart.boostSpeed = Math.max(kart.boostSpeed, CONFIG.SOLAR_SURGE_SPEED);
      spawnParticles(world, kart.x, kart.y + 0.6, kart.z, '#ffcf40', 14, 10, 0.5);
      if (kart.isPlayer) {
        ns.audio.playBoost(3);
        world.cameraShake = Math.max(world.cameraShake, 0.25);
        world.bannerText = 'SOLAR SURGE!';
        world.bannerTimer = 1.1;
      }
      return true;
    }

    if (itemId === 'aegis_pulse') {
      kart.shieldTimer = 6.5;
      kart.boostTimer = Math.max(kart.boostTimer, 0.75);
      kart.boostSpeed = Math.max(kart.boostSpeed, 18);
      spawnParticles(world, kart.x, kart.y + 1.0, kart.z, '#60a5fa', 16, 12, 0.55);
      // Push nearby rival karts gently outward
      for (let i = 0; i < world.karts.length; i++) {
        const other = world.karts[i];
        if (other === kart) continue;
        const dist = Math.hypot(other.x - kart.x, other.z - kart.z);
        if (dist < 7.5 && dist > 0.01) {
          other.vx += ((other.x - kart.x) / dist) * 14;
          other.vz += ((other.z - kart.z) / dist) * 14;
        }
      }
      if (kart.isPlayer) {
        ns.audio.playShieldUp();
        world.bannerText = 'AEGIS SHIELD ACTIVE!';
        world.bannerTimer = 1.2;
      }
      return true;
    }

    if (itemId === 'slipstream_comet') {
      kart.cometTimer = CONFIG.COMET_DURATION;
      kart.boostTimer = Math.max(kart.boostTimer, CONFIG.COMET_DURATION);
      kart.boostSpeed = Math.max(kart.boostSpeed, CONFIG.COMET_SPEED);
      kart.shieldTimer = Math.max(kart.shieldTimer, CONFIG.COMET_DURATION);
      spawnParticles(world, kart.x, kart.y + 0.9, kart.z, '#c084fc', 22, 16, 0.65);
      if (kart.isPlayer) {
        ns.audio.playBoost(3);
        world.cameraShake = 0.35;
        world.bannerText = 'COMET OVERDRIVE!';
        world.bannerTimer = 1.6;
      }
      return true;
    }

    const fwdX = Math.sin(kart.heading);
    const fwdZ = Math.cos(kart.heading);

    if (itemId === 'gel_mine') {
      world.hazards.push({
        type: 'gel_mine',
        ownerId: kart.id,
        x: kart.x - fwdX * 3.2,
        y: kart.y + 0.45,
        z: kart.z - fwdZ * 3.2,
        radius: 1.75,
        life: 24.0,
        armDelay: 0.35,
        pulse: 0,
      });
      if (kart.isPlayer) {
        ns.audio.playDropMine();
      }
      return true;
    }

    if (itemId === 'ricochet_disc') {
      const speed = Math.max(92, kart.speed + 38);
      world.projectiles.push({
        type: 'ricochet_disc',
        ownerId: kart.id,
        x: kart.x + fwdX * 2.6,
        y: kart.y + 0.75,
        z: kart.z + fwdZ * 2.6,
        vx: fwdX * speed,
        vz: fwdZ * speed,
        speed,
        bounces: 4,
        segIdx: kart.segIdx,
        life: 5.5,
        spin: 0,
        targetId: null,
      });
      if (kart.isPlayer) {
        ns.audio.playProjectileFire(false);
      }
      return true;
    }

    if (itemId === 'seeker_bolt') {
      // Lock onto racer immediately ahead in race standings
      let target = null;
      const aheadRank = kart.rank - 1;
      if (aheadRank >= 1) {
        target = world.karts.find((k) => k.rank === aheadRank && !k.finished) || null;
      }
      if (!target) {
        target = world.karts.find((k) => k !== kart && !k.finished) || null;
      }
      const speed = Math.max(96, kart.speed + 40);
      world.projectiles.push({
        type: 'seeker_bolt',
        ownerId: kart.id,
        x: kart.x + fwdX * 2.8,
        y: kart.y + 0.9,
        z: kart.z + fwdZ * 2.8,
        vx: fwdX * speed,
        vz: fwdZ * speed,
        speed,
        segIdx: kart.segIdx,
        life: 6.2,
        spin: 0,
        targetId: target ? target.id : null,
      });
      if (kart.isPlayer) {
        ns.audio.playProjectileFire(true);
      }
      return true;
    }

    return false;
  }

  function updateItemsAndCombat(world, dt) {
    const track = world.track;

    // 1. Update item pods & pickups
    for (let i = 0; i < track.itemPods.length; i++) {
      const pod = track.itemPods[i];
      pod.phase += dt * 3.2;
      if (pod.respawnTimer > 0) {
        pod.respawnTimer = Math.max(0, pod.respawnTimer - dt);
        continue;
      }
      for (let k = 0; k < world.karts.length; k++) {
        const kart = world.karts[k];
        if (kart.finished) continue;
        const dist = Math.hypot(kart.x - pod.x, kart.z - pod.z);
        if (dist < 2.55) {
          pod.respawnTimer = CONFIG.ITEM_POD_RESPAWN;
          spawnParticles(world, pod.x, pod.y, pod.z, '#22d3ee', 12, 9, 0.45);
          if (!kart.item && kart.rouletteTimer <= 0) {
            kart.pendingItem = rollWeightedItem(kart.rank, world.karts.length);
            kart.rouletteTimer = CONFIG.ROULETTE_DURATION;
            if (kart.isPlayer) {
              ns.audio.playItemPickup();
            }
          }
          break;
        }
      }
    }

    // 2. Roulette resolution
    const itemIds = Object.keys(ITEMS);
    for (let i = 0; i < world.karts.length; i++) {
      const kart = world.karts[i];
      if (kart.rouletteTimer > 0) {
        kart.rouletteTimer -= dt;
        kart.rouletteDisplay = itemIds[Math.floor(world.raceTime * 16 + i) % itemIds.length];
        if (kart.rouletteTimer <= 0) {
          kart.rouletteTimer = 0;
          kart.item = kart.pendingItem;
          kart.pendingItem = null;
          kart.rouletteDisplay = null;
          if (kart.isPlayer) {
            ns.audio.playItemReady();
          }
        }
      }
    }

    // Clear incoming warnings before recalculating
    for (let i = 0; i < world.karts.length; i++) {
      world.karts[i].incomingThreat = null;
    }

    // 3. Update active projectiles
    for (let i = world.projectiles.length - 1; i >= 0; i--) {
      const p = world.projectiles[i];
      p.life -= dt;
      p.spin += dt * 11;
      if (p.life <= 0) {
        world.projectiles.splice(i, 1);
        continue;
      }

      if (p.type === 'seeker_bolt') {
        const target = world.karts.find((k) => k.id === p.targetId && !k.finished);
        const proj = ns.findClosestMainSegment(track, p.x, p.z, p.segIdx);
        p.segIdx = proj.segIdx;
        let goalX, goalZ;
        if (target && Math.hypot(target.x - p.x, target.z - p.z) < 65) {
          goalX = target.x;
          goalZ = target.z;
          target.incomingThreat = { type: 'SEEKER', dist: Math.hypot(target.x - p.x, target.z - p.z), x: p.x, y: p.y, z: p.z };
        } else {
          // Follow track spline cleanly until within homing lock range
          const aheadSeg = track.segments[(proj.segIdx + 5) % track.segments.length];
          goalX = aheadSeg.x;
          goalZ = aheadSeg.z;
          if (target) {
            const dTarget = Math.hypot(target.x - p.x, target.z - p.z);
            if (dTarget < 115) {
              target.incomingThreat = { type: 'SEEKER', dist: dTarget, x: p.x, y: p.y, z: p.z };
            }
          }
        }
        const dx = goalX - p.x;
        const dz = goalZ - p.z;
        const len = Math.hypot(dx, dz) || 1;
        const desiredVx = (dx / len) * p.speed;
        const desiredVz = (dz / len) * p.speed;
        const turnLerp = Math.min(1, dt * 8.5);
        p.vx += (desiredVx - p.vx) * turnLerp;
        p.vz += (desiredVz - p.vz) * turnLerp;
        const curSp = Math.hypot(p.vx, p.vz) || 1;
        p.vx = (p.vx / curSp) * p.speed;
        p.vz = (p.vz / curSp) * p.speed;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = proj.y + 0.95;
      } else {
        // Ricochet Disc: straight ballistic flight with crisp wall reflections
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const proj = ns.findClosestMainSegment(track, p.x, p.z, p.segIdx);
        p.segIdx = proj.segIdx;
        p.y = proj.y + 0.72;
        const wallLimit = proj.halfWidth + 1.4;
        if (Math.abs(proj.lateral) > wallLimit) {
          if (p.bounces <= 0) {
            spawnParticles(world, p.x, p.y, p.z, '#22d3ee', 10, 10, 0.35);
            world.projectiles.splice(i, 1);
            continue;
          }
          p.bounces--;
          const sign = proj.lateral > 0 ? 1 : -1;
          const nx = -proj.seg.rx * sign;
          const nz = -proj.seg.rz * sign;
          const dot = p.vx * nx + p.vz * nz;
          if (dot < 0) {
            p.vx -= 2 * dot * nx;
            p.vz -= 2 * dot * nz;
          }
          p.x = proj.seg.x + proj.seg.rx * (wallLimit - 0.4) * sign;
          p.z = proj.seg.z + proj.seg.rz * (wallLimit - 0.4) * sign;
          spawnParticles(world, p.x, p.y, p.z, '#22d3ee', 6, 8, 0.3);
        }

        // Warn nearby karts ahead of the disc
        for (let k = 0; k < world.karts.length; k++) {
          const kart = world.karts[k];
          if (kart.id === p.ownerId || kart.finished) continue;
          const d = Math.hypot(kart.x - p.x, kart.z - p.z);
          if (d < 42) {
            kart.incomingThreat = { type: 'DISC', dist: d, x: p.x, y: p.y, z: p.z };
          }
        }
      }

      // Trail sparks
      if (Math.random() < 0.65) {
        world.particles.push({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: (Math.random() - 0.5) * 2,
          vy: 0.6 + Math.random() * 1.5,
          vz: (Math.random() - 0.5) * 2,
          color: p.type === 'seeker_bolt' ? '#f43f5e' : '#22d3ee',
          size: 0.24,
          life: 0.24,
          maxLife: 0.24,
        });
      }

      // Check hit against karts
      let hit = false;
      for (let k = 0; k < world.karts.length; k++) {
        const kart = world.karts[k];
        if (kart.id === p.ownerId && p.life > 5.0) continue;
        if (kart.id === p.ownerId && p.type === 'seeker_bolt') continue;
        if (kart.finished) continue;
        const dist = Math.hypot(kart.x - p.x, kart.z - p.z);
        if (dist < 2.25) {
          const attacker = world.karts.find((a) => a.id === p.ownerId) || null;
          triggerSpinHit(world, kart, attacker, p.type === 'seeker_bolt' ? 'SEEKER BOLT' : 'GYRO DISC');
          hit = true;
          break;
        }
      }
      if (hit) {
        world.projectiles.splice(i, 1);
      }
    }

    // 4. Update deployed Gel Mines
    for (let i = world.hazards.length - 1; i >= 0; i--) {
      const h = world.hazards[i];
      h.life -= dt;
      h.armDelay = Math.max(0, h.armDelay - dt);
      h.pulse += dt * 6;
      if (h.life <= 0) {
        world.hazards.splice(i, 1);
        continue;
      }
      let triggered = false;
      for (let k = 0; k < world.karts.length; k++) {
        const kart = world.karts[k];
        if (kart.finished) continue;
        if (kart.id === h.ownerId && h.armDelay > 0) continue;
        const dist = Math.hypot(kart.x - h.x, kart.z - h.z);
        if (dist < h.radius + 0.75) {
          const owner = world.karts.find((a) => a.id === h.ownerId) || null;
          triggerSpinHit(world, kart, owner, 'GEL MINE');
          triggered = true;
          break;
        }
      }
      if (triggered) {
        world.hazards.splice(i, 1);
      }
    }

    // 5. Update particles
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const pt = world.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        world.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vy -= 14 * dt;
    }
  }

  ns.rollWeightedItem = rollWeightedItem;
  ns.spawnParticles = spawnParticles;
  ns.triggerSpinHit = triggerSpinHit;
  ns.activateKartItem = activateKartItem;
  ns.updateItemsAndCombat = updateItemsAndCombat;
})(window.Solaris);
