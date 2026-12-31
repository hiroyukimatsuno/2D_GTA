// Full-Screen Interactive 80x80 Greater Shinjuku Map & GPS Waypoint Pin System
import { TILE, TILE_SIZE, MAP_COLS, MAP_ROWS, WORLD_W, WORLD_H, TURF_ZONES } from './constants.js';

export class WorldMapOverlay {
  constructor(world) {
    this.world = world;
    this.open = false;
    this.overlay = document.getElementById('worldmap-overlay');
    this.canvas = document.getElementById('worldmap-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.closeBtn = document.getElementById('worldmap-close');
    this.clearPinBtn = document.getElementById('worldmap-clear-pin');
    this.turfSummary = document.getElementById('worldmap-turf-summary');
    this.baseCanvas = null;

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.setOpen(false);
      });
    }
    if (this.clearPinBtn) {
      this.clearPinBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.world.waypoint = null;
        this.world.showBanner('📍 目的地ピンを解除しました', 1.2);
      });
    }
    if (this.canvas) {
      this.canvas.addEventListener('click', (e) => this.handleClick(e));
      this.canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.world.waypoint = null;
      });
    }
  }

  toggle() {
    this.setOpen(!this.open);
  }

  setOpen(flag) {
    this.open = !!flag;
    if (this.overlay) {
      this.overlay.classList.toggle('hidden', !this.open);
    }
    if (this.open) {
      this.render();
    }
  }

  ensureBaseMap() {
    if (this.baseCanvas || !this.canvas) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const tw = w / MAP_COLS;
    const th = h / MAP_ROWS;
    const grid = this.world.city.grid;

    for (let r = 0; r < MAP_ROWS; r++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const t = grid[r][col];
        if (t === TILE.ROAD) ctx.fillStyle = '#555e6e';
        else if (t === TILE.RAIL) ctx.fillStyle = '#4e9168';
        else if (t === TILE.BUILDING) ctx.fillStyle = '#c47b60';
        else if (t === TILE.PARK) ctx.fillStyle = '#6db860';
        else if (t === TILE.WATER) ctx.fillStyle = '#4ea5bd';
        else if (t === TILE.PLAZA) ctx.fillStyle = '#ebe1ca';
        else ctx.fillStyle = '#dfd4bc';
        ctx.fillRect(col * tw, r * th, tw + 0.5, th + 0.5);
      }
    }
    this.baseCanvas = c;
  }

  handleClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = Math.max(TILE_SIZE, Math.min(WORLD_W - TILE_SIZE, nx * WORLD_W));
    const wy = Math.max(TILE_SIZE, Math.min(WORLD_H - TILE_SIZE, ny * WORLD_H));
    this.world.waypoint = { x: wx, y: wy };
    const district = this.world.city.getDistrictName(wx, wy);
    this.world.showBanner(`📍 ピン設定: ${district}`, 1.6);
    this.render();
  }

  render() {
    if (!this.open || !this.ctx || !this.canvas) return;
    this.ensureBaseMap();

    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const sx = w / WORLD_W;
    const sy = h / WORLD_H;
    const tw = w / MAP_COLS;
    const th = h / MAP_ROWS;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.baseCanvas, 0, 0);

    // 1. Turf Control Zones (rival-held vs player-conquered emerald)
    for (const z of TURF_ZONES) {
      const owned = this.world.turf && this.world.turf.conquered.has(z.id);
      ctx.fillStyle = owned ? 'rgba(74, 222, 128, 0.22)' : `${z.color}2e`;
      ctx.strokeStyle = owned ? 'rgba(74, 222, 128, 0.78)' : `${z.color}aa`;
      ctx.lineWidth = 1.6;
      const rx = z.x1 * tw;
      const ry = z.y1 * th;
      const rw = (z.x2 - z.x1 + 1) * tw;
      const rh = (z.y2 - z.y1 + 1) * th;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // 2. Moving JR Yamanote Line green train
    const tr = this.world.city.train;
    ctx.fillStyle = '#8ce954';
    ctx.fillRect(tr.x * sx - 2.5, (tr.y - tr.cars * 36) * sy, 5, tr.cars * 72 * sy);

    // 3. Enterable Building Doorways, Garages & Payphones
    for (const g of this.world.city.garages) {
      ctx.fillStyle = '#74ccf2';
      ctx.fillRect(g.x * sx - 3.5, g.y * sy - 3.5, 7, 7);
    }
    for (const d of this.world.city.doorways) {
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.wx * sx, d.wy * sy, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#141b26';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 4. District Labels
    const labels = [
      ['歌舞伎町', 41, 36],
      ['新大久保', 42, 10],
      ['東京都庁・西新宿', 12, 46],
      ['新宿中央公園', 9, 69],
      ['アルタ・JR新宿駅', 40, 63],
      ['新宿二丁目', 68, 36],
      ['新宿御苑', 68, 65],
      ['大ガード', 24.5, 50],
    ];
    ctx.font = '800 11px "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.textAlign = 'center';
    for (const [text, col, row] of labels) {
      const lx = col * tw;
      const ly = row * th;
      ctx.fillStyle = 'rgba(16, 22, 34, 0.72)';
      ctx.fillText(text, lx + 1, ly + 1);
      ctx.fillStyle = '#fff9e6';
      ctx.fillText(text, lx, ly);
    }

    // 5. Active Mission or Turf Objective
    const obj = this.world.missions.getObjectivePos() || (this.world.turf && this.world.turf.getObjectivePos());
    if (obj) {
      ctx.fillStyle = obj.color;
      ctx.beginPath();
      ctx.arc(obj.x * sx, obj.y * sy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#141b26';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 6. Custom GPS Waypoint Pin
    if (this.world.waypoint) {
      const wx = this.world.waypoint.x * sx;
      const wy = this.world.waypoint.y * sy;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(wx, wy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(wx, wy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Player Marker
    const px = this.world.player.x * sx;
    const py = this.world.player.y * sy;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(this.world.player.vehicle ? this.world.player.vehicle.angle : this.world.player.angle);
    ctx.fillStyle = '#fffef7';
    ctx.strokeStyle = '#141b26';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-5, -5.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (this.turfSummary && this.world.turf) {
      this.turfSummary.textContent = `縄張り制圧: ${this.world.turf.conquered.size} / ${TURF_ZONES.length} エリア`;
    }
  }
}
