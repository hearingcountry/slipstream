import * as T from 'three';
import {sample} from '../track.js';
import {random,classes} from './berths.js';
import {Yard,PI,TAU,sin,cos,clamp} from './yard.js';

const complexions=[0x9c5f45,0xd69c76,0xe4a877,0xcb9165,0x80422c,0xe6b590,0xb4795b,0xdab197];
const hair=[0x5a3d29,0x8c6841,0x2b221d,0x221a13,0x201815,0xd9b784,0x352114,0x79604a,0xd7ccbe];
const wardrobe=[0xefe6d8,0xe4e8ea,0xe9f2f9,0xfffffb,0xfdf2d8,0xf4ece2,0xfff7e6,0xfff9ef,0xe7d9cd,0xe7d8bc,0xe4edf2,0xd6ddd6,0xdab899,0x9dc4d8,0x789bbe,0x678bc2,0xec522d,0xde151f,0x8f0e1c,0xe8b741,0x113366,0x133551,0x1d2a32,0x171c24,0x13576c,0x58b6b7,0xf58c71];
const up=new T.Vector3(0,1,0),pivot=new T.Vector3(),ratio=new T.Vector3(),rotation=new T.Quaternion();
const dyed=(r,colors)=>new T.Color(colors[Math.floor(r()*colors.length)]);
export function manifest(b,anchors){
  const model=classes[b.type],r=random(17749+(b.id+4)*23471);
  const guests=[];
  const load=b.moving?1:b.busy?.713+r()*.253:b.zone==='Rade'?.11:r()<.167?.521:.043+r()*.117;
  const wx=model.beam/b.beam,wy=1/b.scaleY,wz=model.length/b.length;
  const unscale=new T.Matrix4().makeScale(wx,wy,wz);
  for(const seat of anchors){
    if(r()>load)continue;
    const {x,y,z}=seat;
    const yaw=PI+seat.yaw+(r()-.5)*(b.moving?.24:.735);
    const id=Math.floor(r()*5),woman=id===1||id===4;
    const seed=r()*100;
    const size=.934+r()*.104;
    const width=size*(.935+.176*r());
    const h=size*(woman?.986:1.005);
    const shirt=dyed(r,wardrobe).multiplyScalar(.763+.273*r());
    const skin=dyed(r,complexions),locks=dyed(r,hair);
    const local=new T.Matrix4().compose(pivot.set(0,0,0),rotation.setFromAxisAngle(up,yaw),ratio.set(width,h,width));
    local.premultiply(unscale).setPosition(x,y,z);
    guests.push({x,y,z,local,model:id,seed,role:b.moving?4:5,skin,shirt,hair:locks,transform:null});
  }
  return guests;
}

// The large outdoor audience resolves into solid, low-polygon silhouettes
// once the projected height of a guest falls below about thirteen pixels.
function distant(root,n,time){
  const b=new Yard(0);
  const clothes=[0xffffff,.5,0,1],trousers=[0xffffff,.5,0,2],head=[0xffffff,.5,0,3],hair=[0xffffff,.5,0,4];
  function shape(levels,finish,k=4){
    b.patch(k,levels.length-1,(u,v,i,j)=>{
      const [y,x,z,cavity]=levels[j],a=TAU*u+PI/k;
      return [x*sin(a),y,z*cos(a),u,v,cavity];
    },finish,true);
  }
  shape([[.018,.156,.115,.42],[.916,.202,.141,.79]],trousers);
  shape([[.841,.253,.161,.68],[1.394,.329,.197,.916],[1.488,.21,.123,1.016]],clothes);
  shape([[1.438,.081,.088,.56],[1.581,.137,.144,.936],[1.695,.113,.128,1]],head);
  shape([[1.636,.142,.135,.78],[1.749,.077,.071,1.13]],hair);
  const g=b.geometry();
  const tone=new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);
  const strands=new T.InstancedBufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('tone',tone);g.setAttribute('strands',strands);
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.uniforms.harborTime=time;
    s.vertexShader='uniform float harborTime;attribute vec4 tone,finish;attribute vec3 strands;\n'+s.vertexShader
      .replace('#include <color_vertex>',`
       float part=finish.z;
       vec3 outfit=instanceColor.rgb;
       if(part>1.5)outfit=tone.w<64.?vec3(.02,.026,.042):vec3(.478,.424,.38);
       if(part>2.5)outfit=tone.xyz;
       if(part>3.5)outfit=tone.w>73.?vec3(.921,.897,.859):strands;
       vColor.xyz=color*outfit;
      `)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
       float phase=harborTime*(1.+tone.w*.003)+tone.w;
       transformed.x+=.046*position.y*sin(phase);
       transformed.z+=.033*position.y*cos(phase*.861);
      `);
  };
  const mesh=new T.InstancedMesh(g,mat,n);
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
  mesh.name='Port Hercule • distant guests';mesh.count=0;
  root.add(mesh);
  return {mesh,push(v){
    const i=mesh.count++;
    mesh.instanceMatrix.array.set(v.transform,i*16);
    mesh.setColorAt(i,v.shirt);
    tone.setXYZW(i,v.skin.r,v.skin.g,v.skin.b,v.seed);
    v.hair.toArray(strands.array,i*3);
  },send(){
    mesh.visible=mesh.count>0;
    if(!mesh.count)return;
    for(const a of [mesh.instanceMatrix,mesh.instanceColor,tone,strands]){
      a.clearUpdateRanges();a.addUpdateRange(0,a.itemSize*mesh.count);a.needsUpdate=true;
    }
  }};
}

function contacts(root,n){
  const g=new T.PlaneGeometry(.695,.477);
  g.rotateX(-PI/2);g.translate(0,.036,.027);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;
      void main(){
        float a=1.-smoothstep(.031,1.,dot(st,st));
        gl_FragColor=vec4(.025,.019,.017,a*a*.568);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(g,m,n);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.name='Passerelle • foot shadows';
  mesh.frustumCulled=false;mesh.count=0;root.add(mesh);
  return mesh;
}

export function onboard(root,boats,batches,maps,cast,time,pontoons,quay){
  let count=0;
  const blocks=boats.slice();
  for(const b of boats){
    b.guests=manifest(b,batches[b.type][3].mesh.geometry.userData.guests);
    count+=b.guests.length;
  }
  for(const [i,p] of pontoons.entries()){
    if(p.beam<2.76)continue;
    const b={...p,type:0,q:1,scaleY:1,length:49,beam:9.4,id:8536+i,busy:true,distance:0};
    const r=random(91732+i),anchors=[];
    b.matrix=new T.Matrix4().makeRotationY(p.heading).setPosition(p.x,0,p.z);
    for(let d=6;d<p.length-3;d+=6+r()*9){
      const n=1+Math.floor(r()*3);
      for(let j=0;j<n;j++)anchors.push({
        x:p.beam*.129+r()*.247,y:1.079,z:d-.5*p.length+.793*j,
        yaw:PI*(p.nx>0?.5:-.5)+r()*.885-.43
      });
    }
    b.guests=manifest(b,anchors);
    blocks.push(b);count+=b.guests.length;
  }
  if(quay){
    const b={...quay,type:0,q:1,scaleY:1,length:49,beam:9.4,id:9128,busy:true,distance:0};
    b.matrix=new T.Matrix4().makeRotationY(b.heading).setPosition(b.x,2.3,b.z);
    b.guests=manifest(b,quay.anchors);
    blocks.push(b);count+=b.guests.length;
  }
  const clock=new T.Vector4(),far=distant(root,count,time);
  const models=null;
  const pools=[...(models?.flat()??[]),far];
  for(const p of pools){
    p.mesh.layers.set(1);p.mesh.name='Port Hercule • '+p.mesh.name;
  }
  const shadow=contacts(root,330);
  shadow.layers.set(1);
  const matrix=new T.Matrix4(),sphere=new T.Sphere(new T.Vector3(),1.31);
  function update(camera,sim,quality,frustum,stats){
    const lens=Math.max(.155,Math.min(1.86,Math.tan(camera.fov*PI/360)/.601))/Math.max(.462,quality);
    const eye=camera.position,man=sim?.player,path=man&&sample(man.s);
    clock.set(time.value,man?.s??0,0,man?.finish!=null?.81:man?.lap===2?.08:0);
    shadow.count=0;
    for(const {mesh} of pools)mesh.count=0;
    for(const b of blocks){
      if(b.q===-1||!b.guests.length||(b.distance-.56*b.length)*lens>385)continue;
      const dx=path?path.x-b.x:0,dz=path?path.z-b.z:0;
      const energy=path?clamp(1-Math.sqrt(dx*dx+dz*dz)/136):0;
      const pass=clamp((dx*b.nz-dz*b.nx)/37,-1,1)*energy;
      for(const g of b.guests){
        const p=sphere.center.set(g.x,g.y,g.z).applyMatrix4(b.matrix);p.y+=1;
        if(!frustum.intersectsSphere(sphere))continue;
        const d=eye.distanceTo(p)*lens;
        if(d>331+.525*g.seed)continue;
        matrix.multiplyMatrices(b.matrix,g.local);
        if(d<69&&shadow.count<shadow.instanceMatrix.count)shadow.setMatrixAt(shadow.count++,matrix);
        g.transform=matrix.elements;
        let q=d<9.7?0:d<16.5?1:d<29.5?2:d<64?3:4;
        const levels=models?.[g.model];
        while(q<4&&levels&&levels[q].mesh.count>=levels[q].mesh.instanceMatrix.count)q++;
        const pool=levels&&q<4?levels[q]:far;
        pool.push(g,pass,.49*energy);
        stats.guests++;
      }
    }
    shadow.visible=shadow.count>0;
    if(shadow.visible){
      shadow.instanceMatrix.needsUpdate=true;
      stats.calls++;stats.triangles+=shadow.count*2;
    }
    for(const p of pools){
      p.send();
      if(p.mesh.count){stats.calls++;stats.triangles+=p.mesh.count*p.mesh.geometry.index.count/3}
    }
  }
  return {pools,update,count,shadow};
}
