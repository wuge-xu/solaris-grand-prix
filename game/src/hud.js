'use strict';

window.Solaris = window.Solaris || {};

(function initHudModule(ns) {
  const { CONFIG, ITEMS, RACERS, TRACK_DEFS, formatTime, ordinalSuffix } = ns;

  class HudController {
    constructor(callbacks) {
      this.cb = callbacks;
      this.el = {
        hudLayer: document.getElementById('hud-layer'),
        pos: document.getElementById('hud-pos'),
        lap: document.getElementById('hud-lap'),
        time: document.getElementById('hud-time'),
        itemBox: document.getElementById('item-box'),
        itemIcon: document.getElementById('item-icon'),
        itemName: document.getElementById('item-name'),
        raceBanner: document.getElementById('race-banner'),
        incomingAlert: document.getElementById('incoming-alert'),
        wrongWayAlert: document.getElementById('wrong-way-alert'),
        trackName: document.getElementById('hud-track-name'),
        speed: document.getElementById('hud-speed'),
        driftFill: document.getElementById('drift-fill'),
        boostFill: document.getElementById('boost-fill'),
        shortcutToast: document.getElementById('shortcut-toast'),
        driftToast: document.getElementById('drift-toast'),
        btnMouseSteer: document.getElementById('btn-mouse-steer'),
        btnMute: document.getElementById('btn-mute'),
        btnPause: document.getElementById('btn-pause'),

        countdownOverlay: document.getElementById('countdown-overlay'),
        countdownText: document.getElementById('countdown-text'),
        lights: [
          document.getElementById('light-1'),
          document.getElementById('light-2'),
          document.getElementById('light-3'),
        ],

        titleOverlay: document.getElementById('title-overlay'),
        trackPicker: document.getElementById('track-picker'),
        racerPicker: document.getElementById('racer-picker'),
        btnStartRace: document.getElementById('btn-start-race'),

        pauseOverlay: document.getElementById('pause-overlay'),
        btnResume: document.getElementById('btn-resume'),
        btnPauseRestart: document.getElementById('btn-pause-restart'),
        btnPauseMenu: document.getElementById('btn-pause-menu'),

        finishOverlay: document.getElementById('finish-overlay'),
        finishBadge: document.getElementById('finish-badge'),
        finishHeadline: document.getElementById('finish-headline'),
        finishTotalTime: document.getElementById('finish-total-time'),
        finishBestLap: document.getElementById('finish-best-lap'),
        finishTrackName: document.getElementById('finish-track-name'),
        resultsTbody: document.getElementById('results-tbody'),
        btnReplay: document.getElementById('btn-replay'),
        btnNextTrack: document.getElementById('btn-next-track'),
        btnFinishMenu: document.getElementById('btn-finish-menu'),
      };

      this._buildPickers();
      this._bindButtons();
    }

    _buildPickers() {
      this.el.trackPicker.innerHTML = '';
      for (let i = 0; i < TRACK_DEFS.length; i++) {
        const t = TRACK_DEFS[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'track-option';
        btn.dataset.trackId = t.id;
        btn.innerHTML =
          '<div><div class="track-opt-name">' +
          t.name +
          '</div><div class="track-opt-desc">' +
          t.description +
          '</div></div><span class="track-badge">' +
          t.badge +
          '</span>';
        btn.addEventListener('click', () => this.cb.onSelectTrack(t.id));
        this.el.trackPicker.appendChild(btn);
      }

      this.el.racerPicker.innerHTML = '';
      for (let i = 0; i < RACERS.length; i++) {
        const r = RACERS[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'racer-option';
        btn.dataset.racerId = r.id;
        btn.innerHTML =
          '<span class="racer-swatch" style="background:' +
          r.primary +
          '"></span><div><div class="racer-opt-name">' +
          r.name +
          '</div><div class="racer-opt-role">' +
          r.kartName +
          ' · ' +
          r.role +
          '</div></div>';
        btn.addEventListener('click', () => this.cb.onSelectRacer(r.id));
        this.el.racerPicker.appendChild(btn);
      }
    }

    _bindButtons() {
      this.el.btnStartRace.addEventListener('click', () => this.cb.onStartRace());
      this.el.btnResume.addEventListener('click', () => this.cb.onTogglePause());
      this.el.btnPauseRestart.addEventListener('click', () => this.cb.onRestartRace());
      this.el.btnPauseMenu.addEventListener('click', () => this.cb.onOpenMenu());
      this.el.btnReplay.addEventListener('click', () => this.cb.onRestartRace());
      this.el.btnNextTrack.addEventListener('click', () => this.cb.onNextTrack());
      this.el.btnFinishMenu.addEventListener('click', () => this.cb.onOpenMenu());
      this.el.btnPause.addEventListener('click', () => this.cb.onTogglePause());
      this.el.btnMute.addEventListener('click', () => this.cb.onToggleMute());
      this.el.btnMouseSteer.addEventListener('click', () => this.cb.onToggleMouseSteer());
      this.el.itemBox.addEventListener('click', () => this.cb.onUseItem());
    }

    syncSelections(trackId, racerId) {
      this.el.trackPicker.querySelectorAll('.track-option').forEach((btn) => {
        btn.classList.toggle('selected', btn.dataset.trackId === trackId);
      });
      this.el.racerPicker.querySelectorAll('.racer-option').forEach((btn) => {
        btn.classList.toggle('selected', btn.dataset.racerId === racerId);
      });
    }

    setMuteLabel(muted) {
      this.el.btnMute.textContent = muted ? '🔇' : '🔊';
    }

    setMouseSteerLabel(enabled) {
      this.el.btnMouseSteer.textContent = enabled ? 'Mouse: ON' : 'Mouse: OFF';
      this.el.btnMouseSteer.classList.toggle('active', enabled);
    }

    renderFinishBoard(world) {
      const p = world.playerKart;
      const rank = p.rank;
      const ord = rank + ordinalSuffix(rank);
      this.el.finishBadge.textContent = rank === 1 ? '1ST PLACE CHAMPION!' : ord + ' PLACE FINISH';
      this.el.finishHeadline.textContent = rank === 1 ? 'SOLARIS VICTORY!' : 'CHECKERED FLAG!';
      this.el.finishTotalTime.textContent = formatTime(p.finishTime || world.raceTime);
      this.el.finishBestLap.textContent =
        Number.isFinite(p.bestLapTime) ? formatTime(p.bestLapTime) : formatTime((p.finishTime || world.raceTime) / CONFIG.TOTAL_LAPS);
      this.el.finishTrackName.textContent = world.track.name.toUpperCase();

      this.el.resultsTbody.innerHTML = '';
      for (let i = 0; i < world.standings.length; i++) {
        const k = world.standings[i];
        const tr = document.createElement('tr');
        if (k.isPlayer) tr.className = 'player-row';
        const estTime = k.finished
          ? formatTime(k.finishTime)
          : '+' + ((Math.max(0, world.standings[0].totalProgress - k.totalProgress) / 56) + 0.4).toFixed(2) + 's';
        tr.innerHTML =
          '<td><b>' +
          (i + 1) +
          ordinalSuffix(i + 1) +
          '</b></td>' +
          '<td><span class="table-dot" style="background:' +
          k.racer.primary +
          '"></span>' +
          k.racer.name +
          (k.isPlayer ? ' (YOU)' : '') +
          '</td>' +
          '<td>' +
          k.racer.kartName +
          '</td>' +
          '<td>' +
          estTime +
          '</td>';
        this.el.resultsTbody.appendChild(tr);
      }
    }

    update(world) {
      const phase = world.phase;
      this.el.titleOverlay.classList.toggle('hidden', phase !== 'title');
      this.el.pauseOverlay.classList.toggle('hidden', !world.paused);
      this.el.finishOverlay.classList.toggle('hidden', phase !== 'finished');
      this.el.hudLayer.classList.toggle('hidden', phase === 'title');

      if (phase === 'title') return;

      const p = world.playerKart;
      this.el.trackName.textContent = world.track.name.toUpperCase();
      this.el.pos.innerHTML = p.rank + '<span class="pos-ord">' + ordinalSuffix(p.rank) + '</span>';
      this.el.lap.textContent = Math.min(CONFIG.TOTAL_LAPS, p.lap) + ' / ' + CONFIG.TOTAL_LAPS;
      this.el.time.textContent = formatTime(p.finished ? p.finishTime : world.raceTime);
      this.el.speed.textContent = String(Math.max(0, Math.round(p.speed * 3.1)));

      // Drift & Boost bars
      const driftPct = p.driftDir !== 0 ? Math.min(100, (p.driftCharge / CONFIG.DRIFT_TIER_TIMES[2]) * 100) : 0;
      const boostPct = Math.min(100, (p.boostTimer / 2.2) * 100);
      this.el.driftFill.style.width = driftPct.toFixed(1) + '%';
      this.el.boostFill.style.width = boostPct.toFixed(1) + '%';

      // Item Slot display
      const shownItemId = p.rouletteTimer > 0 ? p.rouletteDisplay : p.item;
      if (shownItemId && ITEMS[shownItemId]) {
        const it = ITEMS[shownItemId];
        this.el.itemIcon.textContent = it.icon;
        this.el.itemIcon.style.color = it.color;
        this.el.itemIcon.classList.remove('empty');
        this.el.itemName.textContent = p.rouletteTimer > 0 ? 'ROLLING...' : it.name;
        this.el.itemBox.classList.toggle('armed', p.rouletteTimer <= 0);
      } else {
        this.el.itemIcon.textContent = '—';
        this.el.itemIcon.style.color = '';
        this.el.itemIcon.classList.add('empty');
        this.el.itemName.textContent = 'NO ITEM';
        this.el.itemBox.classList.remove('armed');
      }

      // Alerts & Toasts
      this.el.incomingAlert.classList.toggle('hidden', !p.incomingThreat || phase !== 'racing');
      this.el.wrongWayAlert.classList.toggle('hidden', !p.wrongWay || phase !== 'racing');

      if (world.bannerTimer > 0 && world.bannerText) {
        this.el.raceBanner.textContent = world.bannerText;
        this.el.raceBanner.classList.remove('hidden');
      } else {
        this.el.raceBanner.classList.add('hidden');
      }

      this.el.shortcutToast.classList.toggle('hidden', world.shortcutToastTimer <= 0);
      if (world.driftToastTimer > 0 && world.driftToastText) {
        this.el.driftToast.textContent = world.driftToastText;
        this.el.driftToast.classList.remove('hidden');
      } else {
        this.el.driftToast.classList.add('hidden');
      }

      // Countdown lights
      const showCountdown = phase === 'countdown' || world.goFlashTimer > 0;
      this.el.countdownOverlay.classList.toggle('hidden', !showCountdown);
      if (showCountdown) {
        if (world.goFlashTimer > 0) {
          this.el.countdownText.textContent = 'GO!';
          this.el.lights.forEach((l) => {
            l.className = 'light-bulb green';
          });
        } else {
          const step = Math.ceil(world.countdownTimer);
          this.el.countdownText.textContent = String(Math.max(1, step));
          this.el.lights[0].className = 'light-bulb ' + (step <= 3 ? 'red' : '');
          this.el.lights[1].className = 'light-bulb ' + (step <= 2 ? 'red' : '');
          this.el.lights[2].className = 'light-bulb ' + (step <= 1 ? 'red' : '');
        }
      }
    }
  }

  ns.HudController = HudController;
})(window.Solaris);
