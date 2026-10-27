// NIGHTSHIFT pedestrians, authored with the pxl skill.
//
//   node ~/.claude/skills/pxl-pixel-art/bin/pxl.js build tools/art/people.px.js --out tools/art/out --only people,people_glow
//   cp tools/art/out/scenes/people.png tools/art/out/scenes/people_glow.png public/art/
//
// people.png is the albedo sheet, people_glow.png its bloom mask (white = glow).
// Layout: row = look, column = dir * 4 + frame, cells CELL_W × CELL_H. Only
// dirs 0..4 (S, SE, E, NE, N) are drawn; the game mirrors 5..7.
//
// Bodies use template keys and are palette-swapped per look at stamp time, so
// the colours in pal() are placeholders. Ramps in LOOKS are lifted from
// src/render/art/palette.ts; hair and the two extra skin tones are new here.

const W = 16, H = 27;              // inner size; outline grows it to 18 × 29
const CELL_W = W + 2, CELL_H = H + 2;

pal({
  k: "#0b0d14",                                // outline / pupils
  s: "#b08b78", S: "#8f6a5e", z: "#6d4a46",    // skin light → shadow
  h: "#4a4a5a", H: "#2a2a36",                  // hair
  c: "#4f6383", C: "#3a4a66", d: "#28354c",    // jacket / coat
  p: "#31404f", P: "#212a38",                  // trousers near / far
  b: "#3a2718", B: "#241811",                  // boots
  a: "#ff3d9a",                                // the rig's light: implant eye, zip, spine
  W: "#ffffff",                                // glow mask
})

// ─────────────────────────────────────────────────────────── heads ────

const HEAD = {
  S: `
    ..HHHH..
    .HhhhhH.
    HhhHHhhH
    HHssssHH
    Hsasskzh
    .zssssz.
    ..zsSz..
    ...zz...`,
  SE: `
    ..HHHH..
    .HhhhhhH
    HhhhHHhh
    HHHsssss
    HHzsasks
    .HzsssSs
    ..zzsSz.
    ...zz...`,
  E: `
    ..HHHH..
    .Hhhhhh.
    HHhhhhhh
    HHHHssss
    HHHzssas
    .HHzsssss
    ..zzssS.
    ...zz...`,
  NE: `
    ..HHHH..
    .Hhhhhh.
    HhhhhhhH
    HhhhhhHH
    HHhhhHHz
    .HHHHHHz
    ..HHHz..
    ...zz...`,
  N: `
    ..HHHH..
    .Hhhhhh.
    HhhhhhhH
    HhhhhhhH
    HHhhhhHH
    .HHHHHH.
    ..HHHH..
    ...zz...`,
}

// ────────────────────────────────────────────────────────── bodies ────

const DIRS = ["S", "SE", "E", "NE", "N"];

// Torso, rows 8..15. Front: high collar and an off-centre zip of rig light.
// Back: the rig itself, a spine strip.
const TORSO = {
  S: `
    CcczzccC
    CccdkcCd
    CccCaCCd
    CcCCaCCd
    CcCCaCCd
    CcCCaCCd
    CCCCCCdd
    kPPPPPPk`,
  SE: `
    CcczzcC.
    CccdkcCd
    CccCCaCd
    CcCCCaCd
    CcCCCaCd
    CcCCCaCd
    CCCCCCdd
    kPPPPPPk`,
  E: `
    .Ccccz.
    .CcCCCa
    .CcCCCa
    .CcCCCa
    .CcCCCd
    .CcCCCd
    .CCCCdd
    .kPPPPk`,
  NE: `
    .ccccCC.
    cccCCCCd
    ccCaCCCd
    cCCaCCCd
    cCCaCCCd
    cCCaCCCd
    CCCCCCdd
    kPPPPPPk`,
  N: `
    CccccccC
    CcCaaCCd
    CcCaaCCd
    CcCaaCCd
    CcCaaCCd
    CcCaaCCd
    CCCCCCdd
    kPPPPPPk`,
}

const side = (dir) => (dir === "SE" || dir === "NE" ? 1 : 0);

function leg(c, x, y, cloth, boot, lift = 0) {
  const len = 9 - lift;
  c.rect(x, y, 3, len, cloth);
  c.rect(x, y + len, 3, 2, boot);
  c.px(x + 3, y + len + 1, boot);
}

function legs(c, dir, f) {
  const step = [0, 1, 0, -1][f];
  if (dir === "E") {
    // Side view: legs scissor, far leg darker.
    const far = [0, -2, 0, 2][f];
    leg(c, 6 + far, 16, "P", "B");
    leg(c, 7 - far, 16, "p", "b");
  } else {
    // Front/back: the stepping leg lifts.
    const lift = (s) => (step === s ? 2 : 0);
    leg(c, 5 + side(dir), 16, "p", "b", lift(1));
    leg(c, 8 + side(dir), 16, "P", "B", lift(-1));
  }
}

function arms(c, dir, f, top) {
  const swing = [0, 1, 0, -1][f];
  if (dir === "E") {
    c.rect(7 + swing, top + 9, 2, 6, "c");
    c.vline(8 + swing, top + 9, 6, "C");
    c.rect(7 + swing, top + 15, 2, 1, "s");
    return;
  }
  c.rect(2 + side(dir), top + 9 + swing, 2, 6, "c");
  c.vline(3 + side(dir), top + 9 + swing, 6, "C");
  c.rect(2 + side(dir), top + 15 + swing, 2, 1, "s");
  c.rect(12, top + 9 - swing, 2, 6, "d");
  c.rect(12, top + 15 - swing, 2, 1, "z");
}

// A long coat: hem over the thighs, split where the legs move.
function coat(c, dir, f, top) {
  if (dir === "E") {
    c.rect(6, top + 16, 6, 4, "C");
    c.vline(6, top + 16, 4, "c");
    c.hline(6, top + 19, 6, "d");
    return;
  }
  const x = 4 + side(dir);
  c.rect(x, top + 16, 8, 4, "C");
  c.vline(x, top + 16, 4, "c");
  c.vline(x + 7, top + 16, 4, "d");
  if (dir === "N" || dir === "NE") c.vline(x + 4, top + 17, 3, "d");    // back vent
  else c.vline(x + 4, top + 16, 4 - (f % 2 ? 0 : 1), "d");              // front opening
}

// Behind the head: hood shell or long hair. Drawn before the torso.
function headBack(c, style, dir, top) {
  if (style === "hood") {
    c.rect(3, top, 10, 8, "C");
    c.rect(4, top - 1 < 0 ? 0 : top - 1, 8, 1, "C");
    c.rect(4, top + 8, 8, 1, "d");
  }
  if (style === "long" && dir === "E") c.rect(3, top + 3, 3, 9, "H");
  else if (style === "long" && dir !== "N" && dir !== "NE") {
    // Strands either side of the face, falling to the shoulders.
    c.rect(3, top + 3, 2, 8, "H");
    c.rect(11 + side(dir), top + 3, 2, 7, "H");
  }
}

// Over the torso: long hair hanging down the back, tapering.
function headFront(c, style, dir, top) {
  if (style === "long" && (dir === "N" || dir === "NE")) {
    const x = 5 + side(dir) - (dir === "NE" ? 1 : 0);
    c.rect(x, top + 6, 6, 3, "H");
    c.rect(x + 1, top + 6, 4, 3, "h");
    c.rect(x + 1, top + 9, 4, 2, "H");
    c.rect(x + 2, top + 11, 2, 1, "H");
  }
}

// ─────────────────────────────────────────────────────────── looks ────

const SKIN = [
  { s: "#b08b78", S: "#8f6a5e", z: "#6d4a46" },
  { s: "#d4a88c", S: "#b0806a", z: "#7d5650" },
  { s: "#7a5242", S: "#5e3c32", z: "#40271f" },
];
const HAIR = {
  black:   { h: "#2e2a3a", H: "#1c1a24" },
  bleach:  { h: "#c8bca4", H: "#8a7f6c" },
  magenta: { h: "#a03a78", H: "#5e2047" },
  teal:    { h: "#2f8088", H: "#1f4f56" },
};
const CLOTH = {
  cloth:    ["#1a2436", "#28354c", "#3a4a66", "#4f6383"],
  concrete: ["#272e3f", "#39435b", "#4d5a76", "#657394"],
  brick:    ["#312026", "#472c34", "#5d3a43", "#764c55"],
  steel:    ["#212a38", "#31404f", "#4a5d76", "#6f88a4"],
  rust:     ["#3a2718", "#553520", "#6e4527", "#8a5a33"],
};
// Same accent order as NEON_NAMES in palette.ts: look i glows NEON_NAMES[i].
const NEON = ["#ff3d9a", "#39f2f2", "#ffb03a", "#8dff5a", "#a86bff", "#ff4d4d"];

const LOOKS = [
  { top: "cloth",    legs: "steel",    head: "short", coat: true,  skin: 0, hair: "black" },
  { top: "concrete", legs: "cloth",    head: "hood",  coat: false, skin: 1, hair: "black" },
  { top: "brick",    legs: "cloth",    head: "long",  coat: true,  skin: 2, hair: "magenta" },
  { top: "steel",    legs: "concrete", head: "short", coat: false, skin: 2, hair: "bleach" },
  { top: "rust",     legs: "cloth",    head: "hood",  coat: true,  skin: 0, hair: "black" },
  { top: "cloth",    legs: "brick",    head: "long",  coat: false, skin: 1, hair: "teal" },
];

const lookSwap = (l, i) => {
  const t = CLOTH[l.top], g = CLOTH[l.legs];
  return { ...SKIN[l.skin], ...HAIR[l.hair], d: t[1], C: t[2], c: t[3], p: g[2], P: g[1], a: NEON[i] };
};
// Mask: everything erased except the rig light, which goes white.
const GLOW_SWAP = Object.fromEntries([..."kszShHcCdpPbB"].map((k) => [k, "_"]).concat([["a", "W"]]));

for (const dir of DIRS) {
  sprite(`_torso_${dir}`, TORSO[dir]);
  sprite(`_head_${dir}`, HEAD[dir]);
}

LOOKS.forEach((l, i) => {
  for (const dir of DIRS) {
    for (let f = 0; f < 4; f++) {
      sprite(`_p${i}_${dir}_${f}`, { w: W, h: H, outline: "k" }, (c) => {
        const top = f % 2;
        headBack(c, l.head, dir, top);
        legs(c, dir, f);
        if (l.coat) coat(c, dir, f, top);
        if (dir !== "E") arms(c, dir, f, top);
        c.stamp(`_torso_${dir}`, dir === "E" ? 5 : 4, top + 8);
        if (dir === "E") arms(c, dir, f, top);
        headFront(c, l.head, dir, top);
        c.stamp(`_head_${dir}`, 4, top, l.head === "hood" ? { swap: { h: "c", H: "C" } } : {});
      });
    }
  }
});

const cells = (place) =>
  LOOKS.flatMap((l, i) => DIRS.flatMap((dir, d) => [0, 1, 2, 3].map((f) => place(l, i, dir, d, f))));

scene("people", { w: CELL_W * 20, h: CELL_H * LOOKS.length },
  ...cells((l, i, dir, d, f) => stamp(`_p${i}_${dir}_${f}`, (d * 4 + f) * CELL_W, i * CELL_H, { swap: lookSwap(l, i) })))

scene("people_glow", { w: CELL_W * 20, h: CELL_H * LOOKS.length },
  ...cells((l, i, dir, d, f) => stamp(`_p${i}_${dir}_${f}`, (d * 4 + f) * CELL_W, i * CELL_H, { swap: GLOW_SWAP })))

// Review sheet: idle frame of every look in every dir, plus look 0's walk. Not shipped.
scene("review", { w: (CELL_W + 1) * 6, h: (CELL_H + 1) * 6, bg: "#273047" },
  ...LOOKS.flatMap((l, i) => DIRS.map((dir, d) =>
    stamp(`_p${i}_${dir}_0`, d * (CELL_W + 1), i * (CELL_H + 1), { swap: lookSwap(l, i) }))))
scene("review_walk", { w: (CELL_W + 1) * 4, h: (CELL_H + 1) * 5, bg: "#273047" },
  ...DIRS.flatMap((dir, d) => [0, 1, 2, 3].map((f) =>
    stamp(`_p2_${dir}_${f}`, f * (CELL_W + 1), d * (CELL_H + 1), { swap: lookSwap(LOOKS[2], 2) }))))
