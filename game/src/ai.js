'use strict';

window.Solaris = window.Solaris || {};

(function initAIModule(ns) {
  function computeAIControl(world, kart, dt) {
    const track = world.track;
    const segs = track.segments;
    const n = segs.length;

    if (world.phase === 'countdown') {
      return { throttle: 0.4, steer: 0, drift: false, useItem: false };
    }

    // Choose target point either along shortcut branch or main track racing line
    let targetX, targetZ;
    const sc = track.shortcut;
    const approachingShortcut =
      sc &&
      kart.aiTakeShortcut &&
      !kart.finished &&
      ((kart.segIdx >= sc.entryIdx - 8 && kart.segIdx <= sc.entryIdx + 4) || kart.onShortcut);

    if (approachingShortcut) {
      let useMainExit = false;
      let scTargetIdx = 2;
      if (kart.onShortcut) {
        const scProj = ns.findShortcutProjection(track, kart.x, kart.z);
        if (!scProj || scProj.segIdx >= sc.segments.length - 4) {
          useMainExit = true;
        } else {
          scTargetIdx = Math.min(sc.segments.length - 1, scProj.segIdx + 4);
        }
      } else if (kart.segIdx < sc.entryIdx) {
        scTargetIdx = 0;
      }
      if (useMainExit) {
        const exitAhead = segs[(sc.exitIdx + 6) % n];
        targetX = exitAhead.x;
        targetZ = exitAhead.z;
      } else {
        const scSeg = sc.segments[scTargetIdx];
        targetX = scSeg.x;
        targetZ = scSeg.z;
      }
    } else {
      const lookAhead = 7;
      const aheadSeg = segs[(kart.segIdx + lookAhead) % n];
      // Apex-hugging racing line offset
      const apexBias = -Math.sign(aheadSeg.curvature) * Math.min(0.42, Math.abs(aheadSeg.curvature) * 1.8);
      let desiredLat = (kart.aiLaneOffset * 0.55 + apexBias) * aheadSeg.halfWidth;

      // Steer cleanly around visible Gel Mines ahead
      for (let i = 0; i < world.hazards.length; i++) {
        const h = world.hazards[i];
        const dist = Math.hypot(h.x - kart.x, h.z - kart.z);
        if (dist < 22) {
          const hLat = (h.x - aheadSeg.x) * aheadSeg.rx + (h.z - aheadSeg.z) * aheadSeg.rz;
          if (Math.abs(hLat - desiredLat) < 3.6) {
            desiredLat += hLat > 0 ? -4.5 : 4.5;
          }
        }
      }

      // Overtake slower kart directly in front
      for (let i = 0; i < world.karts.length; i++) {
        const other = world.karts[i];
        if (other === kart) continue;
        const dist = Math.hypot(other.x - kart.x, other.z - kart.z);
        if (dist < 11 && other.totalProgress > kart.totalProgress) {
          desiredLat += other.lateral > kart.lateral ? -3.4 : 3.4;
          break;
        }
      }

      const maxLat = aheadSeg.halfWidth * 0.72;
      desiredLat = Math.max(-maxLat, Math.min(maxLat, desiredLat));
      targetX = aheadSeg.x + aheadSeg.rx * desiredLat;
      targetZ = aheadSeg.z + aheadSeg.rz * desiredLat;
    }

    const desiredHeading = Math.atan2(targetX - kart.x, targetZ - kart.z);
    let angleDiff = desiredHeading - kart.heading;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const steer = Math.max(-1, Math.min(1, angleDiff * 2.45));
    const sharpCurve = Math.abs(angleDiff) > 0.22;
    const drift = sharpCurve && kart.speed > 30 && !kart.finished;

    // Fair, exciting race pace relative to player so skilled driving & shortcuts win 1st place
    const player = world.playerKart;
    let pace = 0.77 + (kart.slotIndex % 3) * 0.02;
    if (player && !kart.finished) {
      const gap = kart.totalProgress - player.totalProgress;
      if (gap > 60) pace -= 0.16;
      else if (gap > 22) pace -= 0.08;
      else if (gap < -120) pace += 0.07;
      else if (gap < -65) pace += 0.03;
    }
    if (kart.finished) pace = 0.72;
    const throttle = Math.max(0.55, Math.min(1.0, pace));

    // Strategic item usage
    let useItem = false;
    if (kart.item && kart.rouletteTimer <= 0 && !kart.finished) {
      kart.aiItemDelay -= dt;
      if (kart.aiItemDelay <= 0) {
        if (kart.item === 'solar_surge' || kart.item === 'slipstream_comet') {
          if (Math.abs(angleDiff) < 0.25) useItem = true;
        } else if (kart.item === 'aegis_pulse') {
          if (kart.incomingThreat || Math.random() < 0.02) useItem = true;
        } else if (kart.item === 'gel_mine') {
          if (Math.random() < 0.025) useItem = true;
        } else {
          // Projectile: fire when aligned with track
          if (Math.abs(angleDiff) < 0.18 && Math.random() < 0.04) useItem = true;
        }
        if (useItem) kart.aiItemDelay = 1.5;
      }
    } else {
      kart.aiItemDelay = 0.9 + (kart.slotIndex % 3) * 0.4;
    }

    return { throttle, steer, drift, useItem };
  }

  ns.computeAIControl = computeAIControl;
})(window.Solaris);
