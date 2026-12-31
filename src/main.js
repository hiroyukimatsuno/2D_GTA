import { TILE, TILE_SIZE, WEAPONS, VEHICLE_TYPES, WORLD_W, WORLD_H } from './constants.js';
import { City } from './city.js';
import { Player, Vehicle, NPC, Projectile, clamp, dist, normalizeAngle } from './entities.js';
import { MissionManager } from './missions.js';
import { driveTrafficAI, drivePoliceAI, driveRivalRaceAI, driveEmergencyAI } from './ai.js';
import { Renderer } from './renderer.js';
import { GamepadManager } from './gamepad.js';
import { SaveManager } from './save.js';
import { InteriorManager } from './interiors.js';
import { TurfManager } from './turf.js';
import { AmbienceEngine } from './ambience.js';
import { WorldMapOverlay } from './worldmap.js';
import { TouchController } from './hud.js';
import { DialogueManager } from './dialogue.js';
import { StatsManager } from './stats.js';
import { GarageUI, applyVehicleUpgrades } from './garage_ui.js';
import { OnboardingGuide } from './onboarding.js';
import { sfx } from './audio.js';
import { radio } from './radio.js';

class GameWorld {
  constructor() {
    this.city = new City();
    this.missions = new MissionManager();
    this.turf = new TurfManager();
    this.gamepad = new GamepadManager();
    this.save = new SaveManager();
    this.interiors = new InteriorManager();
    this.ambience = new AmbienceEngine();
    this.touch = new TouchController();
    this.dialogue = new DialogueManager();
    this.stats = new StatsManager();
    this.garageUI = new GarageUI(this);
    this.onboarding = new OnboardingGuide(this);
    this.waypoint = null;
    this.ridingTrain = false;
    this.roadblocks = [];
    this.weaponWheelOpen = false;
    this.canvas = document.getElementById('game-canvas');
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.renderer = new Renderer(this.canvas, this.minimapCanvas);
    this.worldMap = new WorldMapOverlay(this);

    // Start player in Kabukicho Ichibangai / Central Road!
    this.player = new Player(this.city.startPos.x, this.city.startPos.y);
    this.save.loadInto(this);

    this.vehicles = [];
    this.npcs = [];
    this.projectiles = [];
    this.particles = [];
    this.skids = [];
    this.scorches = [];
    this.pickups = [];
    this.floatingTexts = [];

    this.wantedHeat = 0; // 0 to 5.5
    this.wantedCooldown = 0;
    this.policeSpawnTimer = 0;
    this.shake = 0;
    this.bannerTimer = 0;
    this.globalTime = 0;
    this.timeOfDay = 10.5; // 0..24 hours (starts at sunny 10:30 AM)
    this.weather = 'clear'; // 'clear' | 'rain'
    this.weatherTimer = 115;
    this.serviceCooldown = 0;
    this.started = false;
    this.lastTime = 0;

    // Input state & selectable control mode ('kbm' | 'kb' | 'pad')
    this.keys = new Set();
    this.justShotQueued = false;
    this.justInteractQueued = false;
    this.mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false, rightDown: false, activeTimer: 0 };
    this.controlMode = localStorage.getItem('metro_crime_mode') || 'kbm';
    if (!['kbm', 'kb', 'pad'].includes(this.controlMode)) this.controlMode = 'kbm';
    this.simpleDrive = localStorage.getItem('kabukicho97_simple_drive') === '1';

    this.cacheHudElements();
    this.bindEvents();
    this.setControlMode(this.controlMode);
    this.populateWorld();

    // Start render loop immediately so the live city is visible behind the title screen
    requestAnimationFrame((t) => this.loop(t));
  }

  get wantedStars() {
    return clamp(Math.floor(this.wantedHeat), 0, 5);
  }

  cacheHudElements() {
    this.hud = {
      cash: document.getElementById('cash-display'),
      stars: Array.from(document.querySelectorAll('#wanted-stars .star')),
      hpFill: document.getElementById('hp-fill'),
      armorFill: document.getElementById('armor-fill'),
      weaponName: document.getElementById('weapon-name'),
      weaponAmmo: document.getElementById('weapon-ammo'),
      zone: document.getElementById('zone-banner'),
      clock: document.getElementById('clock-badge'),
      weather: document.getElementById('weather-badge'),
      missionPanel: document.getElementById('mission-panel'),
      missionTitle: document.getElementById('mission-title'),
      missionDesc: document.getElementById('mission-desc'),
      missionTimer: document.getElementById('mission-timer'),
      bigBanner: document.getElementById('big-banner'),
      vehicleHud: document.getElementById('vehicle-hud'),
      vehicleName: document.getElementById('vehicle-name'),
      vehicleSpeed: document.getElementById('vehicle-speed'),
      carHpFill: document.getElementById('car-hp-fill'),
      nitroBadge: document.getElementById('nitro-badge'),
      promptHint: document.getElementById('prompt-hint'),
      titleOverlay: document.getElementById('title-overlay'),
      gameoverOverlay: document.getElementById('gameover-overlay'),
      gameoverTitle: document.getElementById('gameover-title'),
      gameoverSub: document.getElementById('gameover-sub'),
      audioBtn: document.getElementById('toggle-audio'),
      touchBtn: document.getElementById('toggle-touch-btn'),
      statsBtn: document.getElementById('toggle-stats-btn'),
      wheelBtn: document.getElementById('toggle-wheel-btn'),
      quickMapBtn: document.getElementById('quick-map-btn'),
      helpBtn: document.getElementById('toggle-help-btn'),
      closeControlsBtn: document.getElementById('close-controls-btn'),
      controlsPanel: document.getElementById('controls-panel'),
      weaponWheelOverlay: document.getElementById('weapon-wheel-overlay'),
      wheelSlots: Array.from(document.querySelectorAll('.wheel-slot')),
      minimapFrame: document.getElementById('minimap-frame'),
      cycleModeBtn: document.getElementById('cycle-mode-btn'),
      driveModeBtn: document.getElementById('toggle-drive-btn'),
      radioBtn: document.getElementById('radio-pill'),
      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      padStatusNote: document.getElementById('pad-status-note'),
      ctrlGrid: document.getElementById('ctrl-grid'),
    };
    this.lastPadConnected = false;
  }

  bindEvents() {
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.mouse.rightDown = false;
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);

      if (!this.started) {
        if (code === 'Enter' || code === 'Space') this.startGame();
        return;
      }

      if (code === 'Tab') {
        this.worldMap.toggle();
        return;
      }
      if (code === 'KeyP') {
        this.stats.toggle(this);
        return;
      }
      if (code === 'KeyR' && !this.player.dead && !this.player.busted && !this.worldMap.open && !this.garageUI.open && !this.stats.open) {
        this.toggleWeaponWheel();
        return;
      }
      if (this.garageUI.open) {
        if (code === 'Escape') this.garageUI.close();
        return;
      }
      if (this.stats.open) {
        if (code === 'Escape') this.stats.setOpen(false);
        return;
      }
      if (this.weaponWheelOpen) {
        if (code === 'Escape') this.toggleWeaponWheel(false);
        else if (code >= 'Digit1' && code <= 'Digit5') {
          this.player.weaponIndex = Number(code.slice(5)) - 1;
          this.toggleWeaponWheel(false);
        }
        return;
      }
      if (this.worldMap.open) {
        if (code === 'Escape') this.worldMap.setOpen(false);
        return;
      }

      if (this.player.dead || this.player.busted) {
        if (code === 'KeyR' || code === 'Enter' || code === 'Space') this.respawnPlayer();
        return;
      }

      // Queue instant shot on tap so fast taps of J / Space / Enter are never dropped between frames!
      if (
        code === 'KeyJ' ||
        (this.controlMode === 'kb' && (code === 'Space' || code === 'Enter') && !this.player.vehicle)
      ) {
        this.justShotQueued = true;
      }

      if (code === 'KeyE' || code === 'KeyF') {
        if (this.interiors.isInside) {
          this.justInteractQueued = true;
        } else {
          this.handleInteractOrVehicle();
        }
      } else if (code === 'Escape' && this.interiors.isInside) {
        const r = this.interiors.active;
        if (r.id !== 'bank' || (r.lootedAmount === 0 && r.vaultHp >= 120)) {
          this.interiors.exit(this);
        }
      } else if (code === 'Digit1') {
        this.player.weaponIndex = 0;
      } else if (code === 'Digit2') {
        this.player.weaponIndex = 1;
      } else if (code === 'Digit3') {
        this.player.weaponIndex = 2;
      } else if (code === 'Digit4') {
        this.player.weaponIndex = 3;
      } else if (code === 'Digit5') {
        this.player.weaponIndex = 4;
      } else if (code === 'KeyT') {
        this.cycleTimeOfDay();
      } else if (code === 'KeyN') {
        this.toggleWeather();
      } else if (code === 'KeyQ') {
        this.renderer.rotateCameraBy(-Math.PI / 4);
      } else if (code === 'KeyC') {
        this.renderer.rotateCameraBy(Math.PI / 4);
      } else if (code === 'KeyV') {
        this.renderer.rotateCameraBy(Math.PI);
      } else if (code === 'KeyH') {
        if (this.player.vehicle) sfx.horn();
      } else if (code === 'KeyM') {
        if (!this.missions.active && !this.interiors.isInside) {
          this.missions.startNextMission(this);
        }
      } else if (code === 'KeyG') {
        if (this.turf.canChallengeSecretBoss(this)) {
          this.turf.startSecretBoss(this);
        } else {
          const z = this.turf.canStartAt(this.player.x, this.player.y, this);
          if (z) this.turf.startTurfWar(z, this);
        }
      } else if (code === 'KeyB') {
        this.cycleRadio();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.mouse.rightDown) {
        this.renderer.rotateCameraBy((e.clientX - this.mouse.x) * 0.008);
      } else if (Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y) > 2) {
        this.mouse.activeTimer = 1.2;
      }
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });

    window.addEventListener('mousedown', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      if (e.button === 0) {
        this.mouse.down = true;
        this.mouse.activeTimer = 1.5;
      } else if (e.button === 2) {
        this.mouse.rightDown = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      else if (e.button === 2) this.mouse.rightDown = false;
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('wheel', (e) => {
      if (!this.started || this.player.dead) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      this.player.weaponIndex = (this.player.weaponIndex + dir + WEAPONS.length) % WEAPONS.length;
    });

    document.getElementById('start-btn').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.startGame();
    });
    document.getElementById('respawn-btn').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.respawnPlayer();
    });
    this.hud.audioBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      const muted = sfx.toggleMute();
      radio.setMuted(muted);
      this.hud.audioBtn.textContent = muted ? '🔇 消音' : '🔊 音';
    });
    if (this.hud.radioBtn) {
      this.hud.radioBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.cycleRadio();
      });
    }
    if (this.hud.clock) {
      this.hud.clock.style.pointerEvents = 'auto';
      this.hud.clock.style.cursor = 'pointer';
      this.hud.clock.title = 'クリックまたはTキーで 朝→昼→夕→夜 を切替';
      this.hud.clock.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.cycleTimeOfDay();
      });
    }
    if (this.hud.weather) {
      this.hud.weather.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.toggleWeather();
      });
    }
    if (this.hud.minimapFrame) {
      this.hud.minimapFrame.addEventListener('click', (e) => {
        e.currentTarget.blur();
        if (this.started) this.worldMap.toggle();
      });
    }
    if (this.hud.touchBtn) {
      this.hud.touchBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        const on = this.touch.toggle();
        if (this.started) this.showBanner(on ? '📱 タッチ操作UI ON' : '📱 タッチ操作UI OFF', 1.3);
      });
    }
    if (this.hud.statsBtn) {
      this.hud.statsBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        if (this.started) this.stats.toggle(this);
      });
    }
    if (this.hud.wheelBtn) {
      this.hud.wheelBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        if (this.started) this.toggleWeaponWheel();
      });
    }
    if (this.hud.quickMapBtn) {
      this.hud.quickMapBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        if (this.started) this.worldMap.toggle();
      });
    }
    if (this.hud.helpBtn && this.hud.controlsPanel) {
      this.hud.helpBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.hud.controlsPanel.classList.toggle('hidden');
      });
    }
    if (this.hud.closeControlsBtn && this.hud.controlsPanel) {
      this.hud.closeControlsBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.hud.controlsPanel.classList.add('hidden');
      });
    }
    if (this.hud.driveModeBtn) {
      this.hud.driveModeBtn.textContent = this.simpleDrive ? '🚗 シンプル運転' : '🚗 本格運転';
      this.hud.driveModeBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.simpleDrive = !this.simpleDrive;
        localStorage.setItem('kabukicho97_simple_drive', this.simpleDrive ? '1' : '0');
        this.hud.driveModeBtn.textContent = this.simpleDrive ? '🚗 シンプル運転' : '🚗 本格運転';
        if (this.started) {
          this.showBanner(
            this.simpleDrive ? '🚗 シンプル運転 ON（押した方向に曲がる）' : '🚗 本格ハンドル運転 ON',
            1.8
          );
        }
      });
    }
    this.hud.wheelSlots.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.player.weaponIndex = Number(btn.dataset.w);
        this.toggleWeaponWheel(false);
      });
    });

    // Control mode selector buttons (blur after click so Space/Enter never re-triggers them!)
    this.hud.modeBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.setControlMode(btn.dataset.mode);
      });
    });
    if (this.hud.cycleModeBtn) {
      this.hud.cycleModeBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        const order = ['kbm', 'kb', 'pad'];
        const next = order[(order.indexOf(this.controlMode) + 1) % order.length];
        this.setControlMode(next);
        if (this.started) {
          const labels = { kbm: 'MODE: KB + MOUSE', kb: 'MODE: KEYBOARD ONLY', pad: 'MODE: CONTROLLER' };
          this.showBanner(labels[next], 1.6);
        }
      });
    }
  }

  setControlMode(mode) {
    this.controlMode = mode;
    localStorage.setItem('metro_crime_mode', mode);
    this.mouse.down = false;
    this.mouse.activeTimer = 0;

    this.hud.modeBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    const btnLabels = {
      kbm: '⌨+🖱 KB+マウス',
      kb: '⌨ KBのみ',
      pad: this.gamepad.connected ? '🎮 PAD 接続中' : '🎮 PAD',
    };
    if (this.hud.cycleModeBtn) {
      this.hud.cycleModeBtn.textContent = btnLabels[mode];
    }

    if (this.hud.padStatusNote) {
      this.hud.padStatusNote.classList.toggle('hidden', mode !== 'pad');
      this.hud.padStatusNote.textContent = this.gamepad.connected
        ? `接続中: ${this.gamepad.name.slice(0, 34)}`
        : 'コントローラーを接続して何かボタンを押してください';
    }

    if (this.hud.ctrlGrid) {
      if (mode === 'pad') {
        this.hud.ctrlGrid.innerHTML = `
          <span><kbd>Lスティック</kbd> 移動 / ハンドル</span>
          <span><kbd>△/Y</kbd> 乗降 / 入店</span>
          <span><kbd>R2</kbd> 射撃 / アクセル</span>
          <span><kbd>L2</kbd> ブレーキ / バック</span>
          <span><kbd>Rスティック</kbd> エイム</span>
          <span><kbd>×/A</kbd> ダッシュ / ニトロ</span>
          <span><kbd>R1/□</kbd> ドリフト</span>
          <span><kbd>R3</kbd> カメラ180°反転</span>`;
      } else if (mode === 'kb') {
        this.hud.ctrlGrid.innerHTML = `
          <span><kbd>WASD/矢印</kbd> 移動 / 運転</span>
          <span><kbd>E</kbd>/<kbd>F</kbd> 乗降 / 入店</span>
          <span><kbd>Space</kbd>/<kbd>J</kbd> 射撃（徒歩）</span>
          <span><kbd>Space</kbd> ドリフト（運転）</span>
          <span><kbd>Shift</kbd> 走る / ニトロ</span>
          <span><kbd>T</kbd> 時間 / <kbd>N</kbd> 天候</span>
          <span><kbd>Q</kbd>/<kbd>C</kbd>/<kbd>V</kbd> カメラ回転</span>
          <span><kbd>1-5</kbd> 武器 / <kbd>M</kbd> 任務</span>`;
      } else {
        this.hud.ctrlGrid.innerHTML = `
          <span><kbd>WASD</kbd> 移動 / 運転</span>
          <span><kbd>E</kbd>/<kbd>F</kbd> 乗降 / 入店</span>
          <span><kbd>左クリック</kbd> 射撃</span>
          <span><kbd>Space</kbd> ドリフト / ブレーキ</span>
          <span><kbd>Shift</kbd> 走る / ニトロ</span>
          <span><kbd>T</kbd> 時間 / <kbd>N</kbd> 天候</span>
          <span><kbd>Q</kbd>/<kbd>C</kbd>/<kbd>V</kbd> カメラ回転</span>
          <span><kbd>1-5</kbd> 武器 / <kbd>M</kbd> 任務</span>`;
      }
    }
  }

  cycleTimeOfDay() {
    // Jump cleanly between 朝(7:00) -> 昼(12:00) -> 夕(17:30) -> 夜(22:00)
    const hr = this.timeOfDay;
    if (hr >= 5.5 && hr < 10) {
      this.timeOfDay = 12.0;
      this.showBanner('☀ 昼 — SHINJUKU DAY', 1.6);
    } else if (hr >= 10 && hr < 16) {
      this.timeOfDay = 17.5;
      this.showBanner('🌇 夕方 — GOLDEN HOUR', 1.6);
    } else if (hr >= 16 && hr < 19.5) {
      this.timeOfDay = 22.0;
      this.showBanner('🌙 夜 — KABUKICHO NIGHT', 1.6);
    } else {
      this.timeOfDay = 7.0;
      this.showBanner('🌅 朝 — SHINJUKU MORNING', 1.6);
    }
  }

  toggleWeather() {
    this.weather = this.weather === 'clear' ? 'rain' : 'clear';
    this.weatherTimer = 120;
    this.showBanner(
      this.weather === 'rain' ? '🌧 雨 — SHINJUKU NEON RAIN' : '☀ 晴れ — SHINJUKU CLEAR',
      1.7
    );
  }

  toggleWeaponWheel(forceState = null) {
    this.weaponWheelOpen = forceState === null ? !this.weaponWheelOpen : !!forceState;
    if (this.hud.weaponWheelOverlay) {
      this.hud.weaponWheelOverlay.classList.toggle('hidden', !this.weaponWheelOpen);
    }
    this.hud.wheelSlots.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.w) === this.player.weaponIndex);
    });
  }

  cycleRadio() {
    const st = radio.nextStation();
    if (this.hud.radioBtn) {
      this.hud.radioBtn.textContent = st.id === 'off' ? '📻 RADIO OFF' : `📻 ${st.name}`;
    }
    if (this.started) {
      this.showBanner(st.id === 'off' ? 'RADIO OFF' : `📻 ${st.name} (${st.genre})`, 1.7);
    }
  }

  startGame() {
    this.started = true;
    sfx.ensure();
    // Auto-tune to Shinjuku City Pop on game start!
    if (radio.stationIndex === 0) {
      const st = radio.setStation(1);
      if (this.hud.radioBtn) this.hud.radioBtn.textContent = `📻 ${st.name}`;
    }
    this.hud.titleOverlay.classList.add('hidden');
    this.onboarding.syncUI();
    this.showBanner('新宿・歌舞伎町へようこそ', 2.2);
  }

  populateWorld() {
    // Parked starter WANGAN GT-R, ZEPHYR 400 Motorcycle, Helicopter, and TYPE-97 Tank!
    const starterCar = new Vehicle(this.city.starterCarPos.x, this.city.starterCarPos.y, this.city.starterCarPos.angle, 'sports');
    starterCar.color = '#d95f52';
    this.vehicles.push(starterCar);

    const starterBike = new Vehicle(this.city.starterBikePos.x, this.city.starterBikePos.y, this.city.starterBikePos.angle, 'bike');
    starterBike.color = '#2b6cb0';
    this.vehicles.push(starterBike);

    const heli = new Vehicle(this.city.heliPos.x, this.city.heliPos.y, 0, 'heli');
    this.vehicles.push(heli);

    const tank = new Vehicle(this.city.tankPos.x, this.city.tankPos.y, -Math.PI / 2, 'tank');
    this.vehicles.push(tank);

    // Restore player's saved Personal Garage vehicle (with custom armor/engine upgrades!)
    if (this.save.ownedSafehouse && this.save.savedGarageVehicle) {
      const box = this.city.safehouseGarageBox;
      const sv = new Vehicle(box.x, box.y, -Math.PI / 2, this.save.savedGarageVehicle.typeKey || 'sports');
      if (this.save.savedGarageVehicle.color) sv.color = this.save.savedGarageVehicle.color;
      sv.armorLv = this.save.savedGarageVehicle.armorLv || 0;
      sv.engineLv = this.save.savedGarageVehicle.engineLv || 0;
      applyVehicleUpgrades(sv);
      this.vehicles.push(sv);
    }

    // Secret Boss reward: permanent Gold Private Chopper beside Safehouse!
    if (this.stats.secretBossDefeated) {
      const goldHeli = new Vehicle(31.8 * TILE_SIZE, 39.2 * TILE_SIZE, 0, 'heli');
      goldHeli.name = '専用ゴールドヘリ MY CHOPPER';
      goldHeli.color = '#e8c15a';
      this.vehicles.push(goldHeli);
    }

    // Spawn ambient Greater-Shinjuku traffic vehicles (including motorcycles, scooters & Tokyo taxis!)
    const civilianTypes = ['sedan', 'sedan', 'taxi', 'taxi', 'sports', 'muscle', 'van', 'bike', 'scooter'];
    for (let i = 0; i < 46; i++) {
      const sp = this.city.getRandomRoadSpawn();
      if (dist(sp.x, sp.y, this.player.x, this.player.y) < 170) continue;
      const type = civilianTypes[Math.floor(Math.random() * civilianTypes.length)];
      const car = new Vehicle(sp.x, sp.y, sp.angle, type);
      car.driver = 'traffic';
      this.vehicles.push(car);
    }

    // Spawn patrolling MPD police cruisers
    for (let i = 0; i < 3; i++) {
      const sp = this.city.getRandomRoadSpawn();
      const copCar = new Vehicle(sp.x, sp.y, sp.angle, 'police');
      copCar.driver = 'traffic';
      this.vehicles.push(copCar);
    }

    // Spawn pedestrians across all 5 Shinjuku megadistricts
    for (let i = 0; i < 66; i++) {
      const pos = this.city.getRandomSidewalkPos();
      this.npcs.push(new NPC(pos.x, pos.y, 'ped'));
    }

    // Spawn static world pickups (medkits, armor, ammo)
    const pickupTypes = ['medkit', 'armor', 'ammo'];
    for (let i = 0; i < 26; i++) {
      const pos = this.city.getRandomSidewalkPos();
      const type = pickupTypes[i % pickupTypes.length];
      this.spawnPickup(pos.x, pos.y, type, type === 'ammo' ? 40 : 50);
    }
  }

  findNearbyRoadPos(x, y, minD = 80) {
    return this.city.findRoadSpawnNear(x, y, minD);
  }

  addWantedHeat(amount) {
    const prevStars = this.wantedStars;
    this.wantedHeat = clamp(this.wantedHeat + amount, 0, 5.4);
    this.wantedCooldown = 14;
    if (this.wantedStars > prevStars) {
      this.showBanner(`WANTED ★${this.wantedStars}`, 1.6);
    }
  }

  setMinWantedStars(stars) {
    if (this.wantedHeat < stars + 0.4) {
      this.wantedHeat = stars + 0.4;
      this.wantedCooldown = 16;
    }
  }

  clearWanted() {
    this.wantedHeat = 0;
    this.wantedCooldown = 0;
    this.roadblocks = [];
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.isHeli && v.isPolice && v !== this.player.vehicle) {
        this.vehicles.splice(i, 1);
        continue;
      }
      if (v.isPolice && v.driver === 'police') {
        v.driver = 'traffic';
        v.sirenOn = false;
      }
    }
    for (const n of this.npcs) {
      if (n.role === 'cop' && n.state !== 'dead') {
        n.state = 'wander';
      }
    }
  }

  showBanner(text, duration = 2.0) {
    this.hud.bigBanner.textContent = text;
    this.hud.bigBanner.classList.remove('hidden');
    this.bannerTimer = duration;
  }

  addShake(amount) {
    this.shake = Math.min(18, Math.max(this.shake, amount));
  }

  addSkid(x, y, angle) {
    this.skids.push({ x, y, angle, alpha: 1 });
    if (this.skids.length > 360) this.skids.shift();
  }

  spawnParticle(x, y, vx, vy, color, size, life, kind = 'dot') {
    this.particles.push({ x, y, vx, vy, color, size, life, maxLife: life, kind });
  }

  spawnSparks(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 160;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, '#ffda3d', 4.5, 0.25 + Math.random() * 0.2, 'star');
    }
  }

  spawnBlood(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 90;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, '#ff595e', 4.5 + Math.random() * 2.5, 0.35 + Math.random() * 0.25, 'puff');
    }
  }

  spawnPickup(x, y, type, value) {
    this.pickups.push({ x, y, type, value });
  }

  spawnFloatingText(x, y, text, color = '#6ef07c') {
    this.floatingTexts.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
  }

  triggerExplosion(x, y, radius, damage, sourceVehicle = null) {
    sfx.explosion();
    this.addShake(15);
    this.gamepad.rumble(320, 0.85, 0.95);
    this.scorches.push({ x, y, r: radius * 0.45 });
    if (this.scorches.length > 30) this.scorches.shift();

    // Wind Waker style cel-shaded puff explosion!
    const colors = ['#fff9db', '#ffda3d', '#ff922b', '#ff595e', '#e2e8f0'];
    for (let i = 0; i < 32; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 230;
      const col = colors[Math.floor(Math.random() * colors.length)];
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, col, 10 + Math.random() * 14, 0.45 + Math.random() * 0.55, 'puff');
    }

    // Damage player
    const pd = dist(x, y, this.player.x, this.player.y);
    if (pd < radius) {
      const mult = 1 - pd / radius;
      this.player.takeDamage(damage * mult);
      if (this.player.vehicle === sourceVehicle) {
        this.player.vehicle = null;
        this.player.takeDamage(85);
      }
    }

    // Damage NPCs
    for (const npc of this.npcs) {
      if (npc.state === 'dead') continue;
      const d = dist(x, y, npc.x, npc.y);
      if (d < radius) {
        npc.takeDamage(damage * (1 - d / radius) * 1.4, this, true);
      } else if (d < 340 && npc.role === 'ped') {
        npc.state = 'flee';
        npc.stateTimer = 6;
      }
    }

    // Chain-damage nearby vehicles
    for (const v of this.vehicles) {
      if (v === sourceVehicle || v.destroyed) continue;
      const d = dist(x, y, v.x, v.y);
      if (d < radius * 1.1) {
        v.damage(damage * (1 - d / (radius * 1.1)), this);
      }
    }

    this.addWantedHeat(1.2);
    this.dispatchEmergency('fire', x, y);
  }

  // Dispatch a Tokyo Fire Dept Firetruck or Ambulance on a nearby road (max 1 active per type)
  dispatchEmergency(kind, x, y) {
    const isFire = kind === 'fire';
    const exists = this.vehicles.some(
      (v) => !v.destroyed && v.driver === 'emergency' && (isFire ? v.isFiretruck : v.isAmbulance)
    );
    if (exists) return;

    for (let attempt = 0; attempt < 20; attempt++) {
      const sp = this.city.getRandomRoadSpawn();
      const d = dist(sp.x, sp.y, x, y);
      if (d > 380 && d < 820) {
        const unit = new Vehicle(sp.x, sp.y, sp.angle, isFire ? 'firetruck' : 'ambulance');
        unit.driver = 'emergency';
        unit.sirenOn = true;
        unit.emergencyTarget = { x, y, kind };
        this.vehicles.push(unit);
        break;
      }
    }
  }

  updateDestructibleProps(dt) {
    for (const sp of this.city.streetProps) {
      if (sp.broken) {
        if (sp.geyserTimer > 0) {
          sp.geyserTimer = Math.max(0, sp.geyserTimer - dt);
          if (Math.random() < 0.45) {
            this.spawnParticle(
              sp.x + (Math.random() - 0.5) * 14,
              sp.y + (Math.random() - 0.5) * 10,
              (Math.random() - 0.5) * 40,
              -30 - Math.random() * 40,
              '#bae6fd',
              3.5,
              0.32,
              'dot'
            );
          }
        }
        continue;
      }
      for (const v of this.vehicles) {
        if (v.destroyed || v.speed < 75 || (v.isHeli && v.altitude > 14)) continue;
        if (dist(v.x, v.y, sp.x, sp.y) < v.radius + 9) {
          sp.broken = true;
          sp.fallAngle = v.angle;
          if (sp.type === 'hydrant') sp.geyserTimer = 12;
          if (v.driver === 'player' && this.stats) this.stats.propsDestroyed++;
          this.ambience.propSmash(sp.type);
          if (v.driver === 'player') this.addShake(3.2);
          if (sp.type === 'hydrant') {
            for (let k = 0; k < 10; k++) {
              this.spawnParticle(sp.x, sp.y, (Math.random() - 0.5) * 120, (Math.random() - 0.5) * 120, '#bae6fd', 5, 0.45, 'puff');
            }
          } else if (sp.type === 'bench') {
            for (let k = 0; k < 8; k++) {
              this.spawnParticle(sp.x, sp.y, (Math.random() - 0.5) * 110, (Math.random() - 0.5) * 110, '#c48652', 4.5, 0.4, 'dot');
            }
          } else {
            this.spawnSparks(sp.x, sp.y, 7);
          }
          break;
        }
      }
    }
  }

  // A vehicle can be boarded from the street only if it is intact and not airborne
  isBoardable(v) {
    return !v.destroyed && !(v.isHeli && v.altitude > 18);
  }

  nearestPayphone(maxD = 36) {
    if (this.missions.active) return null;
    let best = null;
    let bestD = maxD;
    for (const ph of this.city.payphones) {
      const d = dist(this.player.x, this.player.y, ph.x, ph.y);
      if (d < bestD) {
        bestD = d;
        best = ph;
      }
    }
    return best ? { ph: best, d: bestD } : null;
  }

  // E / F / pad Y: disembark/board Yamanote train, open Pay 'n' Spray customizer, or closest doorway/payphone/vehicle
  handleInteractOrVehicle() {
    if (this.ridingTrain) {
      this.ridingTrain = false;
      const st = this.city.train.stoppedStation;
      const safe = this.city.resolveCircleCollision(
        st ? st.x + 18 : 25.4 * TILE_SIZE,
        st ? st.y : clamp(this.player.y, 4 * TILE_SIZE, (this.city.rows - 4) * TILE_SIZE),
        this.player.radius
      );
      this.player.x = safe.x;
      this.player.y = safe.y;
      sfx.door();
      this.showBanner('🚃 JR山手線から下車しました', 1.6);
      return;
    }

    if (this.player.vehicle && !this.player.vehicle.destroyed && this.player.vehicle.speed < 70) {
      const inGarage = this.city.garages.some((g) => dist(this.player.x, this.player.y, g.x, g.y) < g.radius + 14);
      const inMyGarage =
        this.save.ownedSafehouse &&
        dist(this.player.x, this.player.y, this.city.safehouseGarageBox.x, this.city.safehouseGarageBox.y) <
          this.city.safehouseGarageBox.radius + 16;
      if ((inGarage || inMyGarage) && !this.player.vehicle.isTank && !this.player.vehicle.isHeli) {
        this.garageUI.openFor(this.player.vehicle);
        return;
      }
    }

    if (!this.player.vehicle) {
      // Board JR Yamanote Line train at JR Shin-Okubo or JR Shinjuku station platform!
      const nearStation = this.city.trainStations.find((st) => dist(this.player.x, this.player.y, st.x, st.y) < 46);
      if (nearStation) {
        this.ridingTrain = true;
        this.stats.trainRides++;
        this.city.train.y = nearStation.stopY;
        this.city.train.stopTimer = 1.0;
        this.city.train.lastStoppedId = nearStation.id;
        sfx.door();
        this.dialogue.say('jr', `ご乗車ありがとうございます。${nearStation.name}を発車します。降りる時は[E]キーを押してください。`, 4.0);
        this.showBanner('🚃 JR山手線に乗車！[E]で下車', 2.2);
        return;
      }

      let bestDoor = null;
      let doorD = 38;
      for (const d of this.city.doorways) {
        const dd = dist(this.player.x, this.player.y, d.wx, d.wy);
        if (dd < doorD) {
          doorD = dd;
          bestDoor = d;
        }
      }

      let carD = 72;
      for (const v of this.vehicles) {
        if (!this.isBoardable(v)) continue;
        const dv = dist(this.player.x, this.player.y, v.x, v.y);
        if (dv < carD) carD = dv;
      }

      const phone = this.nearestPayphone();
      const phoneD = phone ? phone.d : Infinity;

      if (bestDoor && doorD <= carD + 6 && doorD <= phoneD) {
        this.interiors.enter(bestDoor, this);
        return;
      }
      if (phone && phoneD <= carD + 6) {
        this.missions.startNextMission(this);
        return;
      }
    }
    this.toggleVehicle();
  }

  toggleVehicle() {
    if (this.player.vehicle) {
      const v = this.player.vehicle;
      const sideDist = v.width * 0.5 + this.player.radius + 8;
      const exitX = v.x - Math.sin(v.angle) * sideDist;
      const exitY = v.y + Math.cos(v.angle) * sideDist;

      // Prevent soft-locking by landing/exiting a helicopter on top of a building roof or over water!
      if (v.isHeli && (this.city.isSolid(v.x, v.y) || this.city.isSolid(exitX, exitY))) {
        this.showBanner('屋上・水上には着陸できません！広場か道路で降りてください', 2.0);
        return;
      }

      const safe = this.city.resolveCircleCollision(exitX, exitY, this.player.radius);
      this.player.x = safe.x;
      this.player.y = safe.y;
      v.driver = null;
      if (v.isPolice) v.sirenOn = false;
      this.player.vehicle = null;
      sfx.door();

      // Auto-save parked personal vehicle when exiting inside the Safehouse Garage Bay!
      if (this.save.ownedSafehouse) {
        const box = this.city.safehouseGarageBox;
        if (dist(v.x, v.y, box.x, box.y) < box.radius + 16) {
          this.save.saveFrom(this);
          this.showBanner(`💾 マイガレージに ${v.name} を保存しました！`, 2.0);
        }
      }
      return;
    }

    // Find closest drivable vehicle
    let closest = null;
    let bestD = 72;
    for (const v of this.vehicles) {
      if (!this.isBoardable(v)) continue;
      const d = dist(this.player.x, this.player.y, v.x, v.y);
      if (d < bestD) {
        bestD = d;
        closest = v;
      }
    }

    if (closest) {
      // Carjacking an occupied car raises wanted heat!
      if (closest.driver === 'traffic' || closest.driver === 'police') {
        const pulledOut = new NPC(closest.x + 24, closest.y + 24, closest.driver === 'police' ? 'cop' : 'ped');
        pulledOut.state = closest.driver === 'police' ? 'chase' : 'flee';
        pulledOut.stateTimer = 6;
        this.npcs.push(pulledOut);
        this.addWantedHeat(closest.isPolice ? 1.5 : 0.7);
      }
      closest.driver = 'player';
      this.player.vehicle = closest;
      sfx.door();
    }
  }

  firePlayerWeapon() {
    const p = this.player;
    const w = p.weapon;
    if (p.fireCooldown > 0) return;
    if (p.ammo[p.weaponIndex] <= 0) {
      p.weaponIndex = 1; // fallback to pistol
      return;
    }

    p.fireCooldown = w.fireRate;
    if (!w.melee) p.muzzleFlash = 0.075;
    if (p.ammo[p.weaponIndex] !== Infinity) {
      p.ammo[p.weaponIndex]--;
    }

    if (w.id === 'rpg') {
      this.gamepad.rumble(180, 0.7, 0.85);
    } else if (w.id === 'shotgun') {
      this.gamepad.rumble(130, 0.55, 0.7);
    } else if (!w.melee) {
      this.gamepad.rumble(55, 0.25, 0.2);
    }

    sfx.gunshot(w.id);

    if (w.melee) {
      // Punch check in front of player
      const hitX = p.x + Math.cos(p.angle) * 22;
      const hitY = p.y + Math.sin(p.angle) * 22;
      for (const npc of this.npcs) {
        if (npc.state !== 'dead' && dist(hitX, hitY, npc.x, npc.y) < 28) {
          npc.takeDamage(w.damage, this, true);
          this.addShake(2.5);
        }
      }
      return;
    }

    // Gunshots alert nearby pedestrians
    for (const npc of this.npcs) {
      if (npc.role === 'ped' && npc.state !== 'dead' && dist(p.x, p.y, npc.x, npc.y) < 260) {
        npc.state = 'flee';
        npc.stateTimer = 5;
      }
    }

    const muzzleX = p.x + Math.cos(p.angle) * 18;
    const muzzleY = p.y + Math.sin(p.angle) * 18;
    this.spawnParticle(muzzleX, muzzleY, 0, 0, '#fff3bf', 5, 0.06);
    this.addShake(w.id === 'shotgun' ? 5 : 1.6);

    // Gentle smart aim assist in Keyboard-Only mode so shooting without a mouse feels awesome!
    let fireAngle = p.angle;
    if (this.controlMode === 'kb') {
      let bestTargetAngle = null;
      let bestScore = Infinity;
      for (const npc of this.npcs) {
        if (npc.state === 'dead') continue;
        const d = dist(p.x, p.y, npc.x, npc.y);
        if (d > w.range * 0.9) continue;
        const ang = Math.atan2(npc.y - p.y, npc.x - p.x);
        const diff = Math.abs(normalizeAngle(ang - p.angle));
        if (diff < 0.45) {
          const priority = npc.role === 'target' || npc.role === 'cop' ? 0.55 : 1.0;
          const score = d * (0.5 + diff) * priority;
          if (score < bestScore) {
            bestScore = score;
            bestTargetAngle = ang;
          }
        }
      }
      if (bestTargetAngle !== null) {
        fireAngle = bestTargetAngle;
        p.angle = bestTargetAngle;
      }
    }

    for (let i = 0; i < w.pellets; i++) {
      const spread = (Math.random() - 0.5) * w.spread;
      this.projectiles.push(
        new Projectile(muzzleX, muzzleY, fireAngle + spread, w.speed, w.damage, w.range, 'player', w.color, !!w.explosive)
      );
    }
  }

  respawnPlayer() {
    const wasBusted = this.player.busted;
    this.interiors.active = null;
    const safehouseSpawn = { x: 30.0 * TILE_SIZE, y: 42.6 * TILE_SIZE };
    const spawn = wasBusted
      ? this.city.policeStationPos
      : this.save.ownedSafehouse
      ? safehouseSpawn
      : this.city.hospitalPos;
    this.player.x = spawn.x;
    this.player.y = spawn.y;
    this.player.hp = this.player.maxHp;
    this.player.armor = this.save.ownedSafehouse && !wasBusted ? 50 : 25;
    this.player.dead = false;
    this.player.busted = false;
    this.player.bustedTimer = 0;
    this.player.vehicle = null;
    const fee = this.save.ownedSafehouse && !wasBusted ? 0 : 200;
    this.player.cash = Math.max(0, this.player.cash - fee);
    this.clearWanted();
    if (this.missions.active) {
      this.missions.fail(this, 'MISSION FAILED');
    }
    if (this.turf.active) {
      this.turf.cancel(this);
    }
    this.hud.gameoverOverlay.classList.add('hidden');
  }

  loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - (this.lastTime || timestamp)) / 1000);
    this.lastTime = timestamp;

    this.gamepad.update();
    this.globalTime += dt;
    this.city.updateDynamicWorld(dt, this.globalTime);

    if (!this.started) {
      if (this.gamepad.justConfirm) this.startGame();
      this.updateVehicles(dt);
    } else if (this.player.dead || this.player.busted) {
      if (this.gamepad.justConfirm) this.respawnPlayer();
    } else {
      this.update(dt);
    }

    this.renderer.render(this, dt);
    if (this.worldMap.open) this.worldMap.render();
    this.updateHud();

    requestAnimationFrame((t) => this.loop(t));
  }

  update(dt) {
    // Gentle 24h day/sunset/night cycle (~3.5 minutes per full day)
    this.timeOfDay = (this.timeOfDay + dt * 0.115) % 24;
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 95 + Math.random() * 65;
      this.weather = this.weather === 'clear' ? 'rain' : 'clear';
      this.showBanner(
        this.weather === 'rain' ? '🌧 新宿に雨が降り始めた…' : '☀ 雨が上がり晴天になった',
        1.8
      );
    }

    if (this.serviceCooldown > 0) this.serviceCooldown -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 28);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.hud.bigBanner.classList.add('hidden');
    }

    // Consume one-frame touch actions
    const tEdges = this.touch.consumeEdges();
    if (tEdges.justMap) this.worldMap.toggle();
    if (tEdges.justWeaponNext && !this.player.vehicle) {
      this.player.weaponIndex = (this.player.weaponIndex + 1) % WEAPONS.length;
    }
    if (tEdges.justTurf) {
      const z = this.turf.canStartAt(this.player.x, this.player.y, this);
      if (z) this.turf.startTurfWar(z, this);
    }
    if (tEdges.justInteract) {
      if (this.interiors.isInside) this.justInteractQueued = true;
      else this.handleInteractOrVehicle();
    }

    if (this.worldMap.open || this.garageUI.open || this.stats.open || this.weaponWheelOpen) {
      radio.update(dt, this.started);
      this.ambience.update(dt, this);
      this.dialogue.update(dt);
      return;
    }

    this.dialogue.update(dt);

    // Riding the elevated JR Yamanote Line Train!
    if (this.ridingTrain) {
      const prevX = this.player.x;
      const prevY = this.player.y;
      this.player.x = this.city.train.x;
      this.player.y = clamp(this.city.train.y - 72, 2 * TILE_SIZE, (this.city.rows - 2) * TILE_SIZE);
      this.stats.update(dt, this, dist(prevX, prevY, this.player.x, this.player.y));
      radio.update(dt, this.started);
      this.ambience.update(dt, this);
      return;
    }

    // Clear custom GPS Waypoint Pin once player arrives within 65px
    if (this.waypoint && !this.interiors.isInside && dist(this.player.x, this.player.y, this.waypoint.x, this.waypoint.y) < 65) {
      this.waypoint = null;
      sfx.pickup();
      this.showBanner('📍 目的地に到着！', 1.6);
    }

    const prevPX = this.player.x;
    const prevPY = this.player.y;

    // Indoor 3/4 Room Gameplay Loop when inside Donki, Bank, Bar, Safehouse, or Casino!
    if (this.interiors.isInside) {
      this.updateInteriorInput(dt);
      this.missions.update(dt, this);
      radio.update(dt, this.started);
      this.ambience.update(dt, this);
      if (this.player.dead) {
        sfx.wasted();
        this.hud.gameoverTitle.textContent = 'WASTED';
        this.hud.gameoverTitle.classList.remove('busted');
        this.hud.gameoverSub.textContent = this.save.ownedSafehouse
          ? '歌舞伎町アジトへ搬送されました（治療費 無料）'
          : '病院に搬送されました（治療費 -$200）';
        this.hud.gameoverOverlay.classList.remove('hidden');
      }
      return;
    }

    this.updatePlayer(dt);
    this.updateVehicles(dt);
    this.updateDestructibleProps(dt);
    this.resolveVehicleCollisions();
    this.updateNPCs(dt);
    this.resolveCharacterVehicleCollisions();
    this.updateProjectiles(dt);
    this.updatePickups();
    this.updateServices();
    this.updatePoliceSystem(dt);
    this.missions.update(dt, this);
    this.turf.update(dt, this);
    this.onboarding.update();
    this.stats.update(dt, this, dist(prevPX, prevPY, this.player.x, this.player.y));
    this.updateEffects(dt);
    radio.update(dt, this.started);
    this.ambience.update(dt, this);

    // Payphones are opened with E / pad Y (see handleInteractOrVehicle), never by just walking past.

    // Check death / busted
    if (this.player.dead) {
      sfx.wasted();
      this.hud.gameoverTitle.textContent = 'WASTED';
      this.hud.gameoverTitle.classList.remove('busted');
      this.hud.gameoverSub.textContent = this.save.ownedSafehouse
        ? '歌舞伎町アジトへ搬送されました（治療費 無料）'
        : '病院に搬送されました（治療費 -$200）';
      this.hud.gameoverOverlay.classList.remove('hidden');
    } else if (this.player.busted) {
      sfx.wasted();
      this.hud.gameoverTitle.textContent = 'BUSTED';
      this.hud.gameoverTitle.classList.add('busted');
      this.hud.gameoverSub.textContent = '警察に逮捕されました（保釈金 -$200）';
      this.hud.gameoverOverlay.classList.remove('hidden');
    }
  }

  updateInteriorInput(dt) {
    const gp = this.gamepad;
    const p = this.player;
    if (gp.justWeaponPrev) p.weaponIndex = (p.weaponIndex - 1 + WEAPONS.length) % WEAPONS.length;
    if (gp.justWeaponNext) p.weaponIndex = (p.weaponIndex + 1) % WEAPONS.length;

    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const space = this.keys.has('Space');
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const usePad = this.controlMode === 'pad';
    const useMouse = this.controlMode === 'kbm';

    let ix = (right ? 1 : 0) - (left ? 1 : 0);
    let iy = (down ? 1 : 0) - (up ? 1 : 0);
    if (usePad && Math.hypot(gp.moveX, gp.moveY) > 0.05) {
      ix = gp.moveX;
      iy = gp.moveY;
    } else if (this.touch.enabled && Math.hypot(this.touch.moveX, this.touch.moveY) > 0.08) {
      ix = this.touch.moveX;
      iy = this.touch.moveY;
    }

    const shotQueued = this.justShotQueued;
    this.justShotQueued = false;
    // Pad: only Y/Triangle interacts indoors (A/Cross is sprint, so it must never buy things)
    const interactQueued = this.justInteractQueued || gp.justEnterExit;
    this.justInteractQueued = false;

    let aimAngle = null;
    let aimAngleSet = false;
    if (this.mouse.activeTimer > 0) this.mouse.activeTimer -= dt;
    const r = this.interiors.active;
    if (useMouse && r && (this.mouse.down || this.mouse.activeTimer > 0)) {
      const w = this.canvas.width;
      const h = this.canvas.height;
      const scale = Math.min((w - 80) / r.w, (h - 120) / r.h, 1.45);
      const ox = (w - r.w * scale) / 2;
      const oy = (h - r.h * scale) / 2 + 12;
      const rx = (this.mouse.x - ox) / scale;
      const ry = (this.mouse.y - oy) / scale;
      aimAngle = Math.atan2(ry - r.py, rx - r.px);
      aimAngleSet = true;
    } else if (usePad && gp.aimActive) {
      aimAngle = Math.atan2(gp.aimY, gp.aimX);
      aimAngleSet = true;
    }

    const shoot =
      (useMouse && this.mouse.down) ||
      this.keys.has('KeyJ') ||
      shotQueued ||
      (this.controlMode === 'kb' && space) ||
      (usePad && gp.shoot);

    this.interiors.update(dt, this, {
      ix,
      iy,
      sprint: shift || (usePad && gp.sprint),
      aimAngle,
      aimAngleSet,
      shoot,
      justInteract: interactQueued,
    });
  }

  updatePlayer(dt) {
    const p = this.player;
    const gp = this.gamepad;
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.muzzleFlash > 0) p.muzzleFlash -= dt;

    // Gamepad edge actions
    if (gp.justEnterExit) this.handleInteractOrVehicle();
    if (gp.justMission && !this.missions.active) this.missions.startNextMission(this);
    if (gp.justHorn && p.vehicle) sfx.horn();
    if (gp.justCamFlip) this.renderer.rotateCameraBy(Math.PI);
    if (!p.vehicle) {
      if (gp.justWeaponPrev) p.weaponIndex = (p.weaponIndex - 1 + WEAPONS.length) % WEAPONS.length;
      if (gp.justWeaponNext) p.weaponIndex = (p.weaponIndex + 1) % WEAPONS.length;
    }

    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const space = this.keys.has('Space');
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const usePad = this.controlMode === 'pad';
    const useMouse = this.controlMode === 'kbm';
    const shotQueued = this.justShotQueued;
    this.justShotQueued = false;
    const kbShoot =
      this.keys.has('KeyJ') ||
      shotQueued ||
      (this.controlMode === 'kb' && (space || this.keys.has('Enter')));

    if (p.vehicle) {
      const useSimple = this.simpleDrive || (this.touch.enabled && Math.hypot(this.touch.moveX, this.touch.moveY) > 0.12);
      let throttle = 0;
      let steer = 0;
      if (useSimple) {
        let ix = (right ? 1 : 0) - (left ? 1 : 0);
        let iy = (down ? 1 : 0) - (up ? 1 : 0);
        if (usePad && Math.hypot(gp.moveX, gp.moveY) > 0.08) {
          ix = gp.moveX;
          iy = gp.moveY;
        } else if (this.touch.enabled && Math.hypot(this.touch.moveX, this.touch.moveY) > 0.08) {
          ix = this.touch.moveX;
          iy = this.touch.moveY;
        }
        const cy = Math.cos(this.renderer.camYaw);
        const sy = Math.sin(this.renderer.camYaw);
        const wx = ix * cy - iy * sy;
        const wy = ix * sy + iy * cy;
        const mag = Math.min(1, Math.hypot(wx, wy));
        if (mag > 0.1) {
          const desired = Math.atan2(wy, wx);
          const diff = normalizeAngle(desired - p.vehicle.angle);
          if (Math.abs(diff) > 2.4 && p.vehicle.speed < 85 && !p.vehicle.isHeli) {
            throttle = -0.65 * mag;
            steer = -Math.sign(diff) * 0.55;
          } else {
            throttle = mag;
            steer = clamp(diff * 2.5, -1, 1);
          }
        }
      } else {
        const kbThrottle = (up ? 1 : 0) - (down ? 1 : 0);
        const kbSteer = (right ? 1 : 0) - (left ? 1 : 0);
        throttle = usePad && Math.abs(gp.throttle) > 0.05 ? gp.throttle : kbThrottle;
        steer = usePad && Math.abs(gp.steer) > 0.05 ? gp.steer : kbSteer;
      }
      const handbrake = space || (usePad && gp.handbrake) || (this.touch.enabled && this.touch.handbrake);
      const nitro = (shift || (usePad && gp.sprint) || (this.touch.enabled && this.touch.sprint)) && this.save.unlockedNitro;

      p.vehicle.applyDriving(dt, throttle, steer, handbrake, this, nitro);
      p.x = p.vehicle.x;
      p.y = p.vehicle.y;
      p.angle = p.vehicle.angle;

      // Tank turret aiming & Tank/Helicopter mounted weapons!
      if (p.vehicle.isTank) {
        if (useMouse && (this.mouse.down || this.mouse.activeTimer > 0)) {
          const aimW = this.renderer.screenToWorld(this.mouse.x, this.mouse.y);
          p.vehicle.turretAngle = Math.atan2(aimW.y - p.y, aimW.x - p.x);
        } else if (usePad && gp.aimActive) {
          p.vehicle.turretAngle = Math.atan2(gp.aimY, gp.aimX) + this.renderer.camYaw;
        } else {
          p.vehicle.turretAngle = p.vehicle.angle;
        }
        const fireTank =
          (useMouse && this.mouse.down) ||
          this.keys.has('KeyJ') ||
          shotQueued ||
          (this.controlMode === 'kb' && (space || this.keys.has('Enter'))) ||
          (usePad && gp.handbrake);
        if (fireTank && p.vehicle.weaponCooldown <= 0) {
          p.vehicle.weaponCooldown = 1.05;
          const ang = p.vehicle.turretAngle;
          const mx = p.x + Math.cos(ang) * 38;
          const my = p.y + Math.sin(ang) * 38;
          this.projectiles.push(new Projectile(mx, my, ang, 640, 160, 620, 'player', '#ff922b', true));
          sfx.gunshot('rpg');
          this.addShake(7);
          this.gamepad.rumble(180, 0.7, 0.85);
        }
      } else if (p.vehicle.isHeli) {
        const fireHeli =
          (useMouse && this.mouse.down) ||
          this.keys.has('KeyJ') ||
          shotQueued ||
          (this.controlMode === 'kb' && (space || this.keys.has('Enter'))) ||
          (usePad && gp.handbrake);
        if (fireHeli && p.vehicle.weaponCooldown <= 0) {
          p.vehicle.weaponCooldown = 0.22;
          const ang = p.vehicle.angle;
          const mx = p.x + Math.cos(ang) * 34;
          const my = p.y + Math.sin(ang) * 34;
          this.projectiles.push(new Projectile(mx, my, ang, 820, 48, 560, 'player', '#ffda55', false));
          sfx.gunshot('smg');
          this.addShake(2);
        }
      }
    } else {
      let ix = (right ? 1 : 0) - (left ? 1 : 0);
      let iy = (down ? 1 : 0) - (up ? 1 : 0);
      if (usePad && Math.hypot(gp.moveX, gp.moveY) > 0.05) {
        ix = gp.moveX;
        iy = gp.moveY;
      } else if (this.touch.enabled && Math.hypot(this.touch.moveX, this.touch.moveY) > 0.08) {
        ix = this.touch.moveX;
        iy = this.touch.moveY;
      }
      // Rotate movement input by current camera yaw so W always walks UP on screen!
      const cy = Math.cos(this.renderer.camYaw);
      const sy = Math.sin(this.renderer.camYaw);
      let mx = ix * cy - iy * sy;
      let my = ix * sy + iy * cy;

      const len = Math.hypot(mx, my);
      const clampedLen = Math.min(1, len);
      const sprinting = shift || (usePad && gp.sprint) || (this.touch.enabled && this.touch.sprint);
      const moveSpeed = sprinting ? 225 : 152;
      if (len > 0) {
        mx = (mx / len) * moveSpeed * clampedLen;
        my = (my / len) * moveSpeed * clampedLen;
        p.walkAnim += dt * (sprinting ? 15 : 10) * Math.max(0.45, clampedLen);
      }

      const res = this.city.resolveCircleCollision(p.x + mx * dt, p.y + my * dt, p.radius);
      p.x = res.x;
      p.y = res.y;

      if (this.mouse.activeTimer > 0) this.mouse.activeTimer -= dt;

      // Mode-specific aiming rules (no accidental cross-interference!)
      if (useMouse && (this.mouse.down || this.mouse.activeTimer > 0)) {
        const aimWorld = this.renderer.screenToWorld(this.mouse.x, this.mouse.y);
        p.angle = Math.atan2(aimWorld.y - p.y, aimWorld.x - p.x);
      } else if (usePad && gp.aimActive) {
        const targetAngle = Math.atan2(gp.aimY, gp.aimX) + this.renderer.camYaw;
        const diff = normalizeAngle(targetAngle - p.angle);
        p.angle += diff * Math.min(1, dt * 20);
      } else if (len > 0) {
        const targetAngle = Math.atan2(my, mx);
        const diff = normalizeAngle(targetAngle - p.angle);
        p.angle += diff * Math.min(1, dt * 16);
      }

      if ((useMouse && this.mouse.down) || kbShoot || (usePad && gp.shoot) || (this.touch.enabled && this.touch.shoot)) {
        this.firePlayerWeapon();
      }
    }
  }

  updateVehicles(dt) {
    let activeSirenNearby = false;

    for (const v of this.vehicles) {
      if (v.driver === 'traffic') {
        this.driveTrafficAI(v, dt);
      } else if (v.driver === 'police') {
        this.drivePoliceAI(v, dt);
      } else if (v.driver === 'racer') {
        driveRivalRaceAI(this, v, dt);
      } else if (v.driver === 'emergency') {
        driveEmergencyAI(this, v, dt);
      } else if (v.driver === null) {
        v.applyDriving(dt, 0, 0, false, this);
      }

      v.updatePhysics(dt, this.city, this);

      if (v.sirenOn && dist(v.x, v.y, this.player.x, this.player.y) < 620) {
        activeSirenNearby = true;
      }

      // Check running over NPCs at speed
      if (v.speed > 110 && !v.destroyed) {
        for (const npc of this.npcs) {
          if (npc.state === 'dead') continue;
          if (dist(v.x, v.y, npc.x, npc.y) < v.radius + npc.radius - 4) {
            npc.takeDamage(120, this, v.driver === 'player');
            if (npc.role === 'ped' && Math.random() < 0.45) {
              this.dispatchEmergency('medic', npc.x, npc.y);
            }
            if (v.driver === 'player') {
              sfx.crash(0.35);
              this.addShake(3);
            }
          }
        }
      }
    }

    sfx.updateSiren(dt, activeSirenNearby && this.started);
  }

  driveTrafficAI(v, dt) {
    driveTrafficAI(this, v, dt);
  }

  drivePoliceAI(v, dt) {
    drivePoliceAI(this, v, dt);
  }

  // Oriented bounding box (OBB) vs Circle collision so characters NEVER overlap vehicles!
  pushCharOutOfVehicle(char, v, isPlayer = false) {
    const dx = char.x - v.x;
    const dy = char.y - v.y;
    const cos = Math.cos(v.angle);
    const sin = Math.sin(v.angle);

    // Transform character position into vehicle's local coordinate frame
    const localX = dx * cos + dy * sin;
    const localY = -dx * sin + dy * cos;

    const hl = v.length * 0.5 + 1;
    const hw = v.width * 0.5 + 1;
    const closestX = clamp(localX, -hl, hl);
    const closestY = clamp(localY, -hw, hw);

    const diffX = localX - closestX;
    const diffY = localY - closestY;
    const distSq = diffX * diffX + diffY * diffY;
    const r = char.radius;

    if (distSq >= r * r) return;

    let pushLocalX = 0;
    let pushLocalY = 0;

    if (distSq > 0.0001) {
      const d = Math.sqrt(distSq);
      const overlap = r - d;
      pushLocalX = (diffX / d) * overlap;
      pushLocalY = (diffY / d) * overlap;
    } else {
      // Character center is inside box: push out along nearest edge
      const penX = hl - Math.abs(localX) + r;
      const penY = hw - Math.abs(localY) + r;
      if (penX < penY) {
        pushLocalX = localX >= 0 ? penX : -penX;
      } else {
        pushLocalY = localY >= 0 ? penY : -penY;
      }
    }

    // Transform push vector back to world space
    const wx = pushLocalX * cos - pushLocalY * sin;
    const wy = pushLocalX * sin + pushLocalY * cos;

    const safe = this.city.resolveCircleCollision(char.x + wx, char.y + wy, char.radius);
    char.x = safe.x;
    char.y = safe.y;

    // Knockback damage if a fast-moving vehicle rams the player on foot
    if (isPlayer && !v.destroyed && v.speed > 145) {
      this.player.takeDamage(Math.min(28, v.speed * 0.06));
      this.addShake(4);
      sfx.crash(0.35);
    }
  }

  resolveCharacterVehicleCollisions() {
    if (!this.player.vehicle && !this.player.dead) {
      for (const v of this.vehicles) {
        this.pushCharOutOfVehicle(this.player, v, true);
      }
    }
    for (const npc of this.npcs) {
      if (npc.state === 'dead') continue;
      for (const v of this.vehicles) {
        this.pushCharOutOfVehicle(npc, v, false);
      }
    }
  }

  resolveVehicleCollisions() {
    for (let i = 0; i < this.vehicles.length; i++) {
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const a = this.vehicles[i];
        const b = this.vehicles[j];
        if (a.isHeli && a.altitude > 18) continue;
        if (b.isHeli && b.altitude > 18) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = a.radius + b.radius - 6;

        if (d > 0 && d < minD) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = (minD - d) * 0.52;
          const bothTraffic = a.driver === 'traffic' && b.driver === 'traffic';
          const axNew = a.x - nx * overlap;
          const ayNew = a.y - ny * overlap;
          const bxNew = b.x + nx * overlap;
          const byNew = b.y + ny * overlap;
          // Prevent low-speed traffic queue nudges from pushing civilian cars off asphalt onto sidewalks!
          if (!bothTraffic || this.city.isRoad(axNew, ayNew)) {
            a.x = axNew;
            a.y = ayNew;
          }
          if (!bothTraffic || this.city.isRoad(bxNew, byNew)) {
            b.x = bxNew;
            b.y = byNew;
          }

          const relVx = b.vx - a.vx;
          const relVy = b.vy - a.vy;
          const impact = -(relVx * nx + relVy * ny);

          if (impact > 0) {
            const impulse = (impact * 1.15) / (a.mass + b.mass);
            a.vx -= nx * impulse * b.mass;
            a.vy -= ny * impulse * b.mass;
            b.vx += nx * impulse * a.mass;
            b.vy += ny * impulse * a.mass;

            if (impact > 120) {
              const dmg = (impact - 100) * 0.11;
              if (!a.isTank) a.damage(b.isTank ? dmg * 4.5 : dmg, this);
              if (!b.isTank) b.damage(a.isTank ? dmg * 4.5 : dmg, this);
              this.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 6);
              if (a.driver === 'player' || b.driver === 'player') {
                sfx.crash(clamp(impact / 420, 0.2, 1));
                this.addShake(clamp(impact / 50, 2, 8));
                if ((a.isPolice || b.isPolice) && impact > 160) {
                  this.addWantedHeat(0.8);
                }
              }
            }
          }
        }
      }
    }
  }

  updateNPCs(dt) {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.state === 'dead') {
        n.deadTimer -= dt;
        if (n.deadTimer <= 0) this.npcs.splice(i, 1);
        continue;
      }

      const dToPlayer = dist(n.x, n.y, this.player.x, this.player.y);

      if (n.role === 'ped') {
        n.stateTimer -= dt;
        if (n.state === 'flee') {
          n.angle = Math.atan2(n.y - this.player.y, n.x - this.player.x);
          const spd = n.speed * 2.0;
          const res = this.city.resolveCircleCollision(n.x + Math.cos(n.angle) * spd * dt, n.y + Math.sin(n.angle) * spd * dt, n.radius);
          n.x = res.x;
          n.y = res.y;
          n.walkAnim += dt * 14;
          if (n.stateTimer <= 0) n.state = 'wander';
        } else {
          if (n.stateTimer <= 0) {
            n.angle += (Math.random() - 0.5) * 2.2;
            n.stateTimer = 1.5 + Math.random() * 3.5;
          }
          const nx = n.x + Math.cos(n.angle) * n.speed * dt;
          const ny = n.y + Math.sin(n.angle) * n.speed * dt;
          const t = this.city.getTileAt(nx, ny);
          if (t === TILE.BUILDING || t === TILE.WATER || t === TILE.ROAD || t === TILE.RAIL) {
            n.angle += Math.PI * 0.65;
          } else {
            n.x = nx;
            n.y = ny;
            n.walkAnim += dt * 7;
          }
        }
      } else if (n.role === 'cop' || n.role === 'target') {
        const shouldEngage = n.role === 'target' ? dToPlayer < 460 : this.wantedStars > 0 && dToPlayer < 520;
        if (shouldEngage) {
          n.angle = Math.atan2(this.player.y - n.y, this.player.x - n.x);

          // Move closer if far
          if (dToPlayer > 140) {
            const res = this.city.resolveCircleCollision(
              n.x + Math.cos(n.angle) * n.speed * dt,
              n.y + Math.sin(n.angle) * n.speed * dt,
              n.radius
            );
            n.x = res.x;
            n.y = res.y;
            n.walkAnim += dt * 11;
          }

          // Shoot at player
          n.fireCooldown -= dt;
          if (n.fireCooldown <= 0 && dToPlayer < 360) {
            n.fireCooldown = n.role === 'cop' ? 0.72 : 0.65;
            const spread = (Math.random() - 0.5) * 0.18;
            this.projectiles.push(
              new Projectile(
                n.x + Math.cos(n.angle) * 14,
                n.y + Math.sin(n.angle) * 14,
                n.angle + spread,
                740,
                n.role === 'cop' ? 11 : 13,
                390,
                'enemy',
                '#ff6b6b'
              )
            );
            sfx.gunshot('pistol');
          }

          // Arrest ("BUSTED") check if cop stays right next to slow/on-foot player
          if (n.role === 'cop' && dToPlayer < 36 && (!this.player.vehicle || this.player.vehicle.speed < 45)) {
            this.player.bustedTimer += dt;
            if (this.player.bustedTimer > 1.8) {
              this.player.busted = true;
            }
          }
        }
      }
    }

    // Reset busted timer slowly when not surrounded
    if (this.player.bustedTimer > 0) {
      this.player.bustedTimer = Math.max(0, this.player.bustedTimer - dt * 0.6);
    }

    // Keep pedestrian population lively (denser nightlife crowds in Kabukicho/Golden Gai at Night!)
    const isNightlife = this.timeOfDay >= 18.5 || this.timeOfDay < 4.0;
    const targetPeds = isNightlife ? 72 : 52;
    const pedCount = this.npcs.filter((n) => n.role === 'ped').length;
    if (pedCount < targetPeds) {
      let pos = this.city.getRandomSidewalkPos();
      if (isNightlife && Math.random() < 0.65) {
        for (let k = 0; k < 10; k++) {
          const cand = this.city.getRandomSidewalkPos();
          if (cand.x > 27 * TILE_SIZE && cand.x < 72 * TILE_SIZE && cand.y > 14 * TILE_SIZE && cand.y < 60 * TILE_SIZE) {
            pos = cand;
            break;
          }
        }
      }
      if (dist(pos.x, pos.y, this.player.x, this.player.y) > 480) {
        this.npcs.push(new NPC(pos.x, pos.y, 'ped'));
      }
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.prevX = pr.x;
      pr.prevY = pr.y;
      const stepX = pr.vx * dt;
      const stepY = pr.vy * dt;
      pr.x += stepX;
      pr.y += stepY;
      pr.distanceLeft -= Math.hypot(stepX, stepY);

      if (pr.explosive) {
        // Rocket smoke trail puff
        this.spawnParticle(pr.x, pr.y, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, '#e2e8f0', 6, 0.35, 'puff');
      }

      if (pr.distanceLeft <= 0 || this.city.isSolid(pr.x, pr.y)) {
        if (pr.explosive) {
          this.triggerExplosion(pr.x, pr.y, 130, 120);
        } else if (this.city.isSolid(pr.x, pr.y)) {
          this.spawnSparks(pr.x, pr.y, 3);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      let hit = false;

      // Hit vehicles
      for (const v of this.vehicles) {
        if (v.destroyed) continue;
        if (pr.owner === 'player' && v === this.player.vehicle) continue;
        if (dist(pr.x, pr.y, v.x, v.y) < v.radius) {
          v.damage(pr.damage * 0.85, this);
          this.spawnSparks(pr.x, pr.y, 4);
          if (pr.owner === 'player' && v.isPolice) {
            this.addWantedHeat(0.35);
          }
          hit = true;
          break;
        }
      }

      if (!hit && pr.owner === 'player') {
        for (const npc of this.npcs) {
          if (npc.state === 'dead') continue;
          if (dist(pr.x, pr.y, npc.x, npc.y) < npc.radius + 3) {
            npc.takeDamage(pr.damage, this, true);
            hit = true;
            break;
          }
        }
      } else if (!hit && pr.owner === 'enemy') {
        if (dist(pr.x, pr.y, this.player.x, this.player.y) < this.player.radius + 4) {
          this.player.takeDamage(pr.damage);
          this.spawnBlood(this.player.x, this.player.y, 3);
          this.addShake(3);
          hit = true;
        }
      }

      if (hit) {
        if (pr.explosive) {
          this.triggerExplosion(pr.x, pr.y, 130, 120);
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  updatePickups() {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (dist(this.player.x, this.player.y, pk.x, pk.y) < 30) {
        sfx.pickup();
        if (pk.type === 'cash') {
          this.player.cash += pk.value;
          this.spawnFloatingText(pk.x, pk.y - 10, `+$${pk.value}`, '#6ef07c');
        } else if (pk.type === 'medkit') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + pk.value);
          this.spawnFloatingText(pk.x, pk.y - 10, '+HEALTH', '#ff5757');
        } else if (pk.type === 'armor') {
          this.player.armor = Math.min(this.player.maxArmor, this.player.armor + pk.value);
          this.spawnFloatingText(pk.x, pk.y - 10, '+ARMOR', '#5ec2ff');
        } else if (pk.type === 'ammo') {
          this.player.ammo[2] += 45;
          this.player.ammo[3] += 12;
          this.spawnFloatingText(pk.x, pk.y - 10, '+AMMO', '#ffd036');
        }
        this.pickups.splice(i, 1);
      }
    }
  }

  updateServices() {
    if (this.serviceCooldown > 0) return;
    const p = this.player;

    // Pay 'n' Spray garages: drive in with $150 -> full repair + fresh paint + wanted level cleared!
    if (p.vehicle && !p.vehicle.destroyed) {
      for (const g of this.city.garages) {
        if (dist(p.x, p.y, g.x, g.y) < g.radius) {
          const needsService = p.vehicle.hp < p.vehicle.maxHp || this.wantedStars > 0;
          if (needsService && p.cash >= g.cost) {
            p.cash -= g.cost;
            p.vehicle.hp = p.vehicle.maxHp;
            const spec = VEHICLE_TYPES[p.vehicle.typeKey];
            if (spec && spec.colors.length > 1) {
              const others = spec.colors.filter((c) => c !== p.vehicle.color);
              p.vehicle.color = others[Math.floor(Math.random() * others.length)];
            }
            this.clearWanted();
            sfx.spray();
            this.serviceCooldown = 4.0;
            this.showBanner("PAY 'N' SPRAY! WANTED CLEARED", 2.2);
            this.spawnFloatingText(p.x, p.y - 24, `-$${g.cost} REPAIRED`, '#74ccf2');
            for (let i = 0; i < 14; i++) {
              const a = (i / 14) * Math.PI * 2;
              this.spawnParticle(p.x, p.y, Math.cos(a) * 90, Math.sin(a) * 90, '#fff9eb', 10, 0.55, 'puff');
            }
          }
          break;
        }
      }
    }

    // Supply shops: walk in with $120 ONLY when HP/Armor/Ammo actually needs refilling!
    if (!p.vehicle) {
      for (const s of this.city.shops) {
        if (dist(p.x, p.y, s.x, s.y) < s.radius) {
          const needsSupply = p.hp < p.maxHp || p.armor < p.maxArmor || p.ammo[2] < 120 || p.ammo[3] < 32 || p.ammo[4] < 4;
          if (needsSupply && p.cash >= s.cost) {
            p.cash -= s.cost;
            p.hp = p.maxHp;
            p.armor = p.maxArmor;
            p.ammo[2] = Math.max(p.ammo[2], 120) + 60;
            p.ammo[3] = Math.max(p.ammo[3], 32) + 16;
            p.ammo[4] = Math.max(p.ammo[4], 4) + 3;
            sfx.pickup();
            this.serviceCooldown = 4.0;
            this.showBanner('AMMO & ARMOR REFILLED!', 2.0);
            this.spawnFloatingText(p.x, p.y - 24, `-$${s.cost} RESUPPLIED`, '#f7d560');
          }
          break;
        }
      }
    }
  }

  updatePoliceSystem(dt) {
    // Prune destroyed or far-away excess police/abandoned cars so long sessions stay at silky 60 FPS
    if (this.vehicles.length > 64) {
      for (let i = this.vehicles.length - 1; i >= 0 && this.vehicles.length > 56; i--) {
        const v = this.vehicles[i];
        if (v === this.player.vehicle || v.isTank || (v.isHeli && !v.isPolice) || v.missionTarget) continue;
        if ((v.destroyed || v.isPolice) && dist(v.x, v.y, this.player.x, this.player.y) > 1450) {
          this.vehicles.splice(i, 1);
        }
      }
    }

    const stars = this.wantedStars;
    if (stars === 0) return;

    // Activate any nearby idle police cruisers & track active police units
    let activeCruisers = 0;
    let activePoliceHeli = false;
    let closestCopDist = Infinity;
    for (const v of this.vehicles) {
      if ((v.isPolice || v.driver === 'police') && !v.destroyed) {
        const d = dist(v.x, v.y, this.player.x, this.player.y);
        if (v.driver === 'traffic' && d < 780) {
          v.driver = 'police';
          v.sirenOn = true;
        }
        if (v.driver === 'police') {
          if (v.isHeli) activePoliceHeli = true;
          else activeCruisers++;
          closestCopDist = Math.min(closestCopDist, d);
        }
      }
    }

    // ★3+ Wanted Level: Deploy a Police Roadblock Barricade ahead on an arterial road!
    if (stars >= 3 && this.roadblocks.length === 0) {
      for (let attempt = 0; attempt < 25; attempt++) {
        const sp = this.city.getRandomRoadSpawn();
        const d = dist(sp.x, sp.y, this.player.x, this.player.y);
        if (d > 460 && d < 820) {
          const perp = sp.angle + Math.PI / 2;
          this.roadblocks.push({ x: sp.x, y: sp.y, angle: perp });
          for (const side of [-24, 24]) {
            const cx = sp.x + Math.cos(perp) * side;
            const cy = sp.y + Math.sin(perp) * side;
            const cruiser = new Vehicle(cx, cy, perp, stars >= 4 ? 'swat' : 'police');
            cruiser.driver = null;
            cruiser.sirenOn = true;
            this.vehicles.push(cruiser);
          }
          const cop = new NPC(sp.x - Math.cos(sp.angle) * 28, sp.y - Math.sin(sp.angle) * 28, 'cop');
          cop.state = 'chase';
          this.npcs.push(cop);
          this.dialogue.say('police', '全車へ緊急配備！前方の幹線道路に検問バリケードを展開せよ！', 3.6);
          break;
        }
      }
    }

    // ★5 Wanted Level: Dispatch MPD Police Pursuit Helicopter with Sweeping Searchlight!
    if (stars >= 5 && !activePoliceHeli) {
      const ang = Math.random() * Math.PI * 2;
      const hx = clamp(this.player.x + Math.cos(ang) * 680, TILE_SIZE * 2, WORLD_W - TILE_SIZE * 2);
      const hy = clamp(this.player.y + Math.sin(ang) * 680, TILE_SIZE * 2, WORLD_H - TILE_SIZE * 2);
      const chopper = new Vehicle(hx, hy, ang + Math.PI, 'heli');
      chopper.name = '警視庁 追跡ヘリ';
      chopper.isPolice = true;
      chopper.driver = 'police';
      chopper.sirenOn = true;
      chopper.altitude = 74;
      this.vehicles.push(chopper);
      this.showBanner('🚨 ★5 警視庁ヘリコプター出動！！', 2.2);
    }

    // Spawn additional police cruisers (and ★4+ SWAT Armored Vans!) based on wanted stars
    const desiredCruisers = Math.min(6, stars + 1);
    this.policeSpawnTimer -= dt;
    if (activeCruisers < desiredCruisers && this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = stars >= 4 ? 3.8 : 4.5;
      for (let attempt = 0; attempt < 25; attempt++) {
        const sp = this.city.getRandomRoadSpawn();
        const d = dist(sp.x, sp.y, this.player.x, this.player.y);
        if (d > 480 && d < 900) {
          const unitType = stars >= 4 && Math.random() < 0.55 ? 'swat' : 'police';
          const cruiser = new Vehicle(sp.x, sp.y, sp.angle, unitType);
          cruiser.driver = 'police';
          cruiser.sirenOn = true;
          this.vehicles.push(cruiser);
          break;
        }
      }
    }

    // Decay wanted level if player stays away from police
    if (closestCopDist > 420) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedHeat = Math.max(0, this.wantedHeat - dt * 0.35);
        if (this.wantedStars === 0) {
          this.clearWanted();
          this.showBanner('ESCAPED POLICE!', 1.8);
        }
      }
    } else {
      this.wantedCooldown = Math.max(this.wantedCooldown, 8);
    }
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.25, dt);
      pt.vy *= Math.pow(0.25, dt);
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (const s of this.skids) {
      s.alpha = Math.max(0.2, s.alpha - dt * 0.02);
    }
  }

  updateHud() {
    const p = this.player;
    this.hud.cash.textContent = `$${String(Math.floor(p.cash)).padStart(6, '0')}`;
    this.hud.hpFill.style.width = `${clamp((p.hp / p.maxHp) * 100, 0, 100)}%`;
    this.hud.armorFill.style.width = `${clamp((p.armor / p.maxArmor) * 100, 0, 100)}%`;

    const w = p.weapon;
    const ammo = p.ammo[p.weaponIndex];
    this.hud.weaponName.textContent = w.name;
    this.hud.weaponAmmo.textContent = ammo === Infinity ? '∞' : `${ammo}`;

    this.hud.zone.textContent = this.interiors.isInside
      ? this.interiors.active.title
      : this.city.getDistrictName(p.x, p.y);
    if (this.hud.clock) {
      const hr = Math.floor(this.timeOfDay);
      const min = Math.floor((this.timeOfDay - hr) * 60);
      let label = '☀ 昼';
      if (hr >= 19 || hr < 5) label = '🌙 夜';
      else if (hr >= 16) label = '🌇 夕';
      else if (hr < 9) label = '🌅 朝';
      this.hud.clock.textContent = `${label} ${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
    if (this.hud.weather) {
      this.hud.weather.textContent = this.weather === 'rain' ? '🌧 雨' : '☀ 晴れ';
    }

    // Wanted stars
    const stars = this.wantedStars;
    this.hud.stars.forEach((el, idx) => {
      const active = idx < stars;
      el.classList.toggle('active', active);
      el.classList.toggle('flashing', active && stars >= 3);
    });

    // Vehicle HUD
    if (p.vehicle && !this.interiors.isInside) {
      this.hud.vehicleHud.classList.remove('hidden');
      this.hud.vehicleName.textContent = p.vehicle.name;
      this.hud.vehicleSpeed.textContent = Math.round(p.vehicle.speed * 0.34);
      this.hud.carHpFill.style.width = `${clamp((p.vehicle.hp / p.vehicle.maxHp) * 100, 0, 100)}%`;
      if (this.hud.nitroBadge) {
        this.hud.nitroBadge.classList.toggle('hidden', !this.save.unlockedNitro);
        this.hud.nitroBadge.textContent = p.vehicle.nitroActive
          ? '🔥 NITRO BOOSTING!!'
          : this.controlMode === 'pad'
          ? '🔥 NITRO READY [×/A]'
          : '🔥 NITRO READY [Shift]';
      }
    } else {
      this.hud.vehicleHud.classList.add('hidden');
    }

    // Refresh pad status badge when connection state changes
    const pad = this.gamepad.connected;
    if (pad !== this.lastPadConnected) {
      this.lastPadConnected = pad;
      this.setControlMode(this.controlMode);
    }

    let hint = '';
    if (this.ridingTrain) {
      hint = '[E] JR山手線から下車する（新大久保駅・新宿駅に停車）';
    } else if (this.interiors.isInside) {
      hint = this.interiors.active.currentHint || 'WASDで店内移動 / [E]で購入・調べる / EXITマットで外へ出る';
    } else if (p.vehicle && p.vehicle.speed < 70 && !p.vehicle.isTank && !p.vehicle.isHeli) {
      const inGarage = this.city.garages.some((g) => dist(p.x, p.y, g.x, g.y) < g.radius + 14);
      const inMyGarage =
        this.save.ownedSafehouse &&
        dist(p.x, p.y, this.city.safehouseGarageBox.x, this.city.safehouseGarageBox.y) <
          this.city.safehouseGarageBox.radius + 16;
      if (inGarage || inMyGarage) {
        hint = "[E] 車両カスタムガレージを開く（塗装・装甲・エンジン・ニトロ）";
      }
    } else if (!p.vehicle) {
      const nearStation = this.city.trainStations.find((st) => dist(p.x, p.y, st.x, st.y) < 46);
      const nearDoor = this.city.doorways.find((d) => dist(p.x, p.y, d.wx, d.wy) < 42);
      const nearPhone = this.nearestPayphone(40);
      const nearCar = this.vehicles.find((v) => this.isBoardable(v) && dist(p.x, p.y, v.x, v.y) < 72);
      if (nearStation) {
        hint = `[E] ${nearStation.name} からJR山手線に乗車する`;
      } else if (nearDoor) {
        hint =
          this.controlMode === 'pad'
            ? nearDoor.prompt.replace('[E]', '[△/Y]')
            : nearDoor.prompt;
      } else if (nearPhone) {
        hint =
          this.controlMode === 'pad'
            ? `[△/Y] ${nearPhone.ph.label}でミッションを受ける`
            : `[E] ${nearPhone.ph.label}でミッションを受ける`;
      } else if (nearCar) {
        hint = this.controlMode === 'pad' ? `[△/Y] ${nearCar.name} に乗る` : `[E] / [F] ${nearCar.name} に乗る`;
      } else if (!this.missions.active && this.onboarding.done) {
        if (this.turf.canChallengeSecretBoss(this)) {
          hint = '[G] 👑 隠しボス「新宿の影・真宮 零」に挑む！';
        } else {
          const turfZone = this.turf.canStartAt(p.x, p.y, this);
          if (turfZone) {
            hint = `[G] ${turfZone.gang}に縄張り抗争を仕掛ける`;
          }
        }
      }
    }
    if (hint) {
      this.hud.promptHint.textContent = hint;
      this.hud.promptHint.classList.remove('hidden');
    } else {
      this.hud.promptHint.classList.add('hidden');
    }

    // Mission or Turf War panel
    if (this.missions.active) {
      const m = this.missions.active;
      this.hud.missionPanel.classList.remove('hidden');
      this.hud.missionTitle.textContent = m.title;
      this.hud.missionDesc.textContent = m.desc;
      const secs = Math.max(0, Math.ceil(m.timer));
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      this.hud.missionTimer.textContent = `${mm}:${ss}`;
      this.hud.missionTimer.classList.remove('hidden');
    } else if (this.turf.active) {
      const a = this.turf.active;
      const left = a.enemies.filter((e) => e.state !== 'dead').length;
      this.hud.missionPanel.classList.remove('hidden');
      this.hud.missionTitle.textContent = `⚔ 縄張り抗争: ${a.zone.name}（${a.zone.gang}）`;
      this.hud.missionDesc.textContent = `Wave ${a.wave} / 3 — 敵残り ${left} 人${a.boss && a.boss.state !== 'dead' ? `（BOSS: ${a.boss.bossName}）` : ''}`;
      this.hud.missionTimer.classList.add('hidden');
    } else {
      this.hud.missionPanel.classList.add('hidden');
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__gtaWorld = new GameWorld();
});
