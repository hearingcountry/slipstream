import {fieldAt} from './surface.js'
// Le Rocher. The promenade, lookout points and battlements are in the same
// metric coordinates as the terrain mesh. A visitor can walk along the
// rampart and look down on the grandstands, boats and pit entrance.
import * as T from 'three'
import {Batch,vec,root,rng,tint,col,drawTex,lambert,std} from './mesh.js'
import {frame} from './classic.js'
import {west,avenue,path,ridge} from './ramps.js'

const {max,min,ceil,floor,round,cos,sin,PI,abs}=Math
const chalk=0xfff2d9,limestone=0xd6c7ad,shadow=0x725d4d,slate=0x303944,iron=0x444b50
const plaster=[0xf4c795,0xd98e6e,0xdeac83,0xefcbac,0xffecbd,0xfff3df,0xffd9aa,0xfbdbbc,0xd49173]
const tiles=[0xbf6041,0xc67852,0xca7e59,0xad593f,0xe09569,0xc56946]
const up=vec(0,1,0)
export function tileSheet(){
 const r=rng(6393)
 return drawTex(512,512,(c,w,h)=>{
  for(let j=0;j<12;j++)for(let i=0;i<24;i++){
   const W=w/24,H=h/12,x=W*i,y=H*j,k=.72+.25*r()
   const shade=q=>'rgb('+[255,238,220].map(v=>v*q*k).join(',')+')'
   const g=c.createLinearGradient(x,y,x+W,y)
   for(const [u,k] of [[0,.64],[.15,1.03],[.29,1.11],[.46,1],[.56,.69],[.68,.71],[.92,.88],[1,.86]])g.addColorStop(u,shade(k))
   c.fillStyle=g;c.fillRect(x,y,W+.5,H+.5)
   c.fillStyle=shade(.48);c.fillRect(x,y+H-3,W+.25,3)
   c.fillStyle=shade(1.21);c.fillRect(x,y+H-4,W+.25,1.2)
  }
 })
}
// Horizontal sweep of the three streets on the Rock. X increases eastward.
function curve(A,x){
 let n=1
 while(n<A.length-1&&x>A[n][0])n++
 const a=A[n-1],b=A[n],f=(x-a[0])/(b[0]-a[0])
 return vec(x,a[2]+(b[2]-a[2])*f,a[1]+(b[1]-a[1])*f)
}
export function oldTown(parent,maps,town){
 const g=root(parent),r=rng(1989),palette=a=>a[floor(r()*a.length)]
 const shape=new Batch,trim=new Batch,skin=new Batch,wall=new Batch,roof=new Batch,rail=new Batch,extra=new Batch
 const light=lambert({side:T.DoubleSide})
 const blocks=lambert({side:T.DoubleSide,map:maps.stone})
 blocks.onBeforeCompile=s=>{
  s.uniforms.mineral={value:maps.noise}
  s.fragmentShader='uniform sampler2D mineral;\n'+s.fragmentShader.replace('#include <map_fragment>',`
   vec3 rock=texture2D(map,vMapUv).rgb;
   vec3 variations=texture2D(mineral,vMapUv*vec2(.63,.087)).rgb;
   float crack=texture2D(mineral,vMapUv*.087).g;
   vec3 base=sqrt(rock)*2.23+vec3(.18,.18,.172);
   diffuseColor.rgb=base*mix(.74,1.04,variations.r)*(.79+crack*.43);
  `)
 }
 const add=(p,h)=>p.clone().setY(p.y+h)
 const spray=(p,w,h,rose=false)=>town.beds.push([rose?'rose':'hedge',p,h,w,0])
 const pine=(p,h,w,cypress=false)=>town.beds.push([cypress?'cypress':'pine',p,h,w,0])
 const shell=(b,p,x0,x1,y0,y1,d,c)=>b.quad(p(x0,y0,d),p(x1,y0,d),p(x1,y1,d),p(x0,y1,d),c)
 function clay(a,b,c,d,base,sub=4.66){
  const l=a.distanceTo(b),u=l/sub
  roof.quad(a,b,c,d,tint(base,1.3),0,0,u,a.distanceTo(d)/sub)
  const i=roof.uv.length
  roof.uv[i-2]=d.clone().sub(a).dot(b.clone().sub(a))/(l*sub)
  roof.uv[i-4]=c.clone().sub(a).dot(b.clone().sub(a))/(l*sub)
 }
 function hip(p,w,d,h,rise,c,rot,chimneys=true){
  const x=w*.5+.38,z=d*.5+.37,k=max(.04,x-z*.58),m=max(.04,z-x*.84),t=x>z?k:0,j=x>z?0:m
  const a=p(-x,h,z),b=p(x,h,z),c1=p(x,h,-z),d1=p(-x,h,-z)
  const near=p(-t,h+rise,j),far=p(t,h+rise,j),back=p(t,h+rise,-j),left=p(-t,h+rise,-j)
  clay(a,b,far,near,c);clay(b,c1,back,far,c);clay(c1,d1,left,back,c);clay(d1,a,near,left,c)
  const cap=tint(c,1.08)
  for(let [v,u]of [[a,near],[b,far],[c1,back],[d1,left],[near,back]])trim.beam(v,u,.135,cap,5)
  shape.box(p(0,h-.14,0),w+.55,.26,d+.53,0xffedd2,rot)
  if(!chimneys)return
  for(let i=0;i<max(1,w/8.4);i++){
   const a=(r()-.5)*w*.84,b=(r()-.5)*d*.54,y=h+rise+.35+r()*.69
   trim.box(p(a,(h+y)*.5,b),.61,y-h,.74,0xe6d0b4,rot)
   trim.box(p(a,y,b),.8,.178,.94,shadow,rot)
   if(r()>.4)trim.pole(p(a,y+.32,b),.17,.56,tint(c,.87),6)
  }
 }
 function front(x,z,rot,w,d,low,high,c,n,style=2,angle=1.8,chim=true){
  const p=frame(vec(x,0,z),rot),bot=tint(c,.59)
  for(let side=0;side<4;side++){
   let W=side%2?d:w,D=side%2?w:d
   const q=frame(vec(x,0,z),rot+side*PI/2),face=(u,y,o=0)=>q(u,y,D/2+o)
   let u=floor(r()*24),v=style*80,cols=max(1,round(W/(style===2?2.86:3.43)))
   skin.quad(face(-W/2,low),face(W/2,low),face(W/2,high),face(-W/2,high),c,u,v,u+cols,v+n,[bot,bot,c,c])
   shell(shape,face,-W/2,W/2,low-13,low,0,tint(c,.78))
   shell(trim,face,-W/2,W/2,high-.7,high-.41,.06,0xece3cf)
   if(side!==0)continue
   for(let s of [-1,1])shell(trim,face,s*W/2-.24,s*W/2+.24,low,high,.09,chalk)
   if(r()<.73){
    let u=(.25-r()*.5)*W,len=min(W*.5,.8+r()*4.7),h=high-(n>3?2:1)*(high-low)/n
    const a=u-len/2,b=u+len/2
    trim.box(face(u,h,.4),len,.21,.96,limestone,rot)
    shell(trim,face,a,b,h+.94,h+1.019,.8,slate)
    shell(trim,face,a,b,h+.16,h+.3,.8,slate)
    for(let k=a;k<=b;k+=.27)shell(trim,face,k,k+.042,h+.08,h+1.01,.804,iron)
    if(r()>.6)trim.box(face(u,h+.78,.85),len*.63,.26,.25,r()<.6?0xa9393b:0x5a613a,rot)
   }
  }
  if(angle>0)hip(p,w,d,high,angle,palette(tiles),rot,chim)
  else shape.box(p(0,high,0),w+.75,.56,d+.55,limestone,rot)
  return p
 }
 // Each front has its own floor, shutter spacing, cornice, balcony and roof.
 // They share party walls along the slightly bowed Rue des Remparts.
 function street(ax,az,bx,bz,h,n,d,base=62){
  const L=Math.hypot(ax-bx,az-bz),rot=Math.atan2(az-bz,bx-ax)+PI
  let l=0,total=n
  for(let i=0;i<n;i++){
    const len=(L-l)/(n-i)*(i===n-1?1:.77+r()*.51),u=(l+len*.5)/L
    const x=ax+(bx-ax)*u,z=az+(bz-az)*u
    let high=h+r()*4.21-2,low=base-.62+r()*.53
    let deep=d+(r()-.48)*1.13
    const p=front(x,z,rot,len+.13,deep,low,high,tint(palette(plaster),1.08),max(3,round((high-low)/3.39)),palette([2,2,0,4,4]),1.12+r()*1.29)
    if(r()>.47)trim.pole(p((r()-.5)*len*.7,high+2.83,0),.039,4.2,0x766d62,4)
    l+=len
  }
 }
 street(34,470,79,477,78.2,5,9)
 street(79,477,119,481.5,76.4,5,10,63.7)
 street(119,481.5,153,478,77.6,4,12,63.7)
 street(142,460.8,179,449.6,78.1,4,12,62.5)
 // Pale school and civic buildings over the harbour, grouped around courtyards.
 for(const [x,z,a,w,d,y,h,t,f] of [
  [196.3,426,-.33,38.7,17.5,60.8,79.35,5,0xfff1d1],[201,446,-.33,35,18,61.8,77.85,5,0xf6be91],
  [250,411.7,-.27,46.1,11.6,59.8,77.43,5,0xf0dfc4],[239.2,431.2,-.34,10,37.1,60.6,77.91,5,0xf0e8d7],
  [274,423,-.35,11,38.72,61,79.1,5,0xe9ad87],[263,445,-.34,45,13.62,60.6,77.92,5,0xffd7b7],
  [312,420,-.4,45,13.72,59.6,75.1,4,0xf7d3b6],[362.5,390.4,-.397,47.3,13.41,58.4,73.2,4,0xf7eaca]
 ])front(x,z,PI-a,w,d,y,h,f,t,0,2.27)
 // Notre-Dame-Immaculée. Lombard bands, clerestory, paired Romanesque bell towers.
 function tower(x,z,y,w,d,a,base,crenel=true){
  const pt=frame(vec(x,0,z),a)
  shape.box(pt(0,(y+base)/2,0),w,y-base,d,0xe3d8bd,a)
  shape.box(pt(0,y-1.16,0),w+.96,.4,d+.96,0xb7a48d,a)
  shape.box(pt(0,y-.52,0),w+1.34,1.14,d+1.29,chalk,a)
  for(let i=0;i<4;i++){
   const f=frame(vec(x,0,z),a+i*PI/2),W=(i%2?d:w),D=(i%2?w:d)
   const N=round(W/1.93),wall=(u,h,k=0)=>f(u,h,D/2+k)
   for(let j=0;j<N;j++){
    const u=((j+.5)/N-.5)*(W+.97)
    trim.box(wall(u,y-1.46,.28),.413,.64,.65,0xc7b6a1,a+i*PI/2)
    if(crenel)shape.box(wall(u,y+.69,.14),1.104,1.39,.98,chalk,a+i*PI/2)
   }
   for(let j=-1;j<=1;j++){
    const u=j*W*.249
    shell(trim,wall,u-.48,u+.48,y-5.44,y-3.41,.03,slate)
    shell(trim,wall,u-.177,u+.177,y-11.44,y-9.55,.03,0x3d3730)
    shell(trim,wall,u-.63,u+.63,y-5.57,y-5.41,.12,chalk)
   }
  }
  if(!crenel)hip(pt,w+1.2,d+1.2,y+.1,1.78,0x9c5437,a,false)
 }
 front(120,580,3.08,25.5,59.2,50,81.8,0xd8ccb4,4,0,4,false)
 front(120,555,.1,44,13,54,79,0xeee4cd,4,0,3.24,false)
 for(let k of [-1,1]){
  tower(120+k*15,553,91,10.4,11.3,.09,72,false)
  tower(122+k*11,603,83.6,9.5,9.5,.122,61,false)
 }
 trim.pole(vec(119,88,581),.184,7,iron,6);trim.box(vec(119,89.6,581),4.05,.29,.35,iron)
 // Palace courtyard and the line of pale square towers above La Condamine.
 const deck=(x,z,a,w,d,y,c)=>shape.box(vec(x,y-.5,z),w,1,d,c,a)
 deck(-82,455,-.671,97,52,62.05,0xc5ae99)
 deck(-23,472,-.256,89,42,62.31,0xc5aa94)
 for(let [x,z,a,w,d,h] of [
  [-103,468,-.672,74,13,78.91],[-75.15,440.2,-.41,72,14.51,77.13],
  [-64.8,474,.8,57,14.6,77.95],[-115.4,433,.31,28,21,75.44],
  [-91,511,.76,38.6,14.9,75.93],[-16,447,-.35,34,9,73.8]
 ])front(x,z,a+PI,w,d,60.8,h,0xffe1bd,4,0,2.51)
 tower(-134,445,79.6,9.7,10.4,.19,51.5)
 tower(-101,409,80.4,13.3,14,-.38,54)
 tower(-77,489,82.95,10.25,10.85,-.68,58)
 tower(-58,440,82.1,10.9,12,-.38,51.5)
 tower(-35,452.6,84.35,11.6,12.5,-.4,58.2)
 tower(-98,526,78.2,10.9,11.3,.76,51.4)
 const level=fieldAt(maps)
 // On the headland the umbellate pines rise over lower evergreen canopies.
 // The envelope is broken at the sides of each path and where the limestone
 // is steep enough to expose the ledge. Sample roots on the earth triangles.
 const q=rng(693512)
 for(let i=0;i<2488;i++){
  let x=-153+q()*594
  const a=curve(west,x).z,b=curve(avenue,x).z,c=curve(ridge,x).z
  let z=a+5+q()*(c-a-5)
  const hi=z>b+6
  if(z<b+5&&z>b-7||z<curve(path,x).z+1.7&&z>curve(path,x).z-2.44)continue
  if(x<67&&z<380||z<362&&x<=175||z<393.8-.256*(x-97)&&x>175&&x<331)continue
  let y=level(x,z)
  if(y<5.1||x<15&&z>410&&x>-56)continue
  const close=x>90&&x<247&&z<b-6
  const width=close?2.76+3.4*q():1.16+4.41*q(),h=width*(1.23+q()*1.15)
  if(q()<.43&&!hi&&x<62)continue
  if(x>368&&q()<.35)continue
  town.beds.push(['oak',vec(x,y-.57,z),h,width,3])
 }
 for(let x=-125;x<-1;x+=5+2*q())for(let j=0;j<3;j++){
   const p=curve(ridge,x);p.z+=4+8*q()+j*3;p.y=level(x,p.z)-.63
   if(x< -104||x> -91&&x< -59||x>-26)town.beds.push(['oak',p,9+q()*7,4+4*q(),3])
 }
 for(let x=5;x<116;x+=6.17){
   const p=curve(ridge,x);p.z-=4.27+3*q();p.y=level(x,p.z)-.25
   town.beds.push(['oak',p,9+q()*6,3+3*q(),3])
 }

 function stone(a,b,c,d,u=0,width=4.5,shade=1.05){
  const len=a.distanceTo(b)/width,t=tint(0xf3e5cf,shade)
  wall.quad(a,b,c,d,0xffffff,u,a.y/width,u+len,d.y/width,[tint(t,.49),tint(t,.49),t,t])
  wall.uv[wall.uv.length-5]=b.y/width
  wall.uv[wall.uv.length-3]=c.y/width
  return u+len
 }
 function pave(A,start,end,d1,d2,thick,finish,coping,space=4.8,crest=false){
  let run=0
  const place=(x,d,h=0)=>curve(A,x).add(vec(0,h,d))
  for(let x=start;x<end-.001;x+=space){
   const f=min(x+space,end)
   const a=place(x,d1),b=place(f,d1),c=place(f,d2),d=place(x,d2)
   shape.quad(a,b,c,d,finish)
   const h0=level(a.x,a.z-.6),h1=level(b.x,b.z-.6)
   const l=place(x,d1-.18,min(-thick,h0-a.y-1)),m=place(f,d1-.18,min(-thick,h1-b.y-1))
   run=stone(m,l,a,b,run,crest?4.77:3.74,crest?1.16:1)
   shape.quad(d,c,add(c,-1.2),add(d,-1.2),limestone)
   if(coping){
    const w=crest?.65:.39,y=crest?1.14:.82
    const edge=(batch,h0,h1,z0,z1,color)=>batch.quad(place(f,d1+z0,h0),place(x,d1+z0,h0),place(x,d1+z1,h1),place(f,d1+z1,h1),color)
    edge(shape,-.17,y,0,0,tint(coping,.81))
    edge(shape,y,y,0,w,coping);edge(shape,y,0,w,w,limestone)
    edge(shape,y-.18,y-.03,-.09,-.09,limestone)
    edge(shape,y-.029,y-.029,-.088,.07,chalk)
    edge(trim,-.35,-.28,-.04,-.04,shadow)
    if(crest){
     edge(trim,-.87,-.548,-.23,-.23,limestone)
     edge(trim,-.548,-.548,-.23,.02,chalk)
     if(r()>.45)trim.box(place(x+.16,d1-.157,-2.15),.213,.82,.11,slate)
    }
   }
   if(A===avenue){
    if(x>-121&&x<436){
     for(let k of [d1+1.33,d2-1.31])trim.quad(place(x,k,.025),place(f,k,.025),place(f,k+.11,.025),place(x,k+.11,.025),0xd1c9ba)
     trim.quad(place(x,.1,.03),place(x+(f-x)*.41,.1,.03),place(x+(f-x)*.41,.26,.03),place(x,.26,.03),0xe5ddca)
    }
   }
  }
 }
 pave(west,-139,128,-2.63,4.71,3,0x787670,0xc7b99e)
 pave(avenue,-131,460,-5.4,4.62,6.4,0x7a7977,0xe3d8be,3.01)
 pave(path,-115,147,-1.1,1.17,3.2,0xc6af8d,0xd7bf9e,3.15)
 pave(ridge,-166,435,-.71,5.15,11,0xbba888,0xefe3cd,3.07,true)
 const stair=[[-35,427.1,52.6],[-23,425,50.7],[-4,425,47.1],[22,430,43.9]]
 pave(stair,-35,22,-2,2.39,7,0xbfb59a,0xe5d4be,1.26)
 pave([[-35,433,54.53],[-6,443.4,59.48],[-3,457,62.27]],-35,-3,-1.9,2.35,8,0xb6a488,0xd2c7af,.59)
 // Rounded lookout stations. Curved stone drums and layered conical stone
 // caps are the foreground silhouette when looking into Port Hercule.
 for(let [x,radius,depth,post] of [[-148,10,19,0],[-42,8,13,0],[21,4,11,1],[119,4,15,1],[183,4,12,1],[335,5,13,1]]){
  const p=curve(ridge,x)
  p.z+=radius*.33
  const at=(theta,h,w)=>vec(p.x+w*cos(theta),p.y+h,p.z+w*sin(theta))
  const n=26,R=radius
  let u=0
  for(let k=0;k<n;k++){
   let a=2*PI*k/n,b=2*PI*(k+1)/n
   u=stone(at(b,-depth,R+1.86),at(a,-depth,R+1.86),at(a,.93,R),at(b,.93,R),u)
   for(const [y,w]of [[-.41,.5],[.96,.26],[-2.22,.21]]){
    trim.quad(at(b,y-.21,R+w),at(a,y-.21,R+w),at(a,y,R+w),at(b,y,R+w),limestone)
    trim.quad(at(b,y,R+w),at(a,y,R+w),at(a,y,R-.206),at(b,y,R-.206),chalk)
   }
  }
  shape.pole(add(p,-.2),R,.512,0xcbbb9d,24)
  if(post){
   let q=p.clone().add(vec(0,0,-R+.4))
   shape.pole(add(q,1.24),1.06,2.79,0xe4c8a0,12)
   for(let j=0;j<6;j++)shape.pole(add(q,2.61+j*.167),1.19-j*j*.029,.194,j%2?0xab9075:0xd2b38a,12)
   trim.pole(add(q,3.71),.071,.58,0x9d814b,6)
   trim.pole(add(q,1.92),1.073,.66,0x514339,12)
  }else town.beds.push(['palm',p,9,1,0])
 }
 // Individual trees and broom on the slope. Areas where spectators cluster
 // are thinned at the front of each terrace to leave them a clear view.
 for(let i=0;i<974;i++){
  let x=-146+597*r(),low=curve(west,x),middle=curve(avenue,x),top=curve(ridge,x)
  let z=low.z+5+r()*(top.z-low.z-7),d=z-middle.z
  if(abs(d)<6.5||abs(z-curve(path,x).z)<2.9||x<67&&z<378)continue
  if(z<363&&x<198||x>190&&z<400-.258*(x-115))continue
  const y=level(x,z)
  if(y<5)continue
  const q=vec(x,y-.62,z),s=r()
  let h=4.9+r()*7.35
  if(z<390&&x<150)h*=.74
  if(s<.328)spray(q,1.44+r()*2.1,1.5+r()*1.7,r()<.09)
  else if(s<.436)pine(q,h*1.36,h*.117,true)
  else pine(q,h,h*(.36+.315*r()))
 }
 for(let x=-129;x<425;x+=7.9+r()*4.7){
  const p=curve(avenue,x)
  p.z+=5.86;p.y=level(p.x,p.z)-.35
  if(r()<.26)town.beds.push(['palm',p,7+r()*4,.92,0])
  else pine(p,8.3+r()*4.1,4.1+r()*2.12)
 }
 // The public enclosure faces the swimming pool, last bend and pit lane.
 for(let [line,lo,hi,d,rows] of [[ridge,19,137,.43,3],[ridge,145,175,.64,2],[avenue,48,194,-4.7,4],[avenue,234,272,-4.63,2],[path,29,142,-.48,2]]){
  for(let j=0;j<rows;j++)for(let x=lo;x<hi;x+=.61+r()*.31){
   if(r()<.109||abs(x-119)<4.8&&line===ridge)continue
   const p=curve(line,x)
   let towards=Math.atan2(x-81,p.z-226)
   p.z+=d+.547*j+r()*.117
   town.patrons.push([p,towards,5,2868])
  }
  for(let x=lo;x<hi;x+=3)if(r()>.69){
   const p=curve(line,x);p.z+=d-.62
   const q=curve(line,x+2.31);q.z+=d-.62
   const k=palette([0xe42737,0xe32635,0xccaa49,0x0c4192,0x0c7251,0xc6292c])
   trim.quad(add(p,.47),add(q,.47),add(q,.96),add(p,.96),k)
   trim.quad(add(p,-.11),add(q,-.11),add(q,.47),add(p,.47),0xf3eadd)
  }
 }
 // Standards, lamp posts and guardrails caught against the shady foliage.
 for(let x=-130;x<442;x+=16.25){
  const p=curve(avenue,x).add(vec(0,0,-4.87))
  rail.pole(add(p,2.91),.082,5.82,slate,5)
  rail.pole(add(p,.44),.193,.9,iron,5)
  rail.pole(add(p,5.81),.29,.164,iron,6)
  rail.pole(add(p,6.1),.253,.49,0xf1eaca,6)
  rail.pole(add(p,6.42),.34,.166,slate,6)
  rail.pole(add(p,6.58),.16,.176,slate,6)
 }
 const doors=skin.mesh(g,town.facade,true,true,'Rue des Remparts · mansion fronts and shutters')
 roof.mesh(g,lambert({side:T.DoubleSide,map:tileSheet()}),true,true,'Canal tiles · Monaco-Ville')
 wall.mesh(g,blocks,true,true,'Le Rocher · ramparts')
 shape.mesh(g,light,true,true,'Palais Princier, cathedral and ramped streets')
 const cornice=trim.mesh(g,light,false,true,'Clay chimneys, bunting and campaniles')
 const lights=rail.mesh(g,lambert({side:T.DoubleSide}),false,true,'Gas lamps on Avenue de la Porte Neuve')
 cornice.layers.set(1);lights.layers.set(1)
 return {g,update({camera}){
  const q=camera.position
  const d=Math.hypot(q.x-110,q.z-422)*Math.min(1,camera.fov/66)
  cornice.visible=d<838;lights.visible=d<580
 }}
}
