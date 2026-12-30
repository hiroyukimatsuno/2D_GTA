// Enterable 3/4 Zelda-Diorama Building Interiors Engine
// Supports 5 iconic Shinjuku interiors:
//   1. donki      : ドン・キホーテ 武装＆ニトロチューン店
//   2. bank       : 新宿中央銀行（警備員＋破壊可能な大金庫＋金塊強奪！）
//   3. ramen_bar  : ゴールデン街「BAR 琥珀・博多ラーメン」（最大HP強化＋裏情報）
//   4. safehouse  : 歌舞伎町ペントハウス（物件購入 $3,000 → ベッドでセーブ＆手配消し・無料武器庫）
//   5. casino     : 歌舞伎町 裏カジノ（ハイ＆ロー・ネオンスロットマシン！）

import { sfx } from './audio.js';
import { clamp, dist } from './entities.js';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export class InteriorManager {
  constructor() {
    this.active = null; // current room state when inside a building
    this.savedStreetPos = null;
    this.interactCooldown = 0;
  }

  get isInside() {
    return this.active !== null;
  }

  enter(doorway, world) {
    if (world.player.vehicle) return false;
    // Buildings are not a safe zone: you cannot duck inside while the police are after you.
    if (world.wantedStars > 0) {
      world.showBanner('🚨 手配中は入店できません！警察を振り切ってから', 1.8);
      return false;
    }
    this.savedStreetPos = { x: doorway.wx, y: doorway.wy + 20 };
    this.interactCooldown = 0;
    this.active = this.buildRoom(doorway.id, world);
    sfx.door();
    world.showBanner(this.active.title, 1.8);
    return true;
  }

  exit(world) {
    if (!this.active) return;
    const bankLooted = this.active.id === 'bank' && this.active.lootedAmount > 0;
    if (this.savedStreetPos) {
      world.player.x = this.savedStreetPos.x;
      world.player.y = this.savedStreetPos.y;
    }
    this.active = null;
    sfx.door();

    if (bankLooted) {
      world.setMinWantedStars(3);
      world.showBanner('🚨 銀行強盗発覚！警視庁包囲網を突破せよ！', 2.6);
      // Also advance active Bank Heist mission if currently on Stage 1!
      if (world.missions.active && world.missions.active.type === 'heist' && world.missions.active.stage === 1) {
        const m = world.missions.active;
        m.stage = 2;
        m.targetX = m.hideoutX;
        m.targetY = m.hideoutY;
        m.desc = 'Step 2/2: 警視庁の追跡を振り切り、ゴールデン街の隠れ家へ逃げ込め！';
      }
    }
  }

  buildRoom(id, world) {
    const base = {
      id,
      w: 520,
      h: 360,
      px: 260,
      py: 305, // start near bottom exit mat
      exitX: 260,
      exitY: 332,
      obstacles: [],
      stations: [],
      guards: [],
      bullets: [],
      vaultHp: 120,
      vaultOpen: false,
      lootedAmount: 0,
      lootStacks: [],
      slotMsg: '',
    };

    if (id === 'donki') {
      return {
        ...base,
        title: '🛍 ドン・キホーテ 歌舞伎町武装フロア',
        floorCol: '#f2e8cf',
        floorTileCol: '#e6d8b8',
        wallCol: '#f7d774',
        wallTrim: '#d98a2b',
        obstacles: [
          { x: 60, y: 72, w: 400, h: 36, col: '#b8763e', label: 'DON QUIJOTE COUNTER' },
        ],
        stations: [
          { id: 'armor', x: 115, y: 155, cost: 80, color: '#69c2eb', title: '強化防弾チョッキ', sub: '$80 (アーマー全快+上限UP)' },
          { id: 'ammo', x: 215, y: 155, cost: 100, color: '#f7d560', title: '弾薬フルパック', sub: '$100 (SMG+SG 大量補給)' },
          { id: 'rpg', x: 315, y: 155, cost: 200, color: '#ff922b', title: 'RPGロケット弾×5', sub: '$200 (重火器補充)' },
          {
            id: 'nitro',
            x: 415,
            y: 155,
            cost: 800,
            color: '#69f082',
            title: world.save.unlockedNitro ? 'ニトロ装着済' : 'カスタムニトロ権',
            sub: world.save.unlockedNitro ? 'Shift/×で加速可能' : '$800 (全車Shiftブースト解禁!)',
          },
        ],
      };
    }

    if (id === 'ramen_bar') {
      return {
        ...base,
        w: 440,
        h: 320,
        px: 220,
        py: 268,
        exitX: 220,
        exitY: 294,
        title: '🍜 ゴールデン街「BAR 琥珀・博多ラーメン」',
        floorCol: '#cfa97e',
        floorTileCol: '#bf9669',
        wallCol: '#7a5236',
        wallTrim: '#b84b44',
        obstacles: [
          { x: 65, y: 78, w: 310, h: 38, col: '#8c532b', label: '木製カウンター' },
        ],
        stations: [
          { id: 'ramen', x: 145, y: 152, cost: 40, color: '#ff8787', title: '特製豚骨ラーメン', sub: '$40 (HP全快 + 最大HP+15!)' },
          { id: 'whisky', x: 295, y: 152, cost: 80, color: '#f7d560', title: '琥珀ウイスキー＆裏情報', sub: '$80 (小さな隠し金の場所を教わる)' },
        ],
      };
    }

    if (id === 'safehouse') {
      const owned = world.save.ownedSafehouse;
      return {
        ...base,
        w: 480,
        h: 340,
        px: 240,
        py: 285,
        exitX: 240,
        exitY: 312,
        title: owned ? '🏠 歌舞伎町ペントハウス（マイアジト）' : '🏠 歌舞伎町ペントハウス（売物件 $2,500）',
        floorCol: '#e5dccb',
        floorTileCol: '#d8ccb6',
        wallCol: '#526882',
        wallTrim: '#8aa4c2',
        obstacles: [
          { x: 52, y: 66, w: 120, h: 68, col: '#4a6fa5', label: 'KING BED' },
          { x: 318, y: 66, w: 110, h: 42, col: '#4f5d73', label: 'WEAPON LOCKER' },
        ],
        stations: owned
          ? [
              { id: 'sleep_save', x: 112, y: 164, cost: 0, color: '#69f082', title: 'ベッドで休息＆セーブ', sub: '無料 (HP全快・手配度消去・保存)' },
              { id: 'free_armory', x: 372, y: 145, cost: 0, color: '#f7d560', title: '専用武器ロッカー', sub: '無料 (全武器・アーマー補給!)' },
            ]
          : [
              { id: 'buy_safehouse', x: 240, y: 175, cost: 2500, color: '#69f082', title: 'このアジトを購入する', sub: '$2,500 (セーブ・無料武器庫・専用ガレージ解禁!)' },
            ],
      };
    }

    if (id === 'casino') {
      return {
        ...base,
        w: 500,
        h: 350,
        px: 250,
        py: 295,
        exitX: 250,
        exitY: 322,
        title: '🎰 歌舞伎町 裏カジノ「CLUB SEVEN」',
        floorCol: '#382a4a',
        floorTileCol: '#2e223d',
        wallCol: '#563975',
        wallTrim: '#e599f7',
        obstacles: [
          { x: 70, y: 66, w: 360, h: 36, col: '#703b8c', label: 'NEON SLOTS & VIP TABLE' },
        ],
        stations: [
          { id: 'slot_100', x: 140, y: 155, cost: 100, color: '#f7d560', title: 'ネオンスロット ($100)', sub: '当たり $200 / 777で $800' },
          { id: 'slot_500', x: 250, y: 155, cost: 500, color: '#e599f7', title: 'VIP ハイローラー ($500)', sub: '当たり $1,000 / 777で $4,000' },
          { id: 'batting', x: 365, y: 155, cost: 50, color: '#74ccf2', title: 'ホームラン賭け ($50)', sub: '当たれば $100 ＋ アーマー全快' },
        ],
      };
    }

    // id === 'bank': 新宿中央銀行 ロビー＆大金庫室
    // After a robbery the vault stays empty until it is restocked (real-time cooldown, persisted in the save).
    const restockMs = (world.save.bankRestockAt || 0) - Date.now();
    if (restockMs > 0) {
      const mins = Math.ceil(restockMs / 60000);
      return {
        ...base,
        w: 560,
        h: 400,
        px: 280,
        py: 345,
        exitX: 280,
        exitY: 374,
        title: '🏦 新宿中央銀行 本店ロビー（金庫は空）',
        floorCol: '#eef2f6',
        floorTileCol: '#dfe6ee',
        wallCol: '#4c6582',
        wallTrim: '#9bb5d1',
        obstacles: [
          { x: 50, y: 155, w: 155, h: 28, col: '#7b8fa6', label: '窓口カウンター' },
          { x: 355, y: 155, w: 155, h: 28, col: '#7b8fa6', label: '窓口カウンター' },
        ],
        vaultOpen: true,
        lootStacks: [],
        stations: [],
        slotMsg: `金庫は空っぽだ。現金の再補充まであと約${mins}分`,
      };
    }
    return {
      ...base,
      w: 560,
      h: 400,
      px: 280,
      py: 345,
      exitX: 280,
      exitY: 374,
      title: '🏦 新宿中央銀行 本店ロビー',
      floorCol: '#eef2f6',
      floorTileCol: '#dfe6ee',
      wallCol: '#4c6582',
      wallTrim: '#9bb5d1',
      obstacles: [
        { x: 50, y: 155, w: 155, h: 28, col: '#7b8fa6', label: '窓口カウンター' },
        { x: 355, y: 155, w: 155, h: 28, col: '#7b8fa6', label: '窓口カウンター' },
      ],
      guards: [
        { x: 145, y: 125, hp: 65, maxHp: 65, angle: Math.PI / 2, cd: 0.9 },
        { x: 415, y: 125, hp: 65, maxHp: 65, angle: Math.PI / 2, cd: 1.1 },
      ],
      lootStacks: [
        { x: 235, y: 68, value: 900, taken: false },
        { x: 280, y: 62, value: 1000, taken: false },
        { x: 325, y: 68, value: 900, taken: false },
      ],
      stations: [
        { id: 'crack_vault', x: 280, y: 132, cost: 0, color: '#ff922b', title: '大金庫扉（射撃またはEで破壊!）', sub: '金庫の奥に現金＆金塊 $2,800!' },
      ],
    };
  }

  update(dt, world, input) {
    const r = this.active;
    if (!r) return;
    if (this.interactCooldown > 0) this.interactCooldown -= dt;

    const p = world.player;
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.muzzleFlash > 0) p.muzzleFlash -= dt;

    // 1. Move player inside room
    const spd = input.sprint ? 210 : 150;
    const len = Math.hypot(input.ix, input.iy);
    if (len > 0.05) {
      const mx = (input.ix / len) * spd * Math.min(1, len);
      const my = (input.iy / len) * spd * Math.min(1, len);
      let nx = clamp(r.px + mx * dt, 34, r.w - 34);
      let ny = clamp(r.py + my * dt, 44, r.h - 22);

      // Keep out of locked vault area (top center of bank) until vaultOpen!
      if (r.id === 'bank' && !r.vaultOpen && ny < 118) {
        ny = 118;
      }

      // Collide with counter obstacles
      for (const ob of r.obstacles) {
        if (nx > ob.x - 12 && nx < ob.x + ob.w + 12 && ny > ob.y - 10 && ny < ob.y + ob.h + 12) {
          if (r.py <= ob.y - 10) ny = ob.y - 10;
          else if (r.py >= ob.y + ob.h + 12) ny = ob.y + ob.h + 12;
          else if (r.px <= ob.x - 12) nx = ob.x - 12;
          else nx = ob.x + ob.w + 12;
        }
      }

      r.px = nx;
      r.py = ny;
      p.walkAnim += dt * 11;
      if (!input.aimAngleSet) {
        p.angle = Math.atan2(my, mx);
      }
    }

    if (input.aimAngle !== null) {
      p.angle = input.aimAngle;
    }

    // 2. Shooting inside (useful for robbing Shinjuku Bank!)
    if (input.shoot && p.fireCooldown <= 0) {
      const w = p.weapon;
      p.fireCooldown = w.fireRate;
      if (!w.melee) p.muzzleFlash = 0.07;
      if (p.ammo[p.weaponIndex] !== Infinity && p.ammo[p.weaponIndex] > 0) {
        p.ammo[p.weaponIndex]--;
      }
      sfx.gunshot(w.id);
      if (w.melee) {
        if (r.id === 'bank' && !r.vaultOpen && dist(r.px, r.py, 280, 118) < 42) {
          r.vaultHp -= 30;
          this.checkVaultBreak(r, world);
        }
      } else {
        for (let i = 0; i < w.pellets; i++) {
          const ang = p.angle + (Math.random() - 0.5) * w.spread;
          r.bullets.push({
            x: r.px + Math.cos(ang) * 14,
            y: r.py + Math.sin(ang) * 14,
            vx: Math.cos(ang) * 760,
            vy: Math.sin(ang) * 760,
            dmg: w.damage,
            owner: 'player',
          });
        }
      }
    }

    // 3. Update indoor bullets & bank guards
    for (let i = r.bullets.length - 1; i >= 0; i--) {
      const b = r.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < 16 || b.x > r.w - 16 || b.y < 16 || b.y > r.h - 16) {
        // Hit bank vault door at top center!
        if (r.id === 'bank' && !r.vaultOpen && b.owner === 'player' && b.y < 118 && Math.abs(b.x - 280) < 48) {
          r.vaultHp -= b.dmg;
          this.checkVaultBreak(r, world);
        }
        r.bullets.splice(i, 1);
        continue;
      }
      if (r.id === 'bank' && !r.vaultOpen && b.owner === 'player' && b.y < 114 && Math.abs(b.x - 280) < 48) {
        r.vaultHp -= b.dmg;
        this.checkVaultBreak(r, world);
        r.bullets.splice(i, 1);
        continue;
      }

      let removed = false;
      if (b.owner === 'player') {
        for (const g of r.guards) {
          if (g.hp > 0 && dist(b.x, b.y, g.x, g.y) < 16) {
            g.hp -= b.dmg;
            r.lootedAmount = Math.max(r.lootedAmount, 1); // alerts police on exit
            removed = true;
            break;
          }
        }
      } else if (dist(b.x, b.y, r.px, r.py) < 14) {
        p.takeDamage(b.dmg);
        removed = true;
      }
      if (removed) r.bullets.splice(i, 1);
    }

    // Bank guards engage if player attacks vault or guards!
    if (r.id === 'bank' && (r.vaultHp < 120 || r.lootedAmount > 0)) {
      for (const g of r.guards) {
        if (g.hp <= 0) continue;
        g.angle = Math.atan2(r.py - g.y, r.px - g.x);
        g.cd -= dt;
        if (g.cd <= 0) {
          g.cd = 0.85;
          r.bullets.push({
            x: g.x,
            y: g.y,
            vx: Math.cos(g.angle) * 520,
            vy: Math.sin(g.angle) * 520,
            dmg: 9,
            owner: 'guard',
          });
          sfx.gunshot('pistol');
        }
      }
    }

    // Pick up gold/cash bars inside opened bank vault!
    if (r.id === 'bank' && r.vaultOpen) {
      for (const st of r.lootStacks) {
        if (!st.taken && dist(r.px, r.py, st.x, st.y) < 28) {
          st.taken = true;
          p.cash += st.value;
          r.lootedAmount += st.value;
          // Vault restocks 8 real-time minutes after the first bar is taken
          if (!world.save.bankRestockAt || world.save.bankRestockAt < Date.now()) {
            world.save.bankRestockAt = Date.now() + 8 * 60 * 1000;
          }
          sfx.pickup();
          world.showBanner(`💰 金庫から +$${st.value} 強奪！出口へ急げ！`, 1.8);
        }
      }
    }

    // 4. Station interaction (press E/F/Enter/Space or click action)
    let nearHint = '';
    if (dist(r.px, r.py, r.exitX, r.exitY) < 28) {
      nearHint = '[E] 外の新宿ストリートへ出る';
      if (input.justInteract) {
        this.exit(world);
        return;
      }
    } else {
      for (const st of r.stations) {
        if (dist(r.px, r.py, st.x, st.y) < 34) {
          nearHint = `[E] ${st.title} — ${st.sub}`;
          if (input.justInteract && this.interactCooldown <= 0) {
            this.triggerStation(st, r, world);
            this.interactCooldown = 0.35;
          }
          break;
        }
      }
    }
    r.currentHint = nearHint;
  }

  checkVaultBreak(r, world) {
    if (r.vaultHp <= 0 && !r.vaultOpen) {
      r.vaultOpen = true;
      r.lootedAmount = Math.max(1, r.lootedAmount);
      r.stations = [];
      sfx.explosion();
      world.addShake(10);
      world.showBanner('💥 大金庫を破壊！奥の金塊を奪え！', 2.0);
    }
  }

  triggerStation(st, r, world) {
    const p = world.player;
    if (st.id === 'crack_vault') {
      r.vaultHp -= 45;
      sfx.crash(0.6);
      this.checkVaultBreak(r, world);
      return;
    }

    if (p.cash < st.cost) {
      world.showBanner(`所持金が足りません！（必要: $${st.cost}）`, 1.5);
      return;
    }

    if (st.id === 'armor') {
      p.cash -= st.cost;
      p.maxArmor = Math.min(160, p.maxArmor + 10);
      p.armor = p.maxArmor;
      sfx.pickup();
      world.showBanner(`防弾チョッキ装着！（最大アーマー ${p.maxArmor}）`, 1.6);
    } else if (st.id === 'ammo') {
      p.cash -= st.cost;
      p.ammo[2] += 120;
      p.ammo[3] += 30;
      sfx.pickup();
      world.showBanner('SMG & ショットガン弾薬を補給！', 1.6);
    } else if (st.id === 'rpg') {
      p.cash -= st.cost;
      p.ammo[4] += 5;
      sfx.pickup();
      world.showBanner('RPGロケット弾 +5 補充！', 1.6);
    } else if (st.id === 'nitro') {
      if (world.save.unlockedNitro) {
        world.showBanner('すでにカスタムニトロ装着済みです！運転中 Shift で噴射！', 1.8);
        return;
      }
      p.cash -= st.cost;
      world.save.unlockedNitro = true;
      world.save.saveFrom(world);
      st.title = 'ニトロ装着済';
      st.sub = '運転中に Shift / × でニトロ加速!';
      sfx.missionComplete();
      world.showBanner('🔥 カスタムニトロ解禁！運転中に Shift で急加速！', 2.4);
    } else if (st.id === 'ramen') {
      p.cash -= st.cost;
      p.maxHp = Math.min(200, p.maxHp + 15);
      p.hp = p.maxHp;
      world.save.saveFrom(world);
      sfx.pickup();
      world.showBanner(`🍜 完食！体力全快 ＆ 最大HP ${p.maxHp} に上昇！`, 2.0);
    } else if (st.id === 'whisky') {
      p.cash -= st.cost;
      world.wantedHeat = Math.max(0, world.wantedHeat - 1.2);
      // A small tip-off, never worth more than the drink itself
      const bonus = 25 + Math.floor(Math.random() * 40);
      const spot = world.city.getRandomSidewalkPos();
      world.spawnPickup(spot.x, spot.y, 'cash', bonus);
      sfx.pickup();
      world.showBanner(`🥃 マスターの裏情報：どこかに $${bonus} の隠し金があるらしい`, 1.8);
    } else if (st.id === 'buy_safehouse') {
      p.cash -= st.cost;
      world.save.ownedSafehouse = true;
      world.save.saveFrom(world);
      sfx.missionComplete();
      this.active = this.buildRoom('safehouse', world);
      world.showBanner('🏠 歌舞伎町アジト購入完了！セーブ＆無料武器庫解禁！', 2.6);
    } else if (st.id === 'sleep_save') {
      p.hp = p.maxHp;
      world.clearWanted();
      world.timeOfDay = (world.timeOfDay + 6) % 24;
      world.save.saveFrom(world);
      sfx.missionComplete();
      world.showBanner('💾 セーブ完了！体力全快＆手配度クリア！', 2.2);
    } else if (st.id === 'free_armory') {
      p.armor = p.maxArmor;
      p.ammo[2] = Math.max(p.ammo[2], 180);
      p.ammo[3] = Math.max(p.ammo[3], 48);
      p.ammo[4] = Math.max(p.ammo[4], 6);
      sfx.pickup();
      world.showBanner('🔫 アジト武器庫から全弾薬・アーマー補給！', 1.8);
    } else if (st.id === 'slot_100' || st.id === 'slot_500') {
      p.cash -= st.cost;
      // House edge: EV = 0.03*8 + 0.30*2 = 0.84x the stake
      const roll = Math.random();
      if (roll < 0.03) {
        const win = st.cost * 8;
        p.cash += win;
        sfx.missionComplete();
        r.slotMsg = `🎰 7-7-7 JACKPOT!! +$${win}!!`;
        world.showBanner(r.slotMsg, 2.2);
      } else if (roll < 0.33) {
        const win = st.cost * 2;
        p.cash += win;
        sfx.pickup();
        r.slotMsg = `🎰 BIG WIN! +$${win}!`;
        world.showBanner(r.slotMsg, 1.5);
      } else {
        sfx.door();
        r.slotMsg = '🎰 ハズレ… もう一回！';
      }
      world.save.saveFrom(world);
    } else if (st.id === 'batting') {
      p.cash -= st.cost;
      // EV = 0.35 * 100 = $35 back for $50 (armor refill is the real prize)
      if (Math.random() < 0.35) {
        p.cash += 100;
        p.armor = p.maxArmor;
        sfx.missionComplete();
        world.showBanner('⚾ 特大ホームラン！賞金 $100 ＆ アーマー全快！', 2.0);
      } else {
        sfx.door();
        world.showBanner('⚾ 空振り！タイミングを合わせて再挑戦！', 1.4);
      }
    }
  }

  render(ctx, canvasW, canvasH, renderer, world) {
    const r = this.active;
    if (!r) return;

    // Cozy dark backdrop around the 3/4 interior diorama room
    ctx.fillStyle = '#121826';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const scale = Math.min((canvasW - 80) / r.w, (canvasH - 120) / r.h, 1.45);
    const ox = (canvasW - r.w * scale) / 2;
    const oy = (canvasH - r.h * scale) / 2 + 12;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Drop shadow of room box
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRect(ctx, 8, 12, r.w, r.h, 12);
    ctx.fill();

    // 3/4 Back Wall & Trim
    ctx.fillStyle = r.wallCol;
    roundRect(ctx, 0, -28, r.w, r.h + 28, 10);
    ctx.fill();
    ctx.fillStyle = r.wallTrim;
    ctx.fillRect(0, 22, r.w, 6);

    // Tiled Interior Floor
    ctx.fillStyle = r.floorCol;
    ctx.fillRect(10, 28, r.w - 20, r.h - 38);
    ctx.fillStyle = r.floorTileCol;
    for (let y = 28; y < r.h - 14; y += 32) {
      for (let x = 10; x < r.w - 20; x += 32) {
        if (((x + y) / 32) % 2 === 0) {
          ctx.fillRect(x, y, 32, 32);
        }
      }
    }

    // Room Title Sign on Back Wall
    ctx.fillStyle = '#fff8e6';
    ctx.font = '800 15px "Hiragino Kaku Gothic ProN", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.title, r.w / 2, 4);

    // Bank Vault Room & Steel Vault Door!
    if (r.id === 'bank') {
      ctx.fillStyle = '#2c3645';
      ctx.fillRect(195, 28, 170, 86);
      if (!r.vaultOpen) {
        ctx.fillStyle = '#718096';
        roundRect(ctx, 232, 92, 96, 26, 4);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 10px sans-serif';
        ctx.fillText(`VAULT HP: ${Math.max(0, Math.ceil(r.vaultHp))}`, 280, 109);
      } else {
        for (const st of r.lootStacks) {
          if (st.taken) continue;
          ctx.fillStyle = '#f5d26b';
          roundRect(ctx, st.x - 14, st.y - 9, 28, 18, 3);
          ctx.fill();
          ctx.fillStyle = '#69f082';
          ctx.font = '800 10px sans-serif';
          ctx.fillText(`$${st.value}`, st.x, st.y + 4);
        }
      }
    }

    // Obstacles / Counters
    for (const ob of r.obstacles) {
      ctx.fillStyle = 'rgba(20, 26, 42, 0.25)';
      roundRect(ctx, ob.x + 3, ob.y + 5, ob.w, ob.h, 5);
      ctx.fill();
      ctx.fillStyle = ob.col;
      roundRect(ctx, ob.x, ob.y, ob.w, ob.h, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '700 10px sans-serif';
      ctx.fillText(ob.label, ob.x + ob.w / 2, ob.y + ob.h / 2 + 4);
    }

    // Interactive Glowing Stations
    const pulse = 0.5 + 0.5 * Math.sin(renderer.time * 5);
    for (const st of r.stations) {
      ctx.fillStyle = 'rgba(255, 248, 220, 0.14)';
      ctx.beginPath();
      ctx.arc(st.x, st.y, 24 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = '#fffef7';
      ctx.font = '800 11px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillText(st.title, st.x, st.y - 30);
      ctx.fillStyle = st.color;
      ctx.font = '700 9.5px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillText(st.sub, st.x, st.y + 37);
    }

    if (r.slotMsg) {
      ctx.fillStyle = '#f7d560';
      ctx.font = '900 14px sans-serif';
      ctx.fillText(r.slotMsg, r.w / 2, 232);
    }

    // Exit Mat at Bottom
    ctx.fillStyle = 'rgba(105, 240, 130, 0.22)';
    roundRect(ctx, r.exitX - 42, r.exitY - 14, 84, 24, 6);
    ctx.fill();
    ctx.strokeStyle = '#69f082';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fffef7';
    ctx.font = '800 11px sans-serif';
    ctx.fillText('EXIT 出口 [E]', r.exitX, r.exitY + 3);

    // Bank Security Guards
    for (const g of r.guards) {
      if (g.hp <= 0) continue;
      renderer.drawCharacter34(ctx, g.x, g.y, g.angle, '#2d4f8a', '#f1c27d', renderer.time * 4, 'cop', 'pistol', 0);
    }

    // Player Character inside the room!
    const p = world.player;
    renderer.drawCharacter34(ctx, r.px, r.py, p.angle, '#3b82b8', '#f5cfa0', p.walkAnim, 'player', p.weapon.id, p.muzzleFlash);

    // Bullets
    ctx.fillStyle = '#ffe066';
    for (const b of r.bullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y - 12, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
