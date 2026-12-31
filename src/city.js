import { TILE, TILE_SIZE, MAP_COLS, MAP_ROWS, WORLD_W, WORLD_H, DISTRICTS } from './constants.js';
import { bakeBuildingSprite } from './sprites.js?v=7';
import { PALETTES, ZONES, ROADS, BUILDINGS, JR_VIADUCT_COL, TRAFFIC_LIGHTS, DOORWAYS } from './maps/shinjuku_data.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class City {
  constructor() {
    this.cols = MAP_COLS;
    this.rows = MAP_ROWS;
    this.tileSize = TILE_SIZE;
    this.grid = [];
    this.buildings = [];
    this.trees = [];
    this.streetProps = [];
    this.landmarks = [];
    this.trafficLights = [];
    this.doorways = [];
    this.payphones = [];
    this.garages = [];
    this.shops = [];
    this.roadTiles = [];
    this.walkTiles = [];
    this.intersections = [];
    this.underpassRows = new Set();

    // Moving JR Yamanote Line Train state along viaduct col 24 (stops at Shin-Okubo & Shinjuku stations!)
    this.trainStations = [
      { id: 'shinokubo', name: 'JR 新大久保駅', x: 25.4 * TILE_SIZE, y: 10.0 * TILE_SIZE, stopY: 11.5 * TILE_SIZE },
      { id: 'shinjuku', name: 'JR 新宿駅', x: 25.4 * TILE_SIZE, y: 66.0 * TILE_SIZE, stopY: 67.5 * TILE_SIZE },
    ];
    this.train = {
      x: (JR_VIADUCT_COL + 0.5) * TILE_SIZE,
      y: 10 * TILE_SIZE,
      vy: 230,
      cars: 5,
      stopTimer: 0,
      stoppedStation: null,
      lastStoppedId: null,
    };

    // Key world coordinates
    this.startPos = { x: 41.3 * TILE_SIZE, y: 47.2 * TILE_SIZE };
    this.starterCarPos = { x: 39.4 * TILE_SIZE, y: 46.2 * TILE_SIZE, angle: -Math.PI / 2 };
    this.starterBikePos = { x: 40.5 * TILE_SIZE, y: 45.2 * TILE_SIZE, angle: -Math.PI / 2 };
    this.heliPos = { x: 36.2 * TILE_SIZE, y: 31.5 * TILE_SIZE }; // シネシティ広場
    this.tankPos = { x: 10.0 * TILE_SIZE, y: 45.5 * TILE_SIZE }; // 東京都庁 都民広場！
    this.safehouseGarageBox = { x: 31.2 * TILE_SIZE, y: 41.0 * TILE_SIZE, radius: 46 };
    this.bankPos = { x: 47.0 * TILE_SIZE, y: 48.5 * TILE_SIZE };
    this.hideoutPos = { x: 52.5 * TILE_SIZE, y: 32.5 * TILE_SIZE };
    this.raceCheckpoints = [];
    this.hospitalPos = { x: 36.5 * TILE_SIZE, y: 33.5 * TILE_SIZE };
    this.policeStationPos = { x: 43.0 * TILE_SIZE, y: 48.3 * TILE_SIZE };
    this.groundChunks = [];
    this.groundChunkSize = 1024;

    this.generate();
    this.bakeGroundCanvas();
  }

  generate() {
    const rand = mulberry32(199780);

    // 1. Base walkable limestone sidewalk across all 80x80 tiles + outer canal frame
    for (let r = 0; r < this.rows; r++) {
      this.grid[r] = new Array(this.cols).fill(TILE.SIDEWALK);
    }
    for (let i = 0; i < this.cols; i++) {
      this.grid[0][i] = TILE.WATER;
      this.grid[this.rows - 1][i] = TILE.WATER;
    }
    for (let r = 0; r < this.rows; r++) {
      this.grid[r][0] = TILE.WATER;
      this.grid[r][this.cols - 1] = TILE.WATER;
    }

    const fillRect = (c1, r1, c2, r2, tile) => {
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          if (r > 0 && r < this.rows - 1 && c > 0 && c < this.cols - 1) {
            this.grid[r][c] = tile;
          }
        }
      }
    };

    // 2. Carve Parks, Gardens, Plazas & Off-Street Bays from declarative data
    for (const [c1, r1, c2, r2, tName] of ZONES) {
      fillRect(c1, r1, c2, r2, TILE[tName]);
    }

    // 3. Carve Unbroken Road Network ON TOP so zero roads are ever severed
    for (const [c1, r1, c2, r2] of ROADS) {
      fillRect(c1, r1, c2, r2, TILE.ROAD);
    }

    // 4. Elevated JR Yamanote Line Viaduct along col 24:
    //    Solid concrete railway pier EXCEPT where East-West roads pass underneath (Shinjuku O-Guard underpasses!)
    for (let r = 2; r < this.rows - 2; r++) {
      if (this.grid[r][JR_VIADUCT_COL] === TILE.ROAD) {
        this.underpassRows.add(r);
      } else {
        this.grid[r][JR_VIADUCT_COL] = TILE.RAIL;
      }
    }

    // 5. Build All 5 Megadistrict Buildings from declarative data
    for (const def of BUILDINGS) {
      const pal = PALETTES[def.pal] || PALETTES.kabukiRed;
      for (let r = def.r; r < def.r + def.h; r++) {
        for (let c = def.c; c < def.c + def.w; c++) {
          this.grid[r][c] = TILE.BUILDING;
        }
      }
      this.buildings.push({
        col: def.c,
        row: def.r,
        wTiles: def.w,
        hTiles: def.h,
        x: def.c * TILE_SIZE,
        y: def.r * TILE_SIZE,
        w: def.w * TILE_SIZE,
        h: def.h * TILE_SIZE,
        height: def.height,
        seed: Math.floor(rand() * 100000),
        palette: pal,
        accentColor: def.accent,
        sign: def.sign,
        interiorId: def.interiorId || null,
        hasHelipad: def.w >= 4 && def.h >= 3 && def.height > 1.8 && pal.roofStyle === 'flat',
        hasSkylight: def.w >= 2 && def.h >= 2 && pal.roofStyle === 'flat' && rand() < 0.55,
        hasWaterTower: def.w >= 2 && pal.roofStyle === 'flat' && rand() < 0.5,
        hasGarden: def.w >= 2 && pal.roofStyle === 'flat' && rand() < 0.5,
        hasAwning: true,
        openS: true,
        openN: true,
        sprite: null,
      });
    }

    const isWalkable = (c, r) => {
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return false;
      const t = this.grid[r][c];
      return t !== TILE.BUILDING && t !== TILE.WATER && t !== TILE.RAIL;
    };

    for (const b of this.buildings) {
      const midC = b.col + Math.floor(b.wTiles / 2);
      b.openS = isWalkable(midC, b.row + b.hTiles);
      b.openN = isWalkable(midC, b.row - 1);
      b.hasAwning = b.openS && (b.interiorId ? true : rand() < 0.75);
      b.sprite = bakeBuildingSprite(b);
    }

    // 6. Iconic 3D Landmarks across Greater Shinjuku!
    // TOHO Godzilla Head
    this.landmarks.push({ type: 'godzilla', x: 40.5 * TILE_SIZE, y: 31.0 * TILE_SIZE, z: 90 });
    // Kabukicho Ichibangai & Central Road Red Arches
    this.landmarks.push({ type: 'arch', x: 39.5 * TILE_SIZE, y: 48.5 * TILE_SIZE, width: TILE_SIZE * 2.2, text: '歌舞伎町一番街' });
    this.landmarks.push({ type: 'arch', x: 33.0 * TILE_SIZE, y: 48.5 * TILE_SIZE, width: TILE_SIZE * 2.2, text: '歌舞伎町一番街' });
    // Shin-Okubo Koreatown Gate
    this.landmarks.push({ type: 'arch', x: 35.5 * TILE_SIZE, y: 19.6 * TILE_SIZE, width: TILE_SIZE * 2.2, text: '新大久保コリアンタウン' });
    // Hanazono Shrine & Shinjuku Gyoen Torii / Gates
    this.landmarks.push({ type: 'torii', x: 53.5 * TILE_SIZE, y: 47.5 * TILE_SIZE, width: 62 });
    this.landmarks.push({ type: 'torii', x: 67.5 * TILE_SIZE, y: 53.5 * TILE_SIZE, width: 68 });

    // 7. Enterable Building Doorways
    this.doorways = DOORWAYS.map((d) => ({
      ...d,
      wx: d.x * TILE_SIZE,
      wy: d.y * TILE_SIZE,
      radius: 30,
    }));

    // 8. Working Traffic Light Intersections
    this.trafficLights = TRAFFIC_LIGHTS.map((tl, idx) => ({
      ...tl,
      x: (tl.col + 0.5) * TILE_SIZE,
      y: (tl.row + 0.5) * TILE_SIZE,
      phaseOffset: (idx % 2) * 12,
      nsState: 'green', // 'green' | 'yellow' | 'red'
      ewState: 'red',
    }));

    // 9. Lush Trees in Shinjuku Gyoen, Shinjuku Central Park, Okubo Park, Hanazono Shrine & Boulevards
    for (let r = 4; r < this.rows - 4; r += 2) {
      for (let c = 4; c < this.cols - 4; c += 2) {
        if (this.grid[r][c] === TILE.PARK && rand() < 0.42) {
          const tx = (c + 0.3 + rand() * 0.8) * TILE_SIZE;
          const ty = (r + 0.3 + rand() * 0.8) * TILE_SIZE;
          if (this.getTileAt(tx, ty) === TILE.PARK) {
            this.trees.push({
              x: tx,
              y: ty,
              scale: 0.72 + rand() * 0.34,
              variant: Math.floor(rand() * 3),
            });
          }
        }
      }
    }

    // Streetlamps, Golden Gai Red Lanterns, Hydrants & Park Benches (all destructible!)
    for (let r = 6; r < this.rows - 6; r += 6) {
      for (let c = 6; c < this.cols - 6; c += 6) {
        if (this.grid[r][c] === TILE.SIDEWALK) {
          const isKabukiOrGai = c >= 30 && c <= 56 && r >= 26 && r <= 48;
          const isKorea = c >= 28 && c <= 55 && r >= 4 && r <= 19;
          this.streetProps.push({
            type: 'lamp',
            x: (c + 0.5) * TILE_SIZE,
            y: (r + 0.5) * TILE_SIZE,
            lantern: isKabukiOrGai || isKorea,
            broken: false,
            fallAngle: 0,
          });
        }
      }
    }
    // Extra dense red lanterns in Golden Gai
    for (const [lx, ly] of [[52.2, 31.5], [54.2, 31.5], [52.2, 35.5], [54.2, 35.5], [38.2, 42.5], [40.8, 42.5]]) {
      this.streetProps.push({ type: 'lamp', x: lx * TILE_SIZE, y: ly * TILE_SIZE, lantern: true, broken: false, fallAngle: 0 });
    }
    for (const [hx, hy] of [[34.5, 48.3], [41.5, 36.5], [47.5, 43.5], [13.5, 48.5], [44.5, 59.5], [37.5, 20.5]]) {
      this.streetProps.push({ type: 'hydrant', x: hx * TILE_SIZE, y: hy * TILE_SIZE, broken: false, geyserTimer: 0 });
    }
    for (const [bx, by] of [[30.5, 15.2], [36.5, 29.5], [36.5, 34.5], [36.5, 56.5], [11.5, 45.5], [65.5, 58.5], [9.5, 65.5]]) {
      this.streetProps.push({ type: 'bench', x: bx * TILE_SIZE, y: by * TILE_SIZE, broken: false, fallAngle: 0 });
    }

    // 10. Payphones, Off-Street Pay 'n' Spray Bays, Outdoor Quick-Shops & Grand Shinjuku Race Circuit!
    this.payphones = [
      { id: 0, x: 38.3 * TILE_SIZE, y: 44.0 * TILE_SIZE, label: '歌舞伎町セントラル公衆電話' },
      { id: 1, x: 36.2 * TILE_SIZE, y: 34.8 * TILE_SIZE, label: 'シネシティ広場公衆電話' },
      { id: 2, x: 37.5 * TILE_SIZE, y: 56.5 * TILE_SIZE, label: '新宿アルタ前公衆電話' },
      { id: 3, x: 13.5 * TILE_SIZE, y: 46.5 * TILE_SIZE, label: '東京都庁前公衆電話' },
      { id: 4, x: 40.5 * TILE_SIZE, y: 11.2 * TILE_SIZE, label: '新大久保公衆電話' },
      { id: 5, x: 63.5 * TILE_SIZE, y: 52.8 * TILE_SIZE, label: '新宿御苑前公衆電話' },
    ];

    this.garages = [
      { x: 37.8 * TILE_SIZE, y: 23.8 * TILE_SIZE, radius: 40, cost: 150, label: "PAY 'N' SPRAY" },
      { x: 46.8 * TILE_SIZE, y: 33.8 * TILE_SIZE, radius: 40, cost: 150, label: "PAY 'N' SPRAY" },
      { x: 18.8 * TILE_SIZE, y: 38.8 * TILE_SIZE, radius: 40, cost: 150, label: "PAY 'N' SPRAY" },
      { x: 44.8 * TILE_SIZE, y: 62.8 * TILE_SIZE, radius: 40, cost: 150, label: "PAY 'N' SPRAY" },
    ];

    this.shops = [
      { x: 34.5 * TILE_SIZE, y: 47.5 * TILE_SIZE, radius: 30, cost: 120, label: 'SHOP' },
      { x: 18.5 * TILE_SIZE, y: 47.5 * TILE_SIZE, radius: 30, cost: 120, label: 'SHOP' },
      { x: 52.5 * TILE_SIZE, y: 58.8 * TILE_SIZE, radius: 30, cost: 120, label: 'SHOP' },
    ];

    // Grand Greater-Shinjuku 6-Checkpoint Circuit (Kabukicho -> O-Guard -> Tocho -> Shinjuku Sta/Alta -> Meiji-dori -> Shin-Okubo -> TOHO!)
    this.raceCheckpoints = [
      { x: 24.5 * TILE_SIZE, y: 50.0 * TILE_SIZE }, // 1. 新宿大ガード下トンネル！
      { x: 11.5 * TILE_SIZE, y: 45.0 * TILE_SIZE }, // 2. 東京都庁ツインタワー前！
      { x: 11.5 * TILE_SIZE, y: 61.5 * TILE_SIZE }, // 3. 新宿中央公園前！
      { x: 42.5 * TILE_SIZE, y: 60.5 * TILE_SIZE }, // 4. 新宿東口・アルタ／伊勢丹通り！
      { x: 57.5 * TILE_SIZE, y: 21.5 * TILE_SIZE }, // 5. 明治通り・東新宿交差点！
      { x: 39.5 * TILE_SIZE, y: 37.5 * TILE_SIZE }, // 6. 歌舞伎町・東宝ゴジラ前ゴール！
    ];

    // 11. Collect Road, Walkable & Intersection nodes
    for (let r = 2; r < this.rows - 2; r++) {
      for (let c = 2; c < this.cols - 2; c++) {
        const t = this.grid[r][c];
        if (t === TILE.ROAD) {
          this.roadTiles.push({ c, r, x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
          // Detect 4-way or 3-way road junctions automatically for traffic turns
          const n = this.grid[r - 1][c] === TILE.ROAD;
          const s = this.grid[r + 1][c] === TILE.ROAD;
          const w = this.grid[r][c - 1] === TILE.ROAD;
          const e = this.grid[r][c + 1] === TILE.ROAD;
          if ((n || s) && (w || e) && r % 2 === 0 && c % 2 === 0) {
            this.intersections.push({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
          }
        } else if (t === TILE.PLAZA || t === TILE.PARK || t === TILE.SIDEWALK) {
          this.walkTiles.push({ c, r, x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
        }
      }
    }
  }

  updateDynamicWorld(dt, globalTime) {
    // 1. Update JR Yamanote Line Train (stops 5.0s at JR Shin-Okubo & JR Shinjuku platforms!)
    if (this.train.stopTimer > 0) {
      this.train.stopTimer -= dt;
      if (this.train.stopTimer <= 0) {
        this.train.stopTimer = 0;
        this.train.stoppedStation = null;
      }
    } else {
      const prevY = this.train.y;
      this.train.y += this.train.vy * dt;
      for (const st of this.trainStations) {
        if (this.train.lastStoppedId !== st.id && prevY < st.stopY && this.train.y >= st.stopY) {
          this.train.y = st.stopY;
          this.train.stopTimer = 5.0;
          this.train.stoppedStation = st;
          this.train.lastStoppedId = st.id;
          break;
        }
      }
      if (this.train.y > (this.rows + 8) * TILE_SIZE) {
        this.train.y = -8 * TILE_SIZE;
        this.train.lastStoppedId = null;
      }
    }

    // 2. Update Traffic Light cycles (24s full cycle: 9.5s NS Green -> 2.5s NS Yellow -> 9.5s EW Green -> 2.5s EW Yellow)
    for (const tl of this.trafficLights) {
      const t = (globalTime + tl.phaseOffset) % 24;
      if (t < 9.5) {
        tl.nsState = 'green';
        tl.ewState = 'red';
      } else if (t < 12.0) {
        tl.nsState = 'yellow';
        tl.ewState = 'red';
      } else if (t < 21.5) {
        tl.nsState = 'red';
        tl.ewState = 'green';
      } else {
        tl.nsState = 'red';
        tl.ewState = 'yellow';
      }
    }
  }

  // Check if an approaching civilian car should stop for a red/yellow traffic light ahead
  shouldStopForTrafficLight(x, y, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const isNS = Math.abs(sin) > Math.abs(cos);

    for (const tl of this.trafficLights) {
      const state = isNS ? tl.nsState : tl.ewState;
      if (state === 'green') continue;
      const dx = tl.x - x;
      const dy = tl.y - y;
      const distTotal = Math.hypot(dx, dy);
      if (distTotal < 55 || distTotal > 145) continue;
      // Only stop if intersection is ahead of the vehicle (not already inside/past it!)
      const dot = (dx * cos + dy * sin) / distTotal;
      if (dot > 0.72) return true;
    }
    return false;
  }

  // The ground is baked into 1024px chunks instead of one 5120px canvas:
  // a single canvas that large exceeds the iOS Safari size limit and renders blank.
  bakeGroundCanvas() {
    const CH = 1024;
    this.groundChunkSize = CH;
    this.groundChunks = [];
    for (let y0 = 0; y0 < WORLD_H; y0 += CH) {
      for (let x0 = 0; x0 < WORLD_W; x0 += CH) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(CH, WORLD_W - x0);
        canvas.height = Math.min(CH, WORLD_H - y0);
        const ctx = canvas.getContext('2d');
        ctx.translate(-x0, -y0);
        const c0 = Math.max(0, Math.floor(x0 / TILE_SIZE) - 1);
        const r0 = Math.max(0, Math.floor(y0 / TILE_SIZE) - 1);
        const c1 = Math.min(this.cols - 1, Math.ceil((x0 + CH) / TILE_SIZE));
        const r1 = Math.min(this.rows - 1, Math.ceil((y0 + CH) / TILE_SIZE));
        this.paintGround(ctx, c0, r0, c1, r1);
        this.groundChunks.push({ x: x0, y: y0, canvas });
      }
    }
  }

  // Paints tiles c0..c1 / r0..r1 (inclusive). Randomness is seeded per tile so chunk seams match.
  paintGround(ctx, c0, r0, c1, r1) {
    let rand = Math.random;

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        rand = mulberry32(9780 + r * 1009 + c * 7919);
        const t = this.grid[r][c];
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (t === TILE.ROAD) {
          const isCentral = (c === 39 || c === 40) && r >= 37 && r <= 48;
          const isUnderpass = c === JR_VIADUCT_COL;
          ctx.fillStyle = isUnderpass ? '#454d5c' : isCentral ? '#6b6469' : '#5c6575';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          for (let i = 0; i < 3; i++) {
            ctx.fillStyle = rand() < 0.5 ? 'rgba(255, 250, 238, 0.04)' : 'rgba(30, 36, 56, 0.06)';
            ctx.beginPath();
            ctx.ellipse(x + rand() * TILE_SIZE, y + rand() * TILE_SIZE, 8 + rand() * 10, 4 + rand() * 6, rand(), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (t === TILE.RAIL) {
          // JR Railway embankment & gravel ballast under viaduct
          ctx.fillStyle = '#737985';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#555b66';
          ctx.fillRect(x + 8, y, TILE_SIZE - 16, TILE_SIZE);
        } else if (t === TILE.SIDEWALK || t === TILE.BUILDING) {
          ctx.fillStyle = '#ede4cf';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          const toneShift = (rand() - 0.5) * 8;
          ctx.fillStyle = toneShift > 0 ? 'rgba(255, 252, 240, 0.22)' : 'rgba(165, 146, 118, 0.12)';
          ctx.fillRect(x + 2, y + 2, TILE_SIZE / 2 - 4, TILE_SIZE / 2 - 4);
          ctx.fillRect(x + TILE_SIZE / 2 + 2, y + TILE_SIZE / 2 + 2, TILE_SIZE / 2 - 4, TILE_SIZE / 2 - 4);
          ctx.strokeStyle = 'rgba(150, 134, 110, 0.22)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (t === TILE.PARK) {
          ctx.fillStyle = '#7ac26b';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = 'rgba(168, 224, 116, 0.32)';
          ctx.beginPath();
          ctx.ellipse(x + 16 + rand() * 32, y + 16 + rand() * 32, 18, 13, rand(), 0, Math.PI * 2);
          ctx.fill();
          if (rand() < 0.68) {
            const fx = x + 10 + rand() * 44;
            const fy = y + 10 + rand() * 44;
            ctx.fillStyle = ['#fff8d6', '#ffd6e0', '#d6f2ff', '#ffe680'][Math.floor(rand() * 4)];
            ctx.beginPath();
            ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (t === TILE.PLAZA) {
          ctx.fillStyle = '#f4ecd8';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#e8dcc2';
          ctx.fillRect(x + 4, y + 4, 24, 24);
          ctx.fillRect(x + 36, y + 36, 24, 24);
          ctx.strokeStyle = 'rgba(155, 138, 112, 0.22)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else if (t === TILE.WATER) {
          ctx.fillStyle = '#5bb5cc';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = 'rgba(180, 242, 255, 0.25)';
          ctx.beginPath();
          ctx.ellipse(x + 22, y + 20, 14, 4, 0, 0, Math.PI * 2);
          ctx.ellipse(x + 44, y + 46, 16, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Crisp stone curbs along all streets
    for (let r = Math.max(1, r0); r <= Math.min(this.rows - 2, r1); r++) {
      for (let c = Math.max(1, c0); c <= Math.min(this.cols - 2, c1); c++) {
        if (this.grid[r][c] !== TILE.ROAD) {
          const x = c * TILE_SIZE;
          const y = r * TILE_SIZE;
          if (this.grid[r - 1][c] === TILE.ROAD) {
            ctx.fillStyle = '#f7f1e3';
            ctx.fillRect(x, y, TILE_SIZE, 5);
            ctx.fillStyle = 'rgba(32, 38, 60, 0.2)';
            ctx.fillRect(x, y - 3, TILE_SIZE, 3);
          }
          if (this.grid[r + 1][c] === TILE.ROAD) {
            ctx.fillStyle = '#d6cab0';
            ctx.fillRect(x, y + TILE_SIZE - 5, TILE_SIZE, 5);
            ctx.fillStyle = 'rgba(32, 38, 60, 0.24)';
            ctx.fillRect(x, y + TILE_SIZE, TILE_SIZE, 3);
          }
          if (this.grid[r][c - 1] === TILE.ROAD) {
            ctx.fillStyle = '#f7f1e3';
            ctx.fillRect(x, y, 5, TILE_SIZE);
            ctx.fillStyle = 'rgba(32, 38, 60, 0.18)';
            ctx.fillRect(x - 3, y, 3, TILE_SIZE);
          }
          if (this.grid[r][c + 1] === TILE.ROAD) {
            ctx.fillStyle = '#d6cab0';
            ctx.fillRect(x + TILE_SIZE - 5, y, 5, TILE_SIZE);
            ctx.fillStyle = 'rgba(32, 38, 60, 0.22)';
            ctx.fillRect(x + TILE_SIZE, y, 3, TILE_SIZE);
          }
        }
      }
    }

    // Center dashed lines on straight 2-lane road segments
    ctx.fillStyle = 'rgba(247, 214, 120, 0.75)';
    for (let r = Math.max(2, r0); r <= Math.min(this.rows - 3, r1); r++) {
      for (let c = Math.max(2, c0); c <= Math.min(this.cols - 3, c1); c++) {
        if (this.grid[r][c] !== TILE.ROAD) continue;
        const isVertPair =
          this.grid[r][c + 1] === TILE.ROAD &&
          this.grid[r][c - 1] !== TILE.ROAD &&
          this.grid[r][c + 2] !== TILE.ROAD &&
          this.grid[r - 1][c] === TILE.ROAD &&
          this.grid[r + 1][c] === TILE.ROAD;
        if (isVertPair) {
          ctx.fillRect((c + 1) * TILE_SIZE - 2, r * TILE_SIZE + 12, 4, 16);
          ctx.fillRect((c + 1) * TILE_SIZE - 2, r * TILE_SIZE + 38, 4, 16);
        }
        const isHorizPair =
          this.grid[r + 1][c] === TILE.ROAD &&
          this.grid[r - 1][c] !== TILE.ROAD &&
          this.grid[r + 2][c] !== TILE.ROAD &&
          this.grid[r][c - 1] === TILE.ROAD &&
          this.grid[r][c + 1] === TILE.ROAD;
        if (isHorizPair) {
          ctx.fillRect(c * TILE_SIZE + 12, (r + 1) * TILE_SIZE - 2, 16, 4);
          ctx.fillRect(c * TILE_SIZE + 38, (r + 1) * TILE_SIZE - 2, 16, 4);
        }
      }
    }

    // Yasukuni-dori wide 3-lane boulevard lane dashes (skipping both 4-way and 3-way T-intersections!)
    ctx.fillStyle = 'rgba(247, 214, 120, 0.82)';
    for (let c = 4; c <= 75; c++) {
      if (this.grid[48][c] !== TILE.ROAD && this.grid[52][c] !== TILE.ROAD) {
        ctx.fillRect(c * TILE_SIZE + 12, 50.0 * TILE_SIZE - 1.5, 16, 3);
        ctx.fillRect(c * TILE_SIZE + 38, 50.0 * TILE_SIZE - 1.5, 16, 3);
        ctx.fillRect(c * TILE_SIZE + 12, 51.0 * TILE_SIZE - 1.5, 16, 3);
        ctx.fillRect(c * TILE_SIZE + 38, 51.0 * TILE_SIZE - 1.5, 16, 3);
      }
    }

    // Zebra crosswalks at signalised intersections, only on arms where a road actually continues
    ctx.fillStyle = 'rgba(250, 245, 232, 0.72)';
    const isRoadTile = (cc, rr) => this.grid[rr]?.[cc] === TILE.ROAD;
    for (const tl of this.trafficLights) {
      const ix = (tl.col - 0.5) * TILE_SIZE;
      const iy = (tl.row - 0.5) * TILE_SIZE;
      const armN = isRoadTile(tl.col, tl.row - 2);
      const armS = isRoadTile(tl.col, tl.row + 2);
      const armW = isRoadTile(tl.col - 2, tl.row);
      const armE = isRoadTile(tl.col + 2, tl.row);
      for (let s = 8; s < TILE_SIZE * 2 - 8; s += 16) {
        if (armN) ctx.fillRect(ix + s, iy - 18, 8, 12);
        if (armS) ctx.fillRect(ix + s, iy + TILE_SIZE * 2 + 6, 8, 12);
        if (armW) ctx.fillRect(ix - 18, iy + s, 12, 8);
        if (armE) ctx.fillRect(ix + TILE_SIZE * 2 + 6, iy + s, 12, 8);
      }
    }

    // Benches are rendered live as destructible depth-sorted 3/4 props in renderer.js
  }

  getTileAt(x, y) {
    const c = Math.floor(x / TILE_SIZE);
    const r = Math.floor(y / TILE_SIZE);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return TILE.WATER;
    return this.grid[r][c];
  }

  isSolid(x, y) {
    const t = this.getTileAt(x, y);
    return t === TILE.BUILDING || t === TILE.WATER || t === TILE.RAIL;
  }

  isRoad(x, y) {
    return this.getTileAt(x, y) === TILE.ROAD;
  }

  getDistrictName(x, y) {
    const c = Math.floor(x / TILE_SIZE);
    const r = Math.floor(y / TILE_SIZE);
    for (const d of DISTRICTS) {
      if (c >= d.x1 && c <= d.x2 && r >= d.y1 && r <= d.y2) {
        return d.name;
      }
    }
    return '新宿・歌舞伎町';
  }

  resolveCircleCollision(x, y, radius) {
    let nx = Math.max(TILE_SIZE + radius, Math.min(WORLD_W - TILE_SIZE - radius, x));
    let ny = Math.max(TILE_SIZE + radius, Math.min(WORLD_H - TILE_SIZE - radius, y));
    let hit = false;

    const minC = Math.max(0, Math.floor((nx - radius) / TILE_SIZE));
    const maxC = Math.min(this.cols - 1, Math.floor((nx + radius) / TILE_SIZE));
    const minR = Math.max(0, Math.floor((ny - radius) / TILE_SIZE));
    const maxR = Math.min(this.rows - 1, Math.floor((ny + radius) / TILE_SIZE));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const t = this.grid[r][c];
        if (t !== TILE.BUILDING && t !== TILE.WATER && t !== TILE.RAIL) continue;

        const rx = c * TILE_SIZE;
        const ry = r * TILE_SIZE;
        const closestX = Math.max(rx, Math.min(nx, rx + TILE_SIZE));
        const closestY = Math.max(ry, Math.min(ny, ry + TILE_SIZE));
        const dx = nx - closestX;
        const dy = ny - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < radius * radius) {
          hit = true;
          const dist = Math.sqrt(distSq) || 0.001;
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          ny += (dy / dist) * overlap;
        }
      }
    }

    return { x: nx, y: ny, hit };
  }

  // Find nearest road tile center within `maxRing` tiles (O(1) local search for off-road recovery!)
  findNearestRoadCenter(x, y, maxRing = 6) {
    const c0 = Math.floor(x / TILE_SIZE);
    const r0 = Math.floor(y / TILE_SIZE);
    let best = null;
    let bestD2 = Infinity;
    for (let dr = -maxRing; dr <= maxRing; dr++) {
      const r = r0 + dr;
      if (r < 1 || r >= this.rows - 1) continue;
      for (let dc = -maxRing; dc <= maxRing; dc++) {
        const c = c0 + dc;
        if (c < 1 || c >= this.cols - 1) continue;
        if (this.grid[r][c] === TILE.ROAD) {
          const rx = (c + 0.5) * TILE_SIZE;
          const ry = (r + 0.5) * TILE_SIZE;
          const d2 = (rx - x) * (rx - x) + (ry - y) * (ry - y);
          if (d2 < bestD2) {
            bestD2 = d2;
            best = { x: rx, y: ry, c, r };
          }
        }
      }
    }
    return best;
  }

  // Nearest road tile at least `minD` px away, with a lane-correct heading
  findRoadSpawnNear(x, y, minD = 80) {
    const T = TILE_SIZE;
    const c0 = Math.floor(x / T);
    const r0 = Math.floor(y / T);
    let best = null;
    let bestD = Infinity;
    for (let dr = -8; dr <= 8; dr++) {
      for (let dc = -8; dc <= 8; dc++) {
        const c = c0 + dc;
        const r = r0 + dr;
        if (this.grid[r]?.[c] !== TILE.ROAD) continue;
        const cx = (c + 0.5) * T;
        const cy = (r + 0.5) * T;
        const d = Math.hypot(cx - x, cy - y);
        if (d > minD && d < bestD) {
          bestD = d;
          best = { x: cx, y: cy, c, r };
        }
      }
    }
    if (!best) return this.getRandomRoadSpawn();
    const g = this.grid;
    const { c, r } = best;
    let angle = 0;
    if (g[r]?.[c + 1] === TILE.ROAD || g[r]?.[c - 1] === TILE.ROAD) {
      // E-W road (two rows): left-hand traffic -> upper row heads East, lower row heads West
      angle = g[r + 1]?.[c] === TILE.ROAD ? 0 : Math.PI;
    }
    if (g[r - 1]?.[c] === TILE.ROAD && g[r + 1]?.[c] === TILE.ROAD) {
      angle = g[r]?.[c + 1] === TILE.ROAD ? -Math.PI / 2 : Math.PI / 2;
    }
    return { x: best.x, y: best.y, angle };
  }

  getRandomRoadSpawn() {
    if (this.roadTiles.length > 0) {
      for (let attempt = 0; attempt < 15; attempt++) {
        const t = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
        const { c, r, x, y } = t;
        const n = this.grid[r - 1]?.[c] === TILE.ROAD;
        const s = this.grid[r + 1]?.[c] === TILE.ROAD;
        const w = this.grid[r]?.[c - 1] === TILE.ROAD;
        const e = this.grid[r]?.[c + 1] === TILE.ROAD;

        // Japanese Left-Hand Traffic (左側通行) natural lane direction!
        if (!w && e && n && s) return { x, y, angle: -Math.PI / 2 }; // West lane -> Northbound
        if (!e && w && n && s) return { x, y, angle: Math.PI / 2 };  // East lane -> Southbound
        if (!n && s && e && w) return { x, y, angle: 0 };            // North lane -> Eastbound
        if (!s && n && e && w) return { x, y, angle: Math.PI };      // South lane -> Westbound
      }
      const t = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
      const dirs = [];
      if (this.isRoad(t.x + TILE_SIZE, t.y)) dirs.push(0);
      if (this.isRoad(t.x - TILE_SIZE, t.y)) dirs.push(Math.PI);
      if (this.isRoad(t.x, t.y + TILE_SIZE)) dirs.push(Math.PI / 2);
      if (this.isRoad(t.x, t.y - TILE_SIZE)) dirs.push(-Math.PI / 2);
      const angle = dirs.length > 0 ? dirs[Math.floor(Math.random() * dirs.length)] : 0;
      return { x: t.x, y: t.y, angle };
    }
    return { x: this.startPos.x, y: this.startPos.y, angle: 0 };
  }

  getRandomSidewalkPos() {
    if (this.walkTiles.length > 0) {
      const t = this.walkTiles[Math.floor(Math.random() * this.walkTiles.length)];
      return { x: t.x, y: t.y };
    }
    return { x: this.startPos.x, y: this.startPos.y };
  }
}
