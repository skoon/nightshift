export interface Block { x:number; z:number; width:number; depth:number; height:number; tint:number }
export interface Place { id:string; name:string; subtitle:string; x:number; z:number; interior:boolean; color:string }
export interface District { seed:number; blocks:Block[]; places:Place[]; props:{x:number;z:number;kind:number}[] }
export function random(seed:number):()=>number {let s=seed>>>0;return()=>{s+=0x6D2B79F5;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const names=[['kudo','KUDO’S COUNTER','Food / odd jobs'],['clinic','PATCH CLINIC','Body maintenance'],['relay','THE RELAY','Signals / favors'],['dock','NIGHT FREIGHT','Contract labor'],['market','AFTERMARKET','Salvage exchange'],['garden','ROOF GARDEN','A little green'],['laundry','SPIN CYCLE','Laundry / rumors'],['archive','PUBLIC RECORDS','Ownership disputes'],['substation','SUBSTATION 9','Power / heat'],['shelter','VENT SIX','Your borrowed bed'],['union','THE BREAK ROOM','Worker assembly'],['ferry','LAST FERRY','Departure office']];
export function generate(seed:number):District {
 const rng=random(seed), blocks:Block[]=[],places:Place[]=[],props:District['props']=[];
 for(let i=0;i<12;i++) {const x=(i%4)*12-18,z=Math.floor(i/4)*14-14;const w=7+rng()*1.5,d=7+rng()*1.5;
 blocks.push({x,z,width:w,depth:d,height:3+rng()*8,tint:Math.floor(rng()*4)});
 places.push({id:names[i]![0]!,name:names[i]![1]!,subtitle:names[i]![2]!,x:x+1,z:z+d/2+1.4,interior:[0,1,2].includes(i),color:['#68e0c4','#ef91b1','#ebc787'][i%3]!});
 for(let p=0;p<4;p++)props.push({x:x-w/2+.5+p*1.7,z:z-d/2-.3,kind:Math.floor(rng()*8)});
 }return{seed,blocks,places,props};
}
