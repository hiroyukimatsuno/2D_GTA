// 4-District Greater Shinjuku Turf War & District Boss System (縄張り抗争)
// Conquer Kabukicho, Shin-Okubo, Nishi-Shinjuku, and Shinjuku Ni-chome in 3-wave skirmishes!
import { TILE_SIZE, TURF_ZONES } from './constants.js';
import { NPC, Vehicle, dist } from './entities.js';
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

  canChallengeSecretBoss(world) {
    if (this.active || world.missions.active || world.interiors.isInside) return false;
    return this.conquered.size >= TURF_ZONES.length && !(world.stats && world.stats.secretBossDefeated);
  }

  startSecretBoss(world) {
    if (!this.canChallengeSecretBoss(world)) return false;
    const px = world.player.x;
    const py = world.player.y;
    const enemies = [];
    for (let i = 0; i < 2; i++) {
      const ang = i * Math.PI + 0.6;
      const safe = world.city.resolveCircleCollision(px + Math.cos(ang) * 230, py + Math.sin(ang) * 230, 12);
      const guard = new NPC(safe.x, safe.y, 'target');
      guard.state = 'chase';
      guard.shirtColor = '#2e223d';
      guard.hp = 160;
      guard.maxHp = 160;
      guard.speed = 135;
      world.npcs.push(guard);
      enemies.push(guard);
    }
    const safeBoss = world.city.resolveCircleCollision(px + 260, py - 40, 14);
    const boss = new NPC(safeBoss.x, safeBoss.y, 'target');
    boss.isBoss = true;
    boss.bossName = '新宿の影・真宮 零';
    boss.state = 'chase';
    boss.shirtColor = '#e599f7';
    boss.hp = 550;
    boss.maxHp = 550;
    boss.speed = 142;
    boss.radius = 14;
    world.npcs.push(boss);
    enemies.push(boss);

    this.active = {
      zone: { id: 'secret_boss', name: '最終決戦・大新宿', gang: '新宿の影', reward: 10000 },
      wave: 3,
      isSecretBoss: true,
      enemies,
      boss,
      cx: px,
      cy: py,
      betweenWaveTimer: 0,
    };
    sfx.missionStart();
    if (world.dialogue) {
      world.dialogue.say('shadow', '大新宿の4エリアを制したか…面白い。歌舞伎町の頂点は俺が預かる！', 4.2);
    }
    world.showBanner('👑 隠しボス出現: 新宿の影・真宮 零！！', 2.8);
    return true;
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
    if (world.dialogue) {
      world.dialogue.say('gang', `${zone.name}は俺たち「${zone.gang}」のシマだ！生きて帰れると思うなよ！`, 3.6);
    }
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
      } else if (a.isSecretBoss) {
        // Secret Boss defeated -> $10,000 + Permanent Gold Private Chopper at Safehouse!
        this.active = null;
        world.player.cash += 10000;
        world.player.maxArmor = 200;
        world.player.armor = 200;
        if (world.stats) world.stats.secretBossDefeated = true;
        const heli = new Vehicle(31.8 * TILE_SIZE, 39.2 * TILE_SIZE, 0, 'heli');
        heli.name = '専用ゴールドヘリ MY CHOPPER';
        heli.color = '#e8c15a';
        world.vehicles.push(heli);
        if (world.save) world.save.saveFrom(world);
        sfx.missionComplete();
        if (world.dialogue) {
          world.dialogue.say('shadow', '見事だ…今日からお前が新宿の覇王だ。アジト前の専用ヘリを好きに使うがいい。', 4.6);
        }
        world.showBanner('👑 隠しボス撃破！ +$10,000 ＆ 専用ヘリ解禁！！', 3.6);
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
        if (this.conquered.size >= TURF_ZONES.length && world.dialogue) {
          world.dialogue.say('shadow', '全4エリアを制圧したな… [G] キーで俺「真宮 零」との最終決戦を受けろ！', 4.8);
        }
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
