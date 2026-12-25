// The two buildings inside and opposite the last right-hand hairpin.
// The bar's gallery follows a rounded, bowed nose with its own balcony rail.
// The viewing deck on Quai Antoine Ier sits over the galleries by the port.
import * as T from 'three'
import {sample} from '../track.js'
import {Batch,root,rng,vec,at,tint,drawTex,lambert,std,basic} from './mesh.js'
import {frame} from './classic.js'
import {tileSheet} from './rocher.js'
import {fieldAt} from './surface.js'
const {PI,sin,cos,sqrt,abs,floor,min,max,round}=Math
const ink=0x25262a,bronze=0x43362c,cream=0xf9edda,clay=0xa34f36,white=0xf3f4f4
const colors=[0xefe4d7,0xb9c9e4,0xfafaf5,0xdddcd9,0xefd0c1,0xf9f5f5,0x1b2842,0xd31d30,0xd9792c,0xf9e1d9]
function identity(){
 return drawTex(2048,1536,(c,w,h)=>{
   const rows=[
    ['LE  VIRAGE','#111725','#fcf7ea','bold 147px Helvetica Neue,Arial'],
    ['M O N T E   •   C A R L O','#182d41','#e5cf96','119px Georgia,serif'],
    ['RIVIERA','#1c5a75','#f9f9ec','italic 900 185px Helvetica Neue,Arial'],
    ['Q U A I      A N T O I N E    I ᵉ ʳ','#e6d6b3','#302e2c','bold 112px Georgia,serif'],
    ['S L I P S T R E A M','#b92126','#fff9ec','italic 900 126px Arial'],
    ['C O L L E C T I O N','#27282c','#f3e5c9','124px Helvetica Neue,Arial']
   ]
   c.textAlign='center';c.textBaseline='middle'
   for(let i=0;i<rows.length;i++){
    let [text,bg,fg,font]=rows[i],y=i*256
    c.fillStyle=bg;c.fillRect(0,y,w,256)
    c.fillStyle=fg;c.font=font;c.fillText(text,w/2+(i===0?168:0),y+134,w-410)
    if(!i){
     c.fillStyle='#c04e52'
     c.beginPath();c.moveTo(183,y+169);c.bezierCurveTo(267,y+111,543,y+67,650,y+174)
     c.bezierCurveTo(545,y+107,340,y+173,264,y+177);c.closePath();c.fill()
     c.fillStyle='#daa65d';c.beginPath();c.arc(324,y+103,27,0,PI*2);c.fill()
    }
    if(i===2||i===4)for(let side of [-1,1])for(let j=0;j<3;j++){
      const x=side===-1?118:1820
      c.beginPath();c.moveTo(x+39*j,y+62);c.lineTo(x+39*j+24,y+62);c.lineTo(x+39*j+11,y+194);c.lineTo(x+39*j-13,y+194);c.fill()
    }
    c.fillStyle='#ffeecc44';c.fillRect(0,y+4,w,3);c.fillRect(0,y+249,w,4)
   }
 },false)
}
export function rascasse(parent,maps,town){
 const g=root(parent),r=rng(4293)
 const stone=new Batch,metal=new Batch,glass=new Batch,trim=new Batch,plaque=new Batch,roof=new Batch,marble=new Batch,glow=new Batch,wall=new Batch,panels=new Batch
 const yaw=.249,P=frame(vec(159.5,0,324.75),yaw),V=vec(0,1,0),L=fieldAt(maps)
 const limestone=0xd3c3a7,elm=0x4b3b34,nacre=0xeed8ba,sunshade=0xfff4e5,ebony=0x262630,alum=0x96a0a8
 const paint=lambert({side:T.DoubleSide}),steel=std({roughness:.383,metalness:.44,side:T.DoubleSide})
 const box=(b,x,y,z,w,h,d,c)=>b.box(P(x,y,z),w,h,d,c,yaw)
 const bar=(b,x,y,z,u,v,k,r,c,n=5)=>b.beam(P(x,y,z),P(u,v,k),r,c,n)
 const rect=(b,Q,x0,x1,y0,y1,d,c)=>b.quad(Q(x0,y0,d),Q(x1,y0,d),Q(x1,y1,d),Q(x0,y1,d),c)
 const sign=(a,b,h,i,u=0,v=1)=>plaque.quad(a,b,b.clone().addScaledVector(V,h),a.clone().addScaledVector(V,h),0xffffff,.001+u*.998,1-(i+.992)/6,.001+v*.998,1-(i+.008)/6)
 const patron=(p,alpha,s,k=5,c=colors[floor(r()*colors.length)])=>town.patrons.push([p,alpha,k,s,c,1.04])
 const base=2.89,deck=6.332,cap=9.73
 const pad=(x0,x1,z0,z1,y,h,c=0x9e9487)=>box(stone,.5*(x0+x1),y-.5*h,.5*(z0+z1),x1-x0,h,z1-z0,c)
 // Curb level, a deep shaded ground floor, sliding panes and the square
 // structural frame below the projecting restaurant terrace.
 pad(-14.43,11.04,-6.59,5.78,base,1.52)
 pad(-13.66,10.92,-5.99,5.62,deck,.32,0x494549)
 box(stone,-1.22,4.41,.05,23.15,3.07,7.77,0x201d1c)
 // A glass winter garden runs along the north side, behind the rescue
 // parking. The slatted roof leaves light on the brasserie tables below.
 pad(-13.5,6.2,-12.43,-5.56,base,.894,0xbaaa95)
 for(let i=0;i<21;i++){
   let x=-12.79+i*.926
   box(trim,x,base+.004,-9,.015,.007,6.738,0x75685e)
 }
 for(let i=0;i<=5;i++){
   let a=-12.18+i*2.996,b=a+2.996
   for(let z of [-10.83,-5.92]){
    box(metal,a,4.455,z,.149,3.19,.149,ebony)
    if(i<5)box(metal,a+1.498,6.021,z,3.12,.201,.153,ebony)
   }
   box(metal,a,6.03,-8.377,.094,.135,5.031,ebony)
   if(i===5)break
   const A=(u,v,d)=>P(-u,v,-10.814-d)
   for(let x of [a+.08,(a+b)*.5,b-.08]){
     box(trim,x,4.499,-10.86,.055,3.023,.06,alum)
   }
   if(i!==2)rect(glass,A,-b+.087,-a-.087,base+.079,5.932,.013,i===1?0x394455:0x203242)
   for(let h of [5.537,5.86])box(metal,a+1.498,h,-10.889,3,.056,.07,ebony)
   box(stone,a+1.49,5.974,-8.19,2.96,.066,4.95,i===3?0xdbd2bf:0xf7f2ee)
   for(let j=0;j<13;j++)box(trim,a+.14+j*.227,6.061,-8.229,.063,.109,4.925,0x71634b)
   const f=P(a+1.49,5.7,-8.42)
   metal.beam(f,add(f,-.49),.016,ink)
   glow.oval(add(f,-.54),.119,.14,.119,tint(0xffc679,2.73))
   if(i!==2)for(let z of [-9.396,-7.397]){
     const table=P(a+1.36,base+.87,z)
     trim.pole(table,.461,.056,0xb98356,12)
     trim.pole(add(table,-.424),.056,.851,ink)
     for(let side of [-1,1]){
       const seat=P(a+1.36+side*.76,base+.46,z)
       trim.pole(seat,.22,.066,ink)
       trim.pole(add(seat,-.231),.033,.463,alum)
     }
   }
   sign(A(-b,5.571,.159),A(-a,5.571,.159),.528,i%2===0?0:1)
   if(i===2)continue
   box(stone,a+1.5,base+.325,-11.78,2.36,.655,.559,0x675749)
   for(let j=0;j<4;j++)town.beds.push([j===1?'rose':'hedge',P(a+.667+j*.54,base+.635,-11.768),.57,.482,1])
 }
 for(const x of [-12.18,2.8]){
   for(let j=0;j<4;j++){
    const z=-10.8+j*1.189
    const Q=(u,v,d)=>P(x+d,v,-u)
    rect(glass,Q,-z-1.189,-z,base,5.96,0,0x344453)
    box(trim,x,4.47,z,.087,3.073,.072,ebony)
   }
 }
 for(let z of [-11.54,-8.825,-6.827]){
    const p=P(4.651,base+.923,z)
    trim.pole(p,.489,.067,0xffe0b3,10)
    trim.pole(add(p,-.453),.065,.938,ebony)
    for(let a of [0,2*PI/3,4*PI/3]){
     const f=y=>P(4.651+.872*sin(a),base+y,z+.872*cos(a))
     if(r()<.78)patron(f(.003),yaw+a,2915)
    }
 }
 for(let x of [-9.97,-6.54,-3.11,.32]){
    const table=P(x,deck+.8,-7.697)
    trim.pole(table,.48,.061,0xc38f60,14)
    trim.pole(add(table,-.359),.046,.71,ink)
    const apex=add(table,1.713)
    metal.beam(table,apex,.036,cream)
    for(let j=0;j<8;j++){
      const seam=(i,y)=>P(x+1.78*sin((i+.5)*PI/4),deck+2.088+y,-7.7+1.78*cos((i+.5)*PI/4))
      const u=seam(j,0),v=seam(j+1,0)
      stone.quad(u,v,apex,apex,tint(sunshade,.965+.083*r()))
      trim.quad(seam(j,-.121),seam(j+1,-.121),v,u,j%2?0x1e2939:cream)
      trim.beam(u,apex,.021,alum,4)
    }
 }
 pad(-12.301,2.88,-10.929,-5.561,deck,.213,0xb1a999)
 for(let h of [.11,.596,1.084]){
   bar(metal,-12.257,deck+h,-10.881,2.82,deck+h,-10.881,.039,alum)
   for(let x of [-12.257,2.82])bar(metal,x,deck+h,-10.881,x,deck+h,-5.59,.037,alum)
 }
 for(let i=0;i<=12;i++){
   let x=-12.257+i*1.256
   box(metal,x,deck+.542,-10.881,.053,1.085,.053,ink)
   if(i<12&&r()<.92)patron(P(x+.597,deck+.006,-10.368-r()*.104),yaw-.201+r()*.48,2905)
 }
 const alcove=10.89,center=-.24,R=5.89
 const O=(a,y,d=0)=>P(alcove+cos(a)*(R+d),y,center+sin(a)*(R+d))
 const mid=y=>P(alcove,y,center)
 for(let j=0;j<26;j++){
  const a=(j/26-.5)*PI,b=((j+1)/26-.5)*PI
  const c0=O(a,base-.14,-.15),c1=O(b,base-.14,-.15)
  stone.quad(O(a,1.9,.22),O(b,1.9,.22),O(b,base,.22),O(a,base,.22),0x9e978d)
  for(let H of [base,deck]){
    stone.quad(O(a,H),O(b,H),mid(H),mid(H),H===deck?0xa18c74:0xcabea5)
   if(H===deck)stone.quad(O(a,H-.353),O(b,H-.353),O(b,H),O(a,H),0x3d3c3c)
  }
  glass.quad(c0,c1,O(b,deck-.33,-.15),O(a,deck-.33,-.15),j%4===2?0x21313a:0x34414b)
  if(j%2===0)metal.beam(O(a,base,-.04),O(a,deck,-.04),.081,ebony,6)
  for(let h of [base+.127,base+.855,deck-.813]){
   trim.beam(O(a,h,-.105),O(b,h,-.105),.043,ebony,5)
  }
  for(let h of [.11,.5,.897,1.122]){
   metal.beam(O(a,deck+h),O(b,deck+h),h===1.122?.046:.025,h>1?alum:ebony,5)
  }
  if(j%2===0)metal.beam(O(a,deck),O(a,deck+1.109),.031,ebony,6)
  if(j%3===0){
   trim.beam(O(a,deck+1.05),O(a,deck+1.82,.37),.035,ink,5)
   trim.beam(O(a,deck+1.823,.37),O(a,deck+1.44,-.43),.018,ink,4)
  }
  sign(O(b,deck-.678,.09),O(a,deck-.678,.09),.833,2,1-(j+1)/26,1-j/26)
  if(j%4===0){
   metal.beam(O(a,deck+3.17,.01),O(a,deck+3.41,-3.77),.048,ebony,5)
   metal.beam(O(a,deck+3.171,.01),O(a,deck+2.18,-3.19),.037,ebony,5)
   metal.beam(O(a,deck+3.41,-3.77),O(a,deck,-3.77),.053,ebony,5)
  }
  stone.quad(O(a,deck+3.18,.13),O(b,deck+3.18,.13),O(b,deck+3.449,-4.834),O(a,deck+3.449,-4.834),sunshade)
  stone.quad(O(a,deck+3.065,.139),O(b,deck+3.065,.139),O(b,deck+3.18,.139),O(a,deck+3.18,.139),alum)
 }
 for(let i=0;i<3;i++){
  for(let a=-1.41+r()*.06;a<1.54;a+=.703/(5.5-i*.71)){
   if(i===2&&r()<.44)continue
   patron(O(a,deck+.005,-.43-i*.736-r()*.073),yaw-PI/2-a,2936+12*sin(a))
  }
 }
 // Four segmental arches facing each side of the circuit. The lintels and
 // rolled iron members project beyond the glass by their actual thickness.
 box(stone,-1.24,7.94,0,25.15,3.23,7.47,nacre)
 for(let side of [-1,1]){
  const Q=(x,h,d=0)=>P(side*x,h,(5.59+d)*side)
  const windowX=side<0?-10.7:-13.65,end=side<0?13.65:10.85
  const n=11,W=(end-windowX)/n
  for(let j=0;j<n;j++){
   let a=windowX+W*j,b=a+W
   rect(glass,Q,a,b,base,deck-.286,-.12,j%3?0x27343d:0x3c4e57)
   box(metal,a*side,4.489,side*5.55,.091,3.14,.098,ink)
   for(let y of [base,base+.89,deck-.94,deck-.31]){
    rect(metal,Q,a,b,y,y+.087,.027,ink)
   }
   const z=-1.637
   if(j%2===1&&side<0)glow.pole(Q(a+.511,deck-.69,-.013),.088,.116,tint(0xffb252,2.36),6)
   if(j===0||j===10||j===9||j===1)continue
   if(side<0)continue
   const k=Q(a+W*.5,base+.83,.737)
   trim.pole(k,.472,.065,tint(elm,1.45),12)
   trim.pole(add(k,-.404),.062,.809,ink,6)
   trim.pole(add(k,-.802),.204,.058,ink,8)
  }
  const from=side===1?-8.29:-10.306
  for(let i=0;i<4;i++){
   let u=from+2.28+4.52*i
   const W=1.892,edge=8.574,top=9.295
   const pane=(x,y,d)=>Q(u+x,y,d-1.762)
   const trimColor=0x303132
   rect(glass,pane,-W,W,deck+.023,edge,.026,0x26313d)
   rect(metal,pane,-W-.075,W+.075,deck+.02,deck+.146,.111,trimColor)
   for(let k of [-1,1]){
    rect(metal,pane,k*W-.114,k*W+.114,deck,edge+.14,.146,trimColor)
    box(metal,(u+k*W)*side,.5*(edge+deck)+.05,side*3.91,.19,edge-deck+.1,.214,trimColor)
    rect(trim,pane,k*W*.48-.04,k*W*.48+.04,deck,top-.23,.096,bronze)
   }
   for(let j=0;j<14;j++){
    let a=j/7-1,b=(j+1)/7-1,h=v=>top-v*v*(top-edge)
    const e=(t,o,d)=>pane(W*t,h(t)+o,d)
    glass.quad(pane(W*a,edge,.026),pane(W*b,edge,.026),e(b,0,.026),e(a,0,.026),0x202933)
    metal.quad(e(a,0,.214),e(b,0,.214),e(b,.162,.214),e(a,.162,.214),trimColor)
    trim.quad(e(a,0,.214),e(b,0,.214),e(b,0,.015),e(a,0,.015),ink)
   }
   rect(trim,pane,-W,W,edge-.251,edge-.188,.113,alum)
  }
  for(let k of [.061,.50,.971,1.138]){
   bar(metal,windowX*side,deck+k,side*5.578,end*side,deck+k,side*5.578,k>1?.047:.023,k>1?alum:ink)
  }
  for(let j=0;j<=17;j++){
    box(metal,(windowX+(end-windowX)*j/17)*side,deck+.565,side*5.584,.046,1.13,.046,ink)
  }
  for(let q=windowX+.63;q<end-.6;q+=.715+r()*.36){
    patron(Q(q,deck+.005,-.416-r()*.205),yaw+(side>0?PI:0),side>0?2970-q:2920+q)
  }
  // Leading roof edge throws a shadow over the luminous hotel lettering.
  box(stone,-1.24,cap-.12,side*4.044,25.84,.17,.265,cream)
  const edge=(u,v)=>P(side*u-1.24,cap+v*1.24,side*4.16*(1-v))
  roof.quad(edge(-13,0),edge(13,0),edge(13,1),edge(-13,1),tint(0xd5815a,1.38),0,0,5.4,.914)
  for(let i=-12.9;i<13;i+=.177){
    const k=edge(i,0)
    trim.beam(k,add(k,-.108),.048,tint(clay,.73+r()*.73),5)
  }
  rect(metal,Q,-4.19,4.35,9.841,11.236,-1.31,ink)
  sign(Q(-4.16,9.876,-1.227),Q(4.322,9.876,-1.227),1.306,0)
  for(let i of [-3,3])box(metal,i,10.13,side*4.008,.097,1.216,.134,ink)
 }
 bar(stone,-14.26,10.971,0,11.79,10.971,0,.14,clay,8)
 for(let k of [-1,1]){
   let x=-1.24+k*12.994
   stone.quad(P(x,cap-.09,-4.136),P(x,cap-.09,4.136),P(x,10.966,0),P(x,10.966,0),0xd3b083)
   box(stone,x,.5*(cap+deck)-.06,0,.29,cap-deck,7.51,0xedd2aa)
 }
 box(metal,-8.32,10.87,0,3.73,.68,2.63,0xaeaeab)
 for(let i=0;i<10;i++)box(trim,-8.32,10.76+i*.046,-1.343,3.71,.021,.09,ink)
 for(let z of [6.14])for(let i=-13;i<6;i+=4.3){
   const w=P(i,base-.17,z)
   trim.box(w,.69,.749,.54,0x464744,yaw)
   town.beds.push(['rose',add(w,.343),.52,.54,0])
 }
 function add(u,y){return u.clone().addScaledVector(V,y)}
 // The gallery and exhibition frontage. Rather than stack the same generic
 // apartments here, the single long roof becomes another public belvedere.
 function hall(x,z,w,d,bottom,top,A,kind=0){
   const B=frame(vec(x,0,z),A),n=round(w/4.15),W=w/n
   const cube=(batch,u,h,v,ww,hh,dd,c)=>batch.box(B(u,h,v),ww,hh,dd,c,A)
   cube(stone,0,(bottom+top)*.5-1.437,0,w,top-bottom+2.62,d,0xe0b693)
   cube(stone,0,top-.219,0,w+.66,.438,d+.79,cream)
   cube(stone,0,bottom+.55,0,w+.49,1.2,d+.43,0xaca095)
   cube(stone,0,top-.8,d*.5+.35,w+.57,.23,1.09,nacre)
   const face=(u,h,o=0)=>B(u,h,d*.5+o)
   for(let j=0;j<n;j++){
     const u=(j+.5)*W-w/2
     cube(stone,u-W/2+.028,(bottom+top)*.5,d/2+.237,.358,top-bottom,.601,0xecc6a2)
     cube(stone,u-W/2+.028,top-1,d/2+.269,.65,.47,.721,cream)
     rect(glass,face,u-W*.394,u+W*.394,bottom+.38,top-1.38,.03,0x283845)
     const k=kind===2&&j%3===2?0xc77f66:0x765440
     for(let dx of [-.395,-.145,.144,.395])cube(trim,u+W*dx,(bottom+top)*.5-.57,d/2+.109,.103,top-bottom-1.71,.09,k)
     for(let h of [bottom+1.154,top-2.12,top-1.37])cube(trim,u,h,d/2+.111,W*.832,.104,.113,k)
     if(j%2===1)cube(metal,u,top+.279,-d*.19,1.9,.68,1.52,0x99978e)
     if(j%3===2){
      const p=face(u-W*.45,top+.15,-.56)
      cube(stone,u-W*.45,top+.25,d*.5-.52,2.35,.64,.76,0x855b42)
      for(let t of [-.61,0,.61])town.beds.push([r()>.71?'rose':'hedge',face(u-W*.45+t,top+.566,-.53),.61,.59,0])
     }
   }
   for(let sign of [-1,1]){
    for(let h of [.163,.91,1.127])metal.beam(B(-w*.5,top+h,sign*d*.5),B(w*.5,top+h,sign*d*.5),.036,iron,5)
    for(let j=0;j<=n*2;j++){
     const u=(j-n)*W*.5
     metal.pole(B(u,top+.573,sign*d*.5),.031,1.14,iron,5)
    }
   }
   for(let j=0;j<n;j++)if(j%3!==2)for(let i=-.31;i<.4;i+=.19){
    const u=(j+.5+i)*W-w*.5
    if(r()>.16)patron(face(u,top+.019,-.57-r()*.221),A+PI,2941)
   }
   for(let sign of [-1,1]){
    const x=w*.5*sign
    for(let h of [.168,.873,1.125])metal.beam(B(x,top+h,-d/2),B(x,top+h,d/2),.038,iron,5)
    for(let u=-d*.49;u<d*.5;u+=1.1){
     metal.pole(B(x,top+.565,u),.036,1.116,iron,6)
     if(kind<2&&r()>.24)patron(B(x-sign*.48,top+.013,u),A-PI/2*sign,2941)
    }
    const t=(u,y,o)=>B(x+sign*o,y,-u*sign)
    for(let i=-1;i<=1;i++){
     const dx=i*d*.31
     rect(glass,t,dx-d*.115,dx+d*.115,bottom+.81,top-1.8,.046,0x323535)
     rect(trim,t,dx-.059,dx+.059,bottom+.81,top-1.8,.078,0x81776c)
    }
   }
   const len=w/(1+floor(w/21))
   for(let j=0;j<1+floor(w/21);j++){
    const u=j*len-w/2
    sign(face(u,top-.885,.897),face(u+len,top-.885,.897),1.07,kind===2&&j%2===0?3:kind?5:4)
   }
   if(!kind)for(let j=0;j<6;j++){
     const u=(j-2.5)*3.71
     cube(metal,u,top+1.31,-.48,.122,2.66,.142,iron)
     cube(metal,u,top+1.31,d*.449,.119,2.72,.125,iron)
     cube(metal,u,top+2.68,d*.21,.12,.17,d*.59,iron)
     if(j>0)stone.quad(B(u-3.69,top+2.7,d*.511),B(u,top+2.7,d*.511),B(u,top+2.85,-d*.142),B(u-3.69,top+2.85,-d*.142),sunshade)
   }
 }
 const iron=0x474747
 hall(211.84,315.58,31.42,8.93,2.262,8.21,PI+.284)
 hall(174.23,348,43.67,6.4,2.66,10.38,PI+.253,1)
 hall(211.41,336.23,32,16.1,2.34,12.49,PI+.27,1)
 for(let j=0;j<5;j++)hall(245+j*41.85,329.213-j*11.832,43.49,23.95,2.18,14.225,PI+.276,2)
 // A row of office bays overlooking Anthony Noghès, then the upper road and
 // the small portal leading to the car park under the rock.
 const service=(x,z,rot,w,d,h)=>{
   const Q=frame(vec(x,0,z),rot)
   stone.box(Q(0,(h+2)*.5,0),w,h-2,d,0xe8b398,rot)
   stone.box(Q(0,h-.12,0),w+.65,.32,d+.7,cream,rot)
   for(let j=0;j<5;j++){
    let y=4+3.36*j
    for(let k=0;k<3;k++){
     const x=(k-1)*4.22
     rect(glass,Q,x-1.63,x+1.63,y,y+2.13,d/2+.031,0x253d49)
     rect(trim,Q,x-.046,x+.046,y,y+2.164,d/2+.071,ink)
     rect(trim,Q,x-1.64,x+1.64,y+1.37,y+1.433,d/2+.077,ink)
     stone.box(Q(x,y+2.31,d/2+.109),3.522,.18,.34,cream,rot)
    }
    if(j%2)stone.box(Q(0,y-.231,d/2+.18),w+.26,.23,.79,cream,rot)
   }
   for(let k of [-1,1]){
    stone.box(Q(k*(w*.5-.37),.5*(2+h),d/2+.08),.385,h-2,.64,0xe1ab8e,rot)
    const Q2=(u,y,o)=>Q(k*(w/2+o),y,-k*u)
    for(let i=-1;i<=1;i++)for(let j=0;j<5;j++){
      const y=4+j*3.36
      rect(glass,Q2,i*3.35-1.24,i*3.35+1.24,y,y+2.12,.062,0x26333a)
      rect(trim,Q2,i*3.35-.042,i*3.35+.042,y,y+2.12,.12,ink)
    }
   }
 }
 service(213,350.18,PI+.242,15,12.7,22.17)
 const drop=[vec(77,10.26,358),vec(96,11.57,361),vec(116,11.832,359.66),vec(134,11.96,357.44),vec(145,12.32,353.74),vec(190,13.58,345.14),vec(240,15,349),vec(411,13.68,302)]
 let run=0
 for(let i=1;i<drop.length;i++){
  let a=drop[i-1],b=drop[i],d=a.distanceTo(b)
  const p=(u,h,z=0)=>a.clone().lerp(b,u/d).add(vec(0,h,z))
  const wallBand=(batch,h,k,f,q,c)=>batch.quad(p(0,h,f),p(d,h,f),p(d,k,q),p(0,k,q),c)
  const n=ceilDiv(d,2.45)
  for(let j=0;j<n;j++){
    const u=d*j/n,v=d*(j+1)/n
    wall.quad(p(u,-10,-.22),p(v,-10,-.22),p(v,-.38,0),p(u,-.38,0),0xe1c9a8,run,0,run+(v-u)/3.32,2.94)
    run+=(v-u)/3.32
    if(i<6&&j%3===2){
     metal.pole(p(u,2.11,.08),.043,4.92,iron,6)
     glow.pole(p(u,4.533,.088),.183,.21,0xffe3a4,8)
    }
    if(j%3===1&&i<6){
     const q=p(u,-6,1)
     stone.box(p(u,-4.616,-.122),.887,8.84,1.02,0xccb89a)
    }
    if(i<6)for(let k=0;k<3;k++){
     if(r()<.14)continue
     patron(p(u+(v-u)*(k+.5)/3,.015,.89+r()*.55),.14,2988)
    }
  }
  wallBand(stone,-.69,1,0,0,limestone);wallBand(stone,0,0,0,11.7,0x837d78)
  wallBand(stone,0,-8,11.7,11.7,0x7c7874)
  wallBand(trim,.91,1.13,-.13,-.13,cream);wallBand(trim,1.13,1.13,-.13,.71,nacre)
  wallBand(trim,1.13,0,.71,.71,nacre);wallBand(stone,-1.02,-.82,-.29,-.29,0xe6cbab)
  wallBand(stone,-.43,-.14,-.41,-.41,cream)
 }
 function ceilDiv(x,y){return Math.ceil(x/y)}
 const entrance=frame(vec(134.96,3.03,355.85),PI+.17)
 stone.box(entrance(0,3.016,-.805),13.75,6.653,5.582,0xd6c6a8,PI+.17)
 rect(trim,entrance,-5.72,5.72,0,4.665,2.027,0x090a0c)
 for(let x of [-6.109,6.109]){
   stone.box(entrance(x,2.249,2.303),.913,4.85,1.189,limestone,PI+.17)
   for(let j=0;j<9;j++)stone.box(entrance(x,.24+j*.429,2.923),.882,.376,.105,j%2?0x932632:0xe4dcce,PI+.17)
 }
 for(let i=0;i<4;i++)rect(trim,entrance,-5.71+i*.243,5.71-i*.243,4.521-i*.103,4.657-i*.103,2.079+i*.218,0x6d655e-i*0x12110e)
 stone.box(entrance(0,-.187,3.879),11.74,.357,4.23,0x555253,PI+.17)
 for(let x of [-4.82,0,4.82])boxEntry(x)
 function boxEntry(x){
   metal.box(entrance(x,.032,3.23),.126,.019,2.389,cream,PI+.17)
   for(let i=0;i<4;i++)metal.pole(entrance(x,.107+i*.234,2.51),.072,.234,i%2?cream:0xbf3333,6)
 }
 for(let i=-2;i<=2;i++)glow.box(entrance(2.336*i,4.837,2.1),.82,.109,.09,i%2?0x429959:0xe63d29,PI+.17)
 sign(entrance(-5.88,5.1,2.065),entrance(5.88,5.1,2.065),1.22,3)
 for(let x=87.2;x<142;x+=4.84){
   const z=356.39-Math.max(0,x-108)*.103
   const p=vec(x,L(x,z)-.12,z)
   if(x>119&&x<140)continue
   if(x<111)town.beds.push(['pine',p,8.8+3.6*r(),3.54+1.9*r(),1])
   else town.beds.push(['palm',p,8.9+r()*1.1,1.08,1])
   for(let j=0;j<4;j++){
     const q=p.clone().add(vec(j*.79,0,.083))
     town.beds.push([r()>.72?'rose':'hedge',q,1.7,1.42,0])
   }
 }
 const weather=lambert({side:T.DoubleSide,map:maps.stone})
 weather.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','diffuseColor.rgb*=.154+1.29*sqrt(texture2D(map,vMapUv).rgb);')}
 wall.mesh(g,weather,true,true,'Anthony Noghès · cut stone')
 stone.mesh(g,paint,true,true,'La Rascasse and Quai Antoine Ier')
 glass.mesh(g,std({side:T.DoubleSide,roughness:.146,metalness:.59,envMapIntensity:1.62}),false,true,'Café · folded glass doors')
 roof.mesh(g,lambert({side:T.DoubleSide,map:tileSheet()}),true,true,'La Rascasse · roof tiles')
 const details=trim.mesh(g,paint,false,true,'La Rascasse · joinery')
 const bars=metal.mesh(g,steel,true,true,'La Rascasse · balcony rails')
 plaque.mesh(g,lambert({map:identity(),side:T.DoubleSide}),true,true,'Restaurant and exhibition signs')
 const lights=glow.mesh(g,basic(),false,false,'La Rascasse · bar lights')
 for(let m of [lights,bars,details])m.layers.set(1)
 return {g,update({camera}){
   const d=P(0,3,0).distanceTo(camera.position)*Math.min(1,camera.fov/64)
   details.visible=d<243;lights.visible=d<148;bars.visible=d<406
 }}
}
