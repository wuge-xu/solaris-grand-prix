'use strict';

window.Solaris = window.Solaris || {};

(function initMainModule(ns) {
  const { CONFIG, RACERS, TRACK_DEFS } = ns;

  class SolarisGame {
    constructor() {
      this.canvas = document.getElementById('race-canvas');
      this.minimapCanvas = document.getElementById('minimap-canvas');

      this.selectedTrackId = TRACK_DEFS[0].id;
      this.selectedRacerId = RACERS[0].id;

      this.renderer = new ns.RaceRenderer(this.canvas, this.minimapCanvas);
      this.input = new ns.InputController(this.canvas);
      this.hud = new ns.HudController({
        onSelectTrack: (id) => this.selectTrack(id),
        onSelectRacer: (id) => this.selectRacer(id),
        onStartRace: () => this.startRace(),
        onRestartRace: () => this.startRace(),
        onNextTrack: () => this.nextTrackAndRace(),
        onOpenMenu: () => this.openTitleMenu(),
        onTogglePause: () => this.togglePause(),
        onToggleMute: () => this.toggleMute(),
        onToggleMouseSteer: () => this.toggleMouseSteer(),
        onUseItem: () => this.input.triggerItem(),
      });

      this.input.onPauseToggle = () => this.togglePause();
      this.input.onRestartPress = () => {
        if (this.world.phase === 'racing' || this.world.phase === 'finished' || this.world.paused) {
          this.startRace();
        }
      };
      this.input.onMuteToggle = () => this.toggleMute();
      this.input.onMouseModeChange = (on) => this.hud.setMouseSteerLabel(on);

      this.world = this.createWorld('title');
      this.hud.syncSelections(this.selectedTrackId, this.selectedRacerId);
      this.finishBoardShown = false;

      this.lastFrameTs = 0;
      this.accumulator = 0;

      this._handleResize();
      window.addEventListener('resize', () => this._handleResize());

      // Read-only telemetry accessor for external automated test verification
      window.__SOLARIS_GAME__ = {
        getState: () => this.getTelemetry(),
      };

      requestAnimationFrame((ts) => this.loop(ts));
    }

    _handleResize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.floor(window.innerWidth * dpr));
      const h = Math.max(240, Math.floor(window.innerHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
    }

    createWorld(phase) {
      const track = ns.buildTrack(this.selectedTrackId);
      const chosen = RACERS.find((r) => r.id === this.selectedRacerId) || RACERS[0];
      const others = RACERS.filter((r) => r.id !== chosen.id);
      // Place player at the rear of the 2x3 starting grid (slot 5) so all 5 rival karts frame cleanly ahead on launch!
      const ordered = [others[0], others[1], others[2], others[3], others[4], chosen];

      const karts = ordered.map((racer, idx) => ns.createKart(racer, idx, track, racer.id === chosen.id));
      const playerKart = karts.find((k) => k.isPlayer);

      const world = {
        phase,
        paused: false,
        track,
        karts,
        playerKart,
        standings: [...karts],
        projectiles: [],
        hazards: [],
        particles: [],
        raceTime: 0,
        uiTime: 0,
        countdownTimer: CONFIG.COUNTDOWN_SECONDS,
        lastCountdownInt: 4,
        goFlashTimer: 0,
        bannerText: '',
        bannerTimer: 0,
        shortcutToastTimer: 0,
        driftToastText: '',
        driftToastTimer: 0,
        cameraShake: 0,
      };

      ns.updateRaceRankings(world);
      this.renderer.resetCamera(playerKart);
      return world;
    }

    selectTrack(trackId) {
      this.selectedTrackId = trackId;
      this.hud.syncSelections(this.selectedTrackId, this.selectedRacerId);
      if (this.world.phase === 'title') {
        this.world = this.createWorld('title');
      }
    }

    selectRacer(racerId) {
      this.selectedRacerId = racerId;
      this.hud.syncSelections(this.selectedTrackId, this.selectedRacerId);
      if (this.world.phase === 'title') {
        this.world = this.createWorld('title');
      }
    }

    startRace() {
      ns.audio.unlock();
      this.finishBoardShown = false;
      this.world = this.createWorld('countdown');
      this.hud.update(this.world);
    }

    nextTrackAndRace() {
      const idx = TRACK_DEFS.findIndex((t) => t.id === this.selectedTrackId);
      const next = TRACK_DEFS[(idx + 1) % TRACK_DEFS.length];
      this.selectedTrackId = next.id;
      this.hud.syncSelections(this.selectedTrackId, this.selectedRacerId);
      this.startRace();
    }

    openTitleMenu() {
      this.finishBoardShown = false;
      this.world = this.createWorld('title');
      this.hud.update(this.world);
    }

    togglePause() {
      if (this.world.phase !== 'racing' && this.world.phase !== 'countdown') return;
      this.world.paused = !this.world.paused;
      this.hud.update(this.world);
    }

    toggleMute() {
      const muted = ns.audio.toggleMute();
      this.hud.setMuteLabel(muted);
    }

    toggleMouseSteer() {
      const on = this.input.toggleMouseSteer();
      this.hud.setMouseSteerLabel(on);
    }

    step(dt) {
      const world = this.world;
      world.uiTime += dt;

      if (world.paused || world.phase === 'title') {
        ns.audio.updateContinuous(null, 'title', dt);
        return;
      }

      world.bannerTimer = Math.max(0, world.bannerTimer - dt);
      world.shortcutToastTimer = Math.max(0, world.shortcutToastTimer - dt);
      world.driftToastTimer = Math.max(0, world.driftToastTimer - dt);
      world.goFlashTimer = Math.max(0, world.goFlashTimer - dt);
      world.cameraShake = Math.max(0, world.cameraShake - dt * 1.4);

      if (world.phase === 'countdown') {
        world.countdownTimer -= dt;
        const stepInt = Math.ceil(world.countdownTimer);
        if (stepInt < world.lastCountdownInt && stepInt >= 1) {
          world.lastCountdownInt = stepInt;
          ns.audio.playCountdown(false);
        }
        if (world.countdownTimer <= 0) {
          world.phase = 'racing';
          world.goFlashTimer = 0.85;
          ns.audio.playCountdown(true);
          // Grid Launch Boost: holding gas at green light rewards a crisp turbo start
          const launchCtrl = this.input.sample();
          if (launchCtrl.throttle > 0) {
            world.playerKart.boostTimer = Math.max(world.playerKart.boostTimer, 0.9);
            world.playerKart.boostSpeed = Math.max(world.playerKart.boostSpeed, 18);
            world.bannerText = 'PERFECT START!';
            world.bannerTimer = 1.1;
            ns.audio.playBoost(1);
          }
        }
      } else if (world.phase === 'racing' || world.phase === 'finished') {
        world.raceTime += dt;
      }

      const playerCtrl = this.input.sample();
      for (let i = 0; i < world.karts.length; i++) {
        const kart = world.karts[i];
        let ctrl;
        if (kart.isPlayer && !kart.finished) {
          ctrl = playerCtrl;
        } else {
          ctrl = ns.computeAIControl(world, kart, dt);
        }
        ns.updateKartPhysics(world, kart, ctrl, dt);
      }

      if (world.phase === 'racing' || world.phase === 'finished') {
        ns.resolveKartCollisions(world);
        ns.updateItemsAndCombat(world, dt);
        ns.updateRaceRankings(world);
      }

      if (world.phase === 'finished' && !this.finishBoardShown) {
        this.finishBoardShown = true;
        this.hud.renderFinishBoard(world);
      }

      ns.audio.updateContinuous(world.playerKart, world.phase, dt);
    }

    getTelemetry() {
      const w = this.world;
      const p = w.playerKart;
      const segs = w.track.segments;
      const ahead = segs[(p.segIdx + 6) % segs.length];
      return {
        phase: w.phase,
        paused: w.paused,
        trackId: w.track.id,
        raceTime: w.raceTime,
        player: {
          x: p.x,
          y: p.y,
          z: p.z,
          heading: p.heading,
          speed: p.speed,
          lap: p.lap,
          rank: p.rank,
          segIdx: p.segIdx,
          lateral: p.lateral,
          onShortcut: p.onShortcut,
          driftDir: p.driftDir,
          driftTier: p.driftTier,
          boostTimer: p.boostTimer,
          item: p.item,
          spinTimer: p.spinTimer,
          finished: p.finished,
          finishTime: p.finishTime,
          totalProgress: p.totalProgress,
        },
        aheadPoint: { x: ahead.x, z: ahead.z, curvature: ahead.curvature },
        shortcutEntry: w.track.shortcut ? w.track.shortcut.entryIdx : -1,
        shortcutPoints: w.track.shortcut ? w.track.shortcut.segments.map((s) => ({ x: s.x, z: s.z })) : [],
        activeProjectiles: w.projectiles.length,
        activeHazards: w.hazards.length,
        rivalsSpinning: w.karts.filter((k) => !k.isPlayer && k.spinTimer > 0).length,
      };
    }

    loop(ts) {
      if (!this.lastFrameTs) this.lastFrameTs = ts;
      const rawDt = Math.min(CONFIG.MAX_FRAME_DT, Math.max(0, (ts - this.lastFrameTs) / 1000));
      this.lastFrameTs = ts;

      this.accumulator += rawDt;
      let subSteps = 0;
      while (this.accumulator >= CONFIG.FIXED_DT && subSteps < 4) {
        this.step(CONFIG.FIXED_DT);
        this.accumulator -= CONFIG.FIXED_DT;
        subSteps++;
      }

      this.renderer.render(this.world, rawDt);
      this.hud.update(this.world);
      requestAnimationFrame((nextTs) => this.loop(nextTs));
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    new SolarisGame();
  });
})(window.Solaris);
