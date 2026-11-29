// Mission 1 art ("The Captain's Missing Compass", 2026-11-29), drawn with pxl in
// the same palette, outline and top-left light as art/props.px.js.
//
//   node ~/.claude/skills/pxl-pixel-art/bin/pxl.js build art/mission.px.js --out art/out-mission
//   node scripts/sync-sprites.ts
pal({
  k: "#1c0f08",
  W: "#3e2210", w: "#6e4020", v: "#9a6232", V: "#c88a4c", u: "#e2ab6c",
  i: "#33333c", I: "#5c5c68", j: "#9696a4",
  g: "#8a5e1c", G: "#d29a3a", y: "#f6d27a", Y: "#fff4c8",
  r: "#5e1614", R: "#9b2b26", s: "#c8443a",
  b: "#a8885c", B: "#d8c08c", c: "#f4e6c0",
  t: "#223e78", T: "#4f8ad6", x: "#8fe0f0",
  d: "#0d0a12",
})
ramps("kWwvVu", "kiIj", "kgGyY", "krRs", "kbBc", "ktTx")

// ------------------------------------------------------------- pushable crate
// Lighter than the cargo stacks, with iron corners and a painted arrow, so it
// reads as "this one moves". 14x15 before outline.
sprite("push_crate", { w: 14, h: 15, outline: "k" }, (c) => {
  c.rect(0, 2, 14, 13, "V")
  c.rect(0, 0, 14, 3, "u")
  for (const y of [6, 10]) c.hline(0, y, 14, "v")
  c.vline(0, 2, 13, "v"); c.vline(13, 2, 13, "w")
  c.hline(0, 14, 14, "w")
  for (const [x, y] of [[0, 2], [12, 2], [0, 13], [12, 13]]) c.rect(x, y, 2, 2, "I")
  // painted arrow (cargo mark)
  c.rect(5, 5, 4, 1, "R"); c.rect(6, 4, 2, 1, "R"); c.rect(6, 6, 2, 4, "R")
  c.px(7, 4, "s")
})

// ---------------------------------------------------------------- storage door
// A heavy plank door in a 1x2 tile doorway: closed, swinging, open (dark room
// beyond). 16x32, no outline (sits in the wall's own frame).
anim("door", { w: 16, h: 32, frames: 3, fps: 8 }, (c) => {
  const f = c.frame
  c.rect(0, 0, 16, 32, "d")
  if (f === 2) {
    // open: the door is folded against the left jamb
    c.rect(0, 0, 3, 32, "w"); c.vline(2, 0, 32, "v")
    c.rect(3, 26, 13, 6, "W")
    return
  }
  const w = f === 0 ? 16 : 9
  c.rect(0, 0, w, 32, "w")
  for (let x = 3; x < w; x += 4) c.vline(x, 0, 32, "W")
  c.vline(0, 0, 32, "v"); c.vline(1, 0, 32, "V")
  for (const y of [5, 25]) { c.rect(0, y, w, 3, "i"); c.hline(0, y, w, "I") }
  if (f === 0) {
    // lock plate and keyhole
    c.rect(10, 13, 5, 7, "G"); c.hline(10, 13, 5, "y")
    c.rect(12, 15, 1, 3, "k"); c.px(12, 15, "d")
  }
})

// --------------------------------------------------------------- ornate chest
// Closed with a compass-rose lock, lid lifting, open with the compass inside.
anim("chest", { w: 24, h: 20, frames: 4, fps: 7, outline: "k" }, (c) => {
  const f = c.frame
  // body (always the same)
  c.rect(1, 10, 22, 10, "R")
  c.hline(1, 10, 22, "s")
  c.hline(1, 19, 22, "r")
  for (const x of [1, 21]) c.rect(x, 10, 2, 10, "G")
  c.rect(1, 15, 22, 2, "G"); c.hline(1, 15, 22, "y")
  if (f < 3) {
    // the lid lifts 2 px a frame; light spills out of the gap
    const lift = f * 2
    const top = 3 - lift
    c.rect(1, top, 22, 7, "R")
    c.rect(2, top, 20, 2, "s")
    c.rect(1, top + 5, 22, 2, "G"); c.hline(1, top + 5, 22, "y")
    for (const x of [1, 21]) c.rect(x, top, 2, 7, "G")
    if (f === 0) {
      // compass-rose lock plate across lid and body
      c.rect(9, 7, 6, 6, "G"); c.rect(10, 8, 4, 4, "y")
      c.px(11, 8, "R"); c.px(12, 8, "R"); c.px(11, 11, "k"); c.px(12, 11, "k")
      c.px(10, 9, "k"); c.px(13, 10, "k")
    } else {
      c.rect(3, top + 7, 18, lift, "Y")
      c.hline(3, top + 7, 18, "y")
    }
  } else {
    // open: the lid's underside stands behind; inside, the compass on gold silk
    c.rect(1, 0, 22, 4, "r"); c.hline(2, 1, 20, "R")
    for (const x of [1, 21]) c.rect(x, 0, 2, 4, "G")
    c.rect(1, 4, 22, 6, "G")
    c.rect(3, 4, 18, 6, "Y"); c.rect(5, 5, 14, 4, "y")
    c.rect(9, 4, 6, 6, "G"); c.rect(10, 5, 4, 4, "T"); c.vline(12, 5, 2, "s"); c.vline(12, 7, 2, "c")
  }
})

// ------------------------------------------------------------------- icons
sprite("key", { w: 14, h: 8, outline: "k" }, (c) => {
  c.ring(3, 3, 3, "G"); c.px(2, 2, "y")
  c.rect(6, 3, 8, 2, "G"); c.hline(6, 3, 8, "y")
  c.rect(10, 5, 2, 2, "G"); c.rect(13, 5, 1, 2, "G")
})

sprite("compass", { w: 16, h: 16, outline: "k" }, (c) => {
  c.circ(8, 8, 7, "G")
  c.circ(8, 8, 6, "y")
  c.circ(8, 8, 5, "t")
  c.circ(8, 8, 4, "T")
  // needle: red north, pale south
  c.vline(8, 4, 4, "s"); c.px(8, 4, "R")
  c.vline(8, 8, 4, "c")
  c.px(8, 8, "y")
  // tick marks
  for (const [x, y] of [[8, 2], [8, 14], [2, 8], [14, 8]]) c.px(x, y, "g")
  c.px(5, 5, "x")
  // ring at the top
  c.rect(7, 0, 3, 2, "G")
})

sprite("note", { w: 12, h: 13, outline: "k" }, (c) => {
  c.rect(0, 0, 12, 13, "c")
  c.rect(9, 0, 3, 3, "B")
  for (const y of [3, 5, 7, 9]) c.hline(2, y, y === 9 ? 5 : 8, "b")
  c.rect(8, 9, 3, 3, "R"); c.px(9, 10, "s")
})

sprite("coin", { w: 9, h: 9, outline: "k" }, (c) => {
  c.circ(4, 4, 4, "G")
  c.circ(4, 4, 3, "y")
  c.vline(4, 2, 5, "G")
  c.px(3, 2, "Y")
})

sprite("achievement_compass", { w: 22, h: 22, outline: "k" }, (c) => {
  // ribbon tails
  c.rect(5, 15, 4, 7, "R"); c.rect(13, 15, 4, 7, "R")
  c.px(5, 21, "k"); c.px(16, 21, "k")
  // medallion
  c.circ(11, 10, 10, "G")
  c.circ(11, 10, 9, "y")
  c.circ(11, 10, 7, "G")
  c.circ(11, 10, 6, "t")
  c.vline(11, 5, 5, "s"); c.vline(11, 10, 5, "c")
  c.px(11, 10, "y")
  c.px(8, 7, "x")
})

sprite("marker", { w: 5, h: 11, outline: "k" }, `
  .yyy.
  yyGyy
  yyGyy
  yyGyy
  .yGy.
  .yGy.
  ..y..
  .....
  .yyy.
  .yGy.
  .yyy.`)

anim("sparkle", { w: 5, h: 5, frames: 4, fps: 12 }, (c) => {
  const f = c.frame
  const col = ["y", "Y", "y", "G"][f]
  const r = [0, 1, 2, 1][f]
  c.px(2, 2, "Y")
  for (let i = 1; i <= r; i++) { c.px(2 - i, 2, col); c.px(2 + i, 2, col); c.px(2, 2 - i, col); c.px(2, 2 + i, col) }
})

sheet("_check", ["push_crate", "key", "compass", "note", "coin", "achievement_compass", "marker"], { pad: 2 })
