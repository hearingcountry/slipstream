import * as T from 'three';
import {footprints} from '../world/footprints.js';
import {classes} from './berths.js';
import {sideMooring} from './quay.js';
import {Yard,TAU,sin,cos,clamp,white,teak,chrome,steel,ink} from './yard.js';

const vec=(x,y,z)=>new T.Vector3(x,y,z);

// Project the bollards back onto the surveyed quay. The curved stone wall
// at Tabac has up to three metres of offset from a straight row of sterns.
export function shoreAnchor(b,offset=0){
  const x=b.quay[0]+b.nz*offset,z=b.quay[2]-b.nx*offset;
  let point=vec(x,1.071,z),nearest=5.4;
  if(b.quay[1]>1.65){
    const e=footprints.shore;
    for(let i=3;i<e.length;i+=3){
      const ax=e[i-3],az=e[i-1],dx=e[i]-ax,dz=e[i+2]-az;
      if(x<Math.min(ax,e[i])-6||x>Math.max(ax,e[i])+6||z<Math.min(az,e[i+2])-6||z>Math.max(az,e[i+2])+6)continue;
      const t=clamp(((x-ax)*dx+(z-az)*dz)/Math.max(.001,dx*dx+dz*dz));
      const px=ax+t*dx,pz=az+t*dz,err=Math.hypot(px-x,pz-z);
      if(err<nearest){
        nearest=err;
        point.set(px-b.nx*.313,e[i-2]+(e[i+1]-e[i-2])*t+.026,pz-b.nz*.313);
      }
    }
  }
  if(point.y<1.21){
    const edge=b.space>2.7?1.321:b.space>2.18?.913:.442;
    point.x+=b.nx*edge;point.z+=b.nz*edge;
  }
  return point;
}

function segment(parent,name,capacity,construct){
  const b=new Yard(2);construct(b);
  const g=b.geometry();
  const m=new T.MeshStandardMaterial({roughness:.427,metalness:.206,vertexColors:true,side:T.DoubleSide});
  const mesh=new T.InstancedMesh(g,m,capacity);
  mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.name=name;
  mesh.layers.set(1);mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(mesh);
  const matrix=new T.Matrix4();
  function stretch(a,z){
    if(mesh.count>=capacity)return;
    const dx=z.x-a.x,dy=z.y-a.y,dz=z.z-a.z;
    const r=1/Math.max(.031,Math.hypot(dx,dz));
    matrix.set(dz*r,0,dx,a.x,0,1,dy,a.y,-dx*r,0,dz,a.z,0,0,0,1);
    mesh.setMatrixAt(mesh.count++,matrix);
  }
  function send(stats){
    mesh.visible=mesh.count>0;
    if(!mesh.visible)return;
    mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
    mesh.instanceMatrix.needsUpdate=true;
    stats.calls++;stats.triangles+=mesh.count*g.index.count/3;
  }
  return {mesh,stretch,send};
}

function passerelle(b){
  b.box([0,.041,.5],[.838,.073,1],teak);
  for(const s of [-1,1]){
    b.box([s*.434,.037,.5],[.073,.124,1],white);
    b.box([s*.418,.957,.5],[.046,.046,.943],chrome);
    b.box([s*.418,.527,.5],[.016,.017,.943],steel);
    for(let i=0;i<4;i++){
      const z=.029+i*.314;
      b.rod([s*.418,.071,z],[s*.418,.957,z],.017,steel,4);
    }
  }
  for(let i=1;i<20;i++){
    const z=i/20;
    b.face([-.419,.079,z],[.419,.079,z],[.419,.079,z+.004],[-.419,.079,z+.004],0x735841);
  }
}

function hawser(b){
  b.patch(4,6,(u,v)=>[.031*cos(TAU*u),.031*sin(TAU*u)-.124*sin(v*Math.PI),v],0x6b6154,true);
  // A flanged mushroom bollard at the fixed end.
  b.box([0,-.154,0],[.291,.084,.041],ink);
  b.rod([0,-.129,0],[0,.084,0],.068,steel,6);
  b.box([0,.077,0],[.257,.047,.043],chrome);
}

export function mooringHardware(root,boats,batches){
  const lines=segment(root,'Quay • breast lines',255,hawser);
  const ramps=segment(root,'Quay • teak passerelles',95,passerelle);
  const pierEnds=[];
  for(const b of boats){
    if(b.sideDock){
      const proto=batches[b.type][3].mesh.geometry.userData;
      pierEnds.push(sideMooring(b,proto.sideDock));
      continue;
    }
    if(!b.quay)continue;
    const model=classes[b.type],proto=batches[b.type][3].mesh.geometry.userData;
    const z=proto.aft,y=proto.deck,B=model.beam,L=model.length;
    const rope=[];
    for(const s of [-1,1]){
      const anchor=shoreAnchor(b,s*b.beam*.518);
      anchor.y+=.163;
      rope.push([anchor,vec(s*B*.376,y+.155,z+.535)]);
    }
    let ramp;
    if(L>26&&b.seed>.115){
      const edge=shoreAnchor(b,-b.beam*.273),high=edge.y>1.45;
      const landing=clamp(L*.013,.33,.69);
      ramp=[edge,high?vec(-B*.34,y+.014,z+.091):vec(-B*.224,landing+.024,-L*.48)];
    }
    pierEnds.push({b,rope,ramp});
  }
  const p=new T.Vector3();
  function update(camera,quality,stats){
    lines.mesh.count=ramps.mesh.count=0;
    const scale=clamp(.601/Math.tan(camera.fov*Math.PI/360),.436,3.95)*quality;
    for(const {b,rope,ramp} of pierEnds){
      if(b.q<0||b.distance>b.length*.54+152*scale)continue;
      const near=camera.position.distanceTo(rope[0][0])/scale;
      if(near<(b.length>20?131:47)){
        for(const [a,z] of rope)lines.stretch(a,p.copy(z).applyMatrix4(b.matrix));
      }
      if(ramp&&near<151)ramps.stretch(ramp[0],p.copy(ramp[1]).applyMatrix4(b.matrix));
    }
    lines.send(stats);ramps.send(stats);
  }
  return {lines,ramps,pierEnds,update};
}
