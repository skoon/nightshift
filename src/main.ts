import {Weather} from './render/Weather.ts';
import {Lighting} from './render/Lighting.ts';
import {Audio} from './core/Audio.ts';
import barks from './content/district-01/barks.json';
import {Ambient} from './narrative/Ambient.ts';
import {LLMClient} from './narrative/LLMClient.ts';
import graphData from './content/district-01/dialogue.json';
import type {Graph} from './narrative/DialogueSchema.ts';
import {DialogueGraph} from './narrative/DialogueGraph.ts';
import {DialogueView} from './ui/DialogueView.ts';
import {SaveGame} from './core/SaveGame.ts';
import balanceData from './content/district-01/balance.json';
import slotData from './content/district-01/slots.json';
import {Cycle} from './sim/Cycle.ts';
import type {Balance,Slot} from './sim/Types.ts';
import {HUD} from './ui/HUD.ts';
import * as T from 'three';import './style.css';
import {Renderer} from './render/Renderer.ts';import {SpriteBatch} from './render/SpriteBatch.ts';import {createAtlas,buildingTexture} from './render/Atlas.ts';import {Loop} from './core/Loop.ts';
import {generate} from './world/DistrictGen.ts';import {DistrictView} from './world/DistrictView.ts';import {Controller} from './world/Controller.ts';import {interiorView} from './world/Interior.ts';
const r=new Renderer(document.querySelector<HTMLCanvasElement>('#world')!);const atlas=createAtlas();const district=generate(73);const controller=new Controller(district);const districtView=new DistrictView(district,atlas);r.scene.add(districtView.group);
const weather=new Weather();r.scene.add(weather.mesh);const lighting=new Lighting(r.scene,2);const audio=new Audio();addEventListener('pointerdown',()=>{audio.start();audio.tick();});
const player=new SpriteBatch(1,atlas);r.scene.add(player.mesh);let room:T.Group|null=null;let active:string|null=null;
const sim=new Cycle(balanceData as Balance,slotData as Slot[]);
const narrative=new DialogueGraph(graphData as Graph[],sim);
function save(){const ok=SaveGame.write(sim.snapshot,controller.position);const toast=document.createElement('div');toast.className='toast';toast.textContent=ok?'Saved. Your place is kept.':'Save unavailable. Browser storage may be full.';document.body.append(toast);setTimeout(()=>toast.remove(),2500);}
const dialogue=new DialogueView(narrative,index=>narrative.choose(index),save);
const ui=new HUD(document.querySelector<HTMLElement>('#app')!,sim.snapshot,sim.balance,sim.slots,district.places,{assign:(slot,die)=>sim.commands.emit({type:'assign',slot,die}),advance:()=>sim.commands.emit({type:'advance'}),travel:id=>controller.bus.emit({type:'travel',id}),talk:()=>{const p=controller.position;const place=district.places.find(l=>p.interior===l.id||Math.hypot(l.x-p.x,l.z-p.z)<3.5);if(place)narrative.start(place.id);},save,title:()=>{},mute:()=>{audio.toggle();}});
sim.changes.subscribe(state=>{ui.update(state);dialogue.update(state);SaveGame.write(state,controller.position);});
const saved=SaveGame.read(sim.balance,narrative.graphs);if(saved){controller.bus.emit({type:'restore',position:saved.position});sim.commands.emit({type:'restore',state:saved.state});}
const keys=new Set<string>();addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Space'&&sim.snapshot.dialogue){e.preventDefault();dialogue.reveal();}if(e.code==='KeyE'&&!e.repeat){const p=controller.position;const place=district.places.find(l=>p.interior===l.id||Math.hypot(l.x-p.x,l.z-p.z)<3.5);if(place)narrative.start(place.id);}if(e.code==='KeyM'&&!e.repeat&&!sim.snapshot.dialogue)ui.toggleMap();if(e.code==='Escape')controller.bus.emit({type:'exit'});});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
let storage:Storage|undefined;try{storage=sessionStorage;}catch{}const ambient=new Ambient(new LLMClient(import.meta.env.VITE_AMBIENT_ENDPOINT??'',fetch,storage),barks);ambient.load(sim.snapshot.cycle);const bark=document.createElement('div');bark.id='bark';bark.textContent=ambient.next(sim.snapshot.cycle);document.body.append(bark);setInterval(()=>{bark.textContent=ambient.next(sim.snapshot.cycle);},18000);
const hint=document.createElement('div');hint.id='hint';document.body.append(hint);
const stress=new URLSearchParams(location.search).has('stress');
if(stress){districtView.group.visible=false;const sprites=new SpriteBatch(2000,atlas,true);for(let i=0;i<2000;i++)sprites.set(i,i%50-25,0,Math.floor(i/50)-20,1,2,8+i%8);r.scene.add(sprites.mesh);const b=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:buildingTexture()}),300);const d=new T.Object3D();for(let i=0;i<300;i++){d.position.set(i%20*3-30,1.5,Math.floor(i/20)*3-20);d.scale.set(2,3,2);d.updateMatrix();b.setMatrixAt(i,d.matrix);}r.scene.add(b);}
new Loop(dt=>{if(ui.blocked||sim.snapshot.dialogue)return;const horizontal=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),vertical=Number(keys.has('KeyS'))-Number(keys.has('KeyW'));controller.bus.emit({type:'move',dx:(horizontal+vertical)/Math.SQRT2,dz:(vertical-horizontal)/Math.SQRT2,dt});},(_,ms)=>{
 const p=controller.position;ui.location(district.places.find(place=>p.interior===place.id||(!p.interior&&Math.hypot(place.x-p.x,place.z-p.z)<3.5))??null);const near=district.places.find(place=>p.interior===place.id||(!p.interior&&Math.hypot(place.x-p.x,place.z-p.z)<3.5));const available=near?narrative.available(near.id,sim.snapshot):undefined;ui.conversation(available?.title??'Talk',Boolean(available));if(active!==p.interior){if(room)r.scene.remove(room);room=p.interior?interiorView(p.interior,atlas):null;if(room)r.scene.add(room);districtView.group.visible=!p.interior&&!stress;active=p.interior;r.camera.snap(p.x,p.z);}
 weather.update(performance.now()/1000,Boolean(p.interior));lighting.use('rig',p.x,1.7,p.z,0x79e7cf,8);lighting.use('door',p.interior?0:p.x+3,3,p.interior?-2:p.z-1,0xff7199,14+Math.sin(performance.now()/137)*2);player.set(0,p.x,0,p.z,1.2,1.9,p.direction,p.moving?1+Math.floor(p.step*7)%2:0);r.camera.follow(p.x,p.z,Math.min(ms/1000,.1));hint.textContent=p.interior?`${p.interior.toUpperCase()} · Escape or walk to the lit exit`:'WASD to walk · Walk into a glowing doorway';r.render(performance.now()/1000,ms,sim.snapshot.cycle);
}).start();




