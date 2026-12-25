// Elevation change from Boulevard du Larvotto to the foot of Beau Rivage.
// General geometry follows the upper and lower roads. Coordinates shared with
// the tunnel allow the portal and its retaining walls to meet without a seam.
import * as T from 'three'
import {Batch,root,rng,vec,yaw,at,pos,tint,col,drawTex,lambert,std} from './mesh.js'
import {sample} from '../track.js'

import {frame} from './classic.js'
const {sin,cos,PI,max,min,abs,floor,round}=Math

function limestoneCourse(){
 const r=rng(1847)
 return drawTex(1024,1024,(c,w,h)=>{
  c.fillStyle='#615e56';c.fillRect(0,0,w,h)
  for(let j=0;j<12;j++){
   const y0=j*h/12
   for(let i=-1;i<7;i++){
    let tw=w/6,sw=tw-2.4,x=(i+(j%2)*.5)*tw,l=199+r()*40
    const shade=(s)=>'rgb('+l*s+','+l*s*.94+','+l*s*.835+')'
    c.fillStyle=shade(.82);c.fillRect(x,y0,sw,h/12-1.3)
    c.fillStyle=shade(1.08);c.fillRect(x,y0+3,sw-1,h/12-5)
    c.fillStyle=shade(1);c.fillRect(x+2,y0+5,sw-5,h/12-9)
    for(let k=0;k<57;k++){
      c.fillStyle=r()<.51?'#5e514016':'#fffbe621'
      c.fillRect(x+r()*sw,y0+r()*h/12,3+r()*10,1+r()*2)
    }
   }
  }
  let im=c.getImageData(0,0,w,h)
  for(let i=0;i<im.data.length;i+=4){
    let a=29*(r()-.5)+(r()<.02?-47:0)
    for(let j=0;j<3;j++)im.data[i+j]+=a
  }
  c.putImageData(im,0,0)
 })
}
const chalk=0xf6eddc,stone=0xdaceb6,iron=0x36464b,trim=0xfff5e5
export function galleries(parent,maps,town){
 const g=root(parent),r=rng(725)
 const marble=new Batch,wall=new Batch,fine=new Batch,glass=new Batch,deck=new Batch
 const choose=v=>v[floor(r()*v.length)]
 const flowering=(p,w,h)=>town.beds.push([r()>.93?'rose':'hedge',p,h,w,0])
 function blocks(p,q,a,b,c=0xfff8ec,u=0){
  const w=p.distanceTo(q)/5.12
  const faint=tint(c,.68)
  wall.quad(p,q,q.clone().setY(b),p.clone().setY(a),c,u,p.y/5.12,u+w,a/5.12,[faint,faint,col(c),col(c)])
  wall.uv[wall.uv.length-5]=q.y/5.12
  wall.uv[wall.uv.length-3]=b/5.12
  return u+w
 }
 function pine(base,h,wide,pine=true){
  town.beds.push([pine?'pine':'cypress',base,h*1.15,pine?wide:wide*.51,1])
 }
 function arcade(p,rot,w,bot,top,tone,variant=0){
   const box=(x,h,z,W,H,D,c)=>marble.box(p(x,h,z),W,H,D,c,rot)
   const straight=(b,x0,x1,h0,h1,d,c)=>b.quad(p(x0,h0,d),p(x1,h0,d),p(x1,h1,d),p(x0,h1,d),c)
   const a=w*.415,depth=.65,edge=top-.71-a
   const mullion=0x545454,glassTint=variant?0x224866:0x202732
   const h=max(2,edge-bot)
   const point=(angle,rad,z)=>p(sin(angle)*rad,edge+cos(angle)*rad,z)
   for(let k=0;k<14;k++){
    const lo=PI*(k/14-.5),hi=lo+PI/14
    let c=point(lo,a,0),d=point(hi,a,0),left=point(lo,a+.39,.065),right=point(hi,a+.39,.065)
    marble.quad(c,d,right,left,tint(tone,.84+.26*r()))
    marble.quad(left,right,right.clone().setY(top),left.clone().setY(top),stone)
    marble.quad(c,point(lo,a,-depth),point(hi,a,-depth),d,0x887865)
    if(k%2===0){
      let J=point(lo,a+.048,.08),K=point(lo,a+.372,.08)
      fine.beam(J,K,.014,0x877561,3)
    }
    marble.quad(point(lo,a+.387,.083),point(hi,a+.387,.083),point(hi,a+.493,.077),point(lo,a+.493,.077),chalk)
    const lens=point(lo,a,-depth),L=point(hi,a,-depth),pivot=p(0,edge,-depth)
    glass.quad(pivot,lens,L,L,glassTint)
    if(k%2===0)fine.beam(pivot,lens,.038,mullion,4)
   }
   for(let side of [-1,1]){
    const x=(w*.5+a)*.5*side,c=tint(tone,.94)
    box(x,bot+h*.5,-.5,w*.5-a+.05,h+.075,1.03,c)
    const add=w*.5-a-.386
    if(add>.002)box(side*(w*.5-add*.5),top-(top-edge)*.5,-.51,add+.052,top-edge,1.056,stone)
    box(x,edge-.113,.035,w*.5-a+.185,.26,.23,chalk)
    box(x,bot+.56,.008,w*.5-a+.124,1.16,.23,c)
    straight(fine,x-.049,x+.043,bot,edge,.105,0xb5a58c)
   }
   straight(glass,-a,a,bot,edge,-depth,glassTint)
   for(let k=-2;k<=2;k++)box(a*k/3,bot+h*.5,-depth+.055,.078,h,.108,iron)
   for(let v of [.23,2.84,h-.09])if(v<h)box(0,bot+v,-depth+.065,a*2,.094,.127,iron)
   if(variant){
     // Bronze scalloped awning on selected openings.
     let c=choose([0xe7d3ae,0xaf693f,0x5f6e6b])
     marble.quad(p(-a,edge-.67,1.01),p(a,edge-.67,1.01),p(a,edge,-.42),p(-a,edge,-.42),c)
     straight(marble,-a,a,edge-.882,edge-.67,1.012,tint(c,.87))
   }else for(let dy=.79;dy<min(h,3.6);dy+=.395)straight(fine,-a,a,bot+dy,bot+dy+.097,-.48,0x77756a)
   box(0,top-.12,-.93,w+.065,.28,2.65,trim)
   box(0,top-.31,.13,w+.063,.104,.36,0xb9aa91)
   box(0,top+.21,-.12,w+.084,.46,.3,stone)
 }
 // Broad bay windows, the arcade and the two public esplanades above.
 for(let i=0;i<23;i++){
  const s=1940+i*7.14,mid=sample(s),rot=yaw(mid)-PI/2
  const nearStand=T.MathUtils.smoothstep(s,2061,2080)
  const front=10.45+nearStand*7.42
  const width=pos(s-3.57,front).distanceTo(pos(s+3.57,front))+.22
  const facade=frame(at(mid,front).setY(0),rot)
  const high=i<7?19.3:i<15?17.86:15.13
  const base=mid.y-.5
  arcade(facade,rot,width,base,high,i>8?0xe3d2b8:0xd7c2a5,i>4&&i<17&&i%5!==1)
  const s1=s+3.57,s0=s-3.57
  const p=(u,h,d=0)=>facade(u,h,d)
  const slab=(from,to,y,c)=>{
    const a=p(-width*.5,y,-from),b=p(width*.5,y,-from),l=p(-width*.5,y,-to),q=p(width*.5,y,-to)
    marble.quad(a,b,q,l,c)
    marble.quad(a.clone().setY(y-1.05),b.clone().setY(y-1.05),b,a,0xcfc5af)
  }
  slab(-.37,15.7,high,0xc8bba7)
  const high2=high+9.44,depth=7.08
  const where=frame(p(0,0,-depth),rot)
  const a=where(-width*.53,high-3.7),b=where(width*.53,high-3.7)
  blocks(a,b,high2,high2,0xfff3df,(23-i)*7.14/5.12)
  for(let j=0;j<2;j++){
    const height=high+1.04+4.11*j
    for(let k of [-1,1]){
     const xx=k*width*.24,W=min(1.29,width*.18)
     marble.box(where(xx,height+1.2,.062),W*2+.28,3.17,.165,0xf7e5c5,rot)
     glass.quad(where(xx-W,height,.174),where(xx+W,height,.174),where(xx+W,height+2.69,.174),where(xx-W,height+2.69,.174),r()<.43?0x3b4850:0x20323a)
     fine.box(where(xx,height+1.22,.2),.09,2.64,.091,0xe3ddcd,rot)
     marble.box(where(xx,height-.04,.22),W*2+.56,.21,.47,0xc5b295,rot)
    }
    marble.box(where(0,height+3.28,.02),width+.097,.28,.78,0xf1e6d0,rot)
  }
  if(i%4!==3)pine(where(2*r()-1,high,-.67+depth*.61),3.8+2.9*r(),1.46+.71*r(),r()<.69)
  if(i%4===3)town.perches.push({from:p(-width*.4,high,-.93),to:p(width*.41,high,-.93),orientation:rot})
  for(let k=0;k<7;k++){
    flowering(p(width*(k/7-.42),high+.16,-.43),.83,.84+r()*.84)
  }
  // The upper roof meets the planting strip just below the uphill road.
  slab(depth-.64,depth+12,high2,stone)
  for(let k=0;k<4;k++)flowering(p(width*(k/4-.36),high2+.16,-depth),1.36,1.21+r()*1.19)
  const bankY=mid.y+26.51,faceDepth=min(32,front+15.21)
  const upper=(s,y)=>pos(s,faceDepth).setY(y)
  blocks(upper(s1,high2-6.5),upper(s0,high2-6.5),bankY,bankY)
  if(i%5<4)pine(p(.15,high2,-depth-2.43),4.16+3.9*r(),2.4+r(),r()<.53)
  if(i<19){
   const h=bankY+.61,d=faceDepth-front
   slab(d-.3,d+5.08,h,0xc1b394)
   marble.box(p(0,h+.39,-d-.048),width,.92,.55,chalk,rot)
   for(let u=0;u<4;u++){
     flowering(p(width*(u/4-.43),h+.25,-d-.56),1.31,1.41+1.44*r())
   }
   if(i%4===1||i%4===2)pine(p(-width*.36,h,-d-2.3),6.7+r()*4.18,2.12+r()*1.64,r()>.21)
  }
  if(i%4<2)town.perches.push({from:p(-width*.37,high2,-depth-1.17),to:p(width*.38,high2,-depth-1.17),orientation:rot})
  // Return walls close the ends of both the gallery and the setback.
  if(i===0||i===6||i===14||i>=18){
    const u=i===0?width*.48:-width*.48
    for(let [bottom,top,d] of [[base,high,0],[base,high2,depth]])blocks(p(u,bottom,-d),p(u,bottom,-d-9.57),top,top)
  }
 }
 // The lower walk turns away at Nouvelle Chicane. A planted double
 // crescent closes the wedge beneath the returning road.
 const walk=[vec(324,0,-202.6),vec(339,0,-211.3),vec(350,0,-219.3),vec(366,0,-223.5)]
 for(let i=0;i<walk.length-1;i++){
   const a=walk[i],b=walk[i+1],length=a.distanceTo(b),rot=Math.atan2(a.z-b.z,b.x-a.x)
   const n=max(1,round(length/6.5))
   for(let j=0;j<n;j++){
    const t=frame(a.clone().lerp(b,(j+.5)/n),rot),w=length/n
    arcade(t,rot,w+.15,3.17,13.38,0xd5c9b8,0)
    const face=(offset,lo,hi)=>{
     blocks(t(-w*.57,lo,-offset),t(w*.57,lo,-offset),hi,hi)
     marble.box(t(0,hi,-offset-3.23),w+.28,.63,7.82,stone,rot)
     marble.box(t(0,hi+.4,-offset+.28),w+.41,.6,.4,trim,rot)
     for(let k=-2;k<=2;k++)flowering(t(k*w*.196,hi+.34,-offset-.08),1.35,1.8+r()*.7)
     pine(t(-w*.18,hi+.28,-offset-2.11),5+r()*3.64,1.66+r()*1.27,r()>.3)
    }
    face(2,10.41,13.63);face(6.37,3.42,21.42);face(10.72,14.1,28.5)
    for(let side of [-.5,.5])blocks(t(w*side,3.1,-.97),t(w*side,3.1,-12.27),13.44,13.44)
   }
 }
 // Face the split-level quay. Keep the flat public terrace at the original
 // cadastral waterline while the racing surface descends beside it.
 for(let s=1870;s<2112;s+=2){
  const a=sample(s),b=sample(s+2)
  const outside=(p,d)=>at(p,-d).setY(p.y+.01)
  const edge=p=>outside(p,9.4)
  const low=p=>outside(p,9.4).setY(1.22)
  const l=low(a),q=low(b),x=edge(a),z=edge(b)
  blocks(l,q,x.y,z.y,0xe7d5bb,s/5.12)
  deck.quad(outside(a,8.9),outside(b,8.9),z,x,0xbeb3a5)
  if(s>=1980){
   deck.beam(x,z,.105,0xf0e9d9,5)
   const u=outside(a,9.33),v=outside(b,9.33)
   deck.pole(u.clone().add(vec(0,.54,0)),.043,1.12,iron,6)
   for(let y of [.37,.71,1.07])deck.beam(u.clone().add(vec(0,y,0)),v.clone().add(vec(0,y,0)),.035,iron,4)
  }
 }
 wall.mesh(g,lambert({map:limestoneCourse(),side:T.DoubleSide}),true,true,'Avenue Kennedy · coursed limestone')
 marble.mesh(g,lambert({side:T.DoubleSide}),true,true,'Avenue Kennedy · covered walk')
 glass.mesh(g,std({side:T.DoubleSide,roughness:.165,metalness:.31}),false,true,'Arcaded shopfronts')
 deck.mesh(g,lambert({side:T.DoubleSide}),true,true,'Split-level quay')
 const detail=fine.mesh(g,lambert({side:T.DoubleSide}),false,true,'Bronze mullions')
 detail.layers.set(1)

 return {g,update({camera}){
   const d=vec(416,22,-253).distanceTo(camera.position)*min(1,Math.tan(camera.fov*.008726646)*1.66)
   detail.visible=d<308
 }}
}
