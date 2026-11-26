/**
 * Shared styling for the diegetic terminal UI.
 *
 * One injected stylesheet instead of a CSS file so the UI stays a single import
 * and the palette constants live next to the rules that use them. Colours are
 * the same 16 the sprites index, so the interface reads as part of the district.
 */

export const UI_STYLE = `
#ns-hud, #ns-message, #ns-panel, #ns-objective, #ns-briefing {
  font: 10px/1.55 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #ffb347;
  text-shadow: 0 0 6px rgba(255, 179, 71, 0.28);
}
#ns-hud {
  position: fixed;
  inset: 8px 8px auto 8px;
  z-index: 15;
  display: flex;
  justify-content: space-between;
  gap: 18px;
  pointer-events: none;
  user-select: none;
}
#ns-vitals { display: flex; gap: 14px; align-items: flex-start; }
#ns-vitals .group { display: flex; flex-direction: column; gap: 2px; }
#ns-vitals .label { color: #5a6f85; }
#ns-vitals .value { color: #e8f1f5; }
#ns-vitals .value.low { color: #c14b7a; }
#ns-bar { width: 64px; height: 3px; background: #1b2430; border: 1px solid #2a3746; }
#ns-bar > i { display: block; height: 100%; background: #2ee6d6; box-shadow: 0 0 6px rgba(46, 230, 214, 0.7); }
#ns-right { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
#ns-cycle { color: #2ee6d6; }
#ns-dice { color: #ffe3a3; display: flex; gap: 4px; align-items: center; min-height: 16px; }
#ns-dice .die {
  display: grid;
  grid-template-columns: repeat(3, 2px);
  grid-template-rows: repeat(3, 2px);
  gap: 1px;
  padding: 2px 3px;
  background: #0f1620;
  border: 1px solid #c9976a;
  box-shadow: 0 0 5px rgba(255, 179, 71, 0.22);
}
#ns-dice .die b { display: block; width: 2px; height: 2px; }
#ns-dice .die b.on { background: #ffe3a3; box-shadow: 0 0 3px rgba(255, 227, 163, 0.85); }
#ns-drives { display: flex; flex-direction: column; gap: 2px; align-items: flex-end; margin-top: 6px; }
#ns-drives .drive { color: #5a6f85; }
#ns-drives .drive.complete { color: #2ee6d6; }
#ns-drives .track { color: #c9976a; margin-left: 6px; letter-spacing: 0.12em; }
#ns-message {
  position: fixed;
  left: 50%; bottom: 14px; transform: translateX(-50%);
  z-index: 15;
  max-width: min(560px, 92vw);
  padding: 3px 10px;
  background: rgba(5, 8, 12, 0.78);
  border-left: 2px solid #2a3746;
  color: #e8f1f5;
  text-align: center;
  opacity: 0;
  transition: opacity 160ms linear;
  pointer-events: none;
}
#ns-message.visible { opacity: 1; }
#ns-message.positive { border-left-color: #2ee6d6; }
#ns-message.neutral { border-left-color: #ffb347; }
#ns-message.negative { border-left-color: #c14b7a; color: #c14b7a; }
#ns-objective {
  position: fixed;
  left: 50%; top: 30px; transform: translateX(-50%);
  z-index: 15;
  min-width: 200px;
  max-width: min(460px, 90vw);
  padding: 4px 12px 5px;
  text-align: center;
  background: rgba(5, 8, 12, 0.7);
  border-top: 1px solid rgba(46, 230, 214, 0.28);
  border-bottom: 1px solid rgba(46, 230, 214, 0.28);
  pointer-events: none;
  user-select: none;
}
#ns-objective[hidden] { display: none; }
#ns-objective .lead {
  display: block;
  color: #5a6f85;
  font-size: 9px;
  letter-spacing: 0.18em;
}
@media (max-width: 900px) {
  #ns-objective { top: 112px; max-width: 92vw; }
}
#ns-objective .main { color: #ffe3a3; }
#ns-objective.thread .main { color: #2ee6d6; }
#ns-objective.urgent .main { color: #c14b7a; }
#ns-briefing {
  position: fixed;
  inset: 0;
  z-index: 45;
  display: grid;
  place-items: center;
  padding: 18px;
  background: radial-gradient(ellipse at 50% 45%, rgba(11, 30, 38, 0.7), rgba(3, 6, 9, 0.92) 74%);
  user-select: none;
}
#ns-briefing[hidden] { display: none; }
#ns-briefing .card {
  width: min(520px, 94vw);
  padding: 20px 24px 16px;
  background: linear-gradient(180deg, rgba(11, 20, 27, 0.97), rgba(5, 8, 12, 0.98));
  border: 1px solid #2ee6d6;
  box-shadow: 0 0 0 1px #0f2f3a, 0 26px 70px rgba(0, 0, 0, 0.7);
}
#ns-briefing .eyebrow { color: #2ee6d6; font-size: 9px; letter-spacing: 0.2em; }
#ns-briefing h2 {
  margin: 6px 0 14px;
  font-size: 20px;
  letter-spacing: 0.1em;
  color: #ffe3a3;
  text-transform: uppercase;
}
#ns-briefing .steps { display: flex; flex-direction: column; gap: 7px; }
#ns-briefing .step { display: flex; gap: 10px; color: #b9cbd8; line-height: 1.55; }
#ns-briefing .step .key { flex: 0 0 54px; color: #8df9ff; }
#ns-briefing .foot { margin-top: 16px; padding-top: 10px; border-top: 1px solid #1b2430; color: #5a6f85; }
#ns-bark {
  position: fixed;
  left: 10px; bottom: 34px;
  z-index: 14;
  max-width: min(340px, 58vw);
  padding-left: 8px;
  border-left: 1px solid #2a3746;
  font: 10px/1.5 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  letter-spacing: 0.05em;
  opacity: 0;
  transition: opacity 420ms linear;
  pointer-events: none;
  user-select: none;
}
#ns-bark.visible { opacity: 1; }
#ns-bark .who {
  display: block;
  margin-bottom: 2px;
  color: #5a6f85;
  font-size: 9px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
#ns-bark .line { color: #b9cbd8; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9); }
#ns-panel {
  position: fixed;
  left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 30;
  width: min(540px, 92vw);
  padding: 10px 14px 12px;
  background: linear-gradient(180deg, rgba(11, 20, 27, 0.97), rgba(5, 8, 12, 0.97));
  border: 1px solid #2ee6d6;
  box-shadow: 0 0 0 1px #0f2f3a, 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 24px rgba(46, 230, 214, 0.12);
}
#ns-panel .head { display: flex; justify-content: space-between; color: #2ee6d6; margin-bottom: 6px; }
#ns-panel .head .where { color: #ffe3a3; }
#ns-panel .row { display: flex; gap: 8px; padding: 2px 0; color: #e8f1f5; }
#ns-panel .row .key { color: #5a6f85; width: 14px; }
#ns-panel .row.locked { color: #3d4f63; }
#ns-panel .row .risk { margin-left: auto; }
#ns-panel .risk.safe { color: #2ee6d6; }
#ns-panel .risk.standard { color: #ffb347; }
#ns-panel .risk.dangerous { color: #c14b7a; }
#ns-panel .foot { margin-top: 8px; color: #5a6f85; }
#ns-panel .empty { color: #5a6f85; padding: 4px 0; }
#ns-dialogue {
  position: fixed;
  left: 50%; bottom: 42px; transform: translateX(-50%);
  z-index: 25;
  width: min(560px, 94vw);
  /* 42 px of street above and below, so a short window scrolls the sheet
     instead of pushing the header off the top of the screen. */
  max-height: calc(100vh - 84px);
  overflow: hidden;
  display: flex; flex-direction: column;
  background: linear-gradient(180deg, rgba(11, 20, 27, 0.985), rgba(5, 8, 12, 0.99));
  border: 1px solid #ffb347;
  box-shadow: 0 0 0 1px #1b2430, 0 22px 54px rgba(0, 0, 0, 0.7), 0 0 26px rgba(255, 179, 71, 0.07);
  font: 11px/1.55 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  color: #e8f1f5;
}
#ns-dialogue[hidden] { display: none; }

/* Dossier header: speaker on the left, file number hard right. */
#ns-dialogue .head {
  flex: 0 0 auto;
  display: flex; align-items: baseline; gap: 8px;
  padding: 5px 11px 4px;
  border-bottom: 1px solid #2a3746;
  background: linear-gradient(90deg, rgba(255, 179, 71, 0.09), rgba(255, 179, 71, 0));
  font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase;
}
#ns-dialogue .head .mark { color: #ffb347; letter-spacing: 0; }
#ns-dialogue .head .speaker { color: #e8f1f5; font-weight: 700; }
#ns-dialogue .head .case { margin-left: auto; color: #5a6f85; letter-spacing: 0.12em; }

#ns-dialogue .cols { display: flex; align-items: stretch; min-height: 0; }

/* Mugshot column, ruled off from the sheet. */
#ns-dialogue .portrait {
  flex: 0 0 auto;
  display: flex; flex-direction: column; align-items: center; gap: 7px;
  padding: 10px 11px 9px;
  border-right: 1px solid #2a3746;
  background: rgba(5, 8, 12, 0.55);
}
/* The plate is 96x120: the 24x30 bust at 4x, and the size a finished portrait
   file is authored at, so both reach the screen without resampling. */
#ns-dialogue .portrait canvas {
  width: 96px; height: 120px;
  image-rendering: pixelated;
  background: #05080c;
  box-shadow: 0 0 0 1px #2a3746, 0 0 20px rgba(46, 230, 214, 0.08);
}
#ns-dialogue .stamp {
  align-self: stretch;
  display: flex; flex-direction: column; align-items: center; gap: 1px;
  padding: 2px 4px 3px;
  border: 1px solid rgba(255, 179, 71, 0.55);
  color: #ffe3a3; font-size: 9px; line-height: 1.35;
  letter-spacing: 0.12em; text-transform: uppercase; text-align: center;
}
#ns-dialogue .stamp .who { color: #5a6f85; }
#ns-dialogue .stamp .role { color: #ffb347; }

#ns-dialogue .body {
  flex: 1 1 auto; min-width: 0; min-height: 0;
  display: flex; flex-direction: column;
  padding: 9px 13px 9px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #2a3746 transparent;
}
#ns-dialogue .text { color: #e8f1f5; min-height: 44px; }

/* Options are records, not buttons: rules do the dividing, a tab marks the cursor. */
#ns-dialogue .choices { margin-top: 8px; border-top: 1px solid #2a3746; }
#ns-dialogue .row {
  display: flex; flex-direction: column; gap: 1px;
  padding: 4px 7px 4px 9px;
  border-bottom: 1px solid #1b2430;
  color: #ffe3a3;
}
#ns-dialogue .row:last-child { border-bottom: 0; }
#ns-dialogue .row .line { display: flex; align-items: baseline; gap: 10px; }
#ns-dialogue .row .label { flex: 1 1 auto; }
#ns-dialogue .row .key { flex: 0 0 auto; min-width: 12px; text-align: right; color: #5a6f85; }
#ns-dialogue .row .note { color: #5a6f85; font-size: 10px; line-height: 1.4; letter-spacing: 0.03em; }
#ns-dialogue .row.sel { background: #0e1a22; box-shadow: inset 2px 0 0 #ffb347; }
#ns-dialogue .row.sel .label { color: #fff3d0; }
#ns-dialogue .row.sel .key { color: #ffb347; }
#ns-dialogue .row.locked .label { color: #6a7f93; text-decoration: line-through; }
#ns-dialogue .row.locked .note { color: #7a5b6b; }
#ns-dialogue .row.locked.sel { background: transparent; box-shadow: none; }

/* Outside the scrolling sheet: on a short window the hints are the last thing
   that should leave the screen. */
#ns-dialogue .foot {
  flex: 0 0 auto;
  padding: 5px 13px 7px;
  border-top: 1px solid #1b2430;
  color: #5a6f85; letter-spacing: 0.06em;
}

/* Below this height the mugshot column is taller than the sheet, and a clipped
   stamp is worse than no stamp: the header still names the speaker. */
@media (max-height: 430px) {
  #ns-dialogue .portrait { display: none; }
}

/* The one alternate kept wired: a compact card for conversations that should
   leave the street visible. */
#ns-dialogue[data-mode="counter"] .portrait canvas { width: 48px; height: 60px; }
#ns-dialogue[data-mode="counter"] .stamp { display: none; }
#ns-dialogue[data-mode="counter"] .head .mark { display: none; }
#ns-title {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 18px;
  background:
    radial-gradient(ellipse at 50% 42%, rgba(11, 30, 38, 0.72), rgba(3, 6, 9, 0.95) 72%),
    repeating-linear-gradient(0deg, rgba(46, 230, 214, 0.025) 0 1px, transparent 1px 3px);
  font: 10px/1.6 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  color: #e8f1f5;
  user-select: none;
}
#ns-title[hidden] { display: none; }
body.title-open #ns-hud,
body.title-open #ns-message,
body.title-open #ns-bark,
body.title-open #ns-objective,
body.title-open #perf-hud { opacity: 0; }
#ns-title .card {
  width: min(560px, 94vw);
  padding: 26px 30px 20px;
  background: linear-gradient(180deg, rgba(11, 20, 27, 0.96), rgba(5, 8, 12, 0.98));
  border: 1px solid #2ee6d6;
  box-shadow: 0 0 0 1px #0f2f3a, 0 30px 80px rgba(0, 0, 0, 0.75), 0 0 36px rgba(46, 230, 214, 0.12);
}
#ns-title .eyebrow { color: #2ee6d6; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; }
#ns-title h1 {
  margin: 10px 0 0;
  font-size: clamp(34px, 7vw, 56px);
  line-height: 0.95;
  letter-spacing: 0.12em;
  color: #ffe3a3;
  text-shadow: 0 0 18px rgba(255, 179, 71, 0.3), 0 2px 0 #6d3a12;
}
#ns-title .rule { width: 64px; height: 1px; background: #ffb347; margin: 16px 0 14px; }
#ns-title .body { max-width: 56ch; color: #b9cbd8; font-size: 12px; line-height: 1.65; }
#ns-title .prompt { margin-top: 18px; color: #8df9ff; font-size: 11px; white-space: pre-line; }
#ns-title .stats { margin-top: 10px; color: #ffb347; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }
#ns-title.end h1 { color: #c14b7a; text-shadow: 0 0 18px rgba(193, 75, 122, 0.4), 0 2px 0 #3d1224; }
`

export function installUiStyle(): void {
  if (document.getElementById('ns-ui-style') !== null) return
  const style = document.createElement('style')
  style.id = 'ns-ui-style'
  style.textContent = UI_STYLE
  document.head.append(style)
}

export function mustElement<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector)
  if (node === null) throw new Error(`NIGHTSHIFT: UI node "${selector}" is missing`)
  return node
}
