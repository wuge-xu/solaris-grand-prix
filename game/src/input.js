'use strict';

window.Solaris = window.Solaris || {};

(function initInputModule(ns) {
  class InputController {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.itemPressed = false;
      this.mouseSteerEnabled = false;
      this.mouseSteerValue = 0;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.onPauseToggle = null;
      this.onRestartPress = null;
      this.onMuteToggle = null;
      this.onMouseModeChange = null;

      this._bindEvents();
    }

    _bindEvents() {
      window.addEventListener('keydown', (e) => {
        ns.audio.unlock();
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          e.preventDefault();
        }
        this.keys.add(code);

        if ((code === 'KeyE' || code === 'KeyF' || code === 'KeyX' || code === 'Enter') && !e.repeat) {
          this.itemPressed = true;
        }
        if ((code === 'KeyP' || code === 'Escape') && !e.repeat && this.onPauseToggle) {
          this.onPauseToggle();
        }
        if (code === 'KeyR' && !e.repeat && this.onRestartPress) {
          this.onRestartPress();
        }
        if (code === 'KeyM' && !e.repeat && this.onMuteToggle) {
          this.onMuteToggle();
        }
        if (code === 'KeyC' && !e.repeat) {
          this.toggleMouseSteer();
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this.mouseLeftDown = false;
        this.mouseRightDown = false;
      });

      this.canvas.addEventListener('mousemove', (e) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0) return;
        const normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouseSteerValue = Math.max(-1, Math.min(1, normX * 1.45));
      });

      this.canvas.addEventListener('mousedown', (e) => {
        ns.audio.unlock();
        if (e.button === 0) {
          this.mouseLeftDown = true;
          this.itemPressed = true;
        } else if (e.button === 2) {
          this.mouseRightDown = true;
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouseLeftDown = false;
        if (e.button === 2) this.mouseRightDown = false;
      });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    toggleMouseSteer() {
      this.mouseSteerEnabled = !this.mouseSteerEnabled;
      if (this.onMouseModeChange) this.onMouseModeChange(this.mouseSteerEnabled);
      return this.mouseSteerEnabled;
    }

    triggerItem() {
      ns.audio.unlock();
      this.itemPressed = true;
    }

    sample() {
      const accel = this.keys.has('KeyW') || this.keys.has('ArrowUp');
      const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
      const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
      const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
      const drift =
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.keys.has('Space') ||
        this.mouseRightDown;

      let throttle = 0;
      if (accel) throttle += 1;
      if (brake) throttle -= 1;
      if (this.mouseSteerEnabled && !brake && (this.mouseLeftDown || throttle === 0)) {
        throttle = 1;
      }

      let steer = 0;
      if (left) steer -= 1;
      if (right) steer += 1;
      if (steer === 0 && this.mouseSteerEnabled) {
        steer = Math.abs(this.mouseSteerValue) > 0.08 ? this.mouseSteerValue : 0;
      }

      const useItem = this.itemPressed;
      this.itemPressed = false;

      return { throttle, steer, drift, useItem };
    }
  }

  ns.InputController = InputController;
})(window.Solaris);
