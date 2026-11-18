/**
 * Shared styling for the diegetic terminal UI.
 *
 * One injected stylesheet instead of a CSS file so the UI stays a single import
 * and the palette constants live next to the rules that use them. Colours are
 * the same 16 the sprites index, so the interface reads as part of the district.
 */

export const UI_STYLE = `
#ns-hud, #ns-hint, #ns-message, #ns-panel {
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
#ns-dice { color: #ffe3a3; }
#ns-drives { display: flex; flex-direction: column; gap: 2px; align-items: flex-end; margin-top: 6px; }
#ns-drives .drive { color: #5a6f85; }
#ns-drives .drive.complete { color: #2ee6d6; }
#ns-drives .track { color: #c9976a; margin-left: 6px; letter-spacing: 0.12em; }
#ns-hint {
  position: fixed;
  left: 50%; bottom: 10px; transform: translateX(-50%);
  z-index: 15;
  padding: 3px 10px;
  background: rgba(5, 8, 12, 0.72);
  border: 1px solid rgba(46, 230, 214, 0.22);
  color: #8df9ff;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}
#ns-message {
  position: fixed;
  left: 50%; bottom: 34px; transform: translateX(-50%);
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
  left: 50%; bottom: 56px; transform: translateX(-50%);
  z-index: 25;
  width: min(640px, 94vw);
  display: flex;
  gap: 12px;
  padding: 11px 14px 9px;
  background: linear-gradient(180deg, rgba(11, 20, 27, 0.97), rgba(5, 8, 12, 0.98));
  border: 1px solid #ffb347;
  box-shadow: 0 0 0 1px #1b2430, 0 20px 50px rgba(0, 0, 0, 0.65);
  font: 11px/1.6 ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  color: #e8f1f5;
}
#ns-dialogue[hidden] { display: none; }
#ns-dialogue .portrait { flex: 0 0 auto; }
#ns-dialogue .portrait canvas {
  width: 64px; height: 64px;
  image-rendering: pixelated;
  background: #05080c;
  border: 1px solid #2a3746;
}
#ns-dialogue .body { flex: 1 1 auto; min-width: 0; }
#ns-dialogue .speaker { color: #2ee6d6; margin-bottom: 3px; letter-spacing: 0.08em; text-transform: uppercase; }
#ns-dialogue .text { color: #e8f1f5; min-height: 46px; }
#ns-dialogue .choices { margin-top: 7px; display: flex; flex-direction: column; gap: 2px; }
#ns-dialogue .row { display: flex; gap: 8px; color: #ffe3a3; }
#ns-dialogue .row .key { color: #5a6f85; width: 12px; }
#ns-dialogue .row.locked { color: #3d4f63; }
#ns-dialogue .foot { margin-top: 6px; color: #5a6f85; letter-spacing: 0.06em; }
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
body.title-open #ns-hint,
body.title-open #ns-message,
body.title-open #ns-bark,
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
#ns-title .controls { margin-top: 20px; padding-top: 10px; border-top: 1px solid #1b2430; color: #5a6f85; font-size: 9px; }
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
