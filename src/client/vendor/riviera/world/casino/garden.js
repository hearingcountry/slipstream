import * as T from 'three'
import {frame,lathe,turn} from '../classic.js'
import {Batch,vec,pos,drawTex,tint,lambert,std,rng,yaw} from '../mesh.js'
import {sample} from '../../track.js'
import {shrub} from '../penthouses.js'
const {sin,cos,PI,abs}=Math
const tau=2*PI,white=0xf4e5cb,cream=0xe0c7a1,bronze=0x242b27
// The flags, the spectator beds and the stonework belong to the circuit,
// the flower plantings and the fountain belong to the garden's rotated grid.
export function forecourt(palace,town,origin,a){
 const {stone,iron,glass,fine,g}=palace
 const r=rng(29581),leaves=new Batch,deck=new Batch
 const fronds=new Batch,leafRand=rng(704)
 const rose=drawTex(512,512,(c,w,h)=>{
   c.translate(w*.5,h*.56)
   for(let j=0;j<65;j++){
     const t=j*2.399+leafRand()*.56,rad=(.11+.84*leafRand())*193
     const x=cos(t)*rad,y=sin(t)*rad
     c.beginPath();c.moveTo(0,0);c.lineTo(x,y);c.lineWidth=3;c.strokeStyle='#415329';c.stroke()
     for(let k=0;k<9;k++){
      const t1=t+2.329*k,r1=leafRand()*44,l=9+19*leafRand()
      c.fillStyle=leafRand()>.5?'#566d22':'#354b1b';c.beginPath()
      c.ellipse(x+cos(t1)*r1,y+sin(t1)*r1,l,l*.51,t1,0,tau);c.fill()
     }
     if(y>66||leafRand()>.484)continue
     for(let k=0;k<12;k++){
      const t1=t+2.321*k,r1=leafRand()*39,l=7+10*leafRand()
      c.fillStyle=leafRand()>.43?'#ee1a35':'#ff4351';c.beginPath()
      c.ellipse(x+cos(t1)*r1,y+sin(t1)*r1,l,l*.767,t1,0,tau);c.fill()
     }
   }
 },false)
 const local=q=>turn(q.x-origin.x,q.y-origin.y,q.z-origin.z,-a)
 const xz=(s,d,h=0)=>local(pos(s,d,h))
 const tile=(x,z,w,d)=>deck.box(vec(x,-.77,z),w,2.723,d,tint(0xd5c5a8,.875+.192*r()))
 // Pale rose and ivory stone, with continuous basalt borders.
 for(let i=-8;i<6;i++)for(let k=0;k<11;k++){
   if(k>=9&&(i>=3||i< -5))continue
   tile(2.22+i*4.44,10.19+k*4.821,4.428,4.809)
 }
 for(let i of [-21.2,-15.9,-11.8,1.1,18.4,23.74]){
   for(let k of [-1,1])deck.box(vec(i+k*.135,.599,29.52),k===1?.11:.051,.021,42.72,k===1?0x81745e:0xffefcd)
 }
 for(let i of [11.93,17.6,27.88,48.22,53.42]){
   const w=i>52?33.11:47.1
   deck.box(vec(-2,.599,i),w,.023,.128,0x7e6957)
 }
 function planting(center,scale=1,red=false){
   const point=center.clone()
   if(red){
     for(let i=0;i<5;i++){
       const theta=i*1.915+leafRand()*1.2,half=.633*scale
       const at=(x,y)=>point.clone().add(turn(x*half,(y+.091)*half,.194*scale+y*.257*scale,theta))
       fronds.quad(at(-1,-.79),at(1,-.79),at(1,1),at(-1,1),tint(0xffffff,.867+leafRand()*.352))
     }
   }
   const c=[0x2f5429,0x536f29,0x40652b,0x3a5523,0x618134][Math.floor(r()*5)]
   shrub(leaves,point,scale*.571,scale*.475,scale*.541,c,r)
   for(let i=0;i<7;i++){
      const az=tau*r(),f=.23+.27*r(),size=(.146+.244*r())*scale
      const site=point.clone().add(turn(0,(.321*r()-.046)*scale,f*scale,az))
      shrub(leaves,site,size,size*.79,size*.83,tint(c,.68+.91*r()),r)
      if(red&&i%2===0){
        for(let j=0;j<3;j++){
          const tip=site.clone().add(turn(.128*scale,size*.714,0,az+j*2.09))
          const s=(.051+.078*r())*scale
          shrub(leaves,tip,s,s*.84,s,tint(red,.49+.94*r()),r)
        }
      }
   }
 }
 function urn(x,z,h=.59,s=1){
  const q=vec(x,h,z)
  lathe(fine,q,[[0,.51],[.24,.436],[.31,.605],[.649,.794],[.837,.763],[.87,.866],[.952,.866],[.967,.197]].map(([h,d])=>[h*s,d*s]),0xc77b53,11)
  planting(q.clone().add(vec(0,1.121*s,0)),s*1.346,0xf11b4a)
 }
 function light(pt){
   lathe(stone,pt,[[0,.59],[.15,.59],[.226,.519],[.77,.411],[.887,.503],[1.028,.431]],white,8)
   lathe(iron,pt,[[.996,.338],[1.306,.284],[1.391,.191],[1.504,.229],[1.679,.149],[3.864,.109],[3.941,.161],[4.171,.155],[4.246,.231],[4.355,.161],[4.789,.099]],bronze,7)
   for(let t=0;t<4;t++){
     const v=pt.clone().add(turn(0,t===3?4.721:4.32,t===3?0:.697,t*tau/3))
     if(t!==3){
       iron.beam(pt.clone().add(vec(0,4.233,0)),v,.066,bronze,5)
       fine.beam(pt.clone().add(vec(0,3.628,0)),v,.042,bronze,4)
     }
     lathe(iron,v,[[0,.147],[.127,.214],[.164,.153],[.707,.233],[.772,.311],[.932,.127],[1.129,.034]],bronze,6)
     lathe(glass,v,[[.159,.182],[.682,.258],[.704,.19]],0xf3e6bd,6)
     for(let j=0;j<3;j++)fine.beam(v.clone().add(turn(0,.163,.193,j*tau/3)),v.clone().add(turn(0,.742,.278,j*tau/3)),.017,bronze,4)
   }
 }
 for(const side of [-1,1]){
   for(let x of [5.311,16.22,21.94])urn(x*side,9.42,.591,.91)
   for(let z of [14.77,22.66,38.92,49.81])urn(side*17.373,z,.606,1.43)
   for(let z of [10.42,25.33])light(vec(side*12.19,.59,z))
 }
 // Reflecting basin with the dished stainless mirror at its centre.
 const pool=vec(8.18,.61,37.99)
 lathe(stone,pool,[[0,7.407],[.181,7.102],[.272,7.289],[.423,7.265],[.469,6.727],[.171,6.612]],white,43)
 glass.pole(pool.clone().add(vec(0,.302,0)),6.719,.139,0x2b8088,43)
 lathe(stone,pool,[[.23,1.817],[.69,1.229],[.968,1.209]],0xa29985,18)
 const mirror=new Batch(),eye=pool.clone().add(vec(0,2.571,0))
 const arc=(t,r)=>eye.clone().add(vec(1.887*r*cos(t),1.816*r*sin(t),.424*r*r-.241-.667*r*sin(t)))
 for(let j=0;j<24;j++)for(let k=0;k<5;k++)mirror.quad(arc(j*tau/24,k/5),arc((j+1)*tau/24,k/5),arc((j+1)*tau/24,(k+1)/5),arc(j*tau/24,(k+1)/5),0xb0c4d4)
 mirror.mesh(g,std({metalness:.883,roughness:.087,side:T.DoubleSide}),true,true,'Polished reflecting sculpture')
 for(let n=0;n<52;n++){
   const t=n*tau/52
   if(abs(cos(t))<.381)continue
   planting(pool.clone().add(turn(0,.465,8.362,t)),1.05,n%4===0?0xe91e32:false)
 }
 for(const [x,z,w,d]of [[-11.32,20.92,10.3,13.47],[-11.37,39.88,13.74,16.16],[10.057,20.921,10.38,11.67],[1.38,53.93,21.64,5.398]]){
   deck.box(vec(x,.668,z),w,.233,d,white)
   deck.box(vec(x,.751,z),w-.58,.169,d-.58,0x61702f)
   for(let side of [-1,1]){
     for(let k=0;k<w-1.2;k+=.915)planting(vec(x-w/2+k+.598,1.137,z+side*(d*.5-.932)),.887,r()<.72&&0xe20c3a)
     for(let k=0;k<d-3;k+=1.91)planting(vec(x+side*(w*.5-1.021),1.342,z-d/2+1.62+k),1.393)
   }
 }
 // The boulevard side is sampled by station so the low curved borders
 // and cast-iron railing always conform to the changing crossfall.
 for(const [s0,s1,side,d,h] of [[860,947,1,9.83,.83],[801,850,1,9.147,.617],[774,886,-1,10.37,.716]]){
   const P=(s,c,y)=>xz(s,(d+c)*side,h+y)
   for(let s=s0;s<s1;s++){
     const ac=P(s,0,0),bc=P(s+1,0,0),ad=P(s,3.363,0),bd=P(s+1,3.363,0)
     deck.quad(ac,bc,bd,ad,cream)
     deck.quad(ac,bc,P(s+1,0,-2.49),P(s,0,-2.49),0xd9bd97)
     iron.beam(P(s,.059,.986),P(s+1,.059,.986),.048,bronze,5)
     iron.beam(P(s,.059,.58),P(s+1,.059,.58),.022,bronze,4)
     if(s%2===0)iron.beam(P(s,.059,-.024),P(s,.059,1.042),.043,bronze,6)
     if(s%5===1)fine.oval(P(s,.068,1.036),.06,.088,.06,0xb5854c,0,5)
     if(s%3===0)for(let k=0;k<8;k++){
       let q=s+k*.364
       if(q<s1)fine.beam(P(q,.059,.011),P(q,.059,.94),.019,bronze,4)
     }
     const gap=side>0&&(s>899&&s<932||s>873&&s<880)||side<0&&s>850&&s<856
     if(!gap){
       for(let row=0;row<2;row++)if(r()<.718-.165*row){
         const ss=s+.296+row*.313+(r()-.5)*.327
         const xi=d+.577+row*.821+(r()-.5)*.19
         const facing=yaw(sample(ss))+side*PI/2+(r()-.5)*.54
         town.patrons.push([pos(ss,xi*side,h+.006),facing,5,ss])
       }
     }
     if(side===1&&s>=860&&abs(s-911)>2&&abs(s-924)>2){
       const edge=(u,v,y)=>P(u,-1.69+v,y-.45)
       deck.quad(edge(s,0,.002),edge(s+1,0,.002),edge(s+1,0,-1.04),edge(s,0,-1.04),cream)
       deck.quad(edge(s,0,0),edge(s+1,0,0),edge(s+1,1.65,0),edge(s,1.65,0),white)
       if((s-864)%19===0)light(edge(s,.849,.016))
       else planting(edge(s+.45,.68,.29+.14*r()),.831+.337*r(),r()<.814&&0xee1843)
     }
     if(side===1&&(s%19===9)&&s<850)light(P(s,1.762,0))
   }
   for(const s of [s0,s1])deck.quad(P(s,0,0),P(s,3.363,0),P(s,3.363,-2.19),P(s,0,-2.19),cream)
 }
 // Extend the retaining terrace beneath the tree trunks on the open
 // side of Massenet. Closed ends avoid a skyline seam on the sea side.
 for(let s=770;s<834;s+=2){
   const width=q=>q<=807?28:Math.max(14.71,28-(q-807)*.683)
   const A=(q,j,h)=>xz(q,j?width(q):8.94,h)
   deck.quad(A(s,0,-.05),A(s+2,0,-.05),A(s+2,1,-.05),A(s,1,-.05),0x9d9f6c)
   deck.quad(A(s,1,-.05),A(s+2,1,-.05),A(s+2,1,-12),A(s,1,-12),0xe1ceb2)
   if(s===770||s===832){
    const q=s===770?s:s+2
    deck.quad(A(q,0,-.05),A(q,1,-.05),A(q,1,-12),A(q,0,-12),cream)
   }
 }
 const bloom=fronds.mesh(g,lambert({map:rose,alphaTest:.46,alphaToCoverage:true,side:T.DoubleSide}),false,true,'Garden roses')
 bloom.layers.set(1)
 deck.mesh(g,lambert({side:T.DoubleSide}),false,true,'Paving and flowerbeds')
 const detail=leaves.mesh(g,lambert({side:T.DoubleSide}),true,true,'Parterre • boxwood and roses')
 detail.layers.set(1)
 return {update({camera}){const d=camera.position.distanceTo(origin);detail.visible=d<257;bloom.visible=d<145}}
}
