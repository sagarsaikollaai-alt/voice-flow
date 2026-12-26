// Typing goes through the clipboard: borrow it, paste, give it back. Slow apps read it late, so it is given back after a while, and tried again if the clipboard is busy.
const same = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
class Lender {
  // io: read() -> text, snapshot() -> everything on it, restore(saved)
  constructor(io, { wait = 2500, again = 300, tries = 10 } = {}) { Object.assign(this, { io, wait, again, tries }); this.lent = null; }
  read() { return Promise.resolve().then(() => this.io.read()).catch(() => ''); }
  // What the person had on the clipboard, even if the last text of ours is still on it.
  async borrow() {
    const l = this.lent; if (l) { this.lent = null; clearTimeout(l.t); await l.busy; if (!l.done && same(await this.read(), l.text)) return l.saved; } return this.io.snapshot();
  }
  giveBack(text, saved) { const l = this.lent = { text, saved, n: 0 }; l.over = new Promise(r => { l.end = r; }); this.later(l, this.wait); return l.over; }
  later(l, ms) { l.t = setTimeout(() => { l.busy = this.turn(l); }, ms); }
  async turn(l) {
    const now = await this.read(); if (now && !same(now, l.text)) return this.finish(l); // the person copied something new: leave it alone
    if (now) { await Promise.resolve(this.io.restore(l.saved)).catch(() => {}); const after = await this.read(); if (!same(after, l.text)) return this.finish(l); }
    if (++l.n >= this.tries || this.lent !== l) return this.lent === l ? this.finish(l) : l.end(); this.later(l, this.again);
  }
  finish(l) { l.done = true; if (this.lent === l) this.lent = null; l.end(); }
}
module.exports = { Lender };
