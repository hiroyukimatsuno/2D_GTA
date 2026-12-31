// Character Portrait & Story Dialogue Cutscene Box (non-blocking, auto-dismiss or click/Enter)
const SPEAKER_STYLES = {
  fixer: { name: '闇ブローカー・銀次', icon: '🕶', color: '#f7d560' },
  bar: { name: 'BAR琥珀 マスター', icon: '🥃', color: '#f59f5b' },
  police: { name: '警視庁 通信指令本部', icon: '🚨', color: '#74ccf2' },
  gang: { name: '敵対組織 幹部', icon: '⚔', color: '#f27474' },
  shadow: { name: '新宿の影・真宮 零', icon: '👑', color: '#e599f7' },
  jr: { name: 'JR山手線 アナウンス', icon: '🚃', color: '#8ce954' },
};

export class DialogueManager {
  constructor() {
    this.box = document.getElementById('dialogue-box');
    this.portrait = document.getElementById('dialogue-portrait');
    this.speaker = document.getElementById('dialogue-speaker');
    this.textEl = document.getElementById('dialogue-text');
    this.queue = [];
    this.current = null;
    this.timer = 0;

    if (this.box) {
      this.box.addEventListener('click', () => this.advance());
    }
  }

  say(speakerKey, text, duration = 3.8) {
    const meta = SPEAKER_STYLES[speakerKey] || { name: speakerKey, icon: '💬', color: '#f7ebd0' };
    this.queue.push({ meta, text, duration });
    if (!this.current) this.advance();
  }

  advance() {
    if (this.queue.length === 0) {
      this.current = null;
      if (this.box) this.box.classList.add('hidden');
      return;
    }
    this.current = this.queue.shift();
    this.timer = this.current.duration;
    if (this.box) {
      this.portrait.textContent = this.current.meta.icon;
      this.speaker.textContent = this.current.meta.name;
      this.speaker.style.color = this.current.meta.color;
      this.textEl.textContent = this.current.text;
      this.box.classList.remove('hidden');
    }
  }

  update(dt) {
    if (!this.current) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.advance();
    }
  }
}
