import * as T from 'three';
import type { District } from './DistrictGen.ts';
import {SpriteBatch} from '../render/SpriteBatch.ts';
import {buildingTexture} from '../render/Atlas.ts';
export class DistrictView {
 readonly group=new T.Group();
 constructor(district:District,atlas:T.Texture){
 const buildings=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:buildingTexture(),flatShading:true,roughness:.9}),district.blocks.length);const d=new T.Object3D();
 district.blocks.forEach((b,i)=>{d.position.set(b.x,b.height/2,b.z);d.scale.set(b.width,b.height,b.depth);d.updateMatrix();buildings.setMatrixAt(i,d.matrix);buildings.setColorAt(i,new T.Color([0x789395,0x8890a4,0x9c888c,0x657988][b.tint]!));});this.group.add(buildings);
 const ground=new T.Mesh(new T.PlaneGeometry(64,64),new T.MeshStandardMaterial({color:0x1a3039,roughness:.23,metalness:.35}));ground.rotation.x=-Math.PI/2;ground.position.y=-.03;this.group.add(ground);
 const signs=new SpriteBatch(12,atlas,true),npcs=new SpriteBatch(12,atlas),props=new SpriteBatch(district.props.length,atlas);this.group.add(signs.mesh,npcs.mesh,props.mesh);
 district.places.forEach((p,i)=>{signs.set(i,p.x,1.5,p.z-.9,3.5,1.8,8+i%8);npcs.set(i,p.x+1.8,0,p.z,1.2,1.8,8+i%8,1);});district.props.forEach((p,i)=>props.set(i,p.x,0,p.z,1.5,1.2,8+p.kind,2));
 const stripes=new T.InstancedMesh(new T.PlaneGeometry(.13,1.2),new T.MeshBasicMaterial({color:0x78918d}),140);
 for(let i=0;i<140;i++){d.position.set((i%4)*12-24,.005,Math.floor(i/4)*1.7-30);d.rotation.set(-Math.PI/2,0,0);d.scale.set(1,1,1);d.updateMatrix();stripes.setMatrixAt(i,d.matrix);}this.group.add(stripes);
 }
}
