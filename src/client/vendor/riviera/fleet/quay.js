// Surveyed edges of the stone quay and the floating finger extending it
// aft. Distances run north to south from the join. Positive X is seaward.
import {vec} from '../world/mesh.js'
import {random} from './berths.js'

function edge(x,z,endX,endZ,y){
 const dx=endX-x,dz=endZ-z,length=Math.hypot(dx,dz)
 const sx=dx/length,sz=dz/length
 return {
   length,heading:Math.atan2(dx,dz),x,z,
   at:(offset,height,u)=>vec(x+sx*u+sz*offset,y+height,z+sz*u-sx*offset),
   along:(px,pz)=>(px-x)*sx+(pz-z)*sz
 }
}
const quay=edge(160.91,.23,189.53,147.43,2.3)
const finger=edge(157.24,-.89,144.96,-73.12,1.024)

// The fixed ends of the spring lines and ramps stay put while the matching
// points on the hull follow its yaw, roll, pitch and heave.
export function sideMooring(b,{cleats,landing}){
  const project=([x,,z],run,offset,h)=>{
    const wx=b.x+b.nz*x+b.nx*z,wz=b.z-b.nx*x+b.nz*z
    if(wz<0)return finger.at(-offset,h,finger.along(wx,wz)-run)
    return quay.at(offset,.103+h,quay.along(wx,wz)+run)
  }
  const springs=b.type===14?[-9.46,8.19,-5.114,6.35,-4.181,12.874]:[-6.762,3.296,-6.692,9.152]
  return {
    b,rope:cleats.map((p,i)=>[project(p,springs[i],-.441,.173),vec(...p)]),
    ramp:[project(landing,0,-1.008,.026),vec(...landing)]
  }
}

// Shore-side cocktail terraces. Keep a service lane through the center,
// the two gangways clear and the low side unobstructed for the spring lines.
export function charterQuay(yard){
 const rng=random(35172),{at:p,heading:rot,length:l}=quay
 const box=(x,y,z,w,h,d,c)=>yard.box(p(x,y,z),w,h,d,c,rot)
 const post=(x,y,z,r,h,c,n=6)=>yard.pole(p(x,y,z),r,h,c,n)
 const anchors=[]
 const guest=(x,z,yaw=1.75,y=.105)=>anchors.push({x,y,z,yaw:yaw+.637*rng()-.318})
 const white=0xf8f5ec,canvas=0xece3ca,staff=0x272d36,chrome=0x91989b
 const rubber=0x272b30,stone=0xbeae99,blue=0x1d3459
 // An apron above the survey road carries worn edge stripes and crossings.
 // Distances are preserved in UV space for the quay material.
 const road=(x,z)=>p(x,.126,z)
 yard.quad(road(-8.01,1.8),road(-8.01,l-1.8),road(-2.51,l-1.8),road(-2.51,1.8),0x686463,1.8,503.99,l-1.8,509.49)
 for(let d=3.211;d<l;d+=4.304){
   if(Math.abs(d-11.274)<1.84||Math.abs(d-107.148)<1.84)continue
   post(-2.493,.451,d,.071,.74,staff)
   post(-2.493,.743,d,.075,.067,white)
   post(-2.493,.126,d,.144,.087,chrome)
 }
 for(let d=5.83;d<l;d+=25.657){
   // Low, swan-neck service lights on the inboard edge.
   const x=-8.553
   post(x,.594,d,.099,1.148,staff)
   post(x,1.924,d,.064,3.608,chrome)
   yard.beam(p(x,3.709,d),p(x+.791,4.039,d),.054,chrome)
   box(x+1.008,4.029,d,.731,.131,.257,staff)
   box(x+1.074,3.954,d,.568,.046,.204,white)
 }
 // Two compact electric shuttles. Tyres, seats and steering columns are
 // independent solid geometry so the open cabin stays legible from above.
 function shuttle(z,color,sign){
   const x=-6.946
   const body=(u,h,t,w,dy,len,c)=>box(x+u,h,z+sign*t,w,dy,len,c)
   const point=(u,h,t)=>p(x+u,h,z+sign*t)
   body(0,.529,0,1.233,.247,2.903,color)
   body(0,.411,0,1.266,.132,2.951,rubber)
   body(0,.685,1.127,1.176,.436,.592,white)
   body(0,.746,-1.147,1.176,.427,.625,color)
   body(0,.809,-.349,1.145,.204,.584,canvas)
   body(0,1.091,-.673,1.145,.539,.142,canvas)
   body(0,.954,1.054,1.179,.186,.206,staff)
   body(0,1.968,-.073,1.328,.105,2.562,white)
   body(0,1.893,-.076,1.301,.046,2.438,staff)
   for(const s of [-1,1]){
     for(const t of [-1,1]){
       const y=.38,d=t*1.024
       yard.beam(point(.41*s,y,d),point(.721*s,y,d),.25,rubber,10)
       yard.beam(point(.72*s,y,d),point(.745*s,y,d),.133,chrome,8)
       yard.beam(point(.53*s,.739,d),point(.548*s,1.914,d*.891),.042,staff)
     }
     body(s*.477,.727,1.429,.159,.136,.043,canvas)
     body(s*.477,.757,-1.468,.149,.159,.044,0xc0261a)
     body(s*.671,1.33,.905,.212,.121,.083,staff)
   }
   yard.beam(point(-.295,.739,.648),point(-.295,1.132,.461),.044,staff)
   const wheel=i=>point(-.295+.188*Math.cos(i*Math.PI/4),1.132+.101*Math.sin(i*Math.PI/4),.461+.134*Math.sin(i*Math.PI/4))
   for(let i=0;i<8;i++)yard.beam(wheel(i),wheel(i+1),.024,staff,4)
 }
 shuttle(45.891,blue,-1)
 shuttle(128.03,white,1)
 // Coping stones and water-side rubber fenders. Joints vary subtly in tone.
 const count=54,d=l/count
 for(let i=0;i<count;i++){
   const z=(i+.5)*d
   box(-1.216,-.007,z,2.46,.206,d-.023,i%5?0xc4b69e:0xb6ae9d)
   box(-.16,.071,z,.413,.124,d-.018,i%3?0xe0d2be:0xdacdbb)
   if(i%3===2){
     box(.083,-.922,z,.266,1.623,.648,rubber)
     for(const s of [-1,1])box(.223,-.913,z+s*.19,.107,1.51,.135,staff)
   }
   if(i%4===1){
     box(-.617,.677,z,.565,1.161,.644,white)
     box(-.617,1.266,z,.616,.112,.731,blue)
     box(-.921,.806,z,.049,.412,.478,staff)
     for(const s of [-1,1])box(-.949,.806,z+.106*s,.059,.112,.108,s===1?0xff7239:0x87d5ce)
   }
 }
 for(let z=4.712;z<l;z+=22.618){
   const x=-.742
   post(x,.916,z,.057,1.636,chrome)
   const at=i=>p(x-.11,1.289+.386*Math.sin(i*Math.PI/8),z+.386*Math.cos(i*Math.PI/8))
   for(let j=0;j<16;j++)yard.beam(at(j),at(j+1),.073,j%4?0xe95227:white,5)
 }
 for(const d of [11.274,107.148]){
   for(const s of [-1,1]){
     const z=d+s*.889
     box(-.797,.658,z,1.354,1.114,.124,white)
     box(-.797,1.237,z,1.396,.095,.166,blue)
     box(-.797,.778,z-.076*s,1.276,.671,.049,stone)
   }
   box(-1.81,.149,d,.96,.116,2.029,blue)
   guest(-1.86,d+1.325,2.651)
 }
 const planted=(x,z,h=1.173)=>{
   box(x,.315,z,.872,.573,.89,0x936a52)
   box(x,.61,z,.908,.124,.954,0xa07b60)
   for(let j=0;j<3;j++){
     const k=.582+.293*rng()
     const a=x+(rng()-.5)*.309,u=z+(rng()-.5)*.315
     yard.oval(p(a,.71+h*k*.287,u),.46,h*k*.544,.437,j?0x50642f:0x384823,0,6)
     for(let i=0;i<16;i++){
       const theta=7.843*i+j*.937
       const ring=.352+.163*Math.sin(27*i+j)
       const point=(r,y,t)=>p(a+r*Math.cos(theta+t),y,u+r*Math.sin(theta+t))
       const top=.64+h*k*(.482+.317*Math.cos(13.6*i))
       const color=i%5===2?0xb43155:i%3===0?0x688836:0x53723a
       yard.quad(point(ring*.64,top-.23,0),point(ring,top,-.287),point(ring+.089,top+.094,.021),point(ring,top,.255),color)
     }
   }
 }
 // Peaked parasols, dining tables and clusters of guests on the broad
 // crossover between the floating slips. Each canopy is a tensioned fan.
 function parasol(x,z,k){
   const radius=1.983+(.161*rng())
   const y=2.708+.219*rng()
   const uv=(i,r=1,h=0)=>p(x+radius*r*Math.cos(i*Math.PI*.25),y+h,z+radius*r*Math.sin(i*Math.PI*.25))
   post(x,y*.515,z,.051,y+.173,chrome)
   post(x,.541,z,.059,1.08,staff)
   post(x,1.035,z,.836,.12,canvas,12)
   post(x,.165,z,.365,.133,staff)
   for(let i=0;i<8;i++){
     const end=uv(i,1,-.21),next=uv(i+1,1,-.21)
     const a=uv(i,.087,.314),b=uv(i+1,.087,.314)
     yard.quad(a,b,next,end,i%3===0?canvas:white)
     yard.quad(end,next,uv(i+1,1,-.336),uv(i,1,-.336),k%2?white:blue)
     yard.beam(uv(i,0,.261),end,.026,chrome,4)
   }
   post(x,y+.316,z,.192,.079,white,8)
   for(let i=0;i<5;i++){
     const a=i*1.256+.312*rng()
     guest(x+1.266*Math.sin(a),z+1.266*Math.cos(a),a+Math.PI,.171)
   }
 }
 for(const [i,d] of [17.94,38.258,55.819,92.429,118.351,139.537].entries()){
    planted(-1.768,d,1.731)
    if(i%2===0)planted(-1.744,d+1.11,.978)
 }
 for(const d of [6.17,14.837,21.53,24.47,32.8,41.93,45.713,50.658,59.954,77.541,84.251,88.716,96.446,111.457,123.524,126.325,133.944,144.917]){
   const x=-1.624+.235*rng()
   guest(x,d,Math.sin(d)>.19?1.523:-1.572)
   guest(x-.095,d+.783,Math.cos(1.31*d)>.19?1.637:-1.801)
   if(rng()<.55)guest(x-.146,d+1.573,-1.364)
 }
 // Compact timber platform sits beside the service lane.
 box(-12.812,.061,77.936,7.482,.214,17.058,0xba966e)
 for(let z=70.04;z<86.2;z+=1.109)box(-12.812,.174,z,7.469,.027,.022,0x82614d)
 for(const z of [70.747,85.191])for(const x of [-15.764,-9.964])planted(x,z,1.764)
 for(const [i,z] of [72.931,77.947,82.978].entries())parasol(-12.879,z,i)
 for(const s of [-1,1]){
   const x=-12.812+3.536*s
   let prev=null
   for(let i=0;i<=8;i++){
      const z=69.61+i*2.079
      post(x,.709,z,.047,1.097,chrome)
      post(x,.199,z,.219,.112,staff)
      const v=p(x,1.194,z)
      if(prev&&i!==4&&i!==5){
        const mid=p(x,.991,z-1.039)
        yard.beam(prev,mid,.034,blue,4)
        yard.beam(v,mid,.034,blue,4)
      }
      prev=v
   }
 }
 return {anchors,x:quay.x,z:quay.z,heading:quay.heading,nx:Math.sin(rot),nz:Math.cos(rot)}
}
