import * as T from 'three';
import {classes,moorings} from './fleet/berths.js';
import {vessel} from './fleet/boats.js';
import {marineMaterial} from './fleet/finish.js';
import {onboard} from './fleet/guests.js';
import {advanceTender,tenders} from './fleet/navigation.js';
import {wakes} from './fleet/wakes.js';
import {mooringHardware} from './fleet/lines.js';
import {charterQuay} from './fleet/quay.js';
import {Batch,vec,std} from './world/mesh.js';

const limits=(x,a,b)=>Math.min(b,Math.max(a,x));
function piers(root,pontoons,maps){
  const yard=new Batch();
  for(const b of pontoons){
    const p=(x,y,z)=>vec(b.x+b.nz*x+b.nx*z,y,b.z-b.nx*x+b.nz*z);
    const w=.5*b.beam,l=.5*b.length;
    yard.box(p(0,.53,0),b.beam,.882,b.length,0x858788,b.heading);
    yard.box(p(0,.997,0),b.beam+.093,.16,b.length,0xb8956e,b.heading);
    yard.quad(p(-w,1.079,-l),p(-w,1.079,l),p(w,1.079,l),p(w,1.079,-l),0xac8a69,0,2,b.length,2+b.beam);
    for(const s of [-1,1]){
      const x=.5*s*b.beam;
      yard.box(p(x,.862,0),.11,.116,b.length,0xdad6c8,b.heading);
      for(let k=1;k<b.length-.1;k+=6.1){
        const z=k-b.length*.5;
        yard.pole(p(x*.874,1.14,z),.104,.241,0x6e7172,6);
        yard.pole(p(x+.141*s,.54,z),.164,.94,0x292f36,6);
      }
    }
    for(let d=3;d<b.length-3;d+=13.67){
      const x=w*.763,z=d-l;
      yard.box(p(x,1.405,z),.334,.673,.421,0xd5dad7,b.heading);
      yard.box(p(x,1.715,z),.357,.067,.453,0x41516d,b.heading);
      yard.box(p(x-.173,1.573,z),.016,.116,.239,0x495765,b.heading);
      if(Math.floor(d/13)%3||w<1.27)continue;
      // Stainless cradle supporting a life ring on the seaward edge.
      yard.pole(p(x,1.742,z+.574),.041,1.345,0x7b8289);
      const pt=i=>p(x-.067,2.08+.293*Math.sin(i*Math.PI/8),z+.574+.293*Math.cos(i*Math.PI/8));
      for(let i=0;i<16;i++)yard.beam(pt(i),pt(i+1),.061,i%4?0xe75124:0xf3f0df,5);
    }
  }
  const m=std({roughness:.586});
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 stWharf;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstWharf=uv;');
    s.uniforms.harborNoise={value:maps.noise};
    s.fragmentShader='uniform sampler2D harborNoise; varying vec2 stWharf;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      if(stWharf.y>=500.){
        float x=stWharf.y-506.74,z=stWharf.x;
        vec2 p=vec2(x,z);
        vec4 grain=texture2D(harborNoise,p*.034);
        float grit=texture2D(harborNoise,p*.311).r;
        float edge=1.-smoothstep(.032,.074,abs(abs(x)-2.424));
        float lane=1.-smoothstep(.033,.073,abs(x));
        float dash=1.-smoothstep(1.423,1.523,mod(z,4.67));
        float gate=min(abs(z-11.274),abs(z-107.148));
        float cross=(1.-smoothstep(1.014,1.168,gate))*smoothstep(.164,.218,abs(fract((x+.252)*1.612)-.5));
        float closed=1.-smoothstep(2.563,2.609,abs(x));
        float paint=max(edge,max(lane*dash*smoothstep(1.92,3.37,gate),cross*closed));
        float weather=.641+grain.g*.32+grit*.22;
        diffuseColor.rgb*=weather*(.733+.217*grain.a+.164*grain.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.591,.426),paint*weather*.861);
      }else if(stWharf.y>=1.91){
        float u=stWharf.x*5.76;
        float line=abs(fract(u)-.5),width=min(fwidth(u),.754);
        float shade=1.-smoothstep(.033-width*.47,.033+width*.47,line);
        diffuseColor.rgb*=1.-.109*sin(floor(u)*17.468)-.429*shade*(1.-smoothstep(.221,.731,width));
      }
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      if(stWharf.y>=500.)roughnessFactor=.823;
    `);
  };
  const quay=charterQuay(yard);
  return {docks:yard.mesh(root,m,true,true,'Race week pontoons'),quay};
}

function allocate(root,boats,time,maps){
  const low=marineMaterial(time,true,maps),high=marineMaterial(time,false,maps);
  const totals=classes.map((_,i)=>boats.filter(b=>b.type===i).length);
  const batches=classes.map((model,type)=>{
    const count=totals[type];
    const forms=Array.from({length:4},(_,q)=>vessel(type,q));
    function pool(g,q,layer){
      const code=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
      g.setAttribute('vessel',code);
      const mesh=new T.InstancedMesh(g,q<2?low:high,count);
      mesh.name=model.name+' • L'+q;
      mesh.visible=false;mesh.layers.set(layer);
      mesh.castShadow=q===3;mesh.receiveShadow=q>=2;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.boundingSphere=new T.Sphere();
      root.add(mesh);
      return {mesh,code,q,layer,unit:g.index.count/3,num:0,box:new T.Box3()};
    }
    return forms.map((form,q)=>pool(form,q,1));
  });
  return {batches};
}

const boundsPoint=new T.Vector3();
function enqueue(pool,b){
  const j=pool.num++,r=b.reach+1;
  pool.mesh.setMatrixAt(j,b.matrix);
  pool.code.setXYZW(j,b.paint,b.seed,b.nameIndex,b.busy?1:0);
  pool.box.expandByPoint(boundsPoint.set(b.x-r,-2,b.z-r));
  pool.box.expandByPoint(boundsPoint.set(b.x+r,b.halfHeight*2+1,b.z+r));
}
function onScreen(b,frustum){
  // The projected outline of a long vessel is considerably thinner than
  // its bounding sphere in a trackside camera. Test its three local axes.
  for(const p of frustum.planes){
    const {x,y,z}=p.normal;
    const d=x*b.x+y*(b.halfHeight-1)+z*b.z+p.constant;
    const r=Math.abs(x*b.nx+z*b.nz)*(.523*b.length+.87)+
      Math.abs(x*b.nz-z*b.nx)*(.547*b.beam+1.164)+Math.abs(y)*b.halfHeight;
    if(d+r<0)return false;
  }
  return true;
}

const euler=new T.Euler(),rotation=new T.Quaternion(),scale=new T.Vector3(),position=new T.Vector3();
function transform(b,t){
  // Larger hulls filter the high-frequency chop. The phase is shared by the
  // yacht and everything attached to its deck.
  const ph=b.seed*17.13,t1=t*(.674+b.seed*.127)+ph,t2=t*1.431+ph*1.818;
  const sway=Math.min(1.72,36/b.length);
  const yaw=b.heading+.00128*sway*Math.sin(t1*.58);
  const pitch=.0016*sway*Math.sin(t1+.67)+.00046*Math.cos(t2)-(b.moving?.011+.009*Math.cos(t2*1.64):0);
  const roll=.00451*sway*Math.sin(t1*.862)+.00076*Math.cos(t2*1.13)+(b.bank||0);
  const bob=.026*Math.sin(t1)+.011*Math.cos(t2)*sway;
  rotation.setFromEuler(euler.set(pitch,yaw,roll,'YXZ'));
  position.set(b.x,bob,b.z);
  const d=classes[b.type];
  scale.set(b.beam/d.beam,b.scaleY,b.length/d.length);
  b.matrix.compose(position,rotation,scale);
}

export function detailLevel(boat,distance,fov=62,quality=1){
  const factor=limits(.601/Math.tan(fov*Math.PI/360),.44,13);
  const effective=boat.length*658*factor*limits(quality,.51,1.12)/Math.max(2,distance-boat.length*.311);
  return effective>901?3:effective>328?2:effective>72?1:0;
}

export function createFleet(scene,maps={},moored=moorings()){
  const root=new T.Group();
  root.name='Port Hercule • race fleet';scene.add(root);
  const {boats,pontoons}=moored;
  const moving=tenders(boats.length);
  boats.push(...moving);
  const timeUniform={value:0};
  const trails=wakes(root,moving,maps,timeUniform);
  const {batches}=allocate(root,boats,timeUniform,maps);
  const all=batches.flat();
  const {docks,quay}=piers(root,pontoons,maps);
  const stats={count:boats.length,visible:0,triangles:0,calls:0,feedTriangles:0,guests:0,levels:[0,0,0,0]};
  const frustum=new T.Frustum(),projection=new T.Matrix4();
  const top=batches.map(steps=>{
    const geo=steps[3].mesh.geometry;
    geo.computeBoundingBox();return geo.boundingBox.max.y;
  });
  for(const b of boats){
    const model=classes[b.type];
    b.matrix=new T.Matrix4();b.q=-1;
    b.scaleY=(b.length/model.length)**(model.rig?.91:.437)*(b.scale??(.898+.181*b.seed));
    b.halfHeight=(top[b.type]*b.scaleY+3.18)*.5;
  }
  const guests=onboard(root,boats,batches,maps,null,timeUniform,pontoons,quay);
  const mooringsGear=mooringHardware(root,boats,batches);
  function update({camera,time=0,quality=1,sim}){
    timeUniform.value=time;
    for(const batch of all){batch.num=0;batch.box.makeEmpty()}
    stats.calls=stats.visible=stats.triangles=stats.guests=stats.feedTriangles=0;stats.levels.fill(0);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const eye=camera.position;
    for(const b of moving)advanceTender(b,time);
    for(const b of boats){
      const distance=Math.sqrt((eye.x-b.x)**2+(eye.y-b.halfHeight+1)**2+(eye.z-b.z)**2);
      const visible=distance<2190&&onScreen(b,frustum);
      b.q=-1;
      if(!visible&&distance>106+b.reach)continue;
      transform(b,time);
      if(!visible)continue;
      b.q=detailLevel(b,distance,camera.fov,quality);b.distance=distance;
      enqueue(batches[b.type][b.q],b);
      stats.visible++;stats.levels[b.q]++;
    }
    for(const batch of all){
      const {mesh,num,unit}=batch;
      mesh.visible=num>0;
      if(!num)continue;
      mesh.count=num;
      batch.box.getBoundingSphere(mesh.boundingSphere);
      batch.code.needsUpdate=true;
      mesh.instanceMatrix.needsUpdate=true;
      stats.calls++;stats.triangles+=num*unit;
    }
    guests.update(camera,sim,quality,frustum,stats);
    trails.update(camera,frustum,stats);
    mooringsGear.update(camera,quality,stats);
  }
  return {root,boats,pontoons,docks,batches,guests,moving,trails,mooringsGear,stats,update};
}
