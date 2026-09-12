import {generate} from './world/DistrictGen.ts';
import {DistrictView} from './world/DistrictView.ts';
import * as T from 'three';
import './style.css';
import {Renderer} from './render/Renderer.ts';
import {SpriteBatch} from './render/SpriteBatch.ts';
import {createAtlas,buildingTexture} from './render/Atlas.ts';
import {Loop} from './core/Loop.ts';
const r=new Renderer(document.querySelector<HTMLCanvasElement>('#world')!);
const stress=new URLSearchParams(location.search).has('stress');
if(!stress) r.scene.add(new DistrictView(generate(73),createAtlas()).group);
const sprites=new SpriteBatch(stress?2000:20,createAtlas(),true);if(stress)r.scene.add(sprites.mesh);
for(let i=0;i<sprites.mesh.count;i++)sprites.set(i,(i%50)-25,0,Math.floor(i/50)-20,1,2,8+i%8);
const buildings=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:buildingTexture(),flatShading:true}),stress?300:12);const d=new T.Object3D();
for(let i=0;i<buildings.count;i++){d.position.set((i%20)*3-30,1.5,Math.floor(i/20)*3-20);d.scale.set(2,3,2);d.updateMatrix();buildings.setMatrixAt(i,d.matrix);}if(stress)r.scene.add(buildings);
const floor=new T.Mesh(new T.PlaneGeometry(150,150),new T.MeshStandardMaterial({color:0x20323c,roughness:.25}));floor.rotation.x=-Math.PI/2;floor.position.y=-.02;if(stress)r.scene.add(floor);
if(new URLSearchParams(location.search).has('budgetTest'))for(let i=0;i<200;i++){const m=new T.Mesh(new T.BoxGeometry(.1,.1,.1),new T.MeshBasicMaterial());m.position.set(i%20*.2,1,Math.floor(i/20)*.2);r.scene.add(m);}
new Loop(()=>{},(_,ms)=>r.render(performance.now()/1000,ms)).start();

