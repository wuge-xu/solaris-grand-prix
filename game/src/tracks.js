'use strict';

window.Solaris = window.Solaris || {};

(function initTracksModule(ns) {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function nextRand() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  }

  function sampleClosedLoop(controlPoints, targetCount) {
    const m = controlPoints.length;
    const dense = [];
    const subSteps = 32;
    for (let i = 0; i < m; i++) {
      const p0 = controlPoints[(i - 1 + m) % m];
      const p1 = controlPoints[i];
      const p2 = controlPoints[(i + 1) % m];
      const p3 = controlPoints[(i + 2) % m];
      for (let s = 0; s < subSteps; s++) {
        const t = s / subSteps;
        dense.push({
          x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
          y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
          z: catmullRom(p0[2], p1[2], p2[2], p3[2], t),
          w: catmullRom(p0[3], p1[3], p2[3], p3[3], t),
        });
      }
    }

    const cum = [0];
    let totalLen = 0;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[i];
      const b = dense[(i + 1) % dense.length];
      totalLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      cum.push(totalLen);
    }

    const pts = [];
    let dIdx = 0;
    for (let i = 0; i < targetCount; i++) {
      const targetS = (i / targetCount) * totalLen;
      while (dIdx < dense.length - 1 && cum[dIdx + 1] < targetS) dIdx++;
      const segLen = Math.max(1e-5, cum[dIdx + 1] - cum[dIdx]);
      const frac = (targetS - cum[dIdx]) / segLen;
      const a = dense[dIdx];
      const b = dense[(dIdx + 1) % dense.length];
      pts.push({
        index: i,
        s: targetS,
        x: a.x + (b.x - a.x) * frac,
        y: a.y + (b.y - a.y) * frac,
        z: a.z + (b.z - a.z) * frac,
        halfWidth: a.w + (b.w - a.w) * frac,
      });
    }

    for (let i = 0; i < targetCount; i++) {
      const prev = pts[(i - 1 + targetCount) % targetCount];
      const curr = pts[i];
      const next = pts[(i + 1) % targetCount];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      curr.tx = dx / len;
      curr.ty = dy / len;
      curr.tz = dz / len;
      const hLen = Math.hypot(curr.tx, curr.tz) || 1;
      curr.rx = curr.tz / hLen;
      curr.rz = -curr.tx / hLen;
      curr.heading = Math.atan2(curr.tx, curr.tz);
    }

    for (let i = 0; i < targetCount; i++) {
      const prev = pts[(i - 2 + targetCount) % targetCount];
      const next = pts[(i + 2) % targetCount];
      let dh = next.heading - prev.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      pts[i].curvature = dh;
      pts[i].bank = Math.max(-0.16, Math.min(0.16, dh * 0.45));
    }

    return { segments: pts, totalLength: totalLen };
  }

  function buildShortcutBranch(mainSegments, entryIdx, exitIdx, midOffsets, count) {
    const start = mainSegments[entryIdx];
    const end = mainSegments[exitIdx];
    // Lead-in and lead-out points smooth the branch tangentially out of and back into the main road
    const leadIn = [
      start.x + start.tx * 16 + start.rx * 5.5,
      start.y + 0.15,
      start.z + start.tz * 16 + start.rz * 5.5,
      6.4,
    ];
    const leadOut = [
      end.x - end.tx * 16 + end.rx * 5.5,
      end.y + 0.15,
      end.z - end.tz * 16 + end.rz * 5.5,
      6.4,
    ];
    const anchors = [
      [start.x, start.y, start.z, 6.8],
      leadIn,
      ...midOffsets.map((m) => [m[0], m[1], m[2], 6.2]),
      leadOut,
      [end.x, end.y, end.z, 6.8],
    ];
    const ext = [
      [start.x - start.tx * 16, start.y, start.z - start.tz * 16, 6.8],
      ...anchors,
      [end.x + end.tx * 16, end.y, end.z + end.tz * 16, 6.8],
    ];

    const segs = [];
    const spans = anchors.length - 1;
    for (let i = 0; i <= count; i++) {
      const u = (i / count) * spans;
      const k = Math.min(spans - 1, Math.floor(u));
      const t = u - k;
      const p0 = ext[k];
      const p1 = ext[k + 1];
      const p2 = ext[k + 2];
      const p3 = ext[k + 3];
      segs.push({
        index: i,
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
        z: catmullRom(p0[2], p1[2], p2[2], p3[2], t),
        halfWidth: catmullRom(p0[3], p1[3], p2[3], p3[3], t),
        sFrac: i / count,
      });
    }

    for (let i = 0; i < segs.length; i++) {
      const prev = segs[Math.max(0, i - 1)];
      const next = segs[Math.min(segs.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      segs[i].tx = dx / len;
      segs[i].ty = dy / len;
      segs[i].tz = dz / len;
      const hLen = Math.hypot(segs[i].tx, segs[i].tz) || 1;
      segs[i].rx = segs[i].tz / hLen;
      segs[i].rz = -segs[i].tx / hLen;
      segs[i].heading = Math.atan2(segs[i].tx, segs[i].tz);
    }

    return {
      entryIdx,
      exitIdx,
      entryS: start.s,
      exitS: end.s,
      segments: segs,
    };
  }

  const TRACK_DEFS = [
    {
      id: 'aurelia_coast',
      name: 'Aurelia Coast',
      badge: 'COASTAL',
      description: 'Sunlit cliffside hairpins, turquoise bay & stone arch shortcut.',
      seed: 104729,
      theme: {
        skyTop: '#0f4c81',
        skyMid: '#38a3d1',
        skyHorizon: '#ffd6a5',
        sunColor: '#fff5cc',
        sunGlow: 'rgba(255, 224, 140, 0.55)',
        sunAzimuth: 0.45,
        sunElev: 0.24,
        waterColor: '#0e7490',
        waterShimmer: '#67e8f9',
        mountainFar: '#3b6d8c',
        mountainNear: '#2f7f6f',
        groundBase: '#4da167',
        groundAlt: '#43945d',
        shoulderA: '#d9c5a0',
        shoulderB: '#ccb48a',
        roadA: '#363d4a',
        roadB: '#313744',
        kerbA: '#ef4444',
        kerbB: '#f8fafc',
        shortcutA: '#b47b4e',
        shortcutB: '#9e683f',
        propStyle: 'coastal',
        fogColor: 'rgba(255, 214, 165, 0.35)',
      },
      // Counter-clockwise / clockwise grand sunlit loop with wide start straight and cliff hairpin
      controlPoints: [
        [0, 0, 0, 12.2],
        [0, 0, 140, 12.0],
        [18, 2.5, 260, 11.8],
        [105, 6.5, 340, 11.5],
        [225, 9.0, 325, 11.2],
        [290, 5.0, 225, 11.0],
        [255, 2.0, 120, 11.2],
        [330, 4.5, 15, 11.4],
        [365, 8.0, -110, 11.2],
        [265, 6.0, -210, 11.5],
        [140, 3.0, -185, 11.8],
        [45, 0.5, -135, 12.0],
        [0, 0, -75, 12.2],
      ],
      shortcutSpec: {
        entryFrac: 0.39,
        exitFrac: 0.55,
        midPoints: [
          [215, 4.0, 150],
          [242, 4.5, 72],
        ],
      },
      boostFracs: [0.06, 0.21, 0.35, 0.62, 0.78, 0.91],
      itemRowFracs: [0.045, 0.26, 0.57, 0.82],
    },
    {
      id: 'cinder_mesa',
      name: 'Cinder Mesa',
      badge: 'CANYON',
      description: 'Golden-hour sandstone crests, fast S-sweeps & ridge bridge shortcut.',
      seed: 220193,
      theme: {
        skyTop: '#4a1d4b',
        skyMid: '#c85a32',
        skyHorizon: '#ffbe6b',
        sunColor: '#ffe8a3',
        sunGlow: 'rgba(255, 168, 76, 0.6)',
        sunAzimuth: -0.35,
        sunElev: 0.19,
        waterColor: '#8c3b2b',
        waterShimmer: '#f59e0b',
        mountainFar: '#7c2d3b',
        mountainNear: '#a34828',
        groundBase: '#c76d3b',
        groundAlt: '#b86032',
        shoulderA: '#e5a467',
        shoulderB: '#d69154',
        roadA: '#3d353a',
        roadB: '#352e33',
        kerbA: '#f59e0b',
        kerbB: '#fff7ed',
        shortcutA: '#8b5a2b',
        shortcutB: '#734820',
        propStyle: 'canyon',
        fogColor: 'rgba(255, 178, 102, 0.35)',
      },
      controlPoints: [
        [0, 0, 0, 12.0],
        [0, 1.5, 150, 11.8],
        [-30, 6.0, 285, 11.5],
        [75, 11.0, 365, 11.2],
        [205, 8.0, 355, 11.2],
        [295, 3.0, 260, 11.5],
        [240, 1.0, 140, 11.0],
        [330, 6.5, 45, 11.0],
        [310, 10.5, -105, 11.2],
        [195, 5.5, -205, 11.5],
        [80, 2.0, -160, 11.8],
        [8, 0.0, -85, 12.0],
      ],
      shortcutSpec: {
        entryFrac: 0.42,
        exitFrac: 0.59,
        midPoints: [
          [205, 3.2, 162],
          [228, 4.8, 70],
        ],
      },
      boostFracs: [0.08, 0.25, 0.40, 0.65, 0.80, 0.92],
      itemRowFracs: [0.05, 0.28, 0.60, 0.84],
    },
    {
      id: 'azure_viaduct',
      name: 'Azure Viaduct',
      badge: 'TWILIGHT',
      description: 'Neon marina causeways, electric kerbs & twin-arch bay shortcut.',
      seed: 339817,
      theme: {
        skyTop: '#090d24',
        skyMid: '#1d2b64',
        skyHorizon: '#f86ca7',
        sunColor: '#ffd166',
        sunGlow: 'rgba(248, 108, 167, 0.55)',
        sunAzimuth: 0.15,
        sunElev: 0.17,
        waterColor: '#102542',
        waterShimmer: '#22d3ee',
        mountainFar: '#1e1b4b',
        mountainNear: '#312e81',
        groundBase: '#19324d',
        groundAlt: '#152a42',
        shoulderA: '#243b55',
        shoulderB: '#1d3147',
        roadA: '#1e293b',
        roadB: '#182233',
        kerbA: '#22d3ee',
        kerbB: '#f43f5e',
        shortcutA: '#312e81',
        shortcutB: '#4338ca',
        propStyle: 'viaduct',
        fogColor: 'rgba(139, 92, 246, 0.28)',
      },
      controlPoints: [
        [0, 0, 0, 12.2],
        [0, 0.5, 145, 12.0],
        [45, 4.5, 275, 11.6],
        [165, 7.5, 330, 11.4],
        [285, 5.0, 270, 11.2],
        [330, 2.0, 145, 11.2],
        [240, 3.0, 55, 11.0],
        [315, 7.0, -55, 11.2],
        [270, 6.0, -185, 11.4],
        [145, 2.5, -210, 11.6],
        [35, 0.5, -145, 12.0],
        [0, 0, -70, 12.2],
      ],
      shortcutSpec: {
        entryFrac: 0.43,
        exitFrac: 0.60,
        midPoints: [
          [220, 3.0, 92],
          [225, 4.5, -18],
        ],
      },
      boostFracs: [0.07, 0.22, 0.37, 0.63, 0.77, 0.90],
      itemRowFracs: [0.048, 0.27, 0.58, 0.81],
    },
  ];

  function buildTrack(trackId) {
    const def = TRACK_DEFS.find((t) => t.id === trackId) || TRACK_DEFS[0];
    const rand = mulberry32(def.seed);
    const { segments, totalLength } = sampleClosedLoop(def.controlPoints, 320);
    const n = segments.length;

    const entryIdx = Math.floor(def.shortcutSpec.entryFrac * n);
    const exitIdx = Math.floor(def.shortcutSpec.exitFrac * n);
    const shortcut = buildShortcutBranch(
      segments,
      entryIdx,
      exitIdx,
      def.shortcutSpec.midPoints,
      26
    );

    const boostPads = [];
    for (let i = 0; i < def.boostFracs.length; i++) {
      const segIdx = Math.floor(def.boostFracs[i] * n) % n;
      const seg = segments[segIdx];
      const latOffset = i % 2 === 0 ? -seg.halfWidth * 0.28 : seg.halfWidth * 0.28;
      boostPads.push({
        segIdx,
        isShortcut: false,
        latOffset,
        width: 3.8,
        length: 9.0,
        x: seg.x + seg.rx * latOffset,
        y: seg.y + 0.04,
        z: seg.z + seg.rz * latOffset,
        heading: seg.heading,
      });
    }
    // Add one boost pad inside the shortcut as a thrill reward
    const scMid = shortcut.segments[Math.floor(shortcut.segments.length * 0.5)];
    boostPads.push({
      segIdx: Math.floor(shortcut.segments.length * 0.5),
      isShortcut: true,
      latOffset: 0,
      width: 3.6,
      length: 8.5,
      x: scMid.x,
      y: scMid.y + 0.04,
      z: scMid.z,
      heading: scMid.heading,
    });

    const itemPods = [];
    let podId = 1;
    for (let r = 0; r < def.itemRowFracs.length; r++) {
      const segIdx = Math.floor(def.itemRowFracs[r] * n) % n;
      const seg = segments[segIdx];
      const lanes = [-0.56, -0.19, 0.19, 0.56];
      for (let l = 0; l < lanes.length; l++) {
        const lat = lanes[l] * seg.halfWidth;
        itemPods.push({
          id: podId++,
          segIdx,
          x: seg.x + seg.rx * lat,
          y: seg.y + 1.35,
          z: seg.z + seg.rz * lat,
          respawnTimer: 0,
          phase: (r * 1.1 + l * 0.7) % (Math.PI * 2),
        });
      }
    }

    // Roadside scenery props (trees, villas, arches, grandstands, turn chevrons)
    const props = [];
    // Grandstands along start straight
    for (let i = 0; i < 4; i++) {
      const idx = (n - 10 + i * 7) % n;
      const seg = segments[idx];
      const dist = seg.halfWidth + 11.5;
      props.push({
        type: 'grandstand',
        x: seg.x - seg.rx * dist,
        y: seg.y,
        z: seg.z - seg.rz * dist,
        scale: 1.0,
        color: i % 2 === 0 ? '#ef4444' : '#0ea5e9',
      });
      if (i % 2 === 1) {
        props.push({
          type: 'grandstand',
          x: seg.x + seg.rx * dist,
          y: seg.y,
          z: seg.z + seg.rz * dist,
          scale: 0.92,
          color: '#f59e0b',
        });
      }
    }

    // Shortcut entrance arch & glowing banners so keen players spot it
    const scStart = shortcut.segments[2];
    const scEnd = shortcut.segments[shortcut.segments.length - 3];
    props.push({
      type: 'shortcut_arch',
      x: scStart.x,
      y: scStart.y,
      z: scStart.z,
      rx: scStart.rx,
      rz: scStart.rz,
      halfWidth: scStart.halfWidth,
      label: 'SHORTCUT',
    });
    props.push({
      type: 'shortcut_arch',
      x: scEnd.x,
      y: scEnd.y,
      z: scEnd.z,
      rx: scEnd.rx,
      rz: scEnd.rz,
      halfWidth: scEnd.halfWidth,
      label: 'EXIT',
    });

    for (let i = 0; i < n; i += 3) {
      const seg = segments[i];
      // Sharp turn chevron signboards on the outside of bends
      if (Math.abs(seg.curvature) > 0.14 && i % 6 === 0) {
        const outerSide = seg.curvature > 0 ? -1 : 1;
        const d = seg.halfWidth + 3.2;
        props.push({
          type: 'chevron_sign',
          x: seg.x + seg.rx * d * outerSide,
          y: seg.y,
          z: seg.z + seg.rz * d * outerSide,
          dir: seg.curvature > 0 ? 1 : -1,
          scale: 1.0,
        });
      }

      // Avoid blocking shortcut corridor (right side / +1)
      const nearShortcut = i >= entryIdx - 6 && i <= exitIdx + 6;
      for (const side of [-1, 1]) {
        if (nearShortcut && side === 1) continue;
        if (i < 16 || i > n - 14) continue;
        const roll = rand();
        if (roll < 0.42) continue;
        const offset = seg.halfWidth + 6.5 + rand() * 19;
        const px = seg.x + seg.rx * offset * side;
        const pz = seg.z + seg.rz * offset * side;
        // Skip if too close to any other road segment
        let tooClose = false;
        for (let k = 0; k < n; k += 8) {
          const other = segments[k];
          if (Math.hypot(px - other.x, pz - other.z) < other.halfWidth + 4.5) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        let propType = 'tree';
        if (def.theme.propStyle === 'coastal') {
          propType = roll > 0.84 ? 'villa' : roll > 0.72 ? 'palm' : 'cypress';
        } else if (def.theme.propStyle === 'canyon') {
          propType = roll > 0.80 ? 'mesa' : roll > 0.65 ? 'cactus' : 'rock';
        } else {
          propType = roll > 0.82 ? 'neon_tower' : roll > 0.66 ? 'light_pylon' : 'palm';
        }
        props.push({
          type: propType,
          x: px,
          y: seg.y,
          z: pz,
          scale: 0.85 + rand() * 0.55,
          tint: rand(),
        });
      }
    }

    // Minimap bounds
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const s = segments[i];
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }

    return {
      id: def.id,
      name: def.name,
      badge: def.badge,
      description: def.description,
      theme: def.theme,
      segments,
      totalLength,
      shortcut,
      boostPads,
      itemPods,
      props,
      bounds: { minX, maxX, minZ, maxZ },
    };
  }

  function findClosestMainSegment(track, x, z, hintIdx) {
    const segs = track.segments;
    const n = segs.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (typeof hintIdx === 'number' && hintIdx >= 0 && hintIdx < n) {
      const windowRadius = 24;
      for (let off = -windowRadius; off <= windowRadius; off++) {
        const idx = (hintIdx + off + n) % n;
        const s = segs[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
      if (bestDistSq < 1800) {
        return computeProjection(segs, bestIdx, x, z);
      }
    }

    for (let i = 0; i < n; i++) {
      const s = segs[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return computeProjection(segs, bestIdx, x, z);
  }

  function computeProjection(segs, idx, x, z) {
    const seg = segs[idx];
    const dx = x - seg.x;
    const dz = z - seg.z;
    const lateral = dx * seg.rx + dz * seg.rz;
    const along = dx * seg.tx + dz * seg.tz;
    const bankY = lateral * seg.bank * 0.25;
    return {
      segIdx: idx,
      seg,
      lateral,
      along,
      y: seg.y + bankY,
      halfWidth: seg.halfWidth,
      s: seg.s + along,
    };
  }

  function findShortcutProjection(track, x, z) {
    const sc = track.shortcut;
    if (!sc) return null;
    const segs = sc.segments;
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    if (bestIdx === -1 || bestDistSq > 360) return null;
    const seg = segs[bestIdx];
    const dx = x - seg.x;
    const dz = z - seg.z;
    const lateral = dx * seg.rx + dz * seg.rz;
    if (Math.abs(lateral) > seg.halfWidth + 4.5) return null;
    const mappedS = sc.entryS + (sc.exitS - sc.entryS) * seg.sFrac;
    return {
      segIdx: bestIdx,
      seg,
      lateral,
      y: seg.y,
      halfWidth: seg.halfWidth,
      s: mappedS,
      sFrac: seg.sFrac,
    };
  }

  ns.TRACK_DEFS = TRACK_DEFS;
  ns.buildTrack = buildTrack;
  ns.findClosestMainSegment = findClosestMainSegment;
  ns.findShortcutProjection = findShortcutProjection;
})(window.Solaris);
