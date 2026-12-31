import {hills} from './highlands.js'
import {upperHouse,shrub} from './penthouses.js'
import * as T from 'three'
import {footprints} from './footprints.js'
import {Batch,at,pos,vec,root,rng,tint,col,drawTex,lambert,std,basic,yaw} from './mesh.js'
import {sample,diff,L} from '../track.js'
const {min,max,floor,round,abs}=Math
const shades=[0xe8e1d5,0xf4debf,0xf3d0ad,0xf7efdf,0xfff9ef,0xe6ddc8,0xf7efdb,0xf4dac2,0xf8dda8,0xe7b89e,0xfff8ed,0xf7f1e4]
const modernShades=[0x94a3b8,0x64748b,0x475569,0xcbd5e1,0x334155,0x1e293b]
const modernRoofs=[0x333842,0x2a2f38,0x454b57]
const choose=(r,a)=>a[Math.floor(r()*a.length)]
// Each atlas row belongs to one architectural family. An integer hash selects a
// different interior on each floor and bay, using explicit UV gradients at seams.
function facadeSheet(){
 const r=rng(330)
 return drawTex(1536,1536,(ctx)=>{
  const box=(x,y,w,h,fill)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h)}
  const gradient=(x,y,w,h,b,c,horiz=false)=>{
   const g=ctx.createLinearGradient(x,y,x+(horiz?w:0),y+(horiz?0:h))
   g.addColorStop(0,b);g.addColorStop(1,c);box(x,y,w,h,g)
  }
  for(let row=0;row<6;row++)for(let j=0;j<6;j++){
    ctx.save();ctx.translate(j*256,row*256);ctx.beginPath();ctx.rect(0,0,256,256);ctx.clip()
    const modern=row===3||row===5
    gradient(0,0,256,256,modern?'#b4b7b6':'#dad8d3','#fffefa')
    let y=modern?24:43,h=modern?192:163
    const w=[98,135,98,200,90,239][row],x=(256-w)/2
    if(!modern){
      for(let k=0;k<8;k++){box(0,32*k,256,1,'#00000016');box(0,32*k+1,256,1,'#ffffff88')}
      if(row===2||row===4){
        const sc=[['#43665e','#638074'],['#4a5d4d','#526858'],['#8d8c80','#959a8c']][row===2?0:1]
        for(let l of [x-50,x+w+4]){
          box(l+4,y+6,47,h,'#00000066');box(l,y,46,h,sc[0])
          for(let line=y+8;line<y+h-6;line+=5){box(l+4,line,38,3,sc[1]);box(l+4,line+3,38,1,'#00000066')}
        }
      }
      box(x-9,y-4,w+27,h+16,'#00000030')
      box(x-8,y-9,w+16,h+17,'#f9f7f2')
      box(x-3,y-4,w+8,h+10,'#868582')
      if(row!==1){
       box(x-18,y-11,w+36,7,'#00000032');box(x-19,y-16,w+38,8,'#fffefb')
       box(x-18,y+h+9,w+41,8,'#00000049');box(x-19,y+h+3,w+38,7,'#fefef9')
      }
    }
    const panes=modern?3:2
    for(let k=0;k<panes;k++){
     let xx=x+k*w/panes,pw=w/panes
     const bright=r()>.56
     gradient(xx,y,pw,h,bright?'#8394a1':'#3c4d5d',r()<.42?'#2f3d46':'#12171b')
     for(let m=0;m<4;m++)box(xx+r()*pw,y+40+r()*95,pw*r()*.55,48+r()*60,'#14354b3e')
     if(r()>.49){
      const curtain=r()*.75*pw
      for(let m=0;m<curtain;m+=3)box(xx+m,y,3,h,'rgba(227,217,197,'+(.18+r()*.42)+')')
     }
     gradient(xx,y,pw,h*.38,'#09112083','#10293c04')
     box(xx,y,5,h,'#a4a49d');box(xx+5,y,3,h,'#13141a')
     if(!modern)box(xx,y+h*.34,pw,4,'#b5b7b6')
    }
    if(j===2||j===4){
     let len=(j===2?.68:.26)*h
     box(x,y,w,len+8,'#00000070')
     for(let sy=0;sy<len;sy+=4)box(x,y+sy,w,3.55,j===2?'#ccc9b9':'#8f9694')
    }
    if(modern||row===1){
     const railing=row===1?'#444441':'#74777a'
     box(0,161,256,77,'#34607644')
     for(let i=0;i<256;i+=(row===1?11:64))box(i,158,2.8,82,railing)
     box(0,156,256,3.8,railing);box(0,155,256,1.3,'#fbf5ee')
     box(0,232,256,10,'#585650');box(0,242,256,12,'#fffef9')
     if(j%2===0)for(let n=0;n<65;n++){
       let x=35+r()*76,y=201+r()*27;box(x,y,6,6,r()<.78?'#36402a':'#df6279')
     }
    }else if(row===0){
     box(x-11,145,w+22,5,'#3a3933')
     for(let a=x-10;a<x+w+11;a+=10) box(a,148,3,67,'#323331')
    }
    if(row===5&&j===5){gradient(0,0,256,110,'#fff5e9','#cbb9a1');box(0,109,256,3,'#554847')}
    gradient(0,0,256,modern?92:33,modern?'#0f0e1782':'#00000026','#20202c00')
    ctx.restore()
  }
 })
}
function facadeMat(night,townStyle='riviera'){
 let m=lambert({map:facadeSheet(),side:T.DoubleSide})
 m.userData.facade=true
 const nightBoost={value:townStyle==='night'?2.2:1}
 m.onBeforeCompile=shader=>{
  shader.uniforms.night=night
  shader.uniforms.nightBoost=nightBoost
  shader.fragmentShader='uniform float night;\nuniform float nightBoost;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   // One window in three is lit after dark, each with a warmth of its own
   float luck=fract(sin(dot(id,vec2(12.9898,78.233)))*43758.5453);
   totalEmissiveRadiance+=night*nightBoost*glass*step(.66,luck)*(.35+1.3*fract(luck*17.))*mix(vec3(1.,.6,.27),vec3(1.,.83,.6),fract(luck*31.));
  `).replace('#include <map_fragment>',`
   float typ=floor(vMapUv.y/80.);
   vec2 id=floor(vMapUv);
   float cell=mod(id.x*13.+id.y*17.+id.x*id.y*3.+floor(id.y*.4),6.);
   vec2 uv=vec2(cell,5.-typ)+(fract(vMapUv)*.99+.005);
   vec3 img=textureGrad(map,uv/6.,dFdx(vMapUv)/6.,dFdy(vMapUv)/6.).rgb;
   float glass=(1.-smoothstep(.04,.37,img.r))*smoothstep(.0,.02,img.b-img.r);
   diffuseColor.rgb=img;
  `)
 }
 return m
}
function footprintPts(coords){
 let p=[];for(let i=0;i<coords.length;i+=2)p.push(new T.Vector2(coords[i],coords[i+1]))
 if(!T.ShapeUtils.isClockWise(p))p.reverse()
 return p
}
const roofcolors=[0xe5dfcd,0xcec6b5,0xb77d62,0xbba799,0xf3ede5,0xbba894]
function plate(group,pts,y,c){
 const tris=T.ShapeUtils.triangulateShape(pts.slice(),[])
 const start=group.pos.length/3
 for(let p of pts){
  group.pos.push(p.x,y,p.y);group.normal.push(0,1,0);group.uv.push(p.x/4,p.y/4)
  group.color.push(c.r,c.g,c.b)
 }
 for(let [a,b,d] of tris)group.index.push(start+a,start+d,start+b)
}
/** blocked(points): true where something of our own already stands; night: uniform, 0 by day to 1 at midnight. */
export function city(scene,maps,{skip=new Set(),infills=[],blocked=()=>false,night={value:0},townStyle='riviera'}={}){
 const isModern=townStyle==='modern'||townStyle==='night'
 const activeShades=isModern?modernShades:shades
 const activeRoofs=isModern?modernRoofs:roofcolors
 const rootG=root(scene),zones=new Map(),r=rng(49)
 const wall=facadeMat(night,townStyle)
 const roof=lambert({side:T.DoubleSide}),trim=lambert({side:T.DoubleSide})
 function zone(x,z){
  const chunkKey=floor(x/800)+','+floor(z/800)
  if(!zones.has(chunkKey))zones.set(chunkKey,{skin:new Batch,stone:new Batch,trim:new Batch,crown:new Batch})
  return zones.get(chunkKey)
 }
 const perches=[],roofs=[]
 const plantR=rng(3434347)
 function building(raw,layout,survey,id=1){
  let [y,n,type,d,coords]=raw
  if(survey){
    y=survey[0];n=survey[2]
    if(n>9&&type%2===0)type=(n%3===0?5:3)
  }
  let pts=footprintPts(coords)
  if(pts.length<3)return
  let x=0,z=0
  for(let p of pts){x+=p.x;z+=p.y}
  x/=pts.length;z/=pts.length
  // Hand-modeled districts use the same horizontal and vertical datum as the
  // survey. A single historic block often has 10+ independent house fronts.
  if(skip.has(id)||blocked(pts))return
  const historic=footprints.oldTown?.(x,z,y)??false
  if(historic){
    layout=null
    type=id%3===1?4:2
    const top=survey?survey[1]:y+3.36*n
    n=Math.min(6,Math.max(3,Math.round((top-61)/3.42)))
    y=Math.min(62,y);survey=[y,Math.max(69,Math.min(83,top)),n]
  }
  if(isModern)type=r()<.5?3:5
  const close=d<95
  const faceted=d<365&&(type===3||type===5||type===1||n>7)||d<183
  const variations=rng(192357*(id+53))
  const contemporary=isModern||type===3||type===5
  const gallery=contemporary?1.56:type===1?1.12:.76
  let slabTone=variations()<.26?0xffedd1:0xfff7ef
  // Intersect the offset planes at the outside of each return. A cap
  // on the mitre keeps sharp historic corners inside the street reserve.
  const offset=pts.map((p,j)=>{
    const prev=pts[(j+pts.length-1)%pts.length],next=pts[(j+1)%pts.length]
    const a=p.clone().sub(prev).normalize(),b=next.clone().sub(p).normalize()
    const s=1/max(.69,1+a.dot(b))
    return new T.Vector2(-(a.y+b.y)*s,(a.x+b.x)*s)
  })
  const geo=zone(x,z),base=tint(choose(r,activeShades),.96+r()*.31)
  const awning=choose(r,[0xe7cbab,0xb54e36,0xbbbeaf,0xdcb180,0xa44632,0xfffbef])
  const height=survey?(survey[1]-y)/n:n>12?3.07:3.23+r()*.33,top=y+n*height
  if(layout){
    let [x,z,w,d,angle,nearS,dist]=layout
    roofs.push({x,y:top,z,w,d,angle,nearS,dist})
    upperHouse(geo,layout,top,n,type,id)
  }
  const landing=tint(base,1.16)
  const ledge=tint(slabTone,1.12)
  const dark=tint(base,.42)
  let roofColor=col(choose(r,activeRoofs))
  if(!isModern&&(n>9||type===3))roofColor=col(0xcdc8c0)
  if(!isModern&&historic)roofColor=col(choose(variations,[0xb57659,0xb2553a,0xcc8261,0xba6f4b,0xe7a87e]))
  plate(geo.stone,pts,top,roofColor)
  for(let k=0;k<pts.length;k++){
   let a=pts[k],b=pts[(k+1)%pts.length],w=a.distanceTo(b)
   if(w<.05)continue
   const dx=(b.x-a.x)/w,dz=(b.y-a.y)/w
   // Polygon winding in X/Z is clockwise. Left normal is the outside.
   const p=(u,h,o=0)=>vec(a.x+dx*u-dz*o,h,a.y+dz*u+dx*o)
   const face=(g,lo,hi,bot,cap,offset,color)=>g.quad(p(lo,bot,offset),p(hi,bot,offset),p(hi,cap,offset),p(lo,cap,offset),color)
   const shade=tint(base,.72)
   const u0=round(r()*20),cols=max(1,round(w/(type===0?3.23:3.65))),v0=type*80
   if(w>1.95){
    const lower=Math.min(6,Math.max(0,Math.floor((y-1.7)/height)))
    geo.skin.quad(p(0,y-lower*height),p(w,y-lower*height),p(w,top),p(0,top),0xffffff,u0,v0,u0+cols,v0+n+lower,[shade,shade,base,base])
    if(lower*height<28)face(geo.stone,0,w,y-31,y-lower*height,0,dark)
   }else face(geo.stone,0,w,y-32,top,0,base)
   if(d>375||w<1.0)continue
   face(geo.stone,0,w,top-.48,top+.56,.026,landing)
   const expand=(j,h,d)=>vec(pts[j].x+offset[j].x*d,h,pts[j].y+offset[j].y*d)
   const ribbon=(h,depth,thick,c)=>{
    let j=(k+1)%pts.length
    const left=expand(k,h,depth),right=expand(j,h,depth)
    const underL=expand(k,h-thick,depth),underR=expand(j,h-thick,depth)
    const batch=geo.crown
    batch.quad(underL,underR,right,left,c)
    batch.quad(left,right,p(w,h),p(0,h),0xe9dfca)
    if(d<166||n>10)batch.quad(underR,underL,p(0,h-thick),p(w,h-thick),dark)
   }
   if(faceted)ribbon(top+.046,contemporary?1.52:.66,.38,ledge)
   if(historic)continue
   if(!close&&faceted){
    const skyline=n>7||contemporary
    const railTone=variations()<.4?0x7e8f90:0xf6ead4
    if(w>2.12)for(let j=1;j<n;j++){
     const level=y+height*j
     if(!skyline&&(j===1||j%3!==0&&type===4))continue
     const depth=(j>n-3&&contemporary?gallery+.28:gallery)
     ribbon(level,depth,skyline?.32:.23,ledge)
     if(d<195||n>12){
      const jj=(k+1)%pts.length
      geo.crown.quad(expand(k,level+.84,depth-.06),expand(jj,level+.84,depth-.06),expand(jj,level+1.033,depth-.06),expand(k,level+1.033,depth-.06),railTone)
      if(w>5&&variations()<.43){
       let area=min(w*.87,1.98+variations()*6.6),left=(w-area)*variations()
       geo.crown.quad(p(left,level+height-.24),p(left+area,level+height-.24),p(left+area,level+height-.85,depth+.44),p(left,level+height-.85,depth+.44),variations()<.23?awning:0xfeefd9)
      }
     }
    }
   }
   if(!close||w<3)continue
   geo.trim.quad(p(0,top+.52),p(w,top+.52),p(w,top+.52,.3),p(0,top+.52,.3),0xf6e9d3)
   const near=d<47
   const railing=type===3||type===5?0x75939e:0x51545a
   const depth=type===3?1.54:type===5?1.25:.91
   const orientation=Math.atan2(-dz,dx)
   const slab=(bot,width,thick,color)=>{
    geo.trim.quad(p(0,bot),p(w,bot),p(w,bot,width),p(0,bot,width),color)
    face(geo.trim,0,w,bot-thick,bot,width,landing)
    geo.trim.quad(p(0,bot-thick,width),p(w,bot-thick,width),p(w,bot-thick),p(0,bot-thick),dark)
   }
   for(let j=1;j<n;j++){
    let bot=y+j*height
    if(type===2&&j%2===1||type===4&&j<2)continue
    slab(bot,depth,.205,0xdacec1)
    face(geo.trim,0,w,bot+.88,bot+.96,depth-.07,railing)
    if(type===3||type===5)face(geo.trim,0,w,bot+.11,bot+.8,depth-.11,tint(railing,.68+r()*.15))
    const stride=near?1.55:3
    for(let i=0;i<=w;i+=stride){
     face(geo.trim,i,min(i+.043,w),bot,bot+.94,depth-.08,railing)
    }
    if(near&&r()<.64){
     let width=min(w,2+5*r()),left=r()*(w-width)
     geo.trim.quad(p(left,bot+height-.19),p(left+width,bot+height-.19),p(left+width,bot+height-.77,depth+.42),p(left,bot+height-.77,depth+.42),awning)
     face(geo.trim,left,left+width,bot+height-.93,bot+height-.77,depth+.42,tint(awning,.7))
    }
    if(r()<.56&&w>3.4){
     const i=r()*(w-2)
     const rose=r()<.37
     face(geo.trim,i,i+1.77,bot+.38,bot+.84,depth+.03,plantR()<.28?0xba8161:0xd2baa0)
     if(near||j%4===0){
       for(let v=0;v<3;v++)shrub(geo.trim,p(i+.32+v*.58,bot+.93+plantR()*.19,depth+.05),.44,.27+plantR()*.35,.38,rose&&plantR()<.38?0xc22b55:plantR()<.57?0x435524:0x334628,plantR)
     }else face(geo.trim,i-.15,i+1.92,bot+.84,bot+1.11,depth+.09,rose?0x942a48:0x40512e)
    }
    if(d<47&&w>4&&j<14&&r()<.73)perches.push({from:p(.6,bot,depth-.4),to:p(w-.55,bot,depth-.4),orientation})
   }
  }
  if(d<260&&!layout&&Math.abs(T.ShapeUtils.area(pts))>100){
   let p=vec(x,top+.85,z)
   geo.stone.box(p,3+r()*3,1.7,2+r()*3,0xaaa49b)
   if(r()<.43)geo.stone.pole(p.clone().add(vec(.5,1.62,.1)),.058,4.4,0x797775,4)
  }
 }
 for(let [i,b] of footprints.buildings.entries())building(b,b[6]||null,b[5]||null,i)
 // Surveyed outer districts from Cap-d'Ail to Roquebrune. Window frequency
 // stays in physical units. Small villas get clay hips around a recessed roof.
 const outer=new Map(),hillR=rng(2386)
 for(let [lo,hi,n,coords] of footprints.blocks??[]){
  const points=footprintPts(coords),s=points.length
  if(s<3)continue
  let x=0,z=0
  for(const q of points){x+=q.x;z+=q.y}
  x/=s;z/=s
  const key=floor(x/1200)+','+floor(z/1200)
  if(!outer.has(key))outer.set(key,{skin:new Batch,roof:new Batch})
  const b=outer.get(key)
  const c=tint(choose(hillR,activeShades),.95+hillR()*.29),low=tint(c,.42)
  const course=(hi-lo)/n,steps=min(6,round(14/max(2.8,course))),foot=lo-steps*course
  const style=isModern?(hillR()<.5?3:5):(n>7?choose(hillR,[1,3,3,5]):choose(hillR,[0,1,2,4]))
  const slope=!isModern&&s<8&&n<6&&hillR()<.87
  const tile=slope?tint(choose(hillR,[0x994f32,0x9d6544,0x995b40,0xb46743,0xb97250]),.87+hillR()*.42):col(choose(hillR,activeRoofs))
  const cap=slope?points.map(p=>new T.Vector2(.47*p.x+.53*x,.47*p.y+.53*z)):points
  const top=hi+(slope?1.23:0)
  plate(b.roof,cap,top,tile)
  for(let k=0;k<s;k++){
   const j=(k+1)%s,a=points[k],d=points[j],u=floor(hillR()*15),v=style*80
   const count=max(1,round(a.distanceTo(d)/3.18))
   const left=vec(a.x,hi,a.y),right=vec(d.x,hi,d.y)
   b.skin.quad(vec(a.x,foot,a.y),vec(d.x,foot,d.y),right,left,c,u,v,u+count,v+n+steps,[low,low,c,c])
   if(slope)b.roof.quad(left,right,vec(cap[j].x,top,cap[j].y),vec(cap[k].x,top,cap[k].y),tile)
  }
 }
 for(let b of outer.values()){
  const a=b.skin.mesh(rootG,wall,false,false,'Beausoleil · street walls')
  const h=b.roof.mesh(rootG,roof,false,false,'Riviera roofscape')
  if(a)a.layers.set(1)
  if(h)h.layers.set(1)
 }
 const beds=[]
 hills(rootG,maps,beds)
 // Layered Albert I facades where race installations obscure the footprint map.
 function infill(s,d,w,depth,floors,type){
  const p=sample(s),a=[]
  for(let [x,y]of [[-1,0],[1,0],[1,1],[-1,1]]){let pt=at(p,d+Math.sign(d)*depth*y,0,x*w*.5);a.push(pt.x,pt.z)}
  const pt=at(p,d+Math.sign(d)*depth*.5)
  building([p.y-.26,floors,type,Math.abs(d),a],[pt.x,pt.z,w-2,depth-2,Math.atan2(-Math.sign(d)*p.rx,-Math.sign(d)*p.rz),p.s,Math.abs(d)+depth*.5])
 }
 for(const args of infills)infill(...args)
 const trimGroups=[]
 for(const {skin,stone,trim:tr,crown} of zones.values()){
  const pent=crown.mesh(rootG,roof,true,true,'Cantilevered galleries & penthouses')
  if(pent)pent.layers.set(1)
  skin.mesh(rootG,wall,true,true,'Monégasque facades')
  stone.mesh(rootG,roof,true,true,'Terraced roofs')
  const obj=tr.mesh(rootG,trim,true,true,'Loggias, awnings & cornices')
  if(obj)trimGroups.push(obj)
 }
 return {root:rootG,facade:wall,perches,roofs,beds,patrons:[],update({camera,sim,cars}){
    for(let obj of trimGroups){
      const sphere=obj.geometry.boundingSphere
      obj.visible=camera.position.distanceTo(sphere.center)<sphere.radius+412
    }
 }}
}
