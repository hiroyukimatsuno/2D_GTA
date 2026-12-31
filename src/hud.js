// Mobile / Tablet Virtual Touch Controls (Virtual Left Thumbstick + Action Buttons)
export class TouchController {
  constructor() {
    this.enabled = false;
    this.moveX = 0;
    this.moveY = 0;
    this.shoot = false;
    this.sprint = false;
    this.handbrake = false;

    // One-frame edge triggers
    this.justInteract = false;
    this.justWeaponNext = false;
    this.justMap = false;
    this.justTurf = false;

    this.root = document.getElementById('touch-controls');
    this.stickZone = document.getElementById('touch-stick-zone');
    this.stickKnob = document.getElementById('touch-stick-knob');
    this.stickTouchId = null;
    this.stickCenter = { x: 0, y: 0 };

    const isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator && navigator.maxTouchPoints > 0));
    if (isTouchDevice) {
      this.setEnabled(true);
    }

    this.bindControls();
  }

  setEnabled(flag) {
    this.enabled = !!flag;
    if (this.root) {
      this.root.classList.toggle('hidden', !this.enabled);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('touch-ui-active', this.enabled);
    }
    if (!this.enabled) {
      this.moveX = 0;
      this.moveY = 0;
      this.shoot = false;
      this.sprint = false;
      this.handbrake = false;
    }
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  consumeEdges() {
    const out = {
      justInteract: this.justInteract,
      justWeaponNext: this.justWeaponNext,
      justMap: this.justMap,
      justTurf: this.justTurf,
    };
    this.justInteract = false;
    this.justWeaponNext = false;
    this.justMap = false;
    this.justTurf = false;
    return out;
  }

  bindControls() {
    if (!this.root) return;

    if (this.stickZone && this.stickKnob) {
      const updateStick = (clientX, clientY) => {
        const dx = clientX - this.stickCenter.x;
        const dy = clientY - this.stickCenter.y;
        const maxR = 42;
        const d = Math.hypot(dx, dy);
        const clamped = Math.min(maxR, d);
        const ang = Math.atan2(dy, dx);
        const kx = d > 1 ? Math.cos(ang) * clamped : 0;
        const ky = d > 1 ? Math.sin(ang) * clamped : 0;
        this.stickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
        this.moveX = kx / maxR;
        this.moveY = ky / maxR;
      };

      const resetStick = () => {
        this.stickTouchId = null;
        this.moveX = 0;
        this.moveY = 0;
        this.stickKnob.style.transform = 'translate(0px, 0px)';
      };

      this.stickZone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const rect = this.stickZone.getBoundingClientRect();
        this.stickCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        this.stickTouchId = e.pointerId;
        this.stickZone.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      });
      this.stickZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.stickTouchId) return;
        e.preventDefault();
        updateStick(e.clientX, e.clientY);
      });
      this.stickZone.addEventListener('pointerup', (e) => {
        if (e.pointerId === this.stickTouchId) resetStick();
      });
      this.stickZone.addEventListener('pointercancel', (e) => {
        if (e.pointerId === this.stickTouchId) resetStick();
      });
    }

    const bindHold = (id, prop) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this[prop] = true;
      });
      const off = () => {
        this[prop] = false;
      };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };

    const bindTap = (id, prop) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this[prop] = true;
      });
    };

    bindHold('touch-shoot', 'shoot');
    bindHold('touch-sprint', 'sprint');
    bindHold('touch-drift', 'handbrake');
    bindTap('touch-interact', 'justInteract');
    bindTap('touch-weapon', 'justWeaponNext');
    bindTap('touch-map', 'justMap');
    bindTap('touch-turf', 'justTurf');
  }
}
