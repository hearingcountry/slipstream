// Rooftop objects are kept within the inscribed rectangle for each of the
// irregular city blocks. Local +Z follows the short axis of the roof.
import {vec,col,tint,rng} from './mesh.js'
const {min,max,sin,cos,PI,round}=Math
const turn=2*PI
const pick=(r,v)=>v[Math.floor(r()*v.length)]
const plant=[0x556331,0x4c5829,0x39512d,0x465431,0x2b4532,0x37472b,0x526435]
const roofTint=[0xe5dcc7,0xf1e3cf,0xc6b399,0xded1be,0xfff3de,0xdddacc]
// A compact faceted shrub with a dark underside and leaf-lit upper surface.
export function shrub(g,v,w,h,d,t,r){
 const i=g.pos.length/3,leaf=col(t),nc=6
 const put=(x,y,z,c,nx,ny,nz)=>{
  g.pos.push(x,y,z);g.color.push(leaf.r*c,leaf.g*c,leaf.b*c)
  g.normal.push(nx,ny,nz);g.uv.push(0,0)
 }
 put(v.x+w*.11,v.y+h,v.z,1.31,0,1,0)
 put(v.x,v.y-h,v.z,.39,0,-1,0)
 const phase=r()*1.4
 for(let j=0;j<nc;j++){
  const a=phase+turn*j/nc,x=cos(a),z=sin(a),rad=.84+r()*.32
  put(v.x+x*w*rad,v.y+h*(r()-.5)*.63,v.z+z*d*rad,.7+r()*.42,x,.1,z)
  const a0=i+j+2,a1=i+(j+1)%nc+2
  g.index.push(i,a1,a0,i+1,a0,a1)
 }
}
export function upperHouse(geo,layout,y,n,type,seed){
 let [x,z,w,d,angle,s,dist]=layout
 if(w<3.7||d<3.7||dist>521||dist<61||w*d<68)return
 if(d>w){[w,d]=[d,w];angle+=PI/2}
 const c=cos(angle),a=sin(angle),g=geo.crown,r=rng((seed+73)*51413)
 const p=(u,H,v)=>vec(x+c*u+a*v,y+H,z-a*u+c*v)
 const box=(x,y,z,w,h,d,m)=>g.box(p(x,y,z),w,h,d,m,angle)
 const face=(x0,x1,y0,y1,z,m)=>g.quad(p(x0,y0,z),p(x1,y0,z),p(x1,y1,z),p(x0,y1,z),m)
 const cream=pick(r,roofTint),near=dist<245,large=w*d>205
 const villa=n>5||large&&n>=4&&r()<.77
 const deck=villa&&large&&w>16&&d>8.2&&r()<.29
 const pw=min(28,w*(deck?.34:villa?.45+.25*r():.31)),pd=min(14,d*(villa?.53:.38))
 const u=-w*.47+pw*.54,v=-d*.41+pd*.5
 const h=villa?2.93+r()*.7:1.67+r()*.57
 const glass=pick(r,[0x354853,0x385364,0x596d73,0x566671,0x4b585e])
 box(u,h*.5,v,pw,h,pd,villa?glass:0xc3b9aa)
 box(u,h+.08,v,pw+(villa?1.72:.27),.26,pd+(villa?1.65:.27),cream)
 if(villa){
  box(u,.23,v,pw+.35,.46,pd+.44,cream)
  const bays=max(1,round(pw/3.3))
  for(let j=0;j<=bays;j++){
    const ax=u+pw*(j/bays-.5)
    face(ax-.14,ax+.14,0,h,v+.5*pd+.19,cream)
    if(r()<.42&&j<bays){
     let w=pw/bays
     face(ax+.146,ax+w-.14,h*(.22+.61*r()),h,v+.5*pd+.078,tint(cream,.46+r()*.48))
    }
  }
  if(r()<.52)box(u+pw*.1,h+.64,v+.09,min(5,pw*.51),1.1,min(4,pd*.62),tint(cream,.63))
 }
 if(r()<.29){
  const b=p(u-pw*.24,h+2.11,v)
  g.pole(b,.057,4.63,0x60686b,4)
  if(near)for(let j=0;j<2;j++)g.beam(p(u-pw*.24-.81,h+3.64+j*.47,v),p(u-pw*.24+.86,h+3.64+j*.47,v),.032,0x777579,3)
 }
 if(deck){
  const poolX=w*.201,poolZ=.1*d,length=min(w*.45,16),width=min(.44*d,5.9)
  box(poolX,.08,poolZ,length+1.6,.16,width+1.6,0xeee3ce)
  box(poolX,.17,poolZ,length+.2,.06,width+.2,0x458789)
  box(poolX,.21,poolZ,length,.025,width,0x62c3cb)
  if(near){
   for(let j=0;j<3;j++)box(poolX+length*(j*.16-.157),.29,poolZ-width*.5-1.14,length*.11,.29,1.73,0xfaf2e4)
   box(poolX-length*.5-.34,.68,poolZ+.21,.18,1.22,1.03,0xbaccce)
  }
 }else if(r()<.56){
  const w2=min(2.1,w*.12)
  box(.32*w,.64,-d*.18,w2,1.27,2.35,0xa39c90)
  if(near){
   box(.32*w,1.32,-d*.18,w2+.13,.12,2.52,0xe9dfcf)
   g.pole(p(.32*w,1.43,-d*.19),.628,.21,0x5c5f5d,8)
  }
 }
 if(r()<.8&&w>8.8){
   const len=w*(.22+r()*.55),dX=w*.45-len*.5,Z=d*.45
   box(dX,.32,Z,len,.57,.74,tint(cream,.8))
   for(let j=0;j<len;j+=1.64+2*r()){
    const cy=1+r()*.65,cypr=r()<.22
    const w=cypr?.89:1.23+r()*.96,h=cypr?2.57+r()*.68:.69+.62*r()
    shrub(g,p(dX-len*.48+j,h*.78+.64,Z),w,h,w,pick(r,plant),r)
   }
 }
}
