import * as T from 'three'
import {atelier,span,frame,lathe,molding} from '../classic.js'
import {Batch,vec,tint,drawTex,lambert,std,at,pos,yaw} from '../mesh.js'
import {sample} from '../../track.js'

const {PI,cos,sin,abs}=Math
const cladding=0xf6e8d3,marble=0xfff4e5,light=0xfffcf2,biscuit=0xd7ba94
const trim=0x716651,iron=0x202626,slate=0x434a48
const coping=[[0,0,.633],[.09,.29,.658],[.14,.32,.888],[.22,.73,.697],[.32,.81,.86],[.45,.87],[.52,-.066]]
const lip=[[0,0,.571],[.121,.66,.642],[.186,1.25,.69],[.271,1.32],[.354,1.25],[.364,0]]
const band=[[0,0,.733],[.033,.17,.692],[.136,.29],[.203,0]]
// Surveyed bends 3–4 define the frontage. Interpolate between successive
// points at a constant setback so every balcony shares its neighbour's end.
export function hotel(parent,maps,town){
 const house=atelier(parent,maps,vec(),0,'Hôtel de Paris • Massenet frontage',16602)
 const {stone,glass,iron:metal,fine,plaster,rail,pier,addLabel,r}=house
 const origin=vec(508,44.28,-376)
 const A=[]
 const depth=14.12
 const R=(s,d=0)=>pos(s,-depth+d)
 for(let s=774;s<=888;s+=6)A.push(s)
 function stretch(i){
   const s=A[i],t=A[i+1],a=R(s),b=R(t),dir=b.clone().sub(a)
   const y0=44.55
   const u=sample(s),v=sample(t)
   const P=(f,y,d=0)=>vec(a.x+dir.x*f+d*(u.rx+(v.rx-u.rx)*f),y+y0,a.z+dir.z*f+d*(u.rz+(v.rz-u.rz)*f))
   P.a=f=>yaw(sample(s+(t-s)*f))+PI/2
   P.w=Math.hypot(dir.x,dir.z);P.n=1
   return P
 }
 function arch(P,w){
   const a=P.a(.5),q=frame(P(.5,-.21,.075),a)
   const radius=w*.313
   const h=3.618
   const xx=(t,rad,z)=>q(cos(t)*rad,h+sin(t)*rad,z)
   const glazing=r()<.64?0x162129:0x283033
   for(let i=0;i<13;i++){
     const v=i*PI/13,u=v+PI/13
     glass.quad(xx(v,radius,.11),xx(u,radius,.11),q(0,h,.11),q(0,h,.11),glazing)
     const c=tint(marble,.837+r()*.213)
     stone.quad(xx(v,radius+.32,.297),xx(u,radius+.32,.297),xx(u,radius,.297),xx(v,radius,.297),c)
     stone.quad(xx(u,radius,.297),xx(v,radius,.297),xx(v,radius,.091),xx(u,radius,.091),biscuit)
     if(i%2)fine.beam(xx(v,radius,.138),q(0,h,.138),.016,trim,4)
     fine.beam(xx(v,radius+.27,.32),xx(u,radius+.27,.32),.058,light,4)
   }
   glass.quad(q(-radius,0,.121),q(radius,0,.121),q(radius,h,.121),q(-radius,h,.121),glazing)
   for(const l of [-1,1]){
     stone.box(q((radius+.18)*l,h*.5,.191),.36,h,.211,marble,a)
     metal.box(q(l*radius*.45,h*.5,.18),.082,h,.086,trim,a)
   }
   metal.box(q(0,h,.159),radius*2,.132,.131,trim,a)
   stone.box(q(0,h+radius+.109,.271),.349,.741,.33,marble,a)
 }
 function window(P,y,h,tier){
   const mid=P(.5,y,.19),a=P.a(.5),q=frame(mid,a)
   const w=P.w*.47
   const glazing=r()<.35?0x293a4b:r()<.38?0x615f54:0x1f2b38
   glass.quad(q(-w*.5,.043,0),q(w*.5,.043,0),q(w*.5,h,0),q(-w*.5,h,0),glazing)
   const C=r()<.653?cladding:marble
   for(const sign of [-1,1]){
    stone.box(q(sign*(w*.5+.119),h*.495,.01),.218,h+.116,.414,C,a)
    metal.box(q(sign*(w*.5-.024),h*.5,.042),.069,h,.064,trim,a)
   }
   stone.box(q(0,h+.088,.049),w+.825,.176,.661,marble,a)
   stone.box(q(0,h+.219,.097),w+.667,.127,.359,C,a)
   if(tier<=2)fine.box(q(0,h+.134,.331),.24,.571,.169,biscuit,a)
   metal.box(q(0,h*.776,.063),w,.078,.069,trim,a)
   metal.box(q(0,h*.5,.041),.069,h,.079,trim,a)
   if(tier===0){
     for(const side of [-1,1])fine.beam(q(0,h+.623,.33),q(side*(w/2+.26),h+.192,.33),.102,marble,5)
   }
 }
 const yT=24.67
 for(let i=0;i<A.length-1;i++){
   const P=stretch(i),w=P.w,a=P.a(.5),s=A[i]
   const cap=yT+(i<4||i>=15?.63:0)
   plaster(P,-3.33,cap,cladding)
   molding(stone,P,.012,band,biscuit)
   for(let y=1.021;y<5.72;y+=.653)stone.quad(P(0,y,.012),P(1,y,.012),P(1,y+.029,.012),P(0,y+.029,.012),0xab9881)
   arch(P,w)
   pier(P(.031,-.116,.122),a,5.927,.637,marble,0)
   for(let k=0;k<4;k++){
     const floor=6.637+k*4.454
     window(P,floor,k===0?3.407:3.039,k)
     const outside=i<4||i>=15
     const full=k===0||k===3||outside
     if(full){
       molding(stone,P,floor-.377,lip,marble)
       rail(P,floor-.028,1.169,.924)
       if(k<2||r()<.419)for(let j=0;j<3;j++){
         if(r()<.345)continue
         const f=.186+j*.296+(r()-.5)*.136
         town.patrons.push([P(f,floor-.018,.761),P.a(f)+PI+(r()-.5)*.759,5,s+f*6])
       }
     }else{
       const Q=span(P(.171,0),a,w*.657)
       molding(stone,Q,floor-.245,[[0,0,.611],[.19,.611,.821],[.261,.632],[.268,0]],marble)
       rail(Q,floor,.588,.916)
       molding(stone,P,floor-.364,band,marble)
     }
     if(k===0||outside)pier(P(.026,floor,.087),P.a(.026),4.026,.485,marble,0)
   }
   if(i%2===0){
     for(const k of [0,1])pier(P(.05+k*.089,11.079,.111),a,8.36,.392,cladding,0)
   }
   molding(stone,P,5.814,coping,light)
   molding(stone,P,cap-.431,coping,marble)
   if(i<=5||i>10){
     stone.quad(P(.017,4.159,2.972),P(.983,4.159,2.972),P(.983,5.461,.167),P(.017,5.461,.167),0xe9dfcb)
     stone.quad(P(.017,3.841,2.972),P(.983,3.841,2.972),P(.983,4.171,2.972),P(.017,4.171,2.972),0xdacebd)
     metal.beam(P(.017,3.832,2.973),P(.983,3.832,2.973),.028,trim,4)
     for(let k of [.024,.976])metal.beam(P(k,4.129,2.963),P(k,3.136,.214),.043,iron,5)
   }
   for(let j=0;j<4;j++)fine.box(P((j+.47)/4,cap-.711,.33),.293,.445,.536,marble,P.a(j*.25))
   // Fold the roof around the arc rather than extending it through the track.
   const h=cap+3.997
   stone.quad(P(0,cap,-.04),P(1,cap,-.04),P(1,h,-2.179),P(0,h,-2.179),slate)
   stone.quad(P(0,h,-2.179),P(1,h,-2.179),P(1,h,-23.61),P(0,h,-23.61),0xb4aa99)
   stone.quad(P(1,h,-23.61),P(0,h,-23.61),P(0,-9,-23.61),P(1,-9,-23.61),0xdcccb1)
   if(i===0||i===4||i===15||i===18){
     const k=i===18?1:0
     stone.quad(P(k,-6,0),P(k,-6,-23.61),P(k,h,-23.61),P(k,h,-2.179),cladding)
     stone.quad(P(k,-6,0),P(k,h,-2.179),P(k,cap,0),P(k,cap,0),cladding)
   }
   const q=frame(P(.5,cap,-.411),a)
   stone.box(q(0,1.417,-.81),2.581,2.841,2.081,cladding,a)
   glass.quad(q(-.835,.265,.261),q(.835,.265,.261),q(.835,2.465,.261),q(-.835,2.465,.261),0x394657)
   stone.box(q(0,2.924,-.76),2.941,.267,2.881,light,a)
   for(const k of [-1,1])metal.beam(q(k*1.399,3.033,.566),q(0,3.763,.566),.108,0x736f63,5)
   if(i%3===0)stone.box(P(.24,h+1.112,-7.4),2.623,2.354,1.234,biscuit,a)
 }
 const panel=stretch(15)
 addLabel(frame(panel(.41,5.54,.638),panel.a(.41)),0,9.156,.702,'G R A N D   H Ô T E L','#e7dbc9','#30363a','600 109px Georgia')
 // End return of the rotunda looks onto the square.
 const point=stretch(18)(1,0)
 const a0=stretch(18).a(1)+PI/2
 // The same wall at the other end, which the climb looks at
 const first=stretch(0),inward=span(first(0,0),first.a(0)+PI/2,23.569)
 for(const [ret,a] of [[span(point,a0,23.569),a0],[span(inward(1,0),first.a(0)-PI/2,23.569),first.a(0)-PI/2]]){
 plaster(ret,-8.428,25.393,cladding)
 for(let k=0;k<6;k++){
   const u=(k+.5)/6
   const view=span(ret(k/6,0),a,23.569/6)
   arch(view,3.72)
   for(let j=0;j<4;j++)window(view,6.637+j*4.454,3.137,j)
 }
 for(let j=0;j<4;j++){
   const y=6.26+j*4.454
   molding(stone,ret,y,lip,marble)
   rail(ret,y+.38,1.191)
   if(j<3)town.perches.push({from:ret(.13,y+.39,.829),to:ret(.923,y+.39,.829)})
 }
 molding(stone,ret,24.834,coping,marble)
 }
 house.g.position.set(0,0,0)
 const built=house.finish()
 const detail=house.g.children.filter(o=>o.layers.test(new T.Layers())===false)
 return {update({camera}){
   const d=camera.position.distanceTo(origin)*Math.min(1,Math.tan(camera.fov*Math.PI/360)*1.73)
   for(const o of detail)o.visible=d<169
 }}
}
