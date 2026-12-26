// Small stand-ins for what older phones' web engines lack (from version 80 on).
(function () {
  var at = function (i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; };
  [Array, String, Float32Array].forEach(function (T) { if (!T.prototype.at) Object.defineProperty(T.prototype, 'at', { value: at, configurable: true, writable: true }); });
  if (!window.structuredClone) window.structuredClone = function (x) { return JSON.parse(JSON.stringify(x)); };
  if (!Object.hasOwn) Object.hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  if (!Map.groupBy) Map.groupBy = function (xs, f) { var m = new Map(); for (var x of xs) { var k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
  if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function () { while (this.firstChild) this.removeChild(this.firstChild); this.append.apply(this, arguments); };
})();
