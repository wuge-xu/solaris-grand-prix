'use strict';

window.Solaris = window.Solaris || {};

(function initPhysicsModule(ns) {
  const { CONFIG } = ns;

  function createKart(racer, slotIndex, track, isPlayer) {
    // Staggered 2x3 starting grid right behind the start/finish gantry
    const row = Math.floor(slotIndex / CONFIG.GRID_COLS);
    const col = slotIndex % CONFIG.GRID_COLS;
    const backDist = 11 + row * CONFIG.GRID_SPACING_Z + (col === 1 ? 1.8 : 0);
    const n = track.segments.length;
    const segLen = track.totalLength / n;
    const segBack = Math.round(backDist / segLen);
    const startIdx = (n - segBack) % n;
    const seg = track.segments[startIdx];
    const lat = (col === 0 ? -1 : 1) * CONFIG.GRID_SPACING_X * 0.55;

    return {
      id: racer.id,
      racer,
      isPlayer,
      slotIndex,
      x: seg.x + seg.rx * lat,
      y: seg.y,
      z: seg.z + seg.rz * lat,
      vx: 0,
      vz: 0,
      speed: 0,
      heading: seg.heading,
      visualYaw: 0,
      steerVisual: 0,
      wheelSpin: 0,
      hopOffset: 0,
      hopVel: 0,

      // Drift & Boost state
      driftDir: 0,
      driftCharge: 0,
      driftTier: 0,
      boostTimer: 0,
      boostSpeed: 0,
      cometTimer: 0,
      shieldTimer: 0,
      padCooldown: 0,

      // Hit / single 360-degree spin state
      spinTimer: 0,
      spinStartHeading: seg.heading,
      invulnTimer: 0,
      hitFlash: 0,

      // Items
      item: null,
      pendingItem: null,
      rouletteTimer: 0,
      rouletteDisplay: null,
      incomingThreat: null,

      // Track progress & lap tracking
      segIdx: startIdx,
      onShortcut: false,
      surface: 'road',
      lateral: lat,
      trackS: seg.s - track.totalLength,
      lastS: seg.s,
      lap: 1,
      checkpointMask: 0, // bit 0: passed 33%, bit 1: passed 66%
      lapStartTime: 0,
      bestLapTime: Infinity,
      totalProgress: seg.s - track.totalLength,
      rank: slotIndex + 1,
      wrongWay: false,
      finished: false,
      finishTime: 0,
      shortcutToastCooldown: 0,
      aiLaneOffset: (col === 0 ? -0.32 : 0.32) + (slotIndex - 2.5) * 0.08,
      aiTakeShortcut: slotIndex % 2 === 1,
      aiItemDelay: 0,
    };
  }

  function updateKartPhysics(world, kart, ctrl, dt) {
    const track = world.track;
    const n = track.segments.length;

    kart.padCooldown = Math.max(0, kart.padCooldown - dt);
    kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
    kart.hitFlash = Math.max(0, kart.hitFlash - dt);
    kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
    kart.shortcutToastCooldown = Math.max(0, kart.shortcutToastCooldown - dt);

    // Hop spring animation when initiating drift
    if (kart.hopOffset > 0 || kart.hopVel !== 0) {
      kart.hopOffset += kart.hopVel * dt;
      kart.hopVel -= 26 * dt;
      if (kart.hopOffset <= 0) {
        kart.hopOffset = 0;
        kart.hopVel = 0;
      }
    }

    // Active spin-out state: completes one crisp 360-degree turn and recovers cleanly
    if (kart.spinTimer > 0) {
      kart.spinTimer = Math.max(0, kart.spinTimer - dt);
      kart.speed = Math.max(0, kart.speed - 22 * dt);
      const fwdX = Math.sin(kart.spinStartHeading);
      const fwdZ = Math.cos(kart.spinStartHeading);
      kart.x += fwdX * kart.speed * dt;
      kart.z += fwdZ * kart.speed * dt;
      const frac = 1 - kart.spinTimer / CONFIG.SPIN_DURATION;
      kart.visualYaw = frac * Math.PI * 2;
      if (kart.spinTimer === 0) {
        kart.visualYaw = 0;
        kart.heading = kart.spinStartHeading;
      }
      reconcileTrackPosition(world, kart, dt);
      return;
    }

    // Countdown hold: karts rev engines on the grid without moving yet
    if (world.phase === 'countdown') {
      kart.speed = 0;
      kart.steerVisual = ctrl.steer * 0.45;
      if (ctrl.throttle > 0 && Math.random() < 0.35) {
        ns.spawnParticles(world, kart.x - Math.sin(kart.heading) * 1.4, kart.y + 0.35, kart.z - Math.cos(kart.heading) * 1.4, '#fbbf24', 1, 2.5, 0.22);
      }
      return;
    }

    // Autopilot Comet Overdrive (comeback item!)
    let steerInput = ctrl.steer;
    let throttleInput = ctrl.throttle;
    let driftHeld = ctrl.drift;

    if (kart.cometTimer > 0) {
      kart.cometTimer = Math.max(0, kart.cometTimer - dt);
      const lookSeg = track.segments[(kart.segIdx + 6) % n];
      const desiredAngle = Math.atan2(lookSeg.x - kart.x, lookSeg.z - kart.z);
      let diff = desiredAngle - kart.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steerInput = Math.max(-1, Math.min(1, diff * 2.8));
      throttleInput = 1;
      driftHeld = false;
      if (Math.random() < 0.85) {
        ns.spawnParticles(world, kart.x, kart.y + 0.7, kart.z, '#c084fc', 1, 5, 0.28);
      }
    }

    // Drift state machine
    if (driftHeld && kart.speed > CONFIG.DRIFT_MIN_SPEED && kart.surface !== 'offroad') {
      if (kart.driftDir === 0 && Math.abs(steerInput) > 0.12) {
        kart.driftDir = steerInput > 0 ? 1 : -1;
        kart.driftCharge = 0;
        kart.driftTier = 0;
        kart.hopVel = 5.4;
        if (kart.isPlayer) ns.audio.playHop();
      }
    } else if (kart.driftDir !== 0) {
      // Release drift -> award mini-turbo if tier >= 1!
      if (kart.driftTier > 0) {
        const tierIdx = kart.driftTier - 1;
        kart.boostTimer = Math.max(kart.boostTimer, CONFIG.DRIFT_BOOST_DURATIONS[tierIdx]);
        kart.boostSpeed = Math.max(kart.boostSpeed, CONFIG.DRIFT_BOOST_SPEEDS[tierIdx]);
        const sparkColor = tierIdx === 2 ? '#c084fc' : tierIdx === 1 ? '#22d3ee' : '#fbbf24';
        ns.spawnParticles(world, kart.x, kart.y + 0.45, kart.z, sparkColor, 14, 11, 0.45);
        if (kart.isPlayer) {
          ns.audio.playBoost(kart.driftTier);
          world.cameraShake = Math.max(world.cameraShake, 0.16 + tierIdx * 0.07);
          world.driftToastText = tierIdx === 2 ? 'ULTRA DRIFT BOOST!' : tierIdx === 1 ? 'SUPER MINI-TURBO!' : 'MINI-TURBO!';
          world.driftToastTimer = 1.15;
        }
      }
      kart.driftDir = 0;
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }

    if (kart.driftDir !== 0) {
      if (kart.speed < CONFIG.DRIFT_MIN_SPEED * 0.75) {
        kart.driftDir = 0;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      } else {
        const chargeRate = 0.75 + Math.max(0, steerInput * kart.driftDir) * 0.85;
        kart.driftCharge += dt * chargeRate;
        let newTier = 0;
        if (kart.driftCharge >= CONFIG.DRIFT_TIER_TIMES[2]) newTier = 3;
        else if (kart.driftCharge >= CONFIG.DRIFT_TIER_TIMES[1]) newTier = 2;
        else if (kart.driftCharge >= CONFIG.DRIFT_TIER_TIMES[0]) newTier = 1;
        if (newTier > kart.driftTier && kart.isPlayer) {
          ns.audio.playDriftTierUp(newTier);
        }
        kart.driftTier = newTier;

        // Emit readable drift sparks from rear tires
        if (Math.random() < 0.72) {
          const sparkCol =
            kart.driftTier === 3 ? '#c084fc' : kart.driftTier === 2 ? '#22d3ee' : kart.driftTier === 1 ? '#fbbf24' : '#ffffff';
          const rx = Math.cos(kart.heading);
          const rz = -Math.sin(kart.heading);
          const bx = kart.x - Math.sin(kart.heading) * 1.4 - rx * kart.driftDir * 0.85;
          const bz = kart.z - Math.cos(kart.heading) * 1.4 - rz * kart.driftDir * 0.85;
          ns.spawnParticles(world, bx, kart.y + 0.2, bz, sparkCol, 1, 5.5, 0.22);
        }
      }
    }

    // Speed & acceleration calculation
    const statMax = CONFIG.BASE_MAX_SPEED * kart.racer.speedStat;
    const statAccel = CONFIG.BASE_ACCEL * kart.racer.accelStat;
    const statHandling = CONFIG.STEER_RATE * kart.racer.handlingStat;

    let surfaceMult = 1.0;
    if (kart.surface === 'offroad' && kart.boostTimer <= 0 && kart.cometTimer <= 0) {
      surfaceMult = CONFIG.OFFROAD_SPEED_MULT;
    } else if (kart.surface === 'shortcut') {
      surfaceMult = CONFIG.SHORTCUT_SPEED_MULT;
    }

    let boostAdd = 0;
    if (kart.boostTimer > 0) {
      kart.boostTimer = Math.max(0, kart.boostTimer - dt);
      boostAdd = kart.boostSpeed;
      if (kart.boostTimer === 0) kart.boostSpeed = 0;
    }

    const effectiveMax = statMax * surfaceMult + boostAdd;
    if (throttleInput > 0) {
      const accelGain = boostAdd > 0 ? statAccel * 1.85 : statAccel;
      if (kart.speed < effectiveMax) {
        kart.speed = Math.min(effectiveMax, kart.speed + accelGain * throttleInput * dt);
      } else {
        const settle = kart.surface === 'offroad' ? CONFIG.OFFROAD_DRAG * 1.4 : 28;
        kart.speed = Math.max(effectiveMax, kart.speed - settle * dt);
      }
    } else if (throttleInput < 0) {
      kart.speed += CONFIG.BRAKE_DECEL * throttleInput * dt;
    } else {
      const drag = kart.surface === 'offroad' ? CONFIG.OFFROAD_DRAG : CONFIG.COAST_DRAG;
      if (kart.speed > 0) kart.speed = Math.max(0, kart.speed - drag * dt);
      else kart.speed = Math.min(0, kart.speed + drag * dt);
    }

    kart.speed = Math.max(-16, Math.min(effectiveMax + 26, kart.speed));

    // Steering & drift angular velocity
    const speedFactor = Math.min(1, Math.abs(kart.speed) / 14);
    const reverseSign = kart.speed >= -0.5 ? 1 : -1;
    let turnRate;
    if (kart.driftDir !== 0) {
      // Intentional drift: base bias into drift direction + fine line modulation
      const driftMod = kart.driftDir * 0.68 + steerInput * 0.72;
      turnRate = driftMod * statHandling * CONFIG.DRIFT_STEER_MULT;
    } else {
      turnRate = steerInput * statHandling;
    }
    kart.heading += turnRate * speedFactor * reverseSign * dt;

    // Visual drift slip angle & front wheel deflection
    const targetVisualYaw = kart.driftDir !== 0 ? kart.driftDir * CONFIG.DRIFT_SLIP_ANGLE + steerInput * 0.1 : steerInput * 0.06;
    kart.visualYaw += (targetVisualYaw - kart.visualYaw) * Math.min(1, dt * 11);
    kart.steerVisual += (steerInput - kart.steerVisual) * Math.min(1, dt * 14);
    kart.wheelSpin += kart.speed * dt * 0.75;

    // Integrate motion (including any lateral knockback velocity decay)
    kart.vx *= Math.max(0, 1 - dt * 5.5);
    kart.vz *= Math.max(0, 1 - dt * 5.5);
    const moveHeading = kart.heading - kart.visualYaw * 0.22;
    const vx = Math.sin(moveHeading) * kart.speed + kart.vx;
    const vz = Math.cos(moveHeading) * kart.speed + kart.vz;
    kart.x += vx * dt;
    kart.z += vz * dt;

    // Trigger item if requested
    if (ctrl.useItem && kart.item && kart.rouletteTimer <= 0) {
      ns.activateKartItem(world, kart);
    }

    reconcileTrackPosition(world, kart, dt);
  }

  function reconcileTrackPosition(world, kart, dt) {
    const track = world.track;
    const mainProj = ns.findClosestMainSegment(track, kart.x, kart.z, kart.segIdx);
    const scProj = ns.findShortcutProjection(track, kart.x, kart.z);

    let activeProj = mainProj;
    let onShortcut = false;

    if (scProj) {
      const distMain = Math.abs(mainProj.lateral);
      const distSc = Math.abs(scProj.lateral);
      const inScSpan = mainProj.segIdx >= track.shortcut.entryIdx - 5 && mainProj.segIdx <= track.shortcut.exitIdx + 2;
      if (
        inScSpan &&
        scProj.sFrac < 0.94 &&
        distSc <= scProj.halfWidth + 3.2 &&
        (distSc < distMain || (kart.onShortcut && scProj.sFrac < 0.92) || (scProj.sFrac > 0.05 && scProj.sFrac < 0.90))
      ) {
        onShortcut = true;
        activeProj = scProj;
      }
    }

    if (onShortcut && !kart.onShortcut && kart.isPlayer && kart.shortcutToastCooldown <= 0) {
      world.shortcutToastTimer = 1.6;
      kart.shortcutToastCooldown = 5.0;
      ns.audio.playShortcutChime();
    }
    kart.onShortcut = onShortcut;
    kart.segIdx = mainProj.segIdx;
    kart.lateral = activeProj.lateral;

    // Smooth elevation follow
    kart.y += (activeProj.y - kart.y) * Math.min(1, dt * 16);

    // Surface classification & soft outer barrier boundary
    const absLat = Math.abs(activeProj.lateral);
    const roadEdge = activeProj.halfWidth;
    const outerWall = roadEdge + (onShortcut ? 3.8 : 6.4);

    if (onShortcut) {
      kart.surface = absLat <= roadEdge + 0.5 ? 'shortcut' : 'offroad';
    } else if (absLat <= roadEdge + 0.85) {
      kart.surface = 'road';
    } else {
      kart.surface = 'offroad';
    }

    if (absLat > outerWall) {
      const sign = activeProj.lateral > 0 ? 1 : -1;
      const excess = absLat - (outerWall - 0.12);
      kart.x -= activeProj.seg.rx * excess * sign;
      kart.z -= activeProj.seg.rz * excess * sign;
      kart.speed *= Math.max(CONFIG.WALL_BOUNCE_KEEP, 0.84);
      // Smooth wall-slide deflection so karts glance along barriers instead of getting stuck
      let hDiff = activeProj.seg.heading - kart.heading;
      while (hDiff > Math.PI) hDiff -= Math.PI * 2;
      while (hDiff < -Math.PI) hDiff += Math.PI * 2;
      kart.heading += hDiff * 0.32;
      if (kart.isPlayer && kart.speed > 18) {
        ns.audio.playBump();
        world.cameraShake = Math.max(world.cameraShake, 0.18);
      }
    }

    // Boost pads check
    if (kart.padCooldown <= 0) {
      for (let i = 0; i < track.boostPads.length; i++) {
        const pad = track.boostPads[i];
        const dist = Math.hypot(kart.x - pad.x, kart.z - pad.z);
        if (dist < 4.3) {
          kart.padCooldown = 0.65;
          kart.boostTimer = Math.max(kart.boostTimer, CONFIG.PAD_BOOST_DURATION);
          kart.boostSpeed = Math.max(kart.boostSpeed, CONFIG.PAD_BOOST_SPEED);
          ns.spawnParticles(world, kart.x, kart.y + 0.4, kart.z, '#22d3ee', 12, 10, 0.4);
          if (kart.isPlayer) {
            ns.audio.playBoost(2);
            world.cameraShake = Math.max(world.cameraShake, 0.22);
          }
          break;
        }
      }
    }

    // Wrong-way check
    const fwdDot = Math.sin(kart.heading) * activeProj.seg.tx + Math.cos(kart.heading) * activeProj.seg.tz;
    kart.wrongWay = fwdDot < -0.35 && kart.speed > 6;

    // Checkpoints & Lap completion
    const newS = ((activeProj.s % track.totalLength) + track.totalLength) % track.totalLength;
    const normS = newS / track.totalLength;

    if (normS > 0.28 && normS < 0.52) kart.checkpointMask |= 1;
    if (normS > 0.60 && normS < 0.85 && (kart.checkpointMask & 1)) kart.checkpointMask |= 2;

    // Detect finish-line crossing (wrapped from > 0.85 to < 0.18)
    const prevNorm = kart.lastS / track.totalLength;
    if (prevNorm > 0.82 && normS < 0.22 && (kart.checkpointMask & 3) === 3) {
      const lapDuration = world.raceTime - kart.lapStartTime;
      if (lapDuration > 8 && lapDuration < kart.bestLapTime) {
        kart.bestLapTime = lapDuration;
      }
      kart.lapStartTime = world.raceTime;
      kart.checkpointMask = 0;
      kart.lap++;

      if (kart.lap > CONFIG.TOTAL_LAPS && !kart.finished) {
        kart.finished = true;
        kart.finishTime = world.raceTime;
        if (kart.isPlayer) {
          world.phase = 'finished';
          ns.audio.playFinishFanfare(kart.rank === 1);
        }
      } else if (kart.isPlayer) {
        ns.audio.playLapChime(kart.lap === CONFIG.TOTAL_LAPS);
        world.bannerText = kart.lap === CONFIG.TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + kart.lap + ' / ' + CONFIG.TOTAL_LAPS;
        world.bannerTimer = 1.8;
      }
    }

    kart.lastS = newS;

    // Compute continuous race progress for accurate live standings
    let effectiveS = newS;
    if (kart.lap === 1 && kart.checkpointMask === 0 && normS > 0.82) {
      // Still behind start line on grid launch
      effectiveS = newS - track.totalLength;
    }
    kart.trackS = effectiveS;
    kart.totalProgress = (kart.lap - 1) * track.totalLength + effectiveS;
  }

  function resolveKartCollisions(world) {
    const karts = world.karts;
    const minDist = CONFIG.KART_RADIUS * 2.02;

    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i];
        const b = karts[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.55;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          // Comet rush knocks rivals aside cleanly
          if (a.cometTimer > 0 && b.cometTimer <= 0) {
            ns.triggerSpinHit(world, b, a, 'COMET RUSH');
          } else if (b.cometTimer > 0 && a.cometTimer <= 0) {
            ns.triggerSpinHit(world, a, b, 'COMET RUSH');
          } else {
            const push = 7.5;
            a.vx -= nx * push;
            a.vz -= nz * push;
            b.vx += nx * push;
            b.vz += nz * push;
            if (a.isPlayer || b.isPlayer) {
              ns.audio.playBump();
              world.cameraShake = Math.max(world.cameraShake, 0.14);
            }
          }
          ns.spawnParticles(world, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + 0.6, (a.z + b.z) * 0.5, '#fde047', 5, 7, 0.25);
        }
      }
    }
  }

  function updateRaceRankings(world) {
    const sorted = [...world.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].rank = i + 1;
    }
    world.standings = sorted;
  }

  ns.createKart = createKart;
  ns.updateKartPhysics = updateKartPhysics;
  ns.resolveKartCollisions = resolveKartCollisions;
  ns.updateRaceRankings = updateRaceRankings;
})(window.Solaris);
