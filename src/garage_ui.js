// Pay 'n' Spray & Personal Garage Vehicle Customization Modal (Paint, Armor Lv1-3, Engine Lv1-3, Nitro Mk1-3)
import { VEHICLE_TYPES } from './constants.js';
import { sfx } from './audio.js';

const PAINT_SWATCHES = [
  { hex: '#d94848', name: 'クリムゾン' },
  { hex: '#2b6cb0', name: 'ミッドナイト' },
  { hex: '#e8c15a', name: '湾岸ゴールド' },
  { hex: '#2f855a', name: 'エメラルド' },
  { hex: '#f4f1ea', name: 'パール白' },
  { hex: '#242936', name: 'マット黒' },
  { hex: '#ec4899', name: 'サクラ' },
  { hex: '#38bdf8', name: 'サイバー青' },
];

const ARMOR_COSTS = [400, 800, 1400];
const ENGINE_COSTS = [500, 950, 1600];
const NITRO_COSTS = [800, 1400, 2200];

export function applyVehicleUpgrades(v) {
  const spec = VEHICLE_TYPES[v.typeKey];
  if (!spec) return;
  const aLv = v.armorLv || 0;
  const eLv = v.engineLv || 0;
  v.maxHp = Math.round(spec.hp * (1 + aLv * 0.3));
  v.hp = Math.min(v.maxHp, Math.max(v.hp, v.maxHp));
  v.maxSpeed = Math.round(spec.maxSpeed * (1 + eLv * 0.09));
  v.accel = Math.round(spec.accel * (1 + eLv * 0.14));
}

export class GarageUI {
  constructor(world) {
    this.world = world;
    this.open = false;
    this.vehicle = null;
    this.overlay = document.getElementById('garage-overlay');
    this.body = document.getElementById('garage-body');
    this.titleEl = document.getElementById('garage-title');
    this.closeBtn = document.getElementById('garage-close');

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.close();
      });
    }
  }

  openFor(v) {
    if (!v || v.destroyed) return false;
    this.vehicle = v;
    this.open = true;
    if (this.overlay) this.overlay.classList.remove('hidden');
    this.render();
    return true;
  }

  close() {
    this.open = false;
    this.vehicle = null;
    if (this.overlay) this.overlay.classList.add('hidden');
  }

  buyPaint(hex) {
    const w = this.world;
    const v = this.vehicle;
    if (!v) return;
    if (w.player.cash < 150) {
      w.showBanner('所持金不足（塗装・修理: $150）', 1.4);
      return;
    }
    w.player.cash -= 150;
    v.color = hex;
    v.hp = v.maxHp;
    w.clearWanted();
    if (w.stats) w.stats.customUpgrades++;
    w.save.saveFrom(w);
    sfx.spray();
    w.showBanner('🎨 塗装＆フル修理完了！手配度クリア', 1.8);
    this.render();
  }

  buyArmor() {
    const w = this.world;
    const v = this.vehicle;
    if (!v) return;
    const lv = v.armorLv || 0;
    if (lv >= 3) return;
    const cost = ARMOR_COSTS[lv];
    if (w.player.cash < cost) {
      w.showBanner(`所持金不足（必要: $${cost}）`, 1.4);
      return;
    }
    w.player.cash -= cost;
    v.armorLv = lv + 1;
    applyVehicleUpgrades(v);
    if (w.stats) w.stats.customUpgrades++;
    w.save.saveFrom(w);
    sfx.pickup();
    w.showBanner(`🛡 車両装甲 Lv.${v.armorLv} 装着！（最大HP ${v.maxHp}）`, 1.8);
    this.render();
  }

  buyEngine() {
    const w = this.world;
    const v = this.vehicle;
    if (!v) return;
    const lv = v.engineLv || 0;
    if (lv >= 3) return;
    const cost = ENGINE_COSTS[lv];
    if (w.player.cash < cost) {
      w.showBanner(`所持金不足（必要: $${cost}）`, 1.4);
      return;
    }
    w.player.cash -= cost;
    v.engineLv = lv + 1;
    applyVehicleUpgrades(v);
    if (w.stats) w.stats.customUpgrades++;
    w.save.saveFrom(w);
    sfx.pickup();
    w.showBanner(`⚙ エンジンチューン Lv.${v.engineLv} 完了！`, 1.8);
    this.render();
  }

  buyNitro() {
    const w = this.world;
    const lv = w.save.nitroLevel || (w.save.unlockedNitro ? 1 : 0);
    if (lv >= 3) return;
    const cost = NITRO_COSTS[lv];
    if (w.player.cash < cost) {
      w.showBanner(`所持金不足（必要: $${cost}）`, 1.4);
      return;
    }
    w.player.cash -= cost;
    w.save.unlockedNitro = true;
    w.save.nitroLevel = lv + 1;
    if (w.stats) w.stats.customUpgrades++;
    w.save.saveFrom(w);
    sfx.missionComplete();
    w.showBanner(`🔥 ニトロシステム Mk.${w.save.nitroLevel} 搭載！`, 2.0);
    this.render();
  }

  render() {
    if (!this.body || !this.vehicle) return;
    const v = this.vehicle;
    const aLv = v.armorLv || 0;
    const eLv = v.engineLv || 0;
    const nLv = this.world.save.nitroLevel || (this.world.save.unlockedNitro ? 1 : 0);
    if (this.titleEl) {
      this.titleEl.textContent = `🔧 PAY 'N' SPRAY CUSTOM — ${v.name} (所持金 $${Math.floor(this.world.player.cash)})`;
    }

    const swatches = PAINT_SWATCHES.map(
      (s) =>
        `<button class="paint-swatch" data-hex="${s.hex}" title="${s.name} ($150)" style="background:${s.hex};">${s.name}</button>`
    ).join('');

    this.body.innerHTML = `
      <div class="garage-section">
        <div class="garage-label">🎨 ボディ塗装＆フル修理＆手配消し（各 $150）</div>
        <div class="swatch-grid">${swatches}</div>
      </div>
      <div class="garage-upgrades">
        <button id="upg-armor" class="garage-upg-btn" ${aLv >= 3 ? 'disabled' : ''}>
          <strong>🛡 装甲強化 Lv.${aLv}/3</strong>
          <span>${aLv >= 3 ? 'MAX' : `$${ARMOR_COSTS[aLv]} (+30% 耐久)`}</span>
        </button>
        <button id="upg-engine" class="garage-upg-btn" ${eLv >= 3 ? 'disabled' : ''}>
          <strong>⚙ エンジン Lv.${eLv}/3</strong>
          <span>${eLv >= 3 ? 'MAX' : `$${ENGINE_COSTS[eLv]} (最高速＆加速UP)`}</span>
        </button>
        <button id="upg-nitro" class="garage-upg-btn" ${nLv >= 3 ? 'disabled' : ''}>
          <strong>🔥 ニトロ Mk.${nLv}/3</strong>
          <span>${nLv >= 3 ? 'MAX' : `$${NITRO_COSTS[nLv]} (Shift加速強化)`}</span>
        </button>
      </div>
    `;

    this.body.querySelectorAll('.paint-swatch').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.buyPaint(btn.dataset.hex);
      });
    });
    const bA = document.getElementById('upg-armor');
    const bE = document.getElementById('upg-engine');
    const bN = document.getElementById('upg-nitro');
    if (bA) bA.addEventListener('click', () => this.buyArmor());
    if (bE) bE.addEventListener('click', () => this.buyEngine());
    if (bN) bN.addEventListener('click', () => this.buyNitro());
  }
}
