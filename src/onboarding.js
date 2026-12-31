// Lightweight 3-Step First-Play Onboarding Guide (non-blocking, skippable, persisted)
import { sfx } from './audio.js';

const STEPS = [
  {
    id: 'ride',
    label: 'ステップ 1 / 3',
    text: 'すぐ左の車かバイクに近づいて [E] で乗ってみよう',
  },
  {
    id: 'shop',
    label: 'ステップ 2 / 3',
    text: '徒歩で「🚪 ドンキ入店」に近づいて [E] で中を見てみよう',
  },
  {
    id: 'mission',
    label: 'ステップ 3 / 3',
    text: '[M] キー または黄色の「📞 仕事」で最初の仕事を受けよう',
  },
];

export class OnboardingGuide {
  constructor(world) {
    this.world = world;
    this.step = 0; // 0..2 active, 3 = finished
    this.done = false;
    this.box = document.getElementById('onboarding-guide');
    this.stepEl = document.getElementById('onboarding-step');
    this.textEl = document.getElementById('onboarding-text');
    this.skipBtn = document.getElementById('onboarding-skip');

    if (this.skipBtn) {
      this.skipBtn.addEventListener('click', (e) => {
        e.currentTarget.blur();
        this.finish(false);
      });
    }
  }

  loadState(flag) {
    this.done = !!flag;
    if (this.done) this.step = STEPS.length;
    this.syncUI();
  }

  getGuideTarget() {
    if (this.done || !this.world.started || this.world.interiors.isInside) return null;
    if (this.step === 0) {
      const starter = this.world.vehicles.find((v) => !v.destroyed && (v.typeKey === 'bike' || v.typeKey === 'sports'));
      return starter ? { x: starter.x, y: starter.y, color: '#f7d560' } : null;
    }
    if (this.step === 1) {
      const donki = this.world.city.doorways.find((d) => d.id === 'donki');
      return donki ? { x: donki.wx, y: donki.wy, color: '#f7d560' } : null;
    }
    if (this.step === 2) {
      const ph = this.world.city.payphones[0];
      return ph ? { x: ph.x, y: ph.y, color: '#f7d560' } : null;
    }
    return null;
  }

  update() {
    if (this.done || !this.world.started) {
      this.syncUI();
      return;
    }

    if (this.step === 0 && this.world.player.vehicle) {
      this.advance();
    } else if (this.step === 1 && this.world.interiors.isInside) {
      this.advance();
    } else if (this.step === 2 && this.world.missions.active) {
      this.finish(true);
    }
    this.syncUI();
  }

  advance() {
    this.step++;
    sfx.pickup();
    if (this.step >= STEPS.length) {
      this.finish(true);
    }
  }

  finish(celebrate = true) {
    this.done = true;
    this.step = STEPS.length;
    this.syncUI();
    if (this.world.save) this.world.save.saveFrom(this.world);
    if (celebrate) {
      sfx.missionComplete();
      this.world.showBanner('🎉 基本操作マスター！大新宿を自由に楽しもう！', 2.6);
    }
  }

  syncUI() {
    if (!this.box) return;
    const show = this.world.started && !this.done && this.step < STEPS.length && !this.world.missions.active;
    this.box.classList.toggle('hidden', !show);
    if (!show) return;
    const cur = STEPS[this.step];
    const pad = this.world.controlMode === 'pad';
    if (this.stepEl) this.stepEl.textContent = `🔰 はじめてガイド (${cur.label})`;
    if (this.textEl) {
      this.textEl.textContent = pad ? cur.text.replaceAll('[E]', '[△/Y]').replace('[M]', '[十字上]') : cur.text;
    }
  }
}
