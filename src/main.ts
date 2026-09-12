import * as T from 'three';
import './style.css';
import { Renderer } from './render/Renderer.ts';
import { SpriteBatch } from './render/SpriteBatch.ts';
import { createAtlas, buildingTexture } from './render/Atlas.ts';
import { Weather } from './render/Weather.ts';
import { Lighting } from './render/Lighting.ts';
import { Loop } from './core/Loop.ts';
import { Audio } from './core/Audio.ts';
import { SaveGame } from './core/SaveGame.ts';
import { generate } from './world/DistrictGen.ts';
import { DistrictView } from './world/DistrictView.ts';
import { Controller } from './world/Controller.ts';
import { interiorView } from './world/Interior.ts';
import { Cycle } from './sim/Cycle.ts';
import type { Balance, Slot } from './sim/Types.ts';
import { DialogueGraph } from './narrative/DialogueGraph.ts';
import type { Graph } from './narrative/DialogueSchema.ts';
import { Ambient } from './narrative/Ambient.ts';
import { LLMClient } from './narrative/LLMClient.ts';
import { HUD } from './ui/HUD.ts';
import { DialogueView } from './ui/DialogueView.ts';
import balanceData from './content/district-01/balance.json';
import slotData from './content/district-01/slots.json';
import graphData from './content/district-01/dialogue.json';
import barks from './content/district-01/barks.json';
function boot(): void {
    const r = new Renderer(document.querySelector<HTMLCanvasElement>('#world')!);
    const atlas = createAtlas();
    const district = generate(73);
    const controller = new Controller(district);
    const districtView = new DistrictView(district, atlas);
    const weather = new Weather();
    const lighting = new Lighting(r.scene, 2);
    const audio = new Audio();
    const player = new SpriteBatch(1, atlas);
    r.scene.add(districtView.group, weather.mesh, player.mesh);
    const marker = new T.Mesh(new T.RingGeometry(.32, .39, 16), new T.MeshBasicMaterial({ color: 0xa3efd6, side: T.DoubleSide }));
    marker.rotation.x = -Math.PI / 2;
    r.scene.add(marker);
    const rooms = new Map<string, T.Group>();
    for (const id of ['kudo', 'clinic', 'relay']) {
        const room = interiorView(id, atlas);
        room.visible = false;
        rooms.set(id, room);
        r.scene.add(room);
    }
    let activeInterior: string | null = null;
    let previous = { x: controller.position.x, z: controller.position.z };
    const sim = new Cycle(balanceData as Balance, slotData as Slot[]);
    const narrative = new DialogueGraph(graphData as Graph[], sim);
    let state = sim.snapshot;
    let started = false;
    let paused = true;
    let replacing = false;
    let storageWarning = false;
    const app = document.querySelector<HTMLElement>('#app')!;
    const menu = document.createElement('div');
    menu.id = 'menu';
    document.body.append(menu);
    const hint = document.createElement('div');
    hint.id = 'hint';
    document.body.append(hint);
    const bark = document.createElement('div');
    bark.id = 'bark';
    document.body.append(bark);
    const keys = new Set<string>();
    let storage: Storage | undefined;
    try {
        storage = sessionStorage;
    }
    catch { /* Ambient budgeting still works in memory. */ }
    const ambient = new Ambient(new LLMClient(import.meta.env.VITE_AMBIENT_ENDPOINT ?? '', fetch, storage), barks);
    bark.textContent = barks[0]!;
    function notify(text: string): void {
        document.querySelector('.toast')?.remove();
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = text;
        document.body.append(toast);
        setTimeout(() => toast.remove(), 3500);
    }
    function persist(manual = false): void {
        if (!started || replacing)
            return;
        const ok = SaveGame.write(state, controller.position);
        if (manual)
            notify(ok ? 'Saved. Your place is kept.' : 'Storage unavailable. Keep this tab open to retain your shift.');
        else if (!ok && !storageWarning) {
            storageWarning = true;
            notify('Autosave unavailable. This shift will last while the tab stays open.');
        }
    }
    const dialogue = new DialogueView(narrative, index => { audio.tick(); narrative.choose(index); }, () => persist(true));
    function nearPlace() {
        const p = controller.position;
        return district.places.find(place => p.interior === place.id || (!p.interior && Math.hypot(place.x - p.x, place.z - p.z) < 3.5));
    }
    function talk(): void {
        if (paused || ui.blocked || state.status !== 'playing')
            return;
        const place = nearPlace();
        if (place)
            narrative.start(place.id);
    }
    function travel(id: string): void {
        controller.bus.emit({ type: 'travel', id });
        previous = { x: controller.position.x, z: controller.position.z };
        r.camera.snap(previous.x, previous.z);
        persist();
    }
    const ui = new HUD(app, state, sim.balance, sim.slots, district.places, {
        assign: (slot, die) => {
            if (sim.slots.find(s => s.id === slot)?.location !== nearPlace()?.id)
                return;
            audio.tick();
            sim.commands.emit({ type: 'assign', slot, die });
        },
        advance: () => { audio.tick(); sim.commands.emit({ type: 'advance' }); },
        travel, talk, save: () => persist(true), title: () => showTitle(),
        mute: () => notify(audio.toggle() ? 'Sound muted.' : 'Sound on.')
    });
    function showGame(): void {
        paused = false;
        keys.clear();
        menu.innerHTML = '';
        menu.hidden = true;
        app.hidden = false;
        hint.hidden = false;
        bark.hidden = false;
        dialogue.element.hidden = false;
        audio.start();
        ambient.load(state.cycle);
        if (state.status !== 'playing' && !state.dialogue)
            showEnding();
    }
    function showTitle(): void {
        paused = true;
        keys.clear();
        persist();
        app.hidden = true;
        hint.hidden = true;
        bark.hidden = true;
        dialogue.element.hidden = true;
        menu.hidden = false;
        const saved = SaveGame.read(sim.balance, narrative.graphs);
        menu.innerHTML = `<div class="title-screen"><div class="title-top"><span>THE SPILL / DISTRICT 01</span><span>A CYCLE-BASED SURVIVAL STORY</span></div><div class="title-main"><div class="eyebrow">THE CITY DOES NOT OWE YOU A LIFE.</div><h1>NIGHT<br>SHIFT<span>MAKE ONE ANYWAY.</span></h1><p>A body on lease. A borrowed bed.<br>A handful of dice between you and tomorrow.</p><div class="title-buttons">${started ? '<button data-menu="resume" class="primary">Return to your shift <span>→</span></button>' : saved ? '<button data-menu="continue" class="primary">Continue your shift <span>→</span></button>' : ''}<button data-menu="new" class="${!started && !saved ? 'primary' : ''}">${started || saved ? 'Begin a new shift' : 'Enter the district'} <span>→</span></button></div><p class="title-note">Saved locally in this browser. No account. No network required.</p></div><aside class="title-guide"><span class="eyebrow">HOW TO GET THROUGH THE NIGHT</span><section><b>01</b><div><h3>Go where you need.</h3><p>Walk with WASD. Use the map to travel freely. Enter lit doorways to step inside.</p></div></section><section><b>02</b><div><h3>Spend your possibilities.</h3><p>Select a die, then an action. High rolls help; risk changes the odds. Food and maintenance also use a die.</p></div></section><section><b>03</b><div><h3>Find a reason to stay.</h3><p>Work at Kudo’s counter. Follow three stories. End each cycle deliberately; an empty stomach wears your body down.</p></div></section><div class="title-controls">WASD MOVE &nbsp; E TALK &nbsp; M MAP<br>ESC MENU / LEAVE INTERIOR</div></aside><div class="title-bottom"><span>ONE DISTRICT. THREE THREADS. ONE PLACE TO STAY.</span><span>DESKTOP / KEYBOARD + MOUSE</span></div></div>`;
    }
    function showEnding(): void {
        paused = true;
        keys.clear();
        menu.hidden = false;
        app.hidden = true;
        hint.hidden = true;
        bark.hidden = true;
        dialogue.element.hidden = true;
        const won = state.status === 'won';
        menu.innerHTML = `<div class="ending-screen"><div class="eyebrow">${won ? 'END OF SLICE / A PLACE TO STAY' : 'END OF SHIFT / CONDITION ZERO'}</div><h1>${won ? 'You have a place<br>on the rota.' : 'The city keeps<br>running.'}</h1><p>${won ? 'A bowl. A chair. A name on the maintenance schedule. Your work has bought the district time—and made you someone it has to answer to.' : 'Your body closes its last open account. Somewhere, the vent is still warm. Another shift is possible.'}</p><div class="end-stats"><div><strong>${state.cycle}</strong><span>CYCLES LIVED</span></div><div><strong>${state.actions}</strong><span>CHOICES SPENT</span></div><div><strong>${state.completedClocks.length}</strong><span>CLOCKS COMPLETED</span></div></div><p class="quiet">${won ? 'The body-license and signal threads continue beyond this slice. Begin again to explore the leads you missed.' : 'Food restores energy. Rest is free of charge but takes a die. Save cred for maintenance at Patch’s clinic.'}</p><button data-menu="new" class="primary">Begin another shift →</button><button data-menu="title">Title screen</button></div>`;
    }
    menu.addEventListener('click', e => {
        const action = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.menu;
        if (!action)
            return;
        if (action === 'title' || action === 'cancel') {
            showTitle();
            return;
        }
        if (action === 'resume') {
            showGame();
            return;
        }
        if (action === 'continue') {
            const saved = SaveGame.read(sim.balance, narrative.graphs);
            if (!saved) {
                notify('That save could not be read. You can begin a new shift.');
                showTitle();
                return;
            }
            replacing = true;
            controller.bus.emit({ type: 'restore', position: saved.position });
            started = true;
            sim.commands.emit({ type: 'restore', state: saved.state });
            replacing = false;
            previous = { x: controller.position.x, z: controller.position.z };
            r.camera.snap(previous.x, previous.z);
            showGame();
            return;
        }
        if (action === 'new' && SaveGame.read(sim.balance, narrative.graphs)) {
            menu.innerHTML = '<div class="modal-backdrop"><section class="modal"><div class="eyebrow">NEW SHIFT</div><h2>Replace your saved shift?</h2><p>This starts a new run and replaces this browser’s current save.</p><button data-menu="confirm-new">Start a new shift</button><button data-menu="cancel">Keep my save</button></section></div>';
            return;
        }
        if (action === 'new' || action === 'confirm-new') {
            replacing = true;
            controller.bus.emit({ type: 'travel', id: 'shelter' });
            started = true;
            ui.closePanels();
            sim.commands.emit({ type: 'new', seed: 73 });
            replacing = false;
            previous = { x: controller.position.x, z: controller.position.z };
            r.camera.snap(previous.x, previous.z);
            persist();
            showGame();
        }
    });
    sim.changes.subscribe(next => {
        state = next;
        ui.update(state);
        dialogue.update(state);
        persist();
        if (started && !paused && state.status !== 'playing' && !state.dialogue)
            showEnding();
    });
    addEventListener('keydown', e => {
        if ((e.target as HTMLElement).matches('input,textarea,select'))
            return;
        if (e.code === 'Escape' && !e.repeat) {
            if (paused) {
                if (started)
                    showGame();
                return;
            }
            if (state.dialogue) {
                showTitle();
                return;
            }
            if (ui.blocked) {
                ui.closePanels();
                return;
            }
            if (controller.position.interior) {
                controller.bus.emit({ type: 'exit' });
                return;
            }
            showTitle();
            return;
        }
        if (paused)
            return;
        if (state.dialogue) {
            if (e.code === 'Space') {
                e.preventDefault();
                dialogue.reveal();
            }
            return;
        }
        if (e.code === 'KeyM' && !e.repeat) {
            ui.toggleMap();
            keys.clear();
        }
        if (e.code === 'KeyE' && !e.repeat)
            talk();
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
            e.preventDefault();
            keys.add(e.code);
        }
    });
    addEventListener('keyup', e => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());
    addEventListener('beforeunload', () => persist());
    document.addEventListener('visibilitychange', () => { keys.clear(); if (document.hidden)
        persist(); });
    setInterval(() => { if (started && !paused) {
        bark.textContent = ambient.next(state.cycle);
        persist();
    } }, 18000);
    r.camera.snap(controller.position.x, controller.position.z);
    const params = new URLSearchParams(location.search);
    const stress = params.has('stress');
    const budgetTest = params.has('budgetTest');
    if (stress) {
        districtView.group.visible = false;
        player.mesh.visible = false;
        marker.visible = false;
        weather.mesh.visible = false;
        const sprites = new SpriteBatch(2000, atlas, true);
        for (let i = 0; i < 2000; i++)
            sprites.set(i, i % 50 - 25, 0, Math.floor(i / 50) - 20, 1, 2, 8 + i % 8);
        r.scene.add(sprites.mesh);
        const boxes = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ map: buildingTexture() }), 300);
        const d = new T.Object3D();
        for (let i = 0; i < 300; i++) {
            d.position.set(i % 20 * 3 - 30, 1.5, Math.floor(i / 20) * 3 - 20);
            d.scale.set(2, 3, 2);
            d.updateMatrix();
            boxes.setMatrixAt(i, d.matrix);
        }
        r.scene.add(boxes);
        r.camera.snap(0, 0);
    }
    if (budgetTest) {
        for (let i = 0; i < 200; i++) {
            const mesh = new T.Mesh(new T.BoxGeometry(.1, .1, .1), new T.MeshBasicMaterial());
            mesh.position.set(controller.position.x + i % 20 * .15, 2, controller.position.z + Math.floor(i / 20) * .15);
            r.scene.add(mesh);
        }
    }
    if (stress || budgetTest) {
        app.hidden = true;
        menu.hidden = true;
        hint.hidden = true;
        bark.hidden = true;
    }
    else
        showTitle();
    new Loop(dt => {
        previous = { x: controller.position.x, z: controller.position.z };
        if (paused || ui.blocked || state.dialogue || state.status !== 'playing' || document.hidden)
            return;
        const horizontal = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
        const vertical = Number(keys.has('KeyS')) - Number(keys.has('KeyW'));
        controller.bus.emit({ type: 'move', dx: (horizontal + vertical) / Math.SQRT2, dz: (vertical - horizontal) / Math.SQRT2, dt });
    }, (alpha, ms) => {
        const p = controller.position;
        if (activeInterior !== p.interior) {
            for (const [id, room] of rooms)
                room.visible = id === p.interior;
            districtView.group.visible = !p.interior && !stress;
            activeInterior = p.interior;
            previous = { x: p.x, z: p.z };
            r.camera.snap(p.x, p.z);
            persist();
        }
        if (!paused) {
            const near = nearPlace();
            ui.location(near ?? null, Boolean(p.interior));
            const available = near ? narrative.available(near.id, state) : undefined;
            ui.conversation(available?.title ?? 'Talk', Boolean(available));
        }
        const discontinuity = Math.hypot(p.x - previous.x, p.z - previous.z) > 1;
        const x = discontinuity ? p.x : T.MathUtils.lerp(previous.x, p.x, alpha);
        const z = discontinuity ? p.z : T.MathUtils.lerp(previous.z, p.z, alpha);
        const time = performance.now() / 1000;
        if (!stress) {
            weather.update(time, Boolean(p.interior));
            districtView.cutaway(x, z);
            lighting.use('rig', x, 1.7, z, 0x79e7cf, 8);
            const near = nearPlace();
            lighting.use('door', p.interior ? 0 : near?.x ?? x + 3, 3, p.interior ? -2 : near?.z ?? z - 1, 0xff7199, 14 + Math.sin(time * 7) * 2);
            player.set(0, x, 0, z, 1.2, 1.9, p.direction, p.moving ? 1 + Math.floor(p.step * 7) % 2 : 0);
            marker.position.set(x, .015, z);
            r.camera.follow(x, z, Math.min(ms / 1000, .1));
        }
        hint.textContent = p.interior ? 'Walk to the lit exit · Esc to leave' : 'WASD · Free movement';
        r.render(time, ms, state.cycle);
    }).start();
}
try {
    boot();
}
catch (error: unknown) {
    console.error(error);
    document.querySelector('#menu')?.remove();
    document.querySelector<HTMLElement>('#app')!.hidden = false;
    document.querySelector<HTMLElement>('#app')!.innerHTML = '<section class="fatal"><h1>The district could not load.</h1><p>NIGHTSHIFT needs WebGL2. Enable browser hardware acceleration, then reload.</p><button onclick="location.reload()">Try again</button></section>';
}
