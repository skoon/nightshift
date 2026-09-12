import balanceData from './content/district-01/balance.json';
import slotData from './content/district-01/slots.json';
import {Cycle} from './sim/Cycle.ts';
import type {Balance,Slot} from './sim/Types.ts';
import {HUD} from './ui/HUD.ts';
import * as T from 'three';import './style.css';
import {Renderer} from './render/Renderer.ts';import {SpriteBatch} from './render/SpriteBatch.ts';import {createAtlas,buildingTexture} from './render/Atlas.ts';import {Loop} from './core/Loop.ts';
import {generate} from './world/DistrictGen.ts';import {DistrictView} from './world/DistrictView.ts';import {Controller} from './world/Controller.ts';import {interiorView} from './world/Interior.ts';
const r=new Renderer(document.querySelector<HTMLCanvasElement>('#world')!);const atlas=createAtlas();const district=generate(73);const controller=new Controller(district);const districtView=new DistrictView(district,atlas);r.scene.add(districtView.group);
const player=new SpriteBatch(1,atlas);r.scene.add(player.mesh);let room:T.Group|null=null;let active:string|null=null;
const sim=new Cycle(balanceData as Balance,slotData as Slot[]);
const ui=new HUD(document.querySelector<HTMLElement>('#app')!,sim.snapshot,sim.balance,sim.slots,district.places,{assign:(slot,die)=>sim.commands.emit({type:'assign',slot,die}),advance:()=>sim.commands.emit({type:'advance'}),travel:id=>controller.bus.emit({type:'travel',id}),talk:()=>{},save:()=>{},title:()=>{},mute:()=>{}});
sim.changes.subscribe(state=>ui.update(state));
const keys=new Set<string>();addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='KeyM'&&!e.repeat)ui.toggleMap();if(e.code==='Escape')controller.bus.emit({type:'exit'});});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
const hint=document.createElement('div');hint.id='hint';document.body.append(hint);
const stress=new URLSearchParams(location.search).has('stress');
if(stress){districtView.group.visible=false;const sprites=new SpriteBatch(2000,atlas,true);for(let i=0;i<2000;i++)sprites.set(i,i%50-25,0,Math.floor(i/50)-20,1,2,8+i%8);r.scene.add(sprites.mesh);const b=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:buildingTexture()}),300);const d=new T.Object3D();for(let i=0;i<300;i++){d.position.set(i%20*3-30,1.5,Math.floor(i/20)*3-20);d.scale.set(2,3,2);d.updateMatrix();b.setMatrixAt(i,d.matrix);}r.scene.add(b);}
new Loop(dt=>{if(ui.blocked)return;const horizontal=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),vertical=Number(keys.has('KeyS'))-Number(keys.has('KeyW'));controller.bus.emit({type:'move',dx:(horizontal+vertical)/Math.SQRT2,dz:(vertical-horizontal)/Math.SQRT2,dt});},(_,ms)=>{
 const p=controller.position;ui.location(district.places.find(place=>p.interior===place.id||(!p.interior&&Math.hypot(place.x-p.x,place.z-p.z)<3.5))??null);if(active!==p.interior){if(room)r.scene.remove(room);room=p.interior?interiorView(p.interior,atlas):null;if(room)r.scene.add(room);districtView.group.visible=!p.interior&&!stress;active=p.interior;r.camera.snap(p.x,p.z);}
 player.set(0,p.x,0,p.z,1.2,1.9,p.direction,p.moving?1+Math.floor(p.step*7)%2:0);r.camera.follow(p.x,p.z,Math.min(ms/1000,.1));hint.textContent=p.interior?`${p.interior.toUpperCase()} · Escape or walk to the lit exit`:'WASD to walk · Walk into a glowing doorway';r.render(performance.now()/1000,ms,sim.snapshot.cycle);
}).start();

