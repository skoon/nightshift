import './ui/theme.css';
import { runCubesBench } from './debug/bench';
import { runM1Bench } from './debug/benchM1';
import { runAtlasPreview, runDistrictPreview } from './debug/districtPreview';
import { clearSave, loadGame } from './core/SaveGame';
import { Game } from './game/Game';
import { restoreFailedModel, titleModel } from './ui/screens';
import { TitleView, type TitleChoice } from './ui/TitleView';

const canvas = document.getElementById('view');
const ui = document.getElementById('ui');
if (!(canvas instanceof HTMLCanvasElement) || !(ui instanceof HTMLElement)) {
  throw new Error('main: #view canvas or #ui root missing');
}

const params = new URLSearchParams(location.search);
const bench = params.get('bench');
const seed = params.get('seed');
if (bench === 'cubes') runCubesBench(canvas, ui);
else if (bench === 'm1') runM1Bench(canvas, ui);
else if (params.has('atlas')) runAtlasPreview(ui);
else if (seed !== null) {
  const n = Number(seed);
  if (!Number.isInteger(n)) throw new Error(`main: ?seed must be an integer, got "${seed}"`);
  runDistrictPreview(canvas, ui, n);
} else if (params.has('newgame')) {
  // Test and bench shortcut: straight into a fresh run, no title.
  new Game(canvas, ui, { fresh: true, muted: false }).start();
} else {
  new TitleView(ui, titleModel(loadGame()), (choice) => startFromTitle(canvas, ui, choice));
}

/**
 * A save can pass the shape check and still name content this build no longer has. Then the
 * rebuild throws: say so on the title and offer a new shift, instead of leaving a blank screen.
 * A fresh run that throws is a bug in the game itself, so that error propagates as is.
 */
function startFromTitle(canvas: HTMLCanvasElement, ui: HTMLElement, choice: TitleChoice): void {
  if (choice.fresh) {
    new Game(canvas, ui, choice).start();
    return;
  }
  try {
    new Game(canvas, ui, choice).start();
  } catch (e) {
    console.error('main: the saved run could not be restored', e);
    ui.replaceChildren();
    // The half-built game left listeners on the window, so the new shift starts from a clean page.
    new TitleView(ui, restoreFailedModel((e as Error).message), () => {
      clearSave();
      window.location.reload();
    });
  }
}
