const waves = $("waves"),
  wc = waves.getContext("2d");
function drawWaves() {
  const w = waves.clientWidth,
    h = waves.clientHeight;
  const d = Math.min(window.devicePixelRatio || 1, 2);
  waves.width = w * d;
  waves.height = h * d;
  wc.scale(d, d);
  const g = wc.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, "#8bb8ff");
  g.addColorStop(0.3, "#a8a1ff");
  g.addColorStop(0.65, "#c2a5fc");
  g.addColorStop(1, "#e5afd9");
  for (let j = 0; j < 65; j++) {
    const n = j / 64;
    wc.beginPath();
    for (let x = 0; x <= w + 3; x += 4) {
      const u = x / w;
      const y =
        h *
        (0.53 +
          0.13 * Math.sin(u * 6.7 + n * 0.9) +
          0.09 * Math.cos(u * 12 - n) +
          0.3 * (n - 0.5) * Math.cos(u * 7.1 + 0.4));
      wc.lineTo(x, y);
    }
    wc.strokeStyle = g;
    wc.globalAlpha = 0.15 * Math.sin(n * Math.PI);
    wc.lineWidth = 0.7;
    wc.stroke();
  }
}
drawWaves();
window.addEventListener("resize", drawWaves);
const c = $("orb").getContext("2d");
const tau = Math.PI * 2;
const colors = [
  [70, 71, 255],
  [39, 151, 255],
  [157, 66, 255],
  [230, 117, 232],
  [72, 87, 247],
];
function drawOrb(t) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 660, 660);
  c.translate(330, 330);
  const s = live ? 1 + 0.045 * Math.sin(t * 4) : 1 + 0.018 * Math.sin(t);
  c.scale(s, s);
  const g = c.createRadialGradient(-65, -85, 15, 0, 0, 263);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.3, "#edf1ff");
  g.addColorStop(0.6, "#cdd3ffa0");
  g.addColorStop(0.84, "#aaa3fd66");
  g.addColorStop(1, "#ddd6ff00");
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 263, 0, tau);
  c.fill();
  for (let j = 0; j < 5; j++) {
    c.save();
    c.rotate(j * 1.26 + 0.16 * Math.sin(t * 0.6 + j) + t * 0.06);
    const col = colors[j];
    for (let i = 0; i < 74; i++) {
      const v = i / 73;
      c.beginPath();
      for (let k = 0; k <= 145; k++) {
        const a = (k * tau) / 145;
        const r =
          219 +
          20 * Math.sin(3 * a + j * 0.56 + t * 0.47) +
          13 * Math.cos(2 * a + t * 0.36) -
          v * (96 + 79 * Math.sin(2 * a + j * 0.85 + t * 0.6));
        c.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      c.strokeStyle =
        "rgba(" +
        col.join(",") +
        "," +
        (0.08 + 0.16 * Math.sin(v * Math.PI)) +
        ")";
      c.lineWidth = 1.35;
      c.stroke();
    }
    c.restore();
  }
  c.globalCompositeOperation = "screen";
  for (let j = 0; j < 3; j++) {
    c.save();
    c.rotate(j * 1.9 - t * 0.1);
    c.beginPath();
    for (let k = 0; k <= 150; k++) {
      const a = (k * tau) / 150;
      const r = 215 + 22 * Math.sin(a * 3 + t * 0.5 + j) + 10 * Math.cos(2 * a);
      c.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    c.strokeStyle = "#ffffffa0";
    c.lineWidth = 2;
    c.stroke();
    c.restore();
  }
  c.globalCompositeOperation = "source-over";
}
let time = 0,
  last = 0;
function animate(ms) {
  if (
    ms - last > 48 &&
    prefs.animations &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    last = ms;
    time += live ? 0.083 : 0.036;
    drawOrb(time);
  }
  requestAnimationFrame(animate);
}
drawOrb(0);
requestAnimationFrame(animate);
