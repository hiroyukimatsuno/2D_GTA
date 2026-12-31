// 4-District Greater Shinjuku Turf War & District Boss System (縄張り抗争)
// Conquer Kabukicho, Shin-Okubo, Nishi-Shinjuku, and Shinjuku Ni-chome in 3-wave skirmishes!
import { TILE_SIZE, TURF_ZONES } from './constants.js';
import { NPC, dist } from './entities.js';
import { sfx } from './audio.js';

export class TurfManager {
  constructor() {
    this.conquered = new Set(); // turf IDs owned by player
    this.active = null; // { zone, wave, enemies: NPC[], boss: NPC|null, cx, cy }
  }

  getZoneAt(x, y) {
    const c = Math.floor(x / TILE_SIZE);
    const r = Math.floor(y / TILE_SIZE);
    return TURF_ZONES.find((z) => c >= z.x1 && c <= z.x2 && r >= z.y1 && r <= z.y2) || null;
  }

  canStartAt(x, y, world) {
    if (this.active || world.missions.active || world.interiors.isInside) return null;
    const z = this.getZoneAt(x, y);
    if (!z || this.conquered.has(z.id)) return null;
    return z;
  }

  startTurfWar(zone, world) {
    if (this.active || !zone || this.conquered.has(zone.id)) return false;
    this.active = {
      zone,
      wave: 1,
      enemies: [],
      boss: null,
      cx: world.player.x,
      cy: world.player.y,
      betweenWaveTimer: 0,
    };
    this.spawnWave(1, world);
    sfx.missionStart();
    world.showBanner(`⚔ 縄張り抗争開始！${zone.gang}（Wave 1/3）`, 2.4);
    return true;
  }

  spawnWave(wave, world) {
    const a = this.active;
    if (!a) return;
    a.wave = wave;
    a.enemies = [];
    a.boss = null;

    const count = wave === 1 ? 3 : wave === 2 ? 4 : 3;
    const px = world.player.x;
    const py = world.player.y;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const rad = 240 + Math.random() * 90;
      const sx = px + Math.cos(ang) * rad;
      const sy = py + Math.sin(ang) * rad;
      const safe = world.city.resolveCircleCollision(sx, sy, 12);
      const npc = new NPC(safe.x, safe.y, 'target');
      npc.state = 'chase';
      npc.shirtColor = a.zone.color;
      npc.hp = wave === 1 ? 85 : wave === 2 ? 105 : 120;
      npc.maxHp = npc.hp;
      npc.speed = 122 + wave * 6;
      world.npcs.push(npc);
      a.enemies.push(npc);
    }

    // Wave 3 spawns the District Boss!
    if (wave === 3) {
      const ang = Math.random() * Math.PI * 2;
      const safe = world.city.resolveCircleCollision(px + Math.cos(ang) * 290, py + Math.sin(ang) * 290, 14);
      const boss = new NPC(safe.x, safe.y, 'target');
      boss.isBoss = true;
      boss.bossName = a.zone.bossName;
      boss.state = 'chase';
      boss.shirtColor = '#f7d560';
      boss.hp = 320;
      boss.maxHp = 320;
      boss.speed = 136;
      boss.radius = 13;
      world.npcs.push(boss);
      a.enemies.push(boss);
      a.boss = boss;
      world.showBanner(`🔥 BOSS出現: ${a.zone.bossName}！`, 2.4);
    }
  }

  getObjectivePos() {
    if (!this.active) return null;
    if (this.active.boss && this.active.boss.state !== 'dead') {
      return { x: this.active.boss.x, y: this.active.boss.y, color: '#ff922b' };
    }
    const alive = this.active.enemies.find((e) => e.state !== 'dead');
    return alive ? { x: alive.x, y: alive.y, color: '#ff595e' } : null;
  }

  update(dt, world) {
    const a = this.active;
    if (!a) return;

    // Fleeing too far (>950px) cancels the turf war
    if (dist(world.player.x, world.player.y, a.cx, a.cy) > 950) {
      this.cancel(world, '抗争エリアから離脱しました');
      return;
    }

    if (a.betweenWaveTimer > 0) {
      a.betweenWaveTimer -= dt;
      if (a.betweenWaveTimer <= 0) {
        this.spawnWave(a.wave + 1, world);
      }
      return;
    }

    const aliveCount = a.enemies.filter((e) => e.state !== 'dead').length;
    if (aliveCount === 0) {
      if (a.wave < 3) {
        a.betweenWaveTimer = 2.0;
        sfx.pickup();
        world.showBanner(`Wave ${a.wave} クリア！次の増援が来る…`, 1.8);
      } else {
        // Territory conquered!
        const z = a.zone;
        this.conquered.add(z.id);
        this.active = null;
        world.player.cash += z.reward;
        world.player.maxArmor = Math.min(180, world.player.maxArmor + 15);
        world.player.armor = world.player.maxArmor;
        if (world.save) world.save.saveFrom(world);
        sfx.missionComplete();
        world.showBanner(`🏆 ${z.name} 制圧！ +$${z.reward} ＆ 最大アーマーUP！`, 3.2);
        world.spawnFloatingText(world.player.x, world.player.y - 26, `+$${z.reward} 縄張り獲得`, '#6ef07c');
      }
    }
  }

  cancel(world, reason) {
    if (!this.active) return;
    for (const e of this.active.enemies) {
      if (e.state !== 'dead') e.role = 'ped';
    }
    this.active = null;
    if (reason) world.showBanner(reason, 1.8);
  }
}
