// Player Career Statistics & 8 Unlockable Achievements (実績・統計画面)
import { sfx } from './audio.js';

export const ACHIEVEMENTS = [
  { id: 'first_mission', title: '歌舞伎町の仕事人', desc: 'ミッションを初めてクリアする', check: (s, w) => w.missions.completedCount >= 1 },
  { id: 'driver_5km', title: '大新宿ドライバー', desc: '累計 3.0 km 以上移動する', check: (s) => s.distanceMeters >= 3000 },
  { id: 'turf_one', title: '最初の縄張り', desc: 'いずれかのエリアを制圧する', check: (s, w) => w.turf.conquered.size >= 1 },
  { id: 'turf_all', title: '大新宿の支配者', desc: '全4エリアの縄張りを制圧する', check: (s, w) => w.turf.conquered.size >= 4 },
  { id: 'secret_boss', title: '新宿の覇王', desc: '隠しボス「新宿の影・真宮 零」を撃破する', check: (s) => s.secretBossDefeated },
  { id: 'custom_king', title: '湾岸チューナー', desc: 'ガレージで車両カスタムを行う', check: (s) => s.customUpgrades >= 1 },
  { id: 'yamanote', title: '山手線の旅人', desc: 'JR山手線に乗車して移動する', check: (s) => s.trainRides >= 1 },
  { id: 'vandal', title: '夜の破壊者', desc: '街灯・消火栓・ベンチを10個破壊する', check: (s) => s.propsDestroyed >= 10 },
];

export class StatsManager {
  constructor() {
    this.distanceMeters = 0;
    this.propsDestroyed = 0;
    this.maxWantedSeconds = 0;
    this.currentWantedSeconds = 0;
    this.customUpgrades = 0;
    this.trainRides = 0;
    this.secretBossDefeated = false;
    this.unlocked = new Set();

    this.overlay = document.getElementById('stats-overlay');
    this.body = document.getElementById('stats-body');
    this.closeBtn = document.getElementById('stats-close');
    this.open = false;

    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.setOpen(false);
      });
    }
  }

  toJSON() {
    return {
      distanceMeters: Math.round(this.distanceMeters),
      propsDestroyed: this.propsDestroyed,
      maxWantedSeconds: Math.round(this.maxWantedSeconds),
      customUpgrades: this.customUpgrades,
      trainRides: this.trainRides,
      secretBossDefeated: this.secretBossDefeated,
      unlocked: Array.from(this.unlocked),
    };
  }

  fromJSON(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.distanceMeters === 'number') this.distanceMeters = data.distanceMeters;
    if (typeof data.propsDestroyed === 'number') this.propsDestroyed = data.propsDestroyed;
    if (typeof data.maxWantedSeconds === 'number') this.maxWantedSeconds = data.maxWantedSeconds;
    if (typeof data.customUpgrades === 'number') this.customUpgrades = data.customUpgrades;
    if (typeof data.trainRides === 'number') this.trainRides = data.trainRides;
    this.secretBossDefeated = !!data.secretBossDefeated;
    if (Array.isArray(data.unlocked)) this.unlocked = new Set(data.unlocked);
  }

  update(dt, world, movedPx) {
    this.distanceMeters += movedPx * 0.14;
    if (world.wantedStars > 0) {
      this.currentWantedSeconds += dt;
      if (this.currentWantedSeconds > this.maxWantedSeconds) {
        this.maxWantedSeconds = this.currentWantedSeconds;
      }
    } else {
      this.currentWantedSeconds = 0;
    }

    for (const ach of ACHIEVEMENTS) {
      if (!this.unlocked.has(ach.id) && ach.check(this, world)) {
        this.unlocked.add(ach.id);
        sfx.missionComplete();
        world.showBanner(`🏆 実績解除: ${ach.title}`, 2.6);
        if (world.save) world.save.saveFrom(world);
      }
    }
  }

  toggle(world) {
    this.setOpen(!this.open, world);
  }

  setOpen(flag, world = null) {
    this.open = !!flag;
    if (this.overlay) this.overlay.classList.toggle('hidden', !this.open);
    if (this.open && world) this.render(world);
  }

  render(world) {
    if (!this.body) return;
    const km = (this.distanceMeters / 1000).toFixed(2);
    const achHtml = ACHIEVEMENTS.map((a) => {
      const done = this.unlocked.has(a.id);
      return `<div class="ach-row ${done ? 'done' : ''}">
        <span>${done ? '🏆' : '🔒'} <strong>${a.title}</strong></span>
        <span class="ach-desc">${a.desc}</span>
      </div>`;
    }).join('');

    this.body.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card"><span>総移動距離</span><strong>${km} km</strong></div>
        <div class="stat-card"><span>クリア任務数</span><strong>${world.missions.completedCount} 件</strong></div>
        <div class="stat-card"><span>縄張り制圧</span><strong>${world.turf.conquered.size} / 4</strong></div>
        <div class="stat-card"><span>最長手配記録</span><strong>${Math.round(this.maxWantedSeconds)} 秒</strong></div>
        <div class="stat-card"><span>破壊オブジェクト</span><strong>${this.propsDestroyed} 個</strong></div>
        <div class="stat-card"><span>山手線乗車</span><strong>${this.trainRides} 回</strong></div>
      </div>
      <div class="ach-list">${achHtml}</div>
    `;
  }
}
