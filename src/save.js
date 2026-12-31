// LocalStorage Progression, Property Ownership, Nitro Unlock & Personal Garage Persistence

const SAVE_KEY = 'kabukicho97_save_v2';

export class SaveManager {
  constructor() {
    this.ownedSafehouse = false;
    this.unlockedNitro = false;
    this.nitroLevel = 0; // 0 = locked, 1..3 = Mk.1..Mk.3
    this.savedGarageVehicle = null; // { typeKey, color, armorLv, engineLv }
    this.bankRestockAt = 0; // epoch ms when the bank vault refills after a robbery
    this.tutorialDone = false;
  }

  loadInto(world) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      const p = world.player;
      if (typeof data.cash === 'number') p.cash = Math.max(0, data.cash);
      if (typeof data.maxHp === 'number') {
        p.maxHp = Math.min(200, Math.max(100, data.maxHp));
        p.hp = p.maxHp;
      }
      if (typeof data.maxArmor === 'number') {
        p.maxArmor = Math.min(160, Math.max(100, data.maxArmor));
      }
      if (typeof data.armor === 'number') p.armor = Math.min(p.maxArmor, data.armor);
      if (Array.isArray(data.ammo)) {
        data.ammo.forEach((val, idx) => {
          if (idx >= 2 && typeof val === 'number') p.ammo[idx] = val;
        });
      }
      this.ownedSafehouse = !!data.ownedSafehouse;
      this.unlockedNitro = !!data.unlockedNitro;
      this.nitroLevel = typeof data.nitroLevel === 'number' ? data.nitroLevel : this.unlockedNitro ? 1 : 0;
      this.savedGarageVehicle = data.savedGarageVehicle || null;
      this.bankRestockAt = typeof data.bankRestockAt === 'number' ? data.bankRestockAt : 0;
      if (typeof data.completedCount === 'number') {
        world.missions.completedCount = data.completedCount;
      }
      if (typeof data.nextMissionIndex === 'number') {
        world.missions.nextMissionIndex = data.nextMissionIndex;
      }
      if (Array.isArray(data.conqueredTurfs) && world.turf) {
        world.turf.conquered = new Set(data.conqueredTurfs);
      }
      if (data.stats && world.stats) {
        world.stats.fromJSON(data.stats);
      }
      this.tutorialDone = !!data.tutorialDone;
      if (world.onboarding) {
        world.onboarding.loadState(this.tutorialDone);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  saveFrom(world) {
    try {
      const p = world.player;
      // Check if a vehicle is currently parked inside the Safehouse Personal Garage bay!
      if (this.ownedSafehouse) {
        const box = world.city.safehouseGarageBox;
        const parked = world.vehicles.find(
          (v) => !v.destroyed && Math.hypot(v.x - box.x, v.y - box.y) < box.radius + 16
        );
        if (parked) {
          this.savedGarageVehicle = {
            typeKey: parked.typeKey,
            color: parked.color,
            armorLv: parked.armorLv || 0,
            engineLv: parked.engineLv || 0,
          };
        }
      }

      const payload = {
        cash: Math.floor(p.cash),
        maxHp: p.maxHp,
        maxArmor: p.maxArmor,
        armor: Math.floor(p.armor),
        ammo: p.ammo.map((a) => (a === Infinity ? null : a)),
        ownedSafehouse: this.ownedSafehouse,
        unlockedNitro: this.unlockedNitro,
        nitroLevel: this.nitroLevel,
        savedGarageVehicle: this.savedGarageVehicle,
        completedCount: world.missions.completedCount,
        nextMissionIndex: world.missions.nextMissionIndex,
        bankRestockAt: this.bankRestockAt,
        conqueredTurfs: world.turf ? Array.from(world.turf.conquered) : [],
        stats: world.stats ? world.stats.toJSON() : null,
        tutorialDone: world.onboarding ? world.onboarding.done : this.tutorialDone,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      return true;
    } catch (_) {
      return false;
    }
  }
}
