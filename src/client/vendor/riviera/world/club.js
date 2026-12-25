// Port Hercule. The bow runs from the north arcade round to the south quay.
// Suspended decks and the mast use the same axis as the long harbor edge.
import * as T from 'three'
import {Batch,vec,root,rng,tint,col,drawTex,std,lambert} from './mesh.js'
import {frame} from './classic.js'
import {shrub} from './penthouses.js'
const {sin,cos,PI,min,max}=Math

function nameplate(){
 return drawTex(1536,128,c=>{
  c.fillStyle='#173248';c.fillRect(0,0,1536,128)
  c.fillStyle='#fffbeb';c.textAlign='center';c.font='bold 67px Georgia,serif'
  c.fillText('S L I P S T R E A M   S A I L I N G   C L U B',768,84)
  c.fillStyle='#d9b16a';c.fillRect(10,8,1516,3);c.fillRect(10,117,1516,3)
 },false)
}
function glassMat(maps){
 const m=std({roughness:.165,metalness:.38,side:T.DoubleSide,envMapIntensity:.64})
 m.onBeforeCompile=s=>{
   s.uniforms.grainMap={value:maps.noise}
   s.vertexShader='varying vec3 pane;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npane=position;')
   s.fragmentShader='uniform sampler2D grainMap; varying vec3 pane;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
    float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    vec3 worldN=inverseTransformDirection(normal,viewMatrix);
    vec3 R=reflect(normalize(pane-cameraPosition),worldN);
    vec2 uv=vec2(atan(R.x,R.z)*.15915+.5,R.y);
    float coast=texture2D(grainMap,vec2(uv.x*1.3,.28)).r;
    float mask=smoothstep(coast*.115-.08,coast*.115+.03,R.y);
    vec3 view=mix(vec3(.054,.083,.101),vec3(.405,.564,.705),mask);
    outgoingLight+=view*(.33+.32*edge);
    #include <opaque_fragment>
   `)
 }
 return m
}

export function yachtClub(g,maps,town){
 const club=root(g),r=rng(288)
 const p=frame(vec(476.4,2.16,-209.8),.263)
 const shell=new Batch(),windows=new Batch(),steel=new Batch(),trim=new Batch(),text=new Batch()
 const white=0xf1f1eb,wood=0xb78d68,silver=0x9daeb1,deep=0x283337,cedar=0x67462f
 const box=(b,x,y,z,w,h,d,m)=>b.box(p(x,y,z),w,h,d,m,.263)
 const line=(b,x,y,z,X,Y,Z,rad,c,k=6)=>b.beam(p(x,y,z),p(X,Y,Z),rad,c,k)
 // Plinth, public walkway, service ramp at street level.
 box(shell,75.7,.09,-.22,165,1.58,21.4,0xd6c9b5)
 box(shell,75.7,.916,-.22,165,.146,21.5,0xd3b795)
 const deck=(h,rad,x1,thick,full)=>{
   const K=22
   const path=[]
   for(let k=0;k<=K;k++){let a=PI*(k/K-1);path.push([rad*sin(a),rad*cos(a)])}
   path.push([x1-4,rad],[x1-.93,rad*.84],[x1,rad*.57],[x1,-rad*.89],[x1-2,-rad])
   const at=(j,y,off=0)=>{
    let [x,z]=path[j%path.length],f=(rad+off)/rad
    return p(x<0?x*f:x,y,z*f)
   }
   for(let j=0;j<path.length;j++){
     const span=(batch,y,t,a,b,c)=>batch.quad(at(j,y,a),at(j+1,y,a),at(j+1,t,b),at(j,t,b),c)
     span(shell,h-thick,h-.15,-.34,.022,white)
     span(shell,h-.15,h,.022,0,0xe3e8e3)
     span(trim,h-.265,h-.208,.017,.034,0x7b8c91)
     span(trim,h-.442,h-.408,-.061,-.037,0x9ea1a0)
     if(j<K){
      const peak=p(0,h,0)
      shell.quad(peak,at(j+1,h),at(j+1,h),at(j,h),wood)
      const lower=p(0,h-thick,0)
      shell.quad(lower,at(j,h-thick,-.34),at(j,h-thick,-.34),at(j+1,h-thick,-.34),0xc6c7c2)
     }
     if(j>=K&&j<K+4){
      const [x,z]=path[j],[X,Z]=path[j+1]
      if(X>x){
       shell.quad(at(j,h),at(j+1,h),p(X,h,-rad+.08),p(x,h,-rad),wood)
       shell.quad(p(x,h-thick,-rad+.36),p(X,h-thick,-rad+.36),at(j+1,h-thick,-.34),at(j,h-thick,-.34),0xd0d1cc)
      }
     }
     if(!full)continue
     span(steel,h+.963,h+1.05,-.103,-.12,cedar)
     for(let dy of [.16,.43,.72])span(trim,h+dy,h+dy+.051,-.081,-.082,white)
     const l=at(j,h,-.09),q=at(j+1,h,-.09),div=Math.ceil(l.distanceTo(q)/1.96)
     for(let n=0;n<div;n++){
      const u=n/div,start=l.clone().lerp(q,u)
      trim.pole(start.add(vec(0,.49,0)),.037,1.02,silver,4)
     }
   }
 }
 function salon(h,t,rad,x1){
  const width=2.615
  function bay(a,b,d,e,k){
    const l=p(a,h,b),q=p(d,h,e)
    const hi=p(a,t,b),ht=p(d,t,e)
    const c=tint(k?0x3e5263:0x203746,.52+r()*.56)
    windows.quad(l,q,ht,hi,c,0,0,1,1,[tint(c,.64),c,tint(c,.52),tint(c,.41)])
    steel.beam(l,hi,.075,deep,5)
    let A=hi.clone().sub(vec(0,.39,0)),B=ht.clone().sub(vec(0,.39,0))
    steel.beam(A,B,.048,silver,4)
    if(k&&r()<.4){
      const u=1.6+r()*1.3
      const bottom=l.clone().lerp(q,.088),end=l.clone().lerp(q,.92)
      bottom.y+=u;end.y+=u
      const N=vec(q.z-l.z,0,l.x-q.x).normalize().multiplyScalar(-.046)
      trim.quad(bottom.add(N),end.add(N),ht.clone().add(N),hi.clone().add(N),tint(0xc3bcaa,.32+r()*.46))
    }
  }
  for(let j=0;j<17;j++){
    const a=(j/17-1)*PI,b=((j+1)/17-1)*PI
    bay(rad*sin(a),rad*cos(a),rad*sin(b),rad*cos(b),0)
  }
  const n=Math.round(x1/width)
  for(let j=0;j<n;j++){
    const a=x1*j/n,b=x1*(j+1)/n
    bay(a,rad,b,rad,1)
    bay(b,-rad,a,-rad,1)
  }
  bay(x1,rad,x1,-rad,0)
  box(shell,x1*.51,(h+t)*.5,.27,x1*.95,t-h,rad*1.72,0x3b4142)
 }
 const levels=[.98,6.52,11.17,15.56,19.95,24.38]
 const lengths=[157.8,148,121,108.3,95.4]
 for(let j=0;j<5;j++){
  let a=levels[j],b=levels[j+1],L=lengths[j]
  salon(a,b-.46,7.45-j*.25,L-4.3)
  deck(b,9.62-j*.127,L,.78,true)
  for(let k=6;k<L-5;k+=7.6){
    for(let face of [-1,1])line(shell,k,a-.1,face*8.06,k+.66,b-.65,face*8.28,.144,white)
  }
  for(let k=2;k<L-8.8;k+=13.7){
    if(r()>.45||j<2)town.perches.push({from:p(k,b+.022,8.58-.13*j),to:p(k+6.12,b+.022,8.58-.13*j),orientation:.263})
    if(j>1&&r()>.48){
     box(trim,k+5.52,b+.23,8.51-j*.13,2.74,.46,.62,0xd3d4cc)
     for(let u of [-.76,0,.76])shrub(trim,p(k+5.5+u,b+.71,8.47-j*.13),.66,.56,.54,0x37442c,r)
    }
  }
 }
 // The mast is set on the bow. Thin standing rigging supplies the silhouette.
 for(let z of [-3.93,3.93]){
  line(steel,0,24.2,z,0,50.37,z,.224,white,9)
  line(steel,0,48.74,z,-11.34,28.05,z,.048,silver,4)
  line(steel,0,48.74,z,26.18,25.02,z,.048,silver,4)
  line(steel,0,48.74,z,0,26.62,z>0?-3.93:3.93,.039,white,4)
  line(steel,0,28.05,z,-11.34,28.05,z,.099,white,6)
  line(steel,-11.34,28.05,z,-6.7,24.53,z,.06,silver,4)
 }
 line(steel,0,47.35,-3.93,0,47.35,3.93,.158,white)
 line(steel,-11.34,28.05,-3.93,-11.34,28.05,3.93,.138,white)
 for(let u=5.2;u<88;u+=6.88){
  line(shell,u,24.37,-5.13,u,27.62,-6.2,.144,white)
  line(shell,u,24.37,5.13,u,27.62,6.2,.144,white)
  box(shell,u,27.61,0,.25,.35,16.66,white)
 }
 for(let z of [-7.77,-4,-2,0,2,4,7.77])box(trim,46.58,27.86,z,83.1,.11,.184,white)
 for(let x=5.2;x<88;x+=.87)box(trim,x,27.995,.03,.33,.071,14.31,0xe6e1d6)
 // Tables and parasols on the uncovered eastern sun deck.
 for(let u=104;u<145;u+=4.9){
  const b=u<108.6?19.96:u<122?15.57:11.18
  for(let z of [-3.36,3.36]){
   const a=p(u,b,z)
   trim.pole(a.clone().add(vec(0,1.37,0)),.042,2.75,silver,5)
   trim.pole(a.clone().add(vec(0,.77,0)),.76,.097,white,9)
   for(let k=0;k<9;k++){
    const point=j=>a.clone().add(vec(2*cos(j*PI*2/9),2.49,2*sin(j*PI*2/9)))
    const h=a.clone().add(vec(0,3,0))
    trim.quad(h,point(k+1),point(k+1),point(k),0xf9f2e9)
   }
  }
 }
 text.quad(p(12.2,4.68,7.74),p(31.4,4.68,7.74),p(31.4,6.28,7.74),p(12.2,6.28,7.74),0xffffff)
 shell.mesh(club,lambert({side:T.DoubleSide}),true,true,'Yacht Club · liner decks')
 windows.mesh(club,glassMat(maps),true,true,'Yacht Club · curtain wall')
 steel.mesh(club,std({metalness:.58,roughness:.36,side:T.DoubleSide}),false,true,'Yacht Club · rigging')
 const furnishings=trim.mesh(club,lambert({side:T.DoubleSide}),false,true,'Yacht Club · roof lounge')
 furnishings.layers.set(1)
 text.mesh(club,lambert({map:nameplate(),side:T.DoubleSide}),false,true,'Club lettering')
 return club
}
