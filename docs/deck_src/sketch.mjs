// Hand-drawn cover scene for the deck, in three transparent layers (same canvas) so they can fade in one by one.
import rough from "roughjs";
import sharp from "sharp";

const W = 1600, H = 1100;
const g = rough.generator({ options: { roughness: 1.6, bowing: 1.2, seed: 7 } });
const INK = "#1f2a44", NAVY = "#002970", CYAN = "#00BAF2", ORANGE = "#F2A33A", RED = "#E0475B";

function svg(drawables, extra = "") {
  const paths = drawables
    .flatMap((d) => g.toPaths(d))
    .map((p) => `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" fill="${p.fill || "none"}" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${paths}${extra}</svg>`;
}
const o = (x = {}) => ({ stroke: INK, strokeWidth: 4, ...x });

// --- Layer 1: the vendor at his cart, scratching his head ---
const vendor = [
  // ground line
  g.line(380, 940, 1560, 940, o({ strokeWidth: 3, stroke: "#94a3b8" })),
  // umbrella
  g.polygon([[700, 330], [1010, 230], [1320, 330]], o({ fill: ORANGE, fillStyle: "hachure", hachureGap: 14, fillWeight: 3 })),
  g.line(1010, 230, 1010, 600, o({ strokeWidth: 5 })),
  // vendor (behind the cart): head, scratching arm, body
  g.circle(1010, 420, 92, o({ fill: "#fde6c8", fillStyle: "solid" })),
  g.arc(1010, 395, 100, 70, Math.PI, Math.PI * 2, false, o({ strokeWidth: 6 })), // hair
  g.line(985, 425, 995, 425, o()), g.line(1025, 425, 1035, 425, o()), // eyes
  g.arc(1010, 455, 34, 18, Math.PI * 1.1, Math.PI * 1.9, false, o()), // worried mouth
  g.line(1010, 466, 1010, 640, o({ strokeWidth: 6 })), // body
  g.linearPath([[1010, 520], [1090, 470], [1060, 385]], o({ strokeWidth: 6 })), // arm to head
  g.linearPath([[1010, 520], [940, 600]], o({ strokeWidth: 6 })),
  // question marks over the head
  // cart body
  g.rectangle(760, 600, 500, 230, o({ fill: "#E6F7FD", fillStyle: "solid", strokeWidth: 5 })),
  g.rectangle(760, 600, 500, 40, o({ fill: NAVY, fillStyle: "hachure", hachureGap: 8 })),
  // pots on the cart
  g.ellipse(850, 585, 110, 40, o({ fill: "#cbd5e1", fillStyle: "solid" })),
  g.ellipse(1160, 585, 120, 44, o({ fill: "#cbd5e1", fillStyle: "solid" })),
  // wheels
  g.circle(830, 870, 120, o({ strokeWidth: 5 })), g.circle(1190, 870, 120, o({ strokeWidth: 5 })),
  g.circle(830, 870, 18, o({ fill: INK, fillStyle: "solid" })), g.circle(1190, 870, 18, o({ fill: INK, fillStyle: "solid" })),
  // cash box on the cart with notes sticking out
  g.rectangle(950, 690, 120, 70, o({ fill: "#fef3c7", fillStyle: "solid" })),
  g.line(965, 690, 985, 660, o({ stroke: "#16a34a" })), g.line(995, 690, 1010, 655, o({ stroke: "#16a34a" })),
];
const qmarks = `<g font-family="Noto Sans Devanagari, sans-serif" font-weight="700" fill="${RED}">
  <text x="1110" y="470" font-size="70">?</text><text x="1165" y="420" font-size="54">?</text></g>`;

// --- Layer 2: a customer paying by QR (the part Paytm already sees) ---
const customer = [
  g.circle(300, 520, 84, o({ fill: "#fde6c8", fillStyle: "solid" })),
  g.arc(300, 500, 90, 60, Math.PI, Math.PI * 2, false, o({ strokeWidth: 6 })),
  g.line(280, 520, 288, 520, o()), g.line(312, 520, 320, 520, o()),
  g.arc(300, 545, 26, 14, 0.15 * Math.PI, 0.85 * Math.PI, false, o()), // smile
  g.line(300, 562, 300, 760, o({ strokeWidth: 6 })),
  g.linearPath([[300, 610], [420, 600]], o({ strokeWidth: 6 })), // arm holding phone
  g.linearPath([[300, 610], [240, 690]], o({ strokeWidth: 6 })),
  g.linearPath([[300, 760], [255, 935]], o({ strokeWidth: 6 })), g.linearPath([[300, 760], [345, 935]], o({ strokeWidth: 6 })),
  g.rectangle(420, 560, 46, 80, o({ fill: NAVY, fillStyle: "solid" })), // phone
  // QR standee on the cart edge
  g.rectangle(560, 600, 120, 150, o({ fill: "#ffffff", fillStyle: "solid" })),
  g.rectangle(580, 620, 80, 80, o({ fill: INK, fillStyle: "cross-hatch", hachureGap: 9 })),
  // signal waves from phone to QR
  g.arc(470, 600, 60, 60, -0.6, 0.6, false, o({ stroke: CYAN, strokeWidth: 4 })),
  g.arc(470, 600, 110, 110, -0.6, 0.6, false, o({ stroke: CYAN, strokeWidth: 4 })),
];
const paytmTag = `<g font-family="Noto Sans, sans-serif" font-weight="800"><text x="560" y="790" font-size="34" fill="${CYAN}">UPI ✓</text></g>`;

// --- Layer 3: the thought bubble (text is added in the slide so it stays editable) ---
const bubble = [
  g.ellipse(1180, 140, 760, 230, o({ fill: "#ffffff", fillStyle: "solid", strokeWidth: 4 })),
  g.circle(1080, 290, 40, o({ fill: "#ffffff", fillStyle: "solid" })),
  g.circle(1055, 335, 24, o({ fill: "#ffffff", fillStyle: "solid" })),
];

await sharp(Buffer.from(svg(vendor, qmarks))).png().toFile("img/sketch_vendor.png");
await sharp(Buffer.from(svg(customer, paytmTag))).png().toFile("img/sketch_customer.png");
await sharp(Buffer.from(svg(bubble))).png().toFile("img/sketch_bubble.png");
await sharp({ create: { width: W, height: H, channels: 4, background: "#ffffff" } })
  .composite([{ input: "img/sketch_customer.png" }, { input: "img/sketch_vendor.png" }, { input: "img/sketch_bubble.png" }])
  .png().toFile("img/sketch_preview.png");
console.log("ok");
