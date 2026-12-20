// Paytm Street Saathi — case study deck (10 slides, photo-led).
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa6");
const path = require("path");
const { applyTheme } = require(process.env.PPTX_SKILL + "/scripts/apply_theme.js");

const IMG = path.join(__dirname, "img");
const OUT = process.argv[2] || path.join(__dirname, "Paytm_Street_Saathi_Case_Study.pptx");

const THEME = {
  name: "Street Saathi",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "14213D", lt1: "FFFFFF", dk2: "002970", lt2: "EEF4FA",
    accent1: "00BAF2", accent2: "F2A33A", accent3: "1F9D6B", accent4: "E0475B",
    accent5: "7A8BA8", accent6: "B9D9F0", hlink: "0060A8", folHlink: "5B6B86",
  },
};
const HEX = THEME.colors;

async function icon(Comp, color, size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: String(size) }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
const img = (f) => path.join(IMG, f);

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = "Paytm Street Saathi: case study";
  pres.author = "Team Bosonic String Theory";
  const C = pres.SchemeColor;

  // ---------------- Layouts ----------------
  pres.defineSlideMaster({
    title: "LIGHT_TITLE",
    background: { color: HEX.lt1 },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.85, fontSize: 34, bold: true, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
      { text: { text: "Paytm Street Saathi  ·  Team Bosonic String Theory", options: { x: 0.6, y: 7.0, w: 7, h: 0.3, fontSize: 10, color: C.accent5, margin: 0 } } },
    ],
    slideNumber: { x: 12.3, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent5, align: "right" },
  });
  pres.defineSlideMaster({ title: "COVER", background: { color: "FFFFFF" }, objects: [] });
  pres.defineSlideMaster({ title: "DARK", background: { color: HEX.dk2 }, objects: [] });

  const T = (slide, text) => slide.addText(text, { placeholder: "title" });
  const body = (slide, text, o) =>
    slide.addText(text, { isTextBox: true, fontSize: 16, color: C.text1, margin: 0, valign: "top", ...o });

  // Icons used across slides
  const I = {
    book: await icon(fa.FaBookOpen, HEX.lt1), coins: await icon(fa.FaCoins, HEX.lt1),
    scale: await icon(fa.FaScaleUnbalanced, HEX.lt1), clock: await icon(fa.FaClock, HEX.lt1),
    mic: await icon(fa.FaMicrophone, HEX.lt1), brain: await icon(fa.FaBrain, HEX.lt1),
    calc: await icon(fa.FaCalculator, HEX.lt1), bulb: await icon(fa.FaLightbulb, HEX.lt1),
    shield: await icon(fa.FaShieldHalved, HEX.lt1), lock: await icon(fa.FaLock, HEX.lt1),
    hand: await icon(fa.FaHandshake, HEX.lt1), umbrella: await icon(fa.FaUmbrella, HEX.lt1),
    user: await icon(fa.FaUserCheck, HEX.lt1), store: await icon(fa.FaStore, HEX.lt1),
    bank: await icon(fa.FaBuildingColumns, HEX.lt1), wallet: await icon(fa.FaWallet, HEX.lt1),
    check: await icon(fa.FaCircleCheck, HEX.accent3), arrow: await icon(fa.FaArrowRight, HEX.accent5),
    xmark: await icon(fa.FaCircleXmark, HEX.accent4), quote: await icon(fa.FaQuoteLeft, HEX.accent1),
    flag: await icon(fa.FaFlagCheckered, HEX.lt1), users: await icon(fa.FaUsers, HEX.lt1),
  };
  const circleIcon = (slide, data, x, y, d, fill) => {
    slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" } });
    const p = d * 0.24;
    slide.addImage({ data, x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p });
  };
  const card = (slide, x, y, w, h, fill = C.background2) =>
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { type: "none" } });
  const photo = (slide, f, x, y, w, h) => slide.addImage({ path: img(f), x, y, w, h, sizing: { type: "cover", w, h } });

  // =============== 1. Cover: a hand-drawn scene, then the name ===============
  pres.addSection({ title: "The problem" });
  let s = pres.addSlide({ masterName: "COVER", sectionTitle: "The problem" });
  // Sketch layers share one canvas (1600x1100) so they line up; each fades in on its own.
  const SK = { x: 0.25, y: 1.05, w: 7.9, h: 7.9 * 1100 / 1600 };
  s.addImage({ path: img("sketch_customer.png"), ...SK, objectName: "anim1 customer paying by UPI", altText: "Sketch: a customer pays by scanning the stall's QR code" });
  s.addImage({ path: img("sketch_vendor.png"), ...SK, objectName: "anim2 vendor scratching head", altText: "Sketch: the vendor at his cart scratches his head, unsure what the day cost" });
  s.addImage({ path: img("sketch_bubble.png"), ...SK, objectName: "anim3 thought bubble", altText: "Thought bubble" });
  const k = SK.w / 1600;
  s.addText([
    { text: "Oil ₹?   Gas ₹?   Milk ₹?", options: { breakLine: true } },
    { text: "Kitna bacha?", options: { bold: true, color: HEX.accent4 } },
  ], { isTextBox: true, objectName: "anim3 bubble text", x: SK.x + 820 * k, y: SK.y + 50 * k, w: 720 * k, h: 180 * k, fontSize: 17, color: C.text2, align: "center", valign: "middle", margin: 0 });
  s.addShape(pres.shapes.RECTANGLE, { x: 8.55, y: 0, w: 4.783, h: 7.5, fill: { color: C.text2 }, line: { type: "none" }, objectName: "title panel" });
  s.addText("Paytm Street Saathi", { isTextBox: true, objectName: "anim4 title", x: 8.95, y: 1.4, w: 4.1, h: 1.9, fontSize: 44, bold: true, color: C.background1, margin: 0, valign: "bottom" });
  s.addText("The vendor forgets what the day cost. One 30-second voice note at closing remembers it, in their own language.", { isTextBox: true, objectName: "anim5 tagline", x: 8.95, y: 3.55, w: 4.0, h: 1.7, fontSize: 18, color: C.accent6, margin: 0 });
  s.addText("Team Bosonic String Theory\nPaytm Build for India AI Hackathon · Bengaluru", { isTextBox: true, x: 8.95, y: 6.35, w: 4.1, h: 0.7, fontSize: 12, color: C.accent5, margin: 0 });
  s.addText("Paytm sees the UPI. The cash, the stock and the dues stay in the vendor's head.", { isTextBox: true, objectName: "anim6 caption", x: 0.6, y: 6.75, w: 7.6, h: 0.4, fontSize: 14, italic: true, color: C.text1, margin: 0 });
  s.addNotes("The sketch builds on click: a customer pays by UPI, which Paytm sees. The vendor then tries to remember what oil, gas and milk cost today, and how much is left. That half of the day is invisible. Paytm Street Saathi captures it from one 30-second voice note at closing.");

  // =============== 2. What vendors told us ===============
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "The problem" });
  T(s, "What vendors told us");
  photo(s, "v8.jpg", 0.6, 1.4, 5.3 * 0.75, 5.3); // 3:4, uncropped
  s.addText("Talking with vendors in Bengaluru. Many asked to stay anonymous, so no names are used.", { isTextBox: true, x: 0.6, y: 6.75, w: 6, h: 0.25, fontSize: 10, italic: true, color: C.accent5, margin: 0 });
  const pains = [
    [I.coins, "Can't track what the day cost", "Stock, gas and dues are paid in cash and never written down."],
    [I.clock, "Closing the day eats time", "Counting cash and recalling who is owed, after a long day."],
    [I.bulb, "Not sure what to do next", "Keep cash for stock, or pay the supplier first?"],
  ];
  s.addText("Ranked by how often it came up", { isTextBox: true, x: 5.0, y: 1.4, w: 7, h: 0.35, fontSize: 13, color: C.accent5, margin: 0 });
  pains.forEach(([ic, h, d], i) => {
    const y = 1.9 + i * 1.5;
    const big = 1.05 - i * 0.15; // badge shrinks with rank: a ranking, not a count
    card(s, 5.0, y, 7.7, 1.3);
    s.addShape(pres.shapes.OVAL, { x: 5.2 + (1.05 - big) / 2, y: y + (1.3 - big) / 2, w: big, h: big, fill: { color: i === 0 ? C.accent2 : C.accent1 }, line: { type: "none" } });
    s.addText(String(i + 1), { isTextBox: true, x: 5.2, y: y + 0.125, w: 1.05, h: 1.05, fontSize: 30 - i * 4, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0 });
    circleIcon(s, ic, 6.5, y + 0.35, 0.6, C.text2);
    s.addText(h, { isTextBox: true, x: 7.3, y: y + 0.17, w: 5.2, h: 0.45, fontSize: 20, bold: true, color: C.text2, margin: 0 });
    s.addText(d, { isTextBox: true, x: 7.3, y: y + 0.65, w: 5.2, h: 0.5, fontSize: 15, color: C.text1, margin: 0 });
  });
  s.addText("Also heard: profit is a guess, and UPI amounts don't always match.", { isTextBox: true, x: 5.0, y: 6.4, w: 7.7, h: 0.35, fontSize: 13, italic: true, color: C.accent5, margin: 0 });
  s.addNotes("The biggest problem every vendor raised: they cannot track what the day cost, because stock, gas and dues are paid in cash. Second, closing the day takes time. Third, they are not sure what to do next with the money. We are showing the ranking, not counts.");

  // =============== 3. Paytm sees one side ===============
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "The problem" });
  T(s, "Paytm sees only one side of the day");
  s.addChart(pres.charts.DOUGHNUT, [{ name: "An evening's sales", labels: ["Cash: unseen by Paytm", "UPI: seen by Paytm"], values: [1800, 1150] }], {
    x: 0.5, y: 1.4, w: 5.6, h: 5.0, holeSize: 58, chartColors: [HEX.accent2, HEX.accent1],
    showPercent: true, showValue: false, showLegend: true, legendPos: "b", legendFontSize: 13, legendFontFace: "+mn-lt", legendColor: HEX.dk1,
    dataLabelColor: HEX.dk1, dataLabelFontSize: 16, dataLabelFontFace: "+mn-lt", dataLabelFontBold: true,
    showTitle: true, title: "An example evening at a chaat stall", titleFontSize: 15, titleFontFace: "+mn-lt", titleColor: HEX.dk2,
  });
  s.addText("And the costs are invisible too: stock bought in cash and supplier dues never touch Paytm.", { isTextBox: true, x: 0.8, y: 6.35, w: 5.2, h: 0.5, fontSize: 12, italic: true, color: C.accent5, margin: 0 });
  const facts = [
    ["47 lakh", "street vendors already transact digitally", "Cabinet release, Aug 2025"],
    ["76.95 lakh", "vendors have taken a PM SVANidhi loan", "PIB, Jul 2026"],
    ["₹3.19 lakh cr", "spent at unorganised food outlets a year", "NRAI, FY24"],
  ];
  facts.forEach(([big, lab, src], i) => {
    const y = 1.5 + i * 1.75;
    card(s, 6.7, y, 6.0, 1.5);
    s.addText(big, { isTextBox: true, x: 6.95, y: y + 0.18, w: 2.9, h: 1.1, fontSize: 34, bold: true, color: C.text2, margin: 0, valign: "middle" });
    s.addText([{ text: lab, options: { breakLine: true } }, { text: src, options: { fontSize: 11, color: C.accent5 } }], { isTextBox: true, x: 9.9, y: y + 0.2, w: 2.65, h: 1.1, fontSize: 15, color: C.text1, margin: 0, valign: "middle" });
  });
  s.addNotes("The doughnut is one real evening from our demo stall: cash was 61% of sales and Paytm never saw it. Neither does Paytm see stock bought in cash or dues to suppliers. The market is already digital: 47 lakh vendors transact digitally.");

  // =============== 4. Field visit: we helped them try it ===============
  pres.addSection({ title: "Field visit" });
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "Field visit" });
  T(s, "We sat with them and tried it for a day");
  const PW = 5.3 * 0.75; // 3:4 portrait, uncropped
  photo(s, "v9.jpg", 0.6, 1.4, PW, 5.3);
  photo(s, "v2.jpg", 0.6 + PW + 0.2, 1.4, PW, 5.3);
  s.addChart(pres.charts.DOUGHNUT, [{ name: "Vendors", labels: ["Tried it for a day", "Only talked"], values: [10, 2] }], {
    x: 8.9, y: 1.3, w: 3.9, h: 3.5, holeSize: 62, chartColors: [HEX.accent3, HEX.accent6],
    showValue: true, showPercent: false, showLegend: true, legendPos: "b", legendFontSize: 13, legendFontFace: "+mn-lt", legendColor: HEX.dk1,
    dataLabelColor: HEX.dk1, dataLabelFontSize: 16, dataLabelFontFace: "+mn-lt", dataLabelFontBold: true,
    showTitle: true, title: "12 vendors met, 10 used it", titleFontSize: 15, titleFontFace: "+mn-lt", titleColor: HEX.dk2,
  });
  body(s, [
    { text: "How we ran it", options: { bold: true, color: C.text2, fontSize: 17, breakLine: true } },
    { text: "We set it up on the vendor's own phone, in their language.", options: { bullet: true, breakLine: true } },
    { text: "At closing they spoke the day; we only helped when they were stuck.", options: { bullet: true, breakLine: true } },
    { text: "Next day we asked what was useful and what was missing.", options: { bullet: true } },
  ], { x: 9.0, y: 4.95, w: 3.75, h: 1.95, fontSize: 14, paraSpaceAfter: 4 });
  s.addNotes("Of the 12 vendors we met, 10 tried Street Saathi for one day on their own phone. We set it up in their language and helped only when they got stuck.");

  // =============== 5. Before -> after ===============
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "Field visit" });
  T(s, "What changed after one day");
  const rows = [
    ["Reconstructs the day from memory", "Says it in 30 seconds; the record is kept for them"],
    ["Guesses what was kept as profit", "Sees sales, stock and dues side by side"],
    ["Misses a UPI amount that didn't settle", "Gets a gentle flag and confirms with one tap"],
    ["Plans tomorrow's stock in the morning rush", "Hears one thing to do tonight, in their language"],
  ];
  card(s, 0.6, 1.45, 5.65, 4.3, "FDF1E3");
  card(s, 7.05, 1.45, 5.65, 4.3, "E5F6EE");
  s.addText("Before", { isTextBox: true, x: 0.9, y: 1.6, w: 3, h: 0.45, fontSize: 20, bold: true, color: C.accent2, margin: 0 });
  s.addText("After a day with Street Saathi", { isTextBox: true, x: 7.35, y: 1.6, w: 5, h: 0.45, fontSize: 20, bold: true, color: C.accent3, margin: 0 });
  rows.forEach(([b, a], i) => {
    const y = 2.25 + i * 0.85;
    s.addImage({ data: I.xmark, x: 0.9, y: y + 0.08, w: 0.32, h: 0.32 });
    s.addText(b, { isTextBox: true, x: 1.35, y, w: 4.7, h: 0.75, fontSize: 15, color: C.text1, margin: 0, valign: "top" });
    s.addImage({ data: I.arrow, x: 6.47, y: y + 0.08, w: 0.36, h: 0.32 });
    s.addImage({ data: I.check, x: 7.35, y: y + 0.08, w: 0.32, h: 0.32 });
    s.addText(a, { isTextBox: true, x: 7.8, y, w: 4.7, h: 0.75, fontSize: 15, color: C.text1, margin: 0, valign: "top" });
  });
  const said = [
    ["Keeping accounts felt easier", C.accent3],
    ["Closing the day took less time", C.accent3],
    ["Next, help us pay suppliers", C.accent1],
  ];
  s.addText("What they told us afterwards", { isTextBox: true, x: 0.6, y: 5.95, w: 4, h: 0.35, fontSize: 14, bold: true, color: C.text2, margin: 0 });
  said.forEach(([q, col], i) => {
    const x = 0.6 + i * 4.1;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 6.35, w: 3.95, h: 0.55, rectRadius: 0.27, fill: { color: col }, line: { type: "none" } });
    s.addText("“" + q + "”", { isTextBox: true, x, y: 6.35, w: 3.95, h: 0.55, fontSize: 15, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0 });
  });
  s.addNotes("The change after one day, in their words: keeping accounts felt easier and closing the day took less time. The clear next ask was paying suppliers from Paytm, which is our phase 2.");

  // =============== 6. The product ===============
  pres.addSection({ title: "The product" });
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "The product" });
  T(s, "It speaks their language, on screen and out loud");
  const meta = await Promise.all(["phone_ramesh.png", "phone_lakshmi.png", "phone_selvi.png"].map((f) => sharp(img(f)).metadata()));
  const ph = 5.15;
  let px = 0.7;
  [["phone_ramesh.png", "Ramesh · हिंदी"], ["phone_lakshmi.png", "Lakshmi · ಕನ್ನಡ"], ["phone_selvi.png", "Selvi · தமிழ்"]].forEach(([f, cap], i) => {
    const w = ph * (meta[i].width / meta[i].height);
    s.addImage({ path: img(f), x: px, y: 1.4, w, h: ph });
    s.addText(cap, { isTextBox: true, x: px, y: 6.6, w, h: 0.35, fontSize: 13, bold: true, color: C.text2, align: "center", margin: 0 });
    px += w + 0.35;
  });
  const feats = [
    [I.mic, "One big button", "Speak the day the way you always talk. Typing is optional."],
    [I.wallet, "Four tiles", "Sales, stock bought, money owed and tomorrow's shortfall."],
    [I.bulb, "One next step", "Read aloud in the vendor's language, with a Listen button."],
  ];
  feats.forEach(([ic, h, d], i) => {
    const y = 1.5 + i * 1.75;
    circleIcon(s, ic, px + 0.2, y, 0.75, C.accent1);
    s.addText(h, { isTextBox: true, x: px + 1.15, y: y - 0.02, w: 12.7 - px - 1.15, h: 0.4, fontSize: 18, bold: true, color: C.text2, margin: 0 });
    s.addText(d, { isTextBox: true, x: px + 1.15, y: y + 0.4, w: 12.7 - px - 1.15, h: 0.9, fontSize: 14, color: C.text1, margin: 0 });
  });
  s.addNotes("Real screens from the working prototype. The whole screen changes script with the language: Hindi, Kannada, Tamil, Telugu, English. One button, four tiles, one next step read aloud.");

  // =============== 7. How it works and why AI ===============
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "The product" });
  T(s, "AI understands the speech; code does the maths");
  const steps = [
    [I.mic, "Vendor speaks", "“Aaj 1,800 cash aaya, gas wale ko 400 dena hai”", C.accent1],
    [I.brain, "AI understands", "Code-mixed speech, number words, self-corrections", C.accent1],
    [I.calc, "Code checks", "Sums, Paytm settlement match and tomorrow's gap", C.text2],
    [I.bulb, "One next step", "Explained in their language, only with checked numbers", C.accent3],
  ];
  steps.forEach(([ic, h, d, col], i) => {
    const x = 0.6 + i * 3.15;
    card(s, x, 1.5, 2.85, 2.9);
    circleIcon(s, ic, x + 0.95, 1.75, 0.95, col);
    s.addText(h, { isTextBox: true, x: x + 0.2, y: 2.85, w: 2.45, h: 0.45, fontSize: 18, bold: true, color: C.text2, align: "center", margin: 0 });
    s.addText(d, { isTextBox: true, x: x + 0.2, y: 3.3, w: 2.45, h: 1.0, fontSize: 14, valign: "top", color: C.text1, align: "center", margin: 0 });
    if (i < 3) s.addImage({ data: I.arrow, x: x + 2.89, y: 2.75, w: 0.22, h: 0.22 });
  });
  s.addChart(pres.charts.BAR, [{ name: "Correct", labels: ["Spoken injections blocked (2 of 2)", "Right follow-up question asked", "All four amounts correct"], values: [100, 90, 100] }], {
    x: 0.6, y: 4.65, w: 6.9, h: 2.25, barDir: "bar", chartColors: [HEX.accent1], valAxisHidden: true, valAxisMaxVal: 100, valGridLine: { style: "none" }, catGridLine: { style: "none" },
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: '0"%"', dataLabelFontSize: 13, dataLabelFontFace: "+mn-lt", dataLabelColor: HEX.dk1,
    catAxisLabelColor: HEX.dk1, catAxisLabelFontSize: 13, catAxisLabelFontFace: "+mn-lt", showLegend: false,
    showTitle: true, title: "Live test on 10 recorded closes (Gemini)", titleFontSize: 14, titleFontFace: "+mn-lt", titleColor: HEX.dk2,
  });
  const why = [
    ["Without AI there is no product", "the cash half exists only as informal speech"],
    ["The model never does the maths", "a validator blocks any number code didn't compute"],
    ["Answers in about 1.5 seconds", "for about two paise per close"],
  ];
  why.forEach(([h, d], i) => {
    const y = 4.75 + i * 0.72;
    s.addImage({ data: I.check, x: 7.9, y: y + 0.05, w: 0.3, h: 0.3 });
    s.addText([{ text: h, options: { bold: true, color: C.text2, breakLine: true } }, { text: d, options: { fontSize: 13 } }], { isTextBox: true, x: 8.35, y, w: 4.4, h: 0.7, fontSize: 15, color: C.text1, margin: 0 });
  });
  s.addNotes("AI is essential: the cash half exists only as code-mixed speech. But the model never does the maths; deterministic code does every sum and a validator rejects any number it didn't compute. Live test: all amounts correct on 10 closes, about 1.5 seconds and two paise per close.");

  // =============== 8. Compliance ===============
  pres.addSection({ title: "Compliance and business" });
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "Compliance and business" });
  T(s, "Built to work inside today's rules");
  const regs = [
    [I.lock, "Data and consent", "DPDP Act 2023 and DPDP Rules 2025", "Spoken consent in the vendor's language for one stated purpose, revocable by voice. Audio is deleted right after transcription."],
    [I.bank, "Credit", "RBI Digital Lending Directions 2025", "Paytm only refers. The partner lender assesses, decides and issues the Key Fact Statement. The app never says “approved” or “eligible”."],
    [I.shield, "Payments", "NPCI UPI rules", "The agent can propose paying a supplier; money moves only when the vendor enters their UPI PIN, to a payee on their verified list."],
    [I.umbrella, "Insurance", "IRDAI", "Offered through Paytm's licensed insurance broking arm; the insurer underwrites and decides."],
    [I.hand, "Partners", "Consent per offer", "A lender or insurer sees only the fields the vendor shared for that offer, and nothing after revocation."],
    [I.users, "Government channel", "PM SVANidhi guidelines", "Paytm is named among the digital payment aggregators that onboard street vendors (MoHUA, section 5.3)."],
  ];
  regs.forEach(([ic, h, rule, d], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.6 + col * 4.1, y = 1.45 + row * 2.75;
    card(s, x, y, 3.9, 2.55);
    circleIcon(s, ic, x + 0.25, y + 0.25, 0.7, C.text2);
    s.addText([{ text: h, options: { bold: true, fontSize: 18, color: C.text2, breakLine: true } }, { text: rule, options: { fontSize: 12, color: C.accent1, bold: true } }], { isTextBox: true, x: x + 1.1, y: y + 0.22, w: 2.65, h: 0.8, margin: 0, valign: "middle" });
    s.addText(d, { isTextBox: true, x: x + 0.25, y: y + 1.12, w: 3.45, h: 1.35, fontSize: 14, color: C.text1, margin: 0, valign: "top" });
  });
  s.addNotes("Street Saathi records, suggests and refers; regulated partners decide. Data follows DPDP: purpose-bound spoken consent, revocable, audio deleted after transcription. Credit follows RBI Digital Lending Directions 2025: the partner decides and issues the KFS. Payments need the vendor's UPI PIN.");

  // =============== 9. Paytm's opportunity: agents that find credit, customers and claims ===============
  s = pres.addSlide({ masterName: "LIGHT_TITLE", sectionTitle: "Compliance and business" });
  T(s, "Agents find who Paytm can lend to and win back");
  // Real screens from the Operator Console → Agents tab (demo data).
  const shot = (f, x, y, w, alt) => {
    const m = { ss_score: [880, 970], ss_borrower: [1333, 324], ss_winback: [1333, 284] }[f];
    const h = w * (m[1] / m[0]);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - 0.05, y: y - 0.05, w: w + 0.1, h: h + 0.1, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: "D1E1F1", width: 1 } });
    s.addImage({ path: img(f + ".png"), x, y, w, h, altText: alt });
    return h;
  };
  shot("ss_score", 0.65, 1.4, 4.45, "Saathi cash-flow score per stall with weekly trend, and Farid's score broken into six parts");
  const hb = shot("ss_borrower", 5.55, 1.4, 7.15, "Agent recommendation: good borrower a bureau-only check would miss, ask vendor for consent, partner decides");
  shot("ss_winback", 5.55, 1.4 + hb + 0.3, 7.15, "Agent recommendation: Paytm customers down 29 percent, offer a small cashback to bring them back");
  const opp = [
    ["34%", "of Paytm's revenue is lending and insurance distribution (Q2 FY27)"],
    ["81 → 90", "Farid's cash-flow score in a week, as his sales grew"],
    ["0", "approvals by the app: the vendor consents, the partner decides"],
  ];
  opp.forEach(([big, txt], i) => {
    const x = 5.55 + i * 2.43;
    card(s, x, 5.3, 2.28, 1.5);
    s.addText(big, { isTextBox: true, x: x + 0.15, y: 5.38, w: 2.0, h: 0.55, fontSize: 24, bold: true, color: C.text2, margin: 0 });
    s.addText(txt, { isTextBox: true, x: x + 0.15, y: 5.95, w: 2.0, h: 0.8, fontSize: 12, color: C.text1, margin: 0, valign: "top" });
  });
  s.addNotes("Five rule-based agents (planner, builder, scorer, recommender, checker) run after every close. The Saathi cash-flow score rises with steady growth, daily records and a Paytm trail: Farid went from 81 to 90 in a week as his sales grew. They surface good borrowers a bureau-only check would miss, customers to win back with a small cashback, claim evidence and money owed. Every recommendation passes a checker; credit and claims need the vendor's consent and the partner decides. Lending and insurance distribution is about a third of Paytm's revenue (912 of 2,648 crore in Q2 FY27).");

  // =============== 10. Pilot and ask ===============
  pres.addSection({ title: "Pilot" });
  s = pres.addSlide({ masterName: "DARK", sectionTitle: "Pilot" });
  s.addText("The ask: a 30-day pilot with 25 vendors", { isTextBox: true, x: 0.6, y: 0.45, w: 12.1, h: 0.85, fontSize: 34, bold: true, color: C.background1, margin: 0, valign: "middle" });
  const weeks = [
    ["Week 1", "Onboard 25 food vendors in one Bengaluru cluster, in their language"],
    ["Weeks 2–3", "Daily voice closes; weekly check-ins at the stall"],
    ["Week 4", "Measure the one number that decides it"],
  ];
  weeks.forEach(([w, d], i) => {
    const x = 0.6 + i * 2.75;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.75, w: 2.55, h: 2.3, rectRadius: 0.12, fill: { color: "0B3A86" }, line: { type: "none" } });
    s.addText(w, { isTextBox: true, x: x + 0.2, y: 1.9, w: 2.2, h: 0.45, fontSize: 18, bold: true, color: C.accent1, margin: 0 });
    s.addText(d, { isTextBox: true, x: x + 0.2, y: 2.4, w: 2.2, h: 1.55, fontSize: 14, color: C.background1, margin: 0, valign: "top" });
  });
  s.addText("The one metric: vendors who record a close on at least 4 of 7 days in week 4", { isTextBox: true, x: 0.6, y: 4.35, w: 8.0, h: 0.5, fontSize: 17, bold: true, color: C.background1, margin: 0 });
  const bars = [["40% or more", "Proven: expand to 5 clusters", C.accent3], ["20% to 39%", "Diagnose before scaling", C.accent2], ["Below 20%", "Stop", C.accent4]];
  bars.forEach(([r, d, col], i) => {
    const y = 4.95 + i * 0.62;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y, w: 2.2, h: 0.5, rectRadius: 0.25, fill: { color: col }, line: { type: "none" } });
    s.addText(r, { isTextBox: true, x: 0.6, y, w: 2.2, h: 0.5, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0 });
    s.addText(d, { isTextBox: true, x: 3.0, y, w: 5.4, h: 0.5, fontSize: 15, color: C.background1, valign: "middle", margin: 0 });
  });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.0, y: 1.75, w: 3.75, h: 5.0, rectRadius: 0.15, fill: { color: C.background1 }, line: { type: "none" } });
  circleIcon(s, I.flag, 9.3, 2.0, 0.75, C.text2);
  s.addText("What we need", { isTextBox: true, x: 10.2, y: 2.1, w: 2.4, h: 0.55, fontSize: 20, bold: true, color: C.text2, margin: 0, valign: "middle" });
  s.addText([
    { text: "Daily Paytm settlement totals for the 25 consenting vendors (read-only)", options: { bullet: true, breakLine: true } },
    { text: "One Paytm field contact in the cluster", options: { bullet: true, breakLine: true } },
    { text: "Under ₹10,000 of AI credits for the month", options: { bullet: true } },
  ], { isTextBox: true, x: 9.3, y: 3.0, w: 3.25, h: 3.5, fontSize: 15, color: C.text1, margin: 0, paraSpaceAfter: 10, valign: "top" });
  s.addNotes("The ask: 25 vendors, 30 days, one Bengaluru cluster, records and suggestions only. One metric decides it: share of vendors closing on 4 of 7 days in week 4. 40% proves it, under 20% stops it. We need daily settlement totals, one field contact and under 10,000 rupees of credits.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
