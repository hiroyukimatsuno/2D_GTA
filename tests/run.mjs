// Headless test suite. Run with:  node tests/run.mjs
// Exercises the real game modules (city, AI, interiors, save, missions) with a minimal Canvas/DOM mock.

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const noop = () => {};
const grad = { addColorStop: noop };
const fakeCtx = () =>
  new Proxy(
    { createLinearGradient: () => grad, createRadialGradient: () => grad },
    { get: (t, k) => (k in t ? t[k] : noop), set: () => true }
  );
globalThis.window = { innerWidth: 1280, innerHeight: 800, addEventListener: noop };
globalThis.document = { createElement: () => ({ width: 64, height: 64, getContext: fakeCtx }), getElementById: () => null };

const root = new URL('../src/', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const { TILE, TILE_SIZE } = await imp('constants.js');
const { City } = await imp('city.js');
const { Player, Vehicle, clamp } = await imp('entities.js');
const { MissionManager } = await imp('missions.js');
const { SaveManager } = await imp('save.js');
const { InteriorManager } = await imp('interiors.js');
const { TurfManager } = await imp('turf.js');
const { StatsManager } = await imp('stats.js');
const { applyVehicleUpgrades } = await imp('garage_ui.js');
const { driveTrafficAI, drivePoliceAI, driveRivalRaceAI, driveEmergencyAI } = await imp('ai.js');

let failures = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failures++;
};

// Deterministic Math.random so AI/economy results are reproducible
let seed = 12345;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

const city = new City();

// ---------------------------------------------------------------- map
{
  const g = city.grid;
  const isWalk = (c, r) => g[r]?.[c] !== undefined && ![TILE.BUILDING, TILE.WATER, TILE.RAIL].includes(g[r][c]);
  const bfs = (start, ok) => {
    const seen = new Set([start.join()]);
    const q = [start];
    while (q.length) {
      const [c, r] = q.pop();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${c + dc},${r + dr}`;
        if (!seen.has(k) && ok(c + dc, r + dr)) {
          seen.add(k);
          q.push([c + dc, r + dr]);
        }
      }
    }
    return seen.size;
  };
  const road0 = city.roadTiles[0];
  const roadCount = g.flat().filter((t) => t === TILE.ROAD).length;
  check('road network is one connected component', bfs([road0.c, road0.r], (c, r) => g[r]?.[c] === TILE.ROAD) === roadCount);

  let walkCount = 0;
  for (let r = 1; r < city.rows - 1; r++) for (let c = 1; c < city.cols - 1; c++) if (isWalk(c, r)) walkCount++;
  const s = city.walkTiles[0];
  check('walkable area has no trapped pockets', bfs([s.c, s.r], (c, r) => r > 0 && c > 0 && r < city.rows - 1 && c < city.cols - 1 && isWalk(c, r)) === walkCount);

  const landlocked = city.buildings.filter((b) => !b.openS);
  check('every building has an open front door', landlocked.length === 0, landlocked.map((b) => b.sign).join(','));

  // A building's wall must not cover the storefront of the building directly behind it
  let hidden = [];
  for (const a of city.buildings) {
    for (const b of city.buildings) {
      if (a === b) continue;
      const overlap = Math.min(a.col + a.wTiles, b.col + b.wTiles) - Math.max(a.col, b.col);
      const gap = b.row - (a.row + a.hTiles);
      if (overlap > 0 && gap > 0 && gap * TILE_SIZE < b.sprite.facadeH + 10) hidden.push(`${b.sign}>${a.sign}`);
    }
  }
  check('no tall wall hides a storefront behind it', hidden.length === 0, hidden.join(', '));

  check('ground is chunked (no canvas over 1024px)', city.groundChunks.every((ch) => ch.canvas.width <= 1024 && ch.canvas.height <= 1024));

  const tocho = city.buildings.find((b) => b.sign.includes('第一庁舎'));
  const bar = city.buildings.find((b) => b.sign === 'BAR 琥珀');
  check('Tocho wall is at least 4x a Golden Gai bar', tocho.sprite.facadeH >= bar.sprite.facadeH * 4, `${tocho.sprite.facadeH} vs ${bar.sprite.facadeH}`);

  const solid = (x, y) => city.isSolid(x, y);
  for (const d of city.doorways) check(`doorway ${d.id} is walkable`, !solid(d.wx, d.wy));
  for (const p of city.payphones) check(`payphone ${p.id} is walkable`, !solid(p.x, p.y));

  const sp = city.findRoadSpawnNear(city.startPos.x, city.startPos.y, 80);
  const d = Math.hypot(sp.x - city.startPos.x, sp.y - city.startPos.y);
  check('mission vehicle spawns close to the player', city.isRoad(sp.x, sp.y) && d > 80 && d < 260, `${d.toFixed(0)}px`);
}

// ---------------------------------------------------------------- world harness
function makeWorld() {
  return {
    city,
    player: new Player(city.startPos.x, city.startPos.y),
    missions: new MissionManager(),
    turf: new TurfManager(),
    stats: new StatsManager(),
    save: new SaveManager(),
    interiors: new InteriorManager(),
    vehicles: [],
    npcs: [],
    projectiles: [],
    pickups: [],
    wantedHeat: 0,
    weather: 'clear',
    get wantedStars() {
      return clamp(Math.floor(this.wantedHeat), 0, 5);
    },
    showBanner: noop,
    addShake: noop,
    addSkid: noop,
    spawnParticle: noop,
    spawnSparks: noop,
    spawnBlood: noop,
    spawnFloatingText: noop,
    triggerExplosion: noop,
    spawnPickup(x, y, type, value) {
      this.pickups.push({ x, y, type, value });
    },
    addWantedHeat(a) {
      this.wantedHeat = clamp(this.wantedHeat + a, 0, 5.4);
    },
    setMinWantedStars(s) {
      if (this.wantedHeat < s + 0.4) this.wantedHeat = s + 0.4;
    },
    clearWanted() {
      this.wantedHeat = 0;
    },
    findNearbyRoadPos(x, y) {
      return city.findRoadSpawnNear(x, y, 80);
    },
  };
}
const press = (world, st) => {
  const r = world.interiors.active;
  r.px = st.x;
  r.py = st.y;
  world.interiors.interactCooldown = 0;
  world.interiors.update(1 / 60, world, { ix: 0, iy: 0, sprint: false, aimAngle: null, aimAngleSet: false, shoot: false, justInteract: true });
};
const door = (id) => city.doorways.find((d) => d.id === id);

// ---------------------------------------------------------------- economy & safe-zone rules
{
  const w = makeWorld();
  w.wantedHeat = 2.5;
  check('cannot enter a shop while wanted', w.interiors.enter(door('donki'), w) === false && !w.interiors.isInside);
  w.wantedHeat = 0;
  check('can enter a shop when not wanted', w.interiors.enter(door('donki'), w) === true);
  w.interiors.exit(w);

  // Casino must lose money on average
  for (const id of ['slot_100', 'slot_500', 'batting']) {
    w.player.cash = 1e9;
    w.interiors.enter(door('casino'), w);
    const st = w.interiors.active.stations.find((s) => s.id === id);
    const before = w.player.cash;
    const N = 4000;
    for (let i = 0; i < N; i++) press(w, st);
    const ev = (w.player.cash - before) / N / st.cost;
    check(`casino ${id} has a house edge`, ev < 0, `EV ${(ev * 100).toFixed(1)}% of stake per play`);
    w.interiors.exit(w);
  }

  // Whisky tip-off is worth less than the drink
  w.player.cash = 1000;
  w.pickups.length = 0;
  w.interiors.enter(door('ramen_bar'), w);
  press(w, w.interiors.active.stations.find((s) => s.id === 'whisky'));
  check('whisky tip-off is worth less than its $80 price', w.pickups[0] && w.pickups[0].value < 80, `$${w.pickups[0]?.value}`);
  w.interiors.exit(w);

  // Bank vault can be robbed once, then stays empty until restock
  w.player.cash = 0;
  w.interiors.enter(door('bank'), w);
  const bank = w.interiors.active;
  for (let i = 0; i < 4 && !bank.vaultOpen; i++) press(w, { x: 280, y: 132 });
  for (const ls of bank.lootStacks) {
    bank.px = ls.x;
    bank.py = ls.y;
    w.interiors.update(1 / 60, w, { ix: 0, iy: 0, sprint: false, aimAngle: null, aimAngleSet: false, shoot: false, justInteract: false });
  }
  check('first bank robbery pays $2,800', w.player.cash === 2800, `$${w.player.cash}`);
  w.interiors.exit(w);
  check('leaving a robbed bank gives 3 stars', w.wantedStars >= 3);
  w.wantedHeat = 0;
  w.interiors.enter(door('bank'), w);
  check('bank vault is empty on re-entry', w.interiors.active.lootStacks.length === 0 && w.interiors.active.stations.length === 0);
  w.interiors.exit(w);

  // Save round-trip keeps the restock timer and mission order
  w.missions.nextMissionIndex = 4;
  w.save.saveFrom(w);
  const w2 = makeWorld();
  w2.save.loadInto(w2);
  check('save keeps bank restock timer', w2.save.bankRestockAt > Date.now());
  check('save keeps mission order', w2.missions.nextMissionIndex === 4);
  localStorage.setItem('kabukicho97_save_v2', JSON.stringify({ cash: 0 }));
  const w3 = makeWorld();
  w3.save.loadInto(w3);
  check('reloading does not refill an empty wallet', w3.player.cash === 0);
}

// ---------------------------------------------------------------- missions
{
  const w = makeWorld();
  const types = [];
  for (let i = 0; i < 7; i++) {
    w.missions.startNextMission(w);
    types.push(w.missions.active.type);
    w.missions.update(0.1, w);
    w.missions.fail(w, 'test');
  }
  check('all 7 mission types start', types.join() === 'heist,race,delivery,convoy,hit,getaway,survival', types.join());

  // Street Race spawns 3 competitive AI rival racers that actually drive toward CP1
  w.missions.startStreetRaceMission(w);
  const racers = w.missions.active.racers;
  check('street race spawns 3 rival racers', racers.length === 3 && racers.every((r) => r.driver === 'racer'));
  const r0Start = [racers[0].x, racers[0].y];
  for (let f = 0; f < 120; f++) {
    for (const r of racers) {
      driveRivalRaceAI(w, r, 1 / 60);
      r.updatePhysics(1 / 60, city, w);
    }
  }
  const r0Moved = Math.hypot(racers[0].x - r0Start[0], racers[0].y - r0Start[1]);
  check('rival racers accelerate and navigate course', r0Moved > 120, `${r0Moved.toFixed(0)}px`);
  w.missions.fail(w, 'test');

  // Turf War: 3 waves + District Boss + Save persistence
  const z = w.turf.canStartAt(w.player.x, w.player.y, w);
  check('can start turf war in Kabukicho', !!z && z.id === 'kabukicho');
  w.turf.startTurfWar(z, w);
  for (let wave = 1; wave <= 3; wave++) {
    check(`turf wave ${wave} spawned enemies`, w.turf.active.wave === wave && w.turf.active.enemies.length >= 3);
    if (wave === 3) check('turf wave 3 spawns District Boss', !!w.turf.active.boss && w.turf.active.boss.isBoss);
    for (const e of w.turf.active.enemies) e.state = 'dead';
    w.turf.update(0.1, w);
    if (wave < 3) w.turf.update(2.2, w); // advance between-wave timer
  }
  check('clearing wave 3 conquers district', w.turf.conquered.has('kabukicho'));
  const wTurfReload = makeWorld();
  wTurfReload.save.loadInto(wTurfReload);
  check('save persists conquered turf zones', wTurfReload.turf.conquered.has('kabukicho'));

  // Emergency Firetruck & Ambulance AI response + return to traffic
  const fire = new Vehicle(city.startPos.x + 80, city.startPos.y, 0, 'firetruck');
  fire.driver = 'emergency';
  fire.emergencyTarget = { x: city.startPos.x, y: city.startPos.y, kind: 'fire' };
  for (let f = 0; f < 320; f++) driveEmergencyAI(w, fire, 1 / 60);
  check('firetruck responds and finishes duty cleanly', fire.driver === 'traffic' && !fire.sirenOn);

  const amb = new Vehicle(city.startPos.x + 60, city.startPos.y, 0, 'ambulance');
  amb.driver = 'emergency';
  amb.emergencyTarget = { x: city.startPos.x, y: city.startPos.y, kind: 'medic' };
  w.player.hp = 60;
  for (let f = 0; f < 60; f++) driveEmergencyAI(w, amb, 1 / 60);
  check('ambulance renders first aid to injured player', w.player.hp > 60, `hp=${w.player.hp}`);

  // JR Yamanote Line train stops at JR Shin-Okubo station platform
  city.train.y = 11.0 * TILE_SIZE;
  city.train.stopTimer = 0;
  city.train.lastStoppedId = null;
  city.updateDynamicWorld(0.25, 1.0);
  check('Yamanote Line train halts at JR Shin-Okubo station', city.train.stopTimer > 4.5 && city.train.stoppedStation?.id === 'shinokubo');

  // Vehicle custom upgrades scale maxHp, maxSpeed & persist in SaveManager
  const customCar = new Vehicle(city.safehouseGarageBox.x, city.safehouseGarageBox.y, 0, 'sports');
  const baseHp = customCar.maxHp;
  const baseSpd = customCar.maxSpeed;
  customCar.armorLv = 2;
  customCar.engineLv = 2;
  applyVehicleUpgrades(customCar);
  check('custom upgrades increase vehicle maxHp & maxSpeed', customCar.maxHp > baseHp && customCar.maxSpeed > baseSpd, `hp ${baseHp}->${customCar.maxHp}, spd ${baseSpd}->${customCar.maxSpeed}`);

  // Secret Boss unlocks after all 4 turfs conquered -> awards $10k + Gold Private Chopper + achievement!
  for (const id of ['kabukicho', 'shinokubo', 'nishishinjuku', 'nichome']) w.turf.conquered.add(id);
  check('secret boss unlocks when all 4 turfs conquered', w.turf.canChallengeSecretBoss(w));
  w.turf.startSecretBoss(w);
  check('secret boss Mamiya Rei spawned', !!w.turf.active?.boss && w.turf.active.boss.bossName.includes('真宮'));
  const cashBeforeBoss = w.player.cash;
  for (const e of w.turf.active.enemies) e.state = 'dead';
  w.turf.update(0.1, w);
  w.stats.update(0.1, w, 0);
  check('defeating secret boss pays $10,000 and unlocks achievement', w.player.cash === cashBeforeBoss + 10000 && w.stats.secretBossDefeated && w.stats.unlocked.has('secret_boss'));
}

// ---------------------------------------------------------------- traffic AI (real driveTrafficAI)
{
  const w = makeWorld();
  w.player.x = -9999;
  w.player.y = -9999;
  const kinds = ['sedan', 'taxi', 'sports', 'muscle', 'van', 'bike', 'scooter'];
  for (let i = 0; i < 45; i++) {
    const sp = city.getRandomRoadSpawn();
    const v = new Vehicle(sp.x, sp.y, sp.angle, kinds[i % kinds.length]);
    v.aiTargetAngle = sp.angle;
    v.driver = 'traffic';
    w.vehicles.push(v);
  }
  let on = 0;
  let total = 0;
  let moved = 0;
  const start = w.vehicles.map((v) => [v.x, v.y]);
  for (let f = 0; f < 60 * 40; f++) {
    city.updateDynamicWorld(1 / 60, f / 60);
    for (const v of w.vehicles) {
      driveTrafficAI(w, v, 1 / 60);
      v.updatePhysics(1 / 60, city, w);
      if (f > 120) {
        total++;
        if (city.isRoad(v.x, v.y)) on++;
      }
    }
  }
  w.vehicles.forEach((v, i) => {
    if (Math.hypot(v.x - start[i][0], v.y - start[i][1]) > 300) moved++;
  });
  const pct = (on / total) * 100;
  check('traffic stays on the road (real AI, 40s, 45 cars)', pct >= 99, `${pct.toFixed(2)}%`);
  check('traffic actually travels (not gridlocked)', moved >= 30, `${moved}/45 moved >300px`);
}

// ---------------------------------------------------------------- police AI crosses the JR viaduct
{
  const w = makeWorld();
  w.player.x = 33 * TILE_SIZE;
  w.player.y = 50 * TILE_SIZE;
  const cop = new Vehicle(20.5 * TILE_SIZE, 44 * TILE_SIZE, Math.PI / 2, 'police');
  cop.driver = 'police';
  cop.dismountedCop = true;
  w.vehicles.push(cop);
  let on = 0;
  for (let f = 0; f < 600; f++) {
    drivePoliceAI(w, cop, 1 / 60);
    cop.updatePhysics(1 / 60, city, w);
    if (city.isRoad(cop.x, cop.y)) on++;
  }
  const d = Math.hypot(cop.x - w.player.x, cop.y - w.player.y);
  check('police car reaches player through the O-Guard underpass', d < 200, `${d.toFixed(0)}px left`);
  check('police car stays on road while pursuing', on / 600 >= 0.95, `${((on / 600) * 100).toFixed(1)}%`);
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
