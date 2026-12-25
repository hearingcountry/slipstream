import {bougainvillea} from './bracts.js'
// Cut stone, joinery and wrought metal shared by the buildings of old Monte Carlo.
// Local +Z faces the street. Panels are swept along lines, bows and round corners.
import * as T from 'three'
import {Batch,root,vec,rng,col,tint,drawTex,std,lambert,basic} from './mesh.js'
const {sin,cos,PI,sqrt,abs,ceil,floor,min,max}=Math
export const tau=PI*2
export const turn=(x,y,z,a)=>vec(x*cos(a)+z*sin(a),y,z*cos(a)-x*sin(a))
export const frame=(origin,angle=0)=>(x=0,y=0,z=0)=>turn(x,y,z,angle).add(origin)
export function arc(origin,a0,a1,r){
 const P=(u,h=0,d=0)=>turn(0,h,r+d,a0+u*(a1-a0)).add(origin)
 P.a=u=>a0+u*(a1-a0);P.w=r*abs(a1-a0);P.n=ceil(P.w/.29)
 return P
}
export function span(origin,angle,w){
 const p=frame(origin,angle),P=(u,h=0,d=0)=>p(u*w,h,d)
 P.a=()=>angle;P.w=w;P.n=1
 return P
}
// A horizontal molding with reveals. Consecutive pairs give the drop, projection,
// and occlusion factor at the edge of each course.
export function molding(batch,P,y,profile,stone,segments=P.n){
 for(let i=1;i<profile.length;i++){
  const [a,b]=profile[i-1],[h,d,v=1]=profile[i],c=tint(stone,v)
  for(let j=0;j<segments;j++){
   let l=j/segments,r=(j+1)/segments
   batch.quad(P(l,y+a,b),P(r,y+a,b),P(r,y+h,d),P(l,y+h,d),c)
  }
 }
}
export function lathe(batch,p,profile,c,segments=10){
 for(let j=0;j<segments;j++){
   let a=tau*j/segments,b=tau*(j+1)/segments
   for(let i=1;i<profile.length;i++){
     let [h,r]=profile[i-1],[h2,r2,s=1]=profile[i]
     batch.quad(turn(0,h,r,a).add(p),turn(0,h,r,b).add(p),turn(0,h2,r2,b).add(p),turn(0,h2,r2,a).add(p),tint(c,s))
   }
 }
}
let castiron
function filigree(){
 if(castiron)return castiron
 castiron=drawTex(768,512,(c,w,h)=>{
  const line=(stroke,d,f)=>{
   c.strokeStyle=stroke;c.lineWidth=d;c.lineJoin='round';c.lineCap='round';c.beginPath();f();c.stroke()
  }
  function trace(d,f){
   line('#102028',d+3,f)
   c.save();c.translate(-1.2,-1.5);line('#576064',d*.37,f);c.restore()
  }
  function curl(x,y,r,s=1){
    trace(7,()=>{for(let j=0;j<=64;j++){
       const t=j/64,ang=t*8.75*s,R=r*(1.-t*.895)
       c.lineTo(x+sin(ang)*R,y-cos(ang)*R)
    }})
  }
  for(let j=0;j<=4;j++){
    c.save();c.translate(j*192,0)
    trace(9,()=>{c.moveTo(0,0);c.lineTo(0,h)})
    for(let side of [-1,1]){
      c.save();c.scale(side,1)
      for(let k=0;k<2;k++){
       c.save()
       if(k===1){c.translate(0,h);c.scale(1,-1)}
       curl(46,57,39)
       trace(7,()=>{c.moveTo(5,84);c.bezierCurveTo(150,128,51,218,2,250)})
       curl(44,171,46)
       c.fillStyle='#2c3336';c.beginPath();c.ellipse(0,111,12,24,0,0,tau);c.fill()
       c.restore()
      }
      c.restore()
    }
    for(let y of [9,255,504]){
      c.fillStyle='#756453';c.fillRect(-13,y-8,26,16)
    }
    c.restore()
  }
  for(let y of [6,100,414,506])trace(8,()=>{c.moveTo(0,y);c.lineTo(w,y)})
 })
 return castiron
}
function limestone(maps){
 const mat=lambert({side:T.DoubleSide})
 mat.onBeforeCompile=s=>{
   s.uniforms.grit={value:maps.noise}
   s.vertexShader='varying vec3 block;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n block=position;')
   s.fragmentShader='uniform sampler2D grit; varying vec3 block;\n'+s.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 st=vec2(block.x+block.z*.835,block.y+block.z*.029);
    vec3 t=texture2D(grit,st*.062).rgb-.5;
    float n=texture2D(grit,st*.0103).r-.5;
    float wet=texture2D(grit,st*vec2(.17,.009)).a-.5;
    diffuseColor.rgb*=1.+.136*t.x+.111*n+.108*wet;
   `)
 }
 return mat
}
export function atelier(parent,maps,origin,angle,name,seed=147){
 const g=root(parent),r=rng(seed)
 g.position.copy(origin);g.rotation.y=angle;g.name=name
 const stone=new Batch,glass=new Batch,iron=new Batch,leaf=new Batch,lace=new Batch
 const fine=new Batch,shadow=new Batch,panel=new Batch
 const chalk=0xf6e5ca,ivory=0xfff3dc,oak=0x46392e,bronze=0x222731
 const panels=[]
 function addLabel(p,a,w,h,title,bg,ink,font='600 137px Georgia'){
   let j=panels.length
   panels.push([title,bg,ink,font])
   panel.quad(p(-w*.5,-h*.5),p(w*.5,-h*.5),p(w*.5,h*.5),p(-w*.5,h*.5),0xffffff,0,1-(j+1)/8,1,1-j/8)
 }
 function plaster(P,bot,top,c=chalk){
    const n=P.n
    for(let i=0;i<n;i++){
      let a=i/n,b=(i+1)/n
      let shade=tint(c,.69),cap=tint(c,.52)
      stone.quad(P(a,bot),P(b,bot),P(b,top-.56),P(a,top-.56),c,0,0,1,1,[shade,shade,col(c),col(c)])
      stone.quad(P(a,top-.56),P(b,top-.56),P(b,top),P(a,top),c,0,0,1,1,[col(c),col(c),cap,cap])
    }
 }
 function rail(P,y,offset=0,h=1.07,c=bronze){
   const n=max(P.n,ceil(P.w/1.46)),w=P.w/n
   for(let i=0;i<n;i++){
    const a=i/n,b=(i+1)/n
    lace.quad(P(a,y+.09,offset),P(b,y+.09,offset),P(b,y+h-.04,offset),P(a,y+h-.04,offset),0xffffff,0,0,w/1.48,1)
   }
   for(let i=0;i<max(P.n,1);i++){
    const a=i/P.n,b=(i+1)/P.n
    for(let [d,s] of [[.084,.018],[h-.096,.016],[h,.034]]){
      iron.beam(P(a,y+d,offset),P(b,y+d,offset),s,c,5)
    }
   }
   const sections=ceil(P.w/1.53)
   for(let i=0;i<=sections;i++){
    const u=i/sections
    iron.box(P(u,y+h*.5,offset),.041,h,.057,c,P.a(u))
    fine.box(P(u,y+.12,offset),.082,.24,.083,c,P.a(u))
    fine.box(P(u,y+h-.134,offset),.082,.14,.085,0x6e5b43,P.a(u))
   }
 }
 function corbel(p,a,c=chalk){
   const q=frame(p,a)
   for(let [y,w,h,d,m]of [[-.22,.38,.16,.93,.87],[-.38,.34,.22,.78,.84],[-.55,.265,.19,.56,.88],[-.69,.222,.21,.316,.69],[-.81,.25,.069,.24,.93]]){
     stone.box(q(0,y,.42*d),w,h,d,tint(c,m),a)
   }
   for(let side of [-1,1]){
    const P=(u,v)=>q(.191*side,v,u)
    fine.beam(P(.63,-.359),P(.17,-.715),.042,tint(c,.92),5)
    for(let j=0;j<2;j++){
     const z=j?.258:.649,h=j?-.656:-.37
     fine.beam(q(-.184,h,z),q(.184,h,z),j?.097:.135,tint(c,.8),10)
     fine.oval(P(z,h),.035,.07,.07,ivory,a,6)
    }
   }
 }
 function pier(p,a,h,w=.42,c=chalk,order=1){
  const q=frame(p,a)
  stone.box(q(0,h*.5,.052),w,h,.255,c,a)
  for(let [y,s,H,d,v]of [[.21,1.26,.42,.33,.81],[.48,1.39,.086,.382,1],[.57,1.18,.107,.29,.9],[h-.61,1.18,.068,.312,.9],[h-.39,1.27,.37,.39,.85],[h-.21,1.47,.097,.45,.96],[h-.1,1.59,.14,.531,.94]]){
    stone.box(q(0,y,d*.29),s*w,H,d,tint(c,v),a)
  }
  if(!order)return
  for(let j=-2;j<3;j++)fine.pole(q(j*w*.176,h*.5,.176),w*.068,h-1.177,tint(c,.89),5)
  for(let k=-1;k<2;k++){
    const z=abs(k)*.113+.333
    fine.oval(q(k*w*.52,h-.36,z),.079,.118,.058,tint(c,1.04),a,6)
    fine.beam(q(k*w*.52,h-.38,z),q(k*w*.265,h-.59,.231),.063,tint(c,.96),5)
  }
 }
 function frenchDoor(p,a,w=1.72,h=2.89,mode=0){
   const q=frame(p,a),tone=r(),trim=mode===1?0x463b35:0xfaf1d9
   const block=(b,x,y,z,W,H,D,c)=>b.box(q(x,y,z),W,H,D,c,a)
   block(stone,0,h*.5,.048,w+.35,h+.15,.143,0x847362)
   block(stone,0,h*.5,.091,w+.185,h+.09,.133,0x423a38)
   let win=tone<.18?0x213037:tone<.58?0x192835:0x30404c
   for(let k of [-1,1]){
    let x=k*w*.25
    glass.quad(q(x-w*.25,.049,.171),q(x+w*.25,.049,.171),q(x+w*.25,h-.05,.171),q(x-w*.25,h-.05,.171),win)
    block(stone,k*(w*.5+.131),h*.5,.119,.163,h+.13,.31,ivory)
    block(stone,k*(w*.5+.051),h*.5,.21,.052,h+.024,.13,tint(chalk,.79))
    if(tone<.78){
      let width=w*(.055+.106*r()),xc=k*(w*.49-width*.5)
      block(stone,xc,h*.505,.18,width,h*.975,.011,tint(0xc4b79f,.29+.2*r()))
      for(let j=0;j<4;j++)block(fine,xc+(j-1.5)*width/4,h*.505,.189,.014,h*.98,.009,tint(0xeddfc4,.48))
    }
    if(mode===2){
       let xc=k*(w*.5+.56)
       block(stone,xc,h*.5,.105,.62,h,.16,0x325048)
       for(let j=.08;j<h-.07;j+=.108)block(fine,xc,j,.187,.52,.082,.038,0x577568)
    }
   }
   for(let k of [-1,0,1])block(stone,k*w*.49,h*.5,.208,.059,h,.059,trim)
   for(let j of [.061,h*.698,h-.059])block(stone,0,j,.218,w,.078,.078,trim)
   block(stone,0,h+.072,.127,w+.57,.142,.417,chalk)
   block(stone,0,h+.174,.113,w+.71,.077,.579,ivory)
   block(stone,0,.033,.145,w+.44,.146,.38,chalk)
   block(fine,0,h+.078,.334,.25,.41,.167,tint(chalk,1.08))
   if(mode===3){
      for(let k of [-1,1])fine.beam(q(k*(w*.5+.19),h+.17,.27),q(0,h+.499,.27),.088,ivory,4)
   }
   for(let k of [-1,1])fine.beam(q(k*.036,1.12,.262),q(k*.166,1.12,.262),.019,0xa9884c,5)
 }
 // Bougainvillea. Each branch sags along its own catenary with papery bracts
 // concentrated at the ends and broad alternating leaves near the stem.
 function flowers(p,a,w=1.22,drop=.58,dense=true,petal=0xe42157){
   const q=frame(p,a)
   stone.box(q(0,0,0),w,.312,.369,0xac674a,a)
   stone.box(q(0,.126,0),w+.045,.065,.431,0xd2936a,a)
   stone.box(q(0,.161,0),w-.032,.019,.349,0x2d2418,a)
   const starts=ceil(w*(dense?59:33))
   for(let i=0;i<starts;i++){
     let x=(r()-.5)*w,spread=(r()-.5)*.571,tail=r()*drop,h=.223+r()*.364,dx=.173+r()*.189
     let n=dense?12:7
     let previous=q(x,.146,.049)
     const width=turn(.0056,0,.002,a)
     for(let j=0;j<=n;j++){
       const u=j/n,az=r()*tau
       let y=.163+h*sin(u*2.49)-u**3*tail*.85
       let pt=q(x+u*spread+(r()-.5)*.113,y+(r()-.5)*.106,.035+dx*u+.121*r())
       let b=u>.3&&r()>.36
       let color=tint(b?petal:r()<.31?0x667a31:0x375329,(.52+1.05*r())*(.81+.65*y))
       let l=(b?.048:.064)*(dense?1:1.27)*(.69+r()*.72)
       const v=turn(l,(r()-.28)*l*1.12,0,az),u0=turn(0,(r()-.83)*l*1.15,l*.73,az)
       // Each node is anchored to the previous one, all the way to the soil.
       const vtx=(x,off)=>x.clone().addScaledVector(width,off)
       fine.quad(vtx(previous,-1),vtx(previous,1),vtx(pt,1),vtx(pt,-1),j===0?0x634429:0x485726)
       previous=pt
       const bract=(x,z,c,f)=>{
        const k=f?.817:.721
        const side=(a,b)=>pt.clone().addScaledVector(x,a*k).addScaledVector(z,b*k)
        leaf.quad(side(-1,-1),side(1,-1),side(1,1),side(-1,1),c,f?.008:.508,.012,f?.492:.992,.988)
       }
       bract(v,u0,color,b)
       if(b&&dense){
         const v=turn(l*.68,l*.89,0,az+1)
         bract(v,u0,tint(color,.854),true)
       }
     }
   }
 }
 function finish(){
   let wall=limestone(maps)
   stone.mesh(g,wall,true,true,'Limestone, pilasters & French doors')
   glass.mesh(g,std({roughness:.138,metalness:.48,envMapIntensity:1.52,side:T.DoubleSide}),false,true,'Bevelled glass')
   iron.mesh(g,std({roughness:.41,metalness:.49,side:T.DoubleSide}),true,true,'Bronze handrails')
   const bars=lace.mesh(g,lambert({map:filigree(),side:T.DoubleSide,alphaTest:.34,alphaToCoverage:true}),true,true,'Wrought iron')
   const plant=leaf.mesh(g,lambert({map:bougainvillea(),alphaTest:.31,alphaToCoverage:true,side:T.DoubleSide}),true,true,'Bougainvillea')
   const detail=fine.mesh(g,wall,false,true,'Capital volutes & shutters')
   for(let ob of [detail,bars,plant])if(ob)ob.layers.set(1)
   if(panels.length){
    let map=drawTex(2048,1536,(c,w,h)=>{
     c.textAlign='center';c.textBaseline='middle'
     for(let i=0;i<panels.length;i++){
       let [txt,bg,ink,font]=panels[i];c.fillStyle=bg;c.fillRect(0,192*i,w,192)
       c.fillStyle=ink;c.font=font;c.fillText(txt,w/2,192*i+101,w-88)
     }
    })
    panel.mesh(g,lambert({map,side:T.DoubleSide}),true,true,'Fascias')
   }
   return {g,world:p=>turn(p.x,p.y,p.z,angle).add(origin),update({camera}){
     const d=camera.position.distanceTo(g.position)*Math.min(1,Math.tan(camera.fov*.00872664626)*1.71)
     if(detail)detail.visible=d<172
     if(bars)bars.visible=d<240
     if(plant)plant.visible=d<210
   }}
 }
 return {g,stone,glass,iron,fine,leaf,plaster,pier,flowers,rail,corbel,frenchDoor,addLabel,finish,r,ivory,chalk}
}
