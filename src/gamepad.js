// Standard HTML5 Gamepad API manager (Xbox / PlayStation / Switch Pro / Generic)
// Supports analog sticks, analog triggers, edge-triggered button presses, and optional haptic rumble.

export class GamepadManager {
  constructor() {
    this.connected = false;
    this.name = '';
    this.prevButtons = [];
    this.deadzone = 0.16;
    this.rightStickCalibrated = false;
    this.rightStickBroken = false;

    // Parsed state updated every frame
    this.moveX = 0;
    this.moveY = 0;
    this.aimX = 0;
    this.aimY = 0;
    this.aimActive = false;

    this.throttle = 0; // -1..1 (R2 forward, L2 reverse)
    this.steer = 0; // -1..1
    this.handbrake = false;
    this.sprint = false;
    this.shoot = false;

    // Edge-triggered (just pressed this frame)
    this.justEnterExit = false;
    this.justMission = false;
    this.justHorn = false;
    this.justWeaponPrev = false;
    this.justWeaponNext = false;
    this.justConfirm = false;
    this.justCamFlip = false;

    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      this.name = e.gamepad.id || 'Controller';
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.connected = this.getActiveGamepad() !== null;
    });
  }

  getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) return pads[i];
    }
    return null;
  }

  applyDeadzone(val, dz = this.deadzone) {
    if (Math.abs(val) < dz) return 0;
    const sign = Math.sign(val);
    return sign * ((Math.abs(val) - dz) / (1 - dz));
  }

  rumble(durationMs = 90, weak = 0.3, strong = 0.25) {
    const gp = this.getActiveGamepad();
    if (!gp || !gp.vibrationActuator || !gp.vibrationActuator.playEffect) return;
    try {
      gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.min(1, weak),
        strongMagnitude: Math.min(1, strong),
      });
    } catch (_) {
      // Ignore unsupported vibration errors
    }
  }

  update() {
    const gp = this.getActiveGamepad();
    this.connected = !!gp;

    // Reset edge triggers
    this.justEnterExit = false;
    this.justMission = false;
    this.justHorn = false;
    this.justWeaponPrev = false;
    this.justWeaponNext = false;
    this.justConfirm = false;
    this.justCamFlip = false;

    if (!gp) {
      this.moveX = 0;
      this.moveY = 0;
      this.aimX = 0;
      this.aimY = 0;
      this.aimActive = false;
      this.throttle = 0;
      this.steer = 0;
      this.handbrake = false;
      this.sprint = false;
      this.shoot = false;
      this.prevButtons = [];
      return;
    }

    this.name = gp.id || 'Controller';
    const b = gp.buttons;
    const pressed = (idx) => !!(b[idx] && (b[idx].pressed || b[idx].value > 0.35));
    const val = (idx) => (b[idx] ? b[idx].value : 0);
    const justPressed = (idx) => pressed(idx) && !this.prevButtons[idx];

    // Standard Gamepad Mapping:
    // 0: A / Cross      1: B / Circle     2: X / Square     3: Y / Triangle
    // 4: LB / L1        5: RB / R1        6: LT / L2        7: RT / R2
    // 8: Back / Share   9: Start / Opts  10: L3            11: R3
    // 12: D-Up         13: D-Down        14: D-Left        15: D-Right

    const lx = this.applyDeadzone(gp.axes[0] || 0);
    const ly = this.applyDeadzone(gp.axes[1] || 0);

    // Guard against macOS/non-standard controllers where axes[2]/axes[3] are triggers resting at ±1!
    const rawRx = gp.axes[2] || 0;
    const rawRy = gp.axes[3] || 0;
    if (!this.rightStickCalibrated) {
      this.rightStickCalibrated = true;
      if (gp.mapping !== 'standard' && (Math.abs(rawRx) > 0.8 || Math.abs(rawRy) > 0.8)) {
        this.rightStickBroken = true;
      } else if (Math.abs(rawRx) > 0.95 && Math.abs(rawRy) > 0.95) {
        this.rightStickBroken = true;
      }
    } else if (this.rightStickBroken && Math.abs(rawRx) < 0.35 && Math.abs(rawRy) < 0.35) {
      // Returned to center -> it really is a valid right stick!
      this.rightStickBroken = false;
    }

    const rx = this.rightStickBroken ? 0 : this.applyDeadzone(rawRx, 0.24);
    const ry = this.rightStickBroken ? 0 : this.applyDeadzone(rawRy, 0.24);

    // D-pad fallback for movement
    const dpadX = (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0);
    const dpadY = (pressed(13) ? 1 : 0) - (pressed(12) ? 1 : 0);

    this.moveX = Math.abs(lx) > 0 ? lx : dpadX;
    this.moveY = Math.abs(ly) > 0 ? ly : dpadY;

    this.aimX = rx;
    this.aimY = ry;
    this.aimActive = Math.hypot(rx, ry) > 0.22;

    // Driving controls: R2 = gas, L2 = brake/reverse (with A/B fallback)
    const gas = Math.max(val(7), pressed(0) ? 1 : 0);
    const rev = Math.max(val(6), pressed(1) ? 1 : 0);
    this.throttle = gas - rev;
    this.steer = Math.abs(lx) > 0 ? lx : dpadX;
    this.handbrake = pressed(5) || pressed(2); // RB/R1 or X/Square

    // On-foot actions
    this.sprint = pressed(0) || pressed(4) || pressed(10); // A/Cross, LB/L1, or L3
    this.shoot = val(7) > 0.25 || pressed(5); // RT/R2 or RB/R1

    // Edge-triggered actions
    this.justEnterExit = justPressed(3); // Y / Triangle (classic GTA!)
    this.justMission = justPressed(8) || justPressed(12); // Back/Share or D-Up
    this.justHorn = justPressed(10) || justPressed(13); // L3 or D-Down
    this.justWeaponPrev = justPressed(4) || justPressed(14); // LB/L1 or D-Left
    this.justWeaponNext = justPressed(15) || justPressed(2); // D-Right or X/Square (on foot)
    this.justConfirm = justPressed(9) || justPressed(0); // Start or A/Cross
    this.justCamFlip = justPressed(11); // R3 click -> 180° camera flip!

    // Save button snapshot for next frame
    this.prevButtons = b.map((btn) => !!(btn && (btn.pressed || btn.value > 0.35)));
  }
}
