// Town (Dusty Gulch): the walk-in Saloon as the home base. Walk up to a spot and
// its menu opens: trunk = Gear, bar = Saloon till, cards = Crates, trader = Shop,
// wanted board = Upgrades. Out the doors goes back to the map.
import { SaloonRoom } from '../run/saloonroom.js';
import { controlsLayout, safeInsets } from '../run/stage.js';

export class TownScene {
  /** @param o {getSave, settings, open(id), dot(id)} */
  constructor(o) {
    this.o = o; this.settings = o.settings;
    this.w = 426; this.h = 197; this.safe = safeInsets({ l: 0, r: 0, t: 0, b: 0 });
    this.overlay = null; this.input = null; this.wantsInput = true;
    this.layout = controlsLayout(this.w, this.h, this.safe, this.settings);
    this.room = new SaloonRoom(this, { town: true, open: (id) => this.o.open(id), price: () => 0, dot: (id) => this.o.dot(id) });
  }
  /** SaloonRoom reads b.build.gear to dress the player. */
  get build() { return { gear: this.o.getSave().gear.equipped }; }
  resize(w, h, safe) {
    this.w = w; this.h = h; this.safe = safeInsets(safe || {});
    this.layout = controlsLayout(w, h, this.safe, this.settings);
  }
  update(dt) { this.room.update(dt); }
  draw(cx) { this.room.draw(cx); }
  dress() { this.room.dress(); }
  walkTo(id) { this.room.walkTo(id); }
}
