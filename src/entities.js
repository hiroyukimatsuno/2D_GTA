import { VEHICLE_TYPES, WEAPONS, TILE_SIZE, WORLD_W, WORLD_H } from './constants.js';
import { sfx } from './audio.js';

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.radius = 11;
    this.hp = 100;
    this.maxHp = 100;
    this.armor = 50;
    this.maxArmor = 100;
    this.cash = 500;
    this.vehicle = null;
    this.weaponIndex = 1; // start with Pistol
    this.ammo = WEAPONS.map((w) => w.ammo);
    this.fireCooldown = 0;
    this.muzzleFlash = 0;
    this.walkAnim = 0;
    this.dead = false;
    this.busted = false;
    this.bustedTimer = 0;
  }

  get weapon() {
    return WEAPONS[this.weaponIndex];
  }

  takeDamage(amount) {
    if (this.dead) return;
    let remaining = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining * 0.7);
      this.armor = Math.max(0, this.armor - absorbed);
      remaining -= absorbed;
    }
    this.hp = Math.max(0, this.hp - remaining);
    if (this.hp <= 0) {
      this.dead = true;
    }
  }
}

export class Vehicle {
  constructor(x, y, angle, typeKey = 'sedan') {
    const spec = VEHICLE_TYPES[typeKey] || VEHICLE_TYPES.sedan;
    this.typeKey = typeKey;
    this.name = spec.name;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = angle;
    this.width = spec.width;
    this.length = spec.length;
    this.radius = Math.max(spec.width, spec.length) * 0.42;
    this.maxSpeed = spec.maxSpeed;
    this.accel = spec.accel;
    this.brake = spec.brake;
    this.reverseMax = spec.reverseMax;
    this.turnRate = spec.turnRate;
    this.driftGrip = spec.driftGrip;
    this.normalGrip = spec.normalGrip;
    this.hp = spec.hp;
    this.maxHp = spec.hp;
    this.mass = spec.mass;
    this.color = spec.colors[Math.floor(Math.random() * spec.colors.length)];
    this.isPolice = !!spec.isPolice;
    this.isSwat = !!spec.isSwat;
    this.isBike = !!spec.isBike;
    this.isTaxi = !!spec.isTaxi;
    this.isTank = !!spec.isTank;
    this.isHeli = !!spec.isHeli;
    this.isAmbulance = !!spec.isAmbulance;
    this.isFiretruck = !!spec.isFiretruck;

    this.driver = null; // 'player' | 'traffic' | 'police' | 'racer' | 'emergency' | 'mission' | null
    this.racerCp = 0;
    this.racerLapDone = false;
    this.emergencyTarget = null;
    this.emergencyTimer = 0;
    this.sprayTimer = 0;
    this.armorLv = 0;
    this.engineLv = 0;
    this.sirenOn = false;
    this.sirenPhase = Math.random() * Math.PI * 2;
    this.braking = false;
    this.drifting = false;
    this.nitroActive = false;
    this.nitroFlameTimer = 0;
    this.leanAngle = 0;
    this.steerAngle = 0;
    this.turretAngle = angle;
    this.weaponCooldown = 0;
    this.altitude = 0; // 0 on ground, up to 64 in flight for Helicopter!
    this.rotorAngle = Math.random() * Math.PI * 2;
    this.destroyed = false;
    this.burnTimer = 0;
    this.smokeTimer = 0;
    this.skidTimer = 0;
    this.aiTurnCooldown = 0;
    this.aiTargetAngle = angle;
    this.missionTarget = false;
    this.dismountedCop = false;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  applyDriving(dt, throttle, steer, handbrake, world, nitro = false) {
    this.nitroActive = false;
    if (this.destroyed) {
      this.vx *= Math.pow(0.05, dt);
      this.vy *= Math.pow(0.05, dt);
      this.altitude = Math.max(0, this.altitude - 90 * dt);
      return;
    }

    if (this.weaponCooldown > 0) this.weaponCooldown -= dt;

    // Helicopter smooth 3D flight physics (flies freely over buildings once airborne!)
    if (this.isHeli) {
      const targetAlt = this.driver === 'police' ? 74 : this.driver ? 64 : 0;
      this.altitude += (targetAlt - this.altitude) * Math.min(1, dt * 3.2);
      const spinRate = this.driver ? 22 : this.altitude > 2 ? 12 : 0;
      this.rotorAngle += spinRate * dt;

      if (this.driver) {
        this.angle += steer * this.turnRate * dt;
        const heliNitro = nitro && throttle > 0 ? 1.32 : 1.0;
        if (heliNitro > 1) this.nitroActive = true;
        const thrust = throttle * this.accel * heliNitro;
        this.vx += Math.cos(this.angle) * thrust * dt;
        this.vy += Math.sin(this.angle) * thrust * dt;
        const maxSpd = this.maxSpeed * (heliNitro > 1 ? 1.18 : 1.0);
        const spd = Math.hypot(this.vx, this.vy);
        if (spd > maxSpd) {
          this.vx = (this.vx / spd) * maxSpd;
          this.vy = (this.vy / spd) * maxSpd;
        }
        // Gentle air drag & hover stabilization
        const drag = handbrake ? 0.08 : 0.35;
        this.vx *= Math.pow(drag, dt);
        this.vy *= Math.pow(drag, dt);
      } else {
        this.vx *= Math.pow(0.05, dt);
        this.vy *= Math.pow(0.05, dt);
      }
      return;
    }

    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);

    // Decompose velocity into forward & lateral components
    let fwd = this.vx * cos + this.vy * sin;
    let lat = -this.vx * sin + this.vy * cos;

    const useNitro = nitro && throttle > 0 && !this.isTank;
    if (useNitro) this.nitroActive = true;
    const nLv = world && world.save ? Math.max(1, world.save.nitroLevel || 1) : 1;
    const effAccel = useNitro ? this.accel * (1.7 + nLv * 0.18) : this.accel;
    const effMaxSpeed = useNitro ? this.maxSpeed * (1.2 + nLv * 0.08) : this.maxSpeed;

    this.braking = false;
    if (throttle > 0) {
      if (fwd < -15) {
        fwd += this.brake * dt;
        this.braking = true;
      } else {
        fwd += effAccel * throttle * dt;
      }
    } else if (throttle < 0) {
      if (fwd > 15) {
        fwd -= this.brake * dt;
        this.braking = true;
      } else {
        fwd += this.accel * 0.65 * throttle * dt;
      }
    } else {
      // Natural rolling resistance
      fwd *= Math.pow(0.32, dt);
    }

    if (handbrake) {
      fwd *= Math.pow(0.22, dt);
      this.braking = true;
    }

    fwd = clamp(fwd, -this.reverseMax, effMaxSpeed);

    // Speed-sensitive steering & smooth motorcycle lean
    this.steerAngle += (steer * 0.48 - this.steerAngle) * Math.min(1, dt * 14);
    const speedFactor = clamp(Math.abs(fwd) / 140, 0, 1);
    const targetLean = this.isBike ? steer * speedFactor * 0.36 : 0;
    this.leanAngle += (targetLean - this.leanAngle) * Math.min(1, dt * 12);

    const dirSign = fwd >= -5 ? 1 : -1;
    const turnBoost = handbrake ? 1.38 : 1.0;
    this.angle += steer * this.turnRate * turnBoost * speedFactor * dirSign * dt;

    // Lateral grip (lower when handbraking OR on wet rain-slick Shinjuku asphalt => juicy drift!)
    const rainSlip = world && world.weather === 'rain' ? 0.76 : 1.0;
    const grip = (handbrake ? this.driftGrip : this.normalGrip) * rainSlip;
    lat *= Math.exp(-grip * dt);

    // Recombine into world velocity
    const nCos = Math.cos(this.angle);
    const nSin = Math.sin(this.angle);
    this.vx = nCos * fwd - nSin * lat;
    this.vy = nSin * fwd + nCos * lat;

    // Nitro exhaust afterburner flame puffs!
    if (this.nitroActive && world) {
      this.nitroFlameTimer -= dt;
      if (this.nitroFlameTimer <= 0) {
        this.nitroFlameTimer = 0.035;
        const rearX = this.x - nCos * (this.length * 0.52);
        const rearY = this.y - nSin * (this.length * 0.52);
        const flameCol = Math.random() < 0.55 ? '#66e0ff' : '#ffd43b';
        world.spawnParticle(
          rearX + (Math.random() - 0.5) * 6,
          rearY + (Math.random() - 0.5) * 6,
          -nCos * 110 + (Math.random() - 0.5) * 28,
          -nSin * 110 + (Math.random() - 0.5) * 28,
          flameCol,
          6.5 + Math.random() * 4,
          0.22,
          'puff'
        );
        if (this.driver === 'player' && Math.random() < 0.32) {
          sfx.nitro();
        }
      }
    }

    // Drift skid marks & rain water-spray / smoke puffs
    this.drifting = Math.abs(lat) > 55 || (handbrake && Math.abs(fwd) > 130);
    if (this.drifting && world) {
      this.skidTimer -= dt;
      if (this.skidTimer <= 0) {
        this.skidTimer = 0.03;
        const rearX = this.x - nCos * (this.length * 0.34);
        const rearY = this.y - nSin * (this.length * 0.34);
        if (this.isBike) {
          world.addSkid(rearX, rearY, this.angle);
        } else {
          const offX = -nSin * (this.width * 0.34);
          const offY = nCos * (this.width * 0.34);
          world.addSkid(rearX + offX, rearY + offY, this.angle);
          world.addSkid(rearX - offX, rearY - offY, this.angle);
        }
        const puffCol = world.weather === 'rain' ? '#cceeff' : '#fff9eb';
        world.spawnParticle(
          rearX + (Math.random() - 0.5) * 10,
          rearY + (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 35,
          (Math.random() - 0.5) * 35,
          puffCol,
          (this.isBike ? 5.5 : 7) + Math.random() * 4.5,
          0.38,
          'puff'
        );
        if (this.driver === 'player' && Math.random() < 0.35) {
          sfx.skid();
        }
      }
    }
  }

  updatePhysics(dt, city, world) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Airborne helicopters fly freely OVER buildings (only clamped to world edges!)
    if (this.isHeli && this.altitude > 18) {
      this.x = clamp(this.x, TILE_SIZE, WORLD_W - TILE_SIZE);
      this.y = clamp(this.y, TILE_SIZE, WORLD_H - TILE_SIZE);
    } else {
      // Building & boundary collision
      const res = city.resolveCircleCollision(this.x, this.y, this.radius);
      if (res.hit) {
        const impactSpeed = this.speed;
        this.x = res.x;
        this.y = res.y;
        this.vx *= -0.28;
        this.vy *= -0.28;

        if (impactSpeed > 150 && !this.destroyed && !this.isTank) {
          const dmg = (impactSpeed - 120) * 0.14;
          this.damage(dmg, world);
          if (this.driver === 'player') {
            sfx.crash(clamp(impactSpeed / 500, 0.2, 1));
            world.addShake(clamp(impactSpeed / 45, 2, 9));
          }
          world.spawnSparks(this.x, this.y, 7);
        }
      }
    }

    if (this.sirenOn && !this.destroyed) {
      this.sirenPhase += dt * 11;
    }

    // Smoke & fire when heavily damaged
    if (!this.destroyed && this.hp < this.maxHp * 0.38) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = this.hp < this.maxHp * 0.18 ? 0.05 : 0.11;
        const hoodX = this.x + Math.cos(this.angle) * (this.length * 0.32);
        const hoodY = this.y + Math.sin(this.angle) * (this.length * 0.32);
        const isFire = this.hp < this.maxHp * 0.18;
        world.spawnParticle(
          hoodX + (Math.random() - 0.5) * 8,
          hoodY + (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 25,
          -20 - Math.random() * 25,
          isFire ? '#ff922b' : '#cbd5e1',
          isFire ? 8 : 10,
          0.55,
          'puff'
        );
      }
      if (this.hp <= 0) {
        this.explode(world);
      }
    }
  }

  damage(amount, world) {
    if (this.destroyed) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.explode(world);
    }
  }

  explode(world) {
    if (this.destroyed) return;
    this.destroyed = true;
    this.sirenOn = false;
    this.driver = null;
    world.triggerExplosion(this.x, this.y, 125, 95, this);
  }
}

export class NPC {
  constructor(x, y, role = 'ped') {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = Math.random() * Math.PI * 2;
    this.radius = 10;
    this.role = role; // 'ped' | 'cop' | 'target'
    this.hp = role === 'cop' ? 75 : role === 'target' ? 110 : 45;
    this.maxHp = this.hp;
    this.speed = role === 'cop' ? 132 : role === 'target' ? 115 : 62;
    this.state = 'wander'; // 'wander' | 'flee' | 'chase' | 'dead'
    this.stateTimer = 1 + Math.random() * 3;
    this.fireCooldown = 0.5 + Math.random() * 0.6;
    this.walkAnim = Math.random() * 10;
    this.deadTimer = 0;
    this.isBoss = false;
    this.bossName = '';

    const pedShirts = ['#c9645b', '#569c6d', '#5484b5', '#d9984a', '#8c6fa1', '#4d949e', '#cc7894', '#dcd5c7'];
    this.shirtColor =
      role === 'cop' ? '#36588c' : role === 'target' ? '#b84242' : pedShirts[Math.floor(Math.random() * pedShirts.length)];
    this.skinColor = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac'][Math.floor(Math.random() * 4)];
  }

  takeDamage(amount, world, fromPlayer = true) {
    if (this.state === 'dead') return;
    this.hp -= amount;
    world.spawnBlood(this.x, this.y, 5);

    if (this.hp <= 0) {
      this.state = 'dead';
      this.deadTimer = 14;
      world.spawnBlood(this.x, this.y, 12);

      // Drop cash pickup
      const cashAmt = this.role === 'target' ? 250 : this.role === 'cop' ? 80 : 25 + Math.floor(Math.random() * 45);
      world.spawnPickup(this.x, this.y, 'cash', cashAmt);

      if (fromPlayer) {
        if (this.role === 'cop') {
          world.addWantedHeat(2.0);
        } else if (this.role === 'ped') {
          world.addWantedHeat(0.95);
        } else if (this.role === 'target') {
          world.addWantedHeat(0.6);
        }
      }
    } else if (this.role === 'ped') {
      this.state = 'flee';
      this.stateTimer = 5;
    }
  }
}

export class Projectile {
  constructor(x, y, angle, speed, damage, range, owner, color = '#ffe066', explosive = false) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.damage = damage;
    this.distanceLeft = range;
    this.owner = owner; // 'player' | 'enemy'
    this.color = color;
    this.explosive = explosive;
    this.alive = true;
  }
}
