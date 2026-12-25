import * as T from 'three';
import {obb,classes,random} from './berths.js';

// Closed courses are defined in the same X,Z coordinates as the berths.
// Each loop has its own unshared channel and may run indefinitely.
const courses=[
  [8,3.566,.227,[
    [200,-17],[222,-23],[240,-15],[252,-1],[261,25],[263,64],
    [253,91],[239,112],[218,113],[212,103],[223,93],
    [242,81],[248,64],[248,35],[242,11],[232,-6],[207,-9]
  ]],
  [9,3.861,.721,[
    [281,72],[318,73],[352,77],[388,76],[416,86],[426,103],[420,124],
    [394,137],[361,127],[332,112],[302,108],[282,104],[271,88]
  ]],
  [8,3.951,.438,[
    [298,-36],[322,-29],[352,-21],[379,-17],[394,4],[404,23],
    [392,43],[370,43],[346,27],[312,18],[288,2],[279,-15]
  ]],
  [9,4.228,.855,[
    [430,-4],[476,-8],[525,-9],[556,6],[582,45],[610,52],[637,29],
    [635,1],[613,-31],[598,-62],[595,-87],[609,-106],[630,-109],
    [645,-91],[656,-52],[673,-5],[669,32],[636,84],[615,104],
    [575,91],[542,41],[512,28],[488,27],[450,32],[426,24]
  ]],
  [9,6.116,.127,[
    [822,57],[874,11],[917,11],[936,44],[912,108],[865,153],
    [801,172],[764,149],[778,112]
  ]]
];

export function route(points){
  const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true,'catmullrom',.441);
  curve.arcLengthDivisions=1024;
  const distance=curve.getLength(),n=Math.ceil(distance*2);
  const values=new Float32Array(4*(n+1));
  const p=new T.Vector3(),t=new T.Vector3();
  for(let i=0;i<=n;i++){
    curve.getPointAt(i/n,p);curve.getTangentAt(i/n,t);
    values[4*i]=p.x;values[4*i+1]=p.z;values[4*i+2]=t.x;values[4*i+3]=t.z;
  }
  function at(m,out){
    const k=(m/distance-Math.floor(m/distance))*n;
    const i=4*Math.floor(k),a=k-i*.25;
    out.x=values[i]+(values[i+4]-values[i])*a;
    out.z=values[i+1]+(values[i+5]-values[i+1])*a;
    out.nx=values[i+2]+(values[i+6]-values[i+2])*a;
    out.nz=values[i+3]+(values[i+7]-values[i+3])*a;
    out.heading=Math.atan2(out.nx,out.nz);
    return out;
  }
  return {distance,at};
}

const direction={};
export function advanceTender(b,time){
  const d=b.path.distance*b.start+b.speed*time;
  b.path.at(d,b);
  b.path.at(d+1,direction);
  b.travel=d;
  const turn=direction.nx*b.nz-direction.nz*b.nx;
  b.bank=T.MathUtils.clamp(-turn*b.speed*b.speed*.039,-.083,.083);
}

export function tenders(id){
  const rng=random(8271);
  return courses.map(([type,speed,start,points],j)=>{
    const {length,beam}=classes[type];
    const b={...obb(0,0,0,length,beam),type,id:id+j,moving:true,busy:true,
      nameIndex:j,seed:rng(),paint:rng(),quay:null,zone:'Navette',speed,start,path:route(points)};
    advanceTender(b,0);
    return b;
  });
}
