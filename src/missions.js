import { TILE_SIZE } from './constants.js';
import { NPC, Vehicle, dist } from './entities.js';
import { sfx } from './audio.js';

export class MissionManager {
  constructor() {
    this.active = null;
    this.completedCount = 0;
    this.nextMissionIndex = 0;
  }

  startNextMission(world) {
    if (this.active) return false;
    const typeIndex = this.nextMissionIndex % 7;
    this.nextMissionIndex++;

    if (typeIndex === 0) {
      this.startBankHeistMission(world);
    } else if (typeIndex === 1) {
      this.startStreetRaceMission(world);
    } else if (typeIndex === 2) {
      this.startDeliveryMission(world);
    } else if (typeIndex === 3) {
      this.startConvoyInterceptMission(world);
    } else if (typeIndex === 4) {
      this.startHitMission(world);
    } else if (typeIndex === 5) {
      this.startGetawayMission(world);
    } else {
      this.startSwatSurvivalMission(world);
    }
    sfx.missionStart();
    return true;
  }

  // 1. 2-Stage Mission: Break into Shinjuku Central Bank (via indoor vault OR drive-by smash) -> Escape to Golden Gai!
  startBankHeistMission(world) {
    const bankX = world.city.bankPos.x;
    const bankY = world.city.bankPos.y;
    const hideoutX = world.city.hideoutPos.x;
    const hideoutY = world.city.hideoutPos.y;

    this.active = {
      type: 'heist',
      stage: 1,
      title: 'MISSION: 新宿中央銀行強盗',
      desc: 'Step 1/2: 新宿中央銀行へ突入（店内[E]で大金庫破壊、または車両で突撃）せよ！',
      targetX: bankX,
      targetY: bankY,
      hideoutX,
      hideoutY,
      radius: 52,
      timer: 120,
      reward: 2800,
    };
    if (world.dialogue) {
      world.dialogue.say('fixer', '新宿中央銀行の大金庫だ。店内[E]で金庫をぶち抜くか、車で突っ込んでゴールデン街へ逃げろ！', 4.0);
    }
    world.showBanner('SHINJUKU BANK HEIST', 2.2);
  }

  // 2. 6-Checkpoint Grand Greater-Shinjuku Circuit with 3 Competitive AI Rival Racers!
  startStreetRaceMission(world) {
    const checkpoints = world.city.raceCheckpoints;
    const racers = [];
    const specs = [
      ['sports', '#38bdf8', 'RIVAL GT-R'],
      ['muscle', '#f7d560', 'RIVAL COUPE'],
      ['bike', '#e05656', 'RIVAL ZEPHYR'],
    ];
    const baseSpawn = world.findNearbyRoadPos(world.player.x, world.player.y);
    for (let i = 0; i < specs.length; i++) {
      const [typeKey, color, name] = specs[i];
      const sp = world.findNearbyRoadPos(
        baseSpawn.x + (i - 1) * 58,
        baseSpawn.y + (i % 2 === 0 ? -42 : 42)
      );
      const r = new Vehicle(sp.x, sp.y, sp.angle, typeKey);
      r.color = color;
      r.name = name;
      r.driver = 'racer';
      r.racerCp = 0;
      r.racerLapDone = false;
      r.missionTarget = true;
      world.vehicles.push(r);
      racers.push(r);
    }

    this.active = {
      type: 'race',
      title: 'MISSION: 大新宿グランドサーキット (VS 3台)',
      desc: `1位/4台 — CP 1 / ${checkpoints.length}（新宿大ガード下）を通過しろ！`,
      checkpoints,
      racers,
      cpIndex: 0,
      targetX: checkpoints[0].x,
      targetY: checkpoints[0].y,
      radius: 72,
      timer: 120,
      reward: 2400,
    };
    if (world.dialogue) {
      world.dialogue.say('fixer', '大新宿サーキットの始まりだ！ライバル3台をぶっちぎって大ガードと都庁を駆け抜けろ！', 4.0);
    }
    world.showBanner('GREATER SHINJUKU GRAND RACE!', 2.2);
  }

  // 3. Cross-District High-Speed Bike Courier
  startDeliveryMission(world) {
    let dest = world.city.getRandomRoadSpawn();
    for (let i = 0; i < 30; i++) {
      const cand = world.city.getRandomRoadSpawn();
      if (dist(world.player.x, world.player.y, cand.x, cand.y) > 1550) {
        dest = cand;
        break;
      }
    }

    // Spawn a sporty courier motorcycle nearby if player is on foot!
    if (!world.player.vehicle) {
      const spawn = world.findNearbyRoadPos(world.player.x, world.player.y);
      const bike = new Vehicle(spawn.x, spawn.y, spawn.angle, 'bike');
      bike.color = '#e6a832';
      world.vehicles.push(bike);
    }

    const district = world.city.getDistrictName(dest.x, dest.y);
    this.active = {
      type: 'delivery',
      title: 'MISSION: 大新宿・特急バイク便',
      desc: `「${district}」の黄色マーカーへ制限時間内にブツを届けろ！`,
      targetX: dest.x,
      targetY: dest.y,
      radius: 58,
      timer: 75,
      reward: 1100,
    };
    if (world.dialogue) {
      world.dialogue.say('bar', `急ぎの届け物だ。「${district}」までバイクで飛ばしてくれ。`, 3.5);
    }
    world.showBanner('SHINJUKU EXPRESS COURIER', 2.2);
  }

  // 4. Nishi-Shinjuku VIP Armored Convoy Hijack / Destruction!
  startConvoyInterceptMission(world) {
    let spawn = world.city.getRandomRoadSpawn();
    for (let i = 0; i < 30; i++) {
      const cand = world.city.getRandomRoadSpawn();
      const d = dist(world.player.x, world.player.y, cand.x, cand.y);
      if (d > 850 && d < 1850) {
        spawn = cand;
        break;
      }
    }

    const convoy = new Vehicle(spawn.x, spawn.y, spawn.angle, 'swat');
    convoy.name = '闇組織 現金輸送装甲車';
    convoy.color = '#3b2d4a';
    convoy.isPolice = false;
    convoy.driver = 'traffic';
    convoy.hp = 320;
    convoy.maxHp = 320;
    convoy.missionTarget = true;
    world.vehicles.push(convoy);

    const district = world.city.getDistrictName(spawn.x, spawn.y);
    this.active = {
      type: 'convoy',
      title: 'MISSION: 現金輸送装甲車を襲撃せよ',
      desc: `「${district}」付近を走行中の赤マーカー装甲車を強奪または破壊しろ！`,
      convoy,
      radius: 54,
      timer: 110,
      reward: 2600,
    };
    world.showBanner('CONVOY INTERCEPT!', 2.2);
  }

  // 5. Syndicate Turf War Hit
  startHitMission(world) {
    let center = world.city.getRandomSidewalkPos();
    for (let i = 0; i < 25; i++) {
      const cand = world.city.getRandomSidewalkPos();
      const d = dist(world.player.x, world.player.y, cand.x, cand.y);
      if (d > 850 && d < 1900) {
        center = cand;
        break;
      }
    }

    const targets = [];
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const tx = center.x + Math.cos(ang) * 44;
      const ty = center.y + Math.sin(ang) * 44;
      const safe = world.city.resolveCircleCollision(tx, ty, 12);
      const npc = new NPC(safe.x, safe.y, 'target');
      npc.state = 'chase';
      world.npcs.push(npc);
      targets.push(npc);
    }

    const district = world.city.getDistrictName(center.x, center.y);
    this.active = {
      type: 'hit',
      title: 'MISSION: 新宿ナイト街の抗争',
      desc: `「${district}」の敵対組織幹部4人を全員始末しろ！`,
      targets,
      timer: 105,
      reward: 1500,
    };
    world.showBanner('SHINJUKU SYNDICATE HIT', 2.2);
  }

  // 6. Police Blockade Getaway across Greater Shinjuku
  startGetawayMission(world) {
    let safehouse = world.city.getRandomRoadSpawn();
    for (let i = 0; i < 30; i++) {
      const cand = world.city.getRandomRoadSpawn();
      if (dist(world.player.x, world.player.y, cand.x, cand.y) > 1500) {
        safehouse = cand;
        break;
      }
    }

    if (!world.player.vehicle) {
      const spawn = world.findNearbyRoadPos(world.player.x, world.player.y);
      const car = new Vehicle(spawn.x, spawn.y, spawn.angle, 'sports');
      car.color = '#e8c15a';
      car.missionTarget = true;
      world.vehicles.push(car);
    }

    world.setMinWantedStars(3);
    const district = world.city.getDistrictName(safehouse.x, safehouse.y);

    this.active = {
      type: 'getaway',
      title: 'MISSION: 警視庁広域包囲網を突破せよ',
      desc: `★3追跡を振り切り、「${district}」の緑マーカーへ逃げ込め！`,
      targetX: safehouse.x,
      targetY: safehouse.y,
      radius: 64,
      timer: 90,
      reward: 1900,
    };
    world.showBanner('SHINJUKU ★3 ESCAPE!', 2.2);
  }

  // 7. ★4 SWAT Armored Pursuit 45-Second Survival!
  startSwatSurvivalMission(world) {
    world.setMinWantedStars(4);

    this.active = {
      type: 'survival',
      title: 'MISSION: ★4 機動隊大包囲サバイバル',
      desc: '警視庁・機動隊装甲車の★4猛追を45秒間生き延びろ！',
      timer: 45,
      reward: 3200,
    };
    if (world.dialogue) {
      world.dialogue.say('police', '緊急配備！機動隊装甲車を展開、45秒間包囲網を絶対に突破させるな！', 3.8);
    }
    world.showBanner('SURVIVE ★4 SWAT FOR 45s!', 2.4);
  }

  getObjectivePos() {
    if (!this.active) return null;
    if (this.active.type === 'survival') return null;
    if (this.active.type === 'convoy') {
      return this.active.convoy ? { x: this.active.convoy.x, y: this.active.convoy.y, color: '#ff595e' } : null;
    }
    if (this.active.type === 'hit') {
      const alive = this.active.targets.find((t) => t.state !== 'dead');
      return alive ? { x: alive.x, y: alive.y, color: '#ff595e' } : null;
    }
    const color =
      this.active.type === 'race'
        ? '#74ccf2'
        : this.active.type === 'getaway' || (this.active.type === 'heist' && this.active.stage === 2)
        ? '#6ef07c'
        : '#ffd036';
    return {
      x: this.active.targetX,
      y: this.active.targetY,
      color,
    };
  }

  update(dt, world) {
    if (!this.active) return;

    this.active.timer -= dt;
    if (this.active.timer <= 0) {
      if (this.active.type === 'survival') {
        this.complete(world);
      } else {
        this.fail(world, 'TIME UP!');
      }
      return;
    }

    const px = world.player.x;
    const py = world.player.y;

    if (this.active.type === 'delivery' || this.active.type === 'getaway') {
      if (dist(px, py, this.active.targetX, this.active.targetY) < this.active.radius) {
        this.complete(world);
      }
    } else if (this.active.type === 'heist') {
      if (this.active.stage === 1) {
        // Stage 1 completes either by robbing the Bank interior (handled in InteriorManager.exit)
        // OR by smashing into the exterior bank drop zone in a vehicle!
        if (world.player.vehicle && dist(px, py, this.active.targetX, this.active.targetY) < this.active.radius) {
          this.active.stage = 2;
          this.active.targetX = this.active.hideoutX;
          this.active.targetY = this.active.hideoutY;
          this.active.desc = 'Step 2/2: 警視庁の追跡を振り切り、ゴールデン街の隠れ家へ逃げ込め！';
          world.setMinWantedStars(3);
          sfx.pickup();
          world.showBanner('CASH STOLEN! ESCAPE!', 2.2);
        }
      } else if (!world.interiors.isInside && dist(px, py, this.active.targetX, this.active.targetY) < this.active.radius) {
        this.complete(world);
      }
    } else if (this.active.type === 'convoy') {
      const c = this.active.convoy;
      if (!c || c.destroyed || world.player.vehicle === c) {
        if (c) c.missionTarget = false;
        world.addWantedHeat(1.4);
        this.complete(world);
      }
    } else if (this.active.type === 'race') {
      const m = this.active;
      const racers = m.racers || [];
      let rank = 1;
      const pDist = dist(px, py, m.targetX, m.targetY);
      for (const r of racers) {
        if (r.racerLapDone) {
          rank++;
        } else if (r.racerCp > m.cpIndex) {
          rank++;
        } else if (r.racerCp === m.cpIndex) {
          const rcp = m.checkpoints[r.racerCp];
          if (rcp && dist(r.x, r.y, rcp.x, rcp.y) < pDist) rank++;
        }
      }
      const curName = world.city.getDistrictName(m.targetX, m.targetY);
      m.desc = `${rank}位/${racers.length + 1}台 — CP ${m.cpIndex + 1} / ${m.checkpoints.length}（${curName}）`;

      if (pDist < m.radius) {
        sfx.pickup();
        m.cpIndex++;
        if (m.cpIndex >= m.checkpoints.length) {
          m.reward = rank === 1 ? 2400 : rank === 2 ? 1500 : 900;
          this.releaseRacers(m);
          this.complete(world, rank === 1 ? '🏆 1ST PLACE!' : `🏁 ${rank}位フィニッシュ!`);
        } else {
          const next = m.checkpoints[m.cpIndex];
          m.targetX = next.x;
          m.targetY = next.y;
          world.spawnFloatingText(px, py - 24, `CHECKPOINT ${m.cpIndex}!`, '#74ccf2');
        }
      }
    } else if (this.active.type === 'hit') {
      const remaining = this.active.targets.filter((t) => t.state !== 'dead').length;
      this.active.desc = `敵対組織幹部を全員始末しろ！（残り ${remaining} 人）`;
      if (remaining === 0) {
        this.complete(world);
      }
    } else if (this.active.type === 'survival') {
      this.active.desc = `機動隊★4包囲網を生き延びろ！（残り ${Math.ceil(this.active.timer)} 秒）`;
    }
  }

  releaseRacers(m) {
    if (!m || !m.racers) return;
    for (const r of m.racers) {
      r.missionTarget = false;
      if (r.driver === 'racer') r.driver = 'traffic';
    }
  }

  complete(world, prefix = 'MISSION PASSED!') {
    const reward = this.active.reward;
    const clearHeat =
      this.active.type === 'getaway' || this.active.type === 'heist' || this.active.type === 'survival';
    this.releaseRacers(this.active);
    this.active = null;
    this.completedCount++;
    world.player.cash += reward;
    world.player.armor = Math.min(world.player.maxArmor, world.player.armor + 45);
    if (clearHeat) {
      world.clearWanted();
    }
    if (world.save) {
      world.save.saveFrom(world);
    }
    sfx.missionComplete();
    world.showBanner(`${prefix} +$${reward}`, 3.0);
    world.spawnFloatingText(world.player.x, world.player.y - 24, `+$${reward}`, '#6ef07c');
  }

  fail(world, reason = 'MISSION FAILED') {
    this.releaseRacers(this.active);
    if (this.active && this.active.targets) {
      for (const t of this.active.targets) {
        t.role = 'ped';
      }
    }
    if (this.active && this.active.convoy) {
      this.active.convoy.missionTarget = false;
    }
    this.active = null;
    world.showBanner(reason, 2.5);
  }
}
