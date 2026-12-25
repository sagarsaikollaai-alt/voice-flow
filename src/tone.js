// Blanks moments in a recording that are just our own start tone, leaving speech alone.
const RATE = 16000, N = 320, FREQ = [587.3, 880, 1174.6, 1760];
const power = (x, a, f) => { let re = 0, im = 0; const w = 2 * Math.PI * f / RATE; for (let i = 0; i < N; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); re += x[a + i] * h * Math.cos(w * i); im += x[a + i] * h * Math.sin(w * i); } return re * re + im * im; };
function isTone(x, a) {
  let total = 0; for (let i = 0; i < N; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); total += (x[a + i] * h) ** 2; }
  return total > 1e-7 && FREQ.reduce((s, f) => s + power(x, a, f), 0) * 2 / N / total > 0.55;
}
function removeTone(x) { for (let a = 0; a + N <= x.length; a += N) if (isTone(x, a)) x.fill(0, a, a + N); return x; }
module.exports = { removeTone };
