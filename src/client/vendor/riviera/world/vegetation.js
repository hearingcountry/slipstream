// The stone pines along Albert I are open underneath. Their crowns grow in
// tiers from crooked scaffold branches. Separate meshes carry the smaller
// needle tufts and leaves, so light gets through gaps as the camera passes.
import * as T from 'three'
import {Batch,at,pos,vec,root,rng,tint,col,drawTex,lambert} from './mesh.js'
import {sample,L} from '../track.js'
import {footprints} from './footprints.js'
import {sunDir} from './lighting.js'

const {cos,sin,sqrt,abs,min,max,floor,PI}=Math
const turn=2.3999632297, tau=PI*2
const pick=(r,list)=>list[floor(r()*list.length)]
const radial=(a,w,h=0)=>vec(w*cos(a),h,w*sin(a))
const up=vec(0,1,0)
const rgb=(v,r=1,g=1,b=1)=>'rgb('+floor(v*r)+','+floor(v*g)+','+floor(v*b)+')'
function line(c,x0,y0,x1,y1,width,color) {
 c.strokeStyle=color;c.lineWidth=width
 c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()
}
function bark(){
 const r=rng(60084)
 const map=drawTex(1024,768,(c,w,h)=>{
   c.fillStyle='#856756';c.fillRect(0,0,512,h)
   // Irregular scaly plates, cool lichen, warm fissures. The two barks
   // share an atlas and repeat vertically with different physical lengths.
   for(let j=0;j<1250;j++){
     const x=r()*512,y=r()*h-47,d=5+24*r(),l=16+49*r()
     c.fillStyle=rgb(91+92*r(),1,.898,.783)
     c.beginPath();c.moveTo(x,y)
     c.lineTo(x+d*.91,y+l*.1);c.lineTo(x+d,y+l*.63);c.lineTo(x+d*.57,y+l)
     c.lineTo(x+d*.14,y+l*.88);c.lineTo(x-2,y+l*.34);c.closePath();c.fill()
     line(c,x,y+4,x+1,y+l*.51,1+r()*2,'#422e24ae')
     line(c,x+3,y+l*.26,x+4,y+l*.8,1+r(),'#ffefd89a')
   }
   for(let i=0;i<24000;i++) {
     const x=r()*512,y=r()*h
     c.fillStyle=r()<.52?'#31241f37':'#edddb93d'
     c.fillRect(x,y,.4+4*r()**2,1+10*r()**2)
   }
   c.fillStyle='#594333';c.fillRect(512,0,512,h)
   for(let j=-2;j<=19;j++)for(let i=0;i<=11;i++){
     const x=512+i*51-25*(j&1),y=j*43
     const b=105+59*r(),a=8*r()
     c.fillStyle=rgb(b,.93,.811,.653)
     c.beginPath();c.moveTo(x,y-34);c.lineTo(x+24,y+a)
     c.lineTo(x+5,y+39);c.lineTo(x-19,y+a);c.fill()
     c.fillStyle=rgb(b+42,1,.863,.687)
     c.beginPath();c.moveTo(x,y-24);c.lineTo(x+23,y+a);c.lineTo(x+2,y+10+a)
     c.lineTo(x-18,y+a);c.fill()
     for(let k=0;k<12;k++) {
       const u=r()*36-18
       line(c,x+u,y+2+a,x+u*.63,y+18+a-r()*6,.5+1.73*r(),r()<.5?'#291b113e':'#f2d2a33a')
     }
   }
 })
 map.anisotropy=2
 return map
}

// Four original branchlet masks. The marks grow from the petiole at the
// bottom of each tile. Needles are almost neutral here, colour comes from
// the individual tree, branch exposure and the light on its outer shoots.
function shoots(){
 const r=rng(714092)
 const map=drawTex(1024,1024,(c,w,h)=>{
  for(let tile=0;tile<4;tile++){
    const sparse=tile===1,vertical=tile===2,leaves=tile===3
    c.save();c.translate((tile&1)*512,(1-(tile>>1))*512)
    c.beginPath();c.rect(3,3,506,506);c.clip()
    const bundles=[]
    const count=sparse?21:vertical?52:leaves?67:71
    for(let i=0;i<count;i++){
      const f=(i+.6)/count,t=turn*i+.37*r()
      let x=256+sqrt(f)*180*cos(t),y=254+sqrt(f)*165*sin(t)
      if(vertical){
        y=93+f*353
        x=253+sin(t)*(51+136*f**.7)*(.49+.51*r())+22*cos(f*6)
      }else if(sparse)y+=abs(x-256)*.216-5
      const a=Math.atan2(y-510,x-256)+.21*(r()-.5)
      const rootX=256+(x-256)*.514,rootY=312+(y-278)*.51
      if(vertical||r()<.091)line(c,249+27*r(),442+r()*32,rootX,rootY,2,'#776546')
      line(c,rootX,rootY,x,y,2+r()*4,rgb(103+48*r(),1,.953,.759))
      bundles.push({x,y,a,v:201+r()*42-62*y/520})
    }
    bundles.sort((a,b)=>b.y-a.y)
    for(const {x,y,a,v} of bundles){
      for(let k=0;k<(vertical?15:13);k++){
        const t=a+(r()-.5)*(vertical?1.58:3.98)
        const d=(vertical?23:29)+r()*38
        const tx=x+cos(t)*d,ty=y+sin(t)*d
        const val=v*(.688+.42*r())
        line(c,x,y,tx,ty,2.4+4.3*r(),rgb(val*.77,1,1,.932))
        if(leaves){
          for(let j=0;j<13;j++){
            const u=t+(r()-.5)*2.52,q=r()*.72+.3
            const u0=x+(tx-x)*q,v0=y+(ty-y)*q
            const l=6+11*r(),w=2+4*r()
            c.beginPath();c.ellipse(u0+8*cos(u),v0+8*sin(u),l,w,u,0,tau)
            c.fillStyle=rgb(min(252,val*(.68+.73*r())),1,1,.923);c.fill()
            if(j%3===0)line(c,u0,v0,u0+cos(u)*l*1.41,v0+sin(u)*l*1.41,1.16,'#fff19791')
          }
        }else{
          const width=vertical?3.85:sparse?1.589:2.11
          for(let pass=0;pass<2;pass++){
            c.beginPath()
            for(let j=0;j<13;j++){
              const u=t+(r()-.5)*(vertical?1.11:2.93),q=r()*.67+.33
              const u0=x+(tx-x)*q,v0=y+(ty-y)*q,w=width*(.3+.83*r())
              const l=vertical?10+19*r():11+26*r()
              c.moveTo(u0-sin(u)*w,v0+cos(u)*w);c.lineTo(u0+w*sin(u),v0-w*cos(u))
              c.lineTo(u0+l*cos(u),v0+l*sin(u));c.closePath()
            }
            c.fillStyle=rgb(min(255,val*(pass?.918+.42*r():.79+.29*r())),1,1,.951);c.fill()
          }
        }
      }
    }
    c.restore()
  }
 },false)
 map.anisotropy=2
 return map
}

// Pinnate date-palm fronds. A separate arched surface is generated on
// either side of the spine, with uneven spacing and occasional broken tips.
function frond(){
 const r=rng(9124)
 const map=drawTex(512,1024,(c,w,h)=>{
   for(let j=0;j<118;j++){
     const f=(j+r()*.7)/119,y=h*(.929-f*.874)
     const span=sin(f**.725*PI)**.62
     for(const side of [-1,1]){
       if(r()<.045)continue
       const mid=w*.5
       const dx=side*(15+span*(172+r()*51))*(r()<.05?.63:1)
       const dy=-28-107*f-32*r()+28*sin(f*14+side)
       const depth=11+8.5*r(),kink=7*r()-3
       c.beginPath();c.moveTo(mid,y+depth*.5)
       c.quadraticCurveTo(mid+dx*.52,y+dy*.63+kink+depth*.65,mid+dx,y+dy)
       c.quadraticCurveTo(mid+dx*.56,y+dy*.68+kink-depth*.39,mid,y-depth*.5)
       c.fillStyle=rgb(131+122*r(),1,1,.939);c.fill()
       c.beginPath();c.moveTo(mid,y)
       c.quadraticCurveTo(mid+dx*.55,y+dy*.64+kink,mid+dx,y+dy)
       c.strokeStyle='#fff8c568';c.lineWidth=1.8;c.stroke()
     }
   }
   c.fillStyle='#f8d884';c.beginPath();c.moveTo(242,h);c.lineTo(256,21);c.lineTo(269,h);c.fill()
   line(c,249,h,256,82,4,'#bd9a61')
 },false)
 map.anisotropy=2
 return map
}

function canopy(map,clock,palm=false){
 const m=lambert({map,side:T.DoubleSide,alphaTest:palm?.34:.352,alphaToCoverage:true})
 const depth=new T.MeshDepthMaterial({map,alphaTest:m.alphaTest,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
 const flex=s=>{
   s.uniforms.branchTime=clock
   s.vertexShader='uniform float branchTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     float wavePhase=position.x*.316+position.z*.237;
     float wind=sin(branchTime*1.43+wavePhase)+.41*sin(branchTime*3.11+wavePhase*2.13);
     float tremble=sin(branchTime*3.93+2.77*position.z+position.x*2.34);
     float mobility=${palm?'uv.y*uv.y':'fract(uv.y*2.)'};
     transformed+=vec3(${palm?'.146':'.052'}*wind,${palm?'.091':'.022'}*tremble,.034*wind)*mobility;
   `)
 }
 depth.onBeforeCompile=flex
 m.userData.branchDepth=depth
 depth.customProgramCacheKey=()=>palm?'palm-depth-4':'pine-depth-4'
 m.onBeforeCompile=s=>{
   flex(s);s.uniforms.townSun={value:sunDir}
   s.fragmentShader='uniform vec3 townSun;\n'+s.fragmentShader.replace('#include <normal_fragment_begin>',`
     #include <normal_fragment_begin>
     normal=normalize(normal*faceDirection+mat3(viewMatrix)*vec3(0.,${palm?'.065':'.29'},0.));
   `).replace('#include <opaque_fragment>',`
     vec3 toSun=mat3(viewMatrix)*townSun;
     vec3 toEye=normalize(vViewPosition);
     float transmission=pow(max(0.,dot(-toEye,toSun)),3.7);
     float sides=1.-abs(dot(toEye,normal));
     float warm=max(0.,dot(normal,toSun));
     // Tight foliage retains a green bounce under the canopy. Back-light
     // warms individual fine leaves at the edge of the sunlit crown.
     outgoingLight+=diffuseColor.rgb*(vec3(.224,.241,.139)+vec3(.084,.078,.043)*sides);
     outgoingLight+=diffuseColor.rgb*vec3(1.21,.965,.438)*(.117*warm+.56*transmission);
     #include <opaque_fragment>
   `)
 }
 m.customProgramCacheKey=()=>palm?'canary-palm-4':'umbrella-pine-4'
 return m
}

// A transported cross section carries the bark texture around each change
// of direction. The UV seam has matching vertex normals.
function woodTube(batch,points,radii,tone,n,r,palm=false){
 const start=batch.pos.length/3,phase=r()*tau
 let prev,axis,v=r()*.78,ref
 for(let j=0;j<points.length;j++){
   const p=points[j],radius=radii[j]
   const dir=vec().subVectors(points[min(j+1,points.length-1)],points[max(0,j-1)]).normalize()
   if(!ref)ref=abs(dir.x)>.88?vec(0,0,1):vec(1,0,0)
   axis=vec().crossVectors(dir,ref).normalize()
   ref=vec().crossVectors(axis,dir).normalize()
   if(prev)v+=p.distanceTo(prev)/max(palm?1.69:.93,6.74*radius)
   const pigment=col(tone),falloff=1-.184*j/points.length
   for(let i=0;i<=n;i++){
     const t=tau*i/n+phase,a=t+.035*j
     const rr=radius*(1+.052*cos(5*t)+.035*sin(9*t+2.1*j))
     const normal=ref.clone().multiplyScalar(cos(a)).addScaledVector(axis,sin(a))
     batch.pos.push(p.x+normal.x*rr,p.y+normal.y*rr,p.z+normal.z*rr)
     batch.normal.push(normal.x,normal.y,normal.z)
     batch.uv.push((palm?.513:.014)+i/n*.472,v)
     const value=falloff*(.965+.079*sin(a*6.0+j*.73))
     batch.color.push(value*pigment.r,value*pigment.g,value*pigment.b)
     if(j&&i){
       const k=start+j*(n+1)+i
       batch.index.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
     }
   }
   prev=p
 }
}

function cluster(batch,point,parent,w,h,az,tilt,color,tile,tip=1.13,fold=false){
 const x=radial(az,w),y=radial(az+PI*.5,h*cos(tilt),h*sin(tilt))
 const a=point.clone().sub(x).sub(y),b=point.clone().add(x).sub(y)
 const c=point.clone().add(x).add(y),d=point.clone().sub(x).add(y)
 const u=.5*(tile&1)+.002,v=.5*(tile>>1)+.002,k=batch.normal.length
 const low=tint(color,.61),high=tint(color,tip)
 batch.quad(a,b,c,d,color,u,v,u+.496,v+.496,[low,low,high,high])
 const q=vec()
 for(const [i,p] of [a,b,c,d].entries()){
   q.subVectors(p,parent);q.y*=1.31;q.normalize()
   batch.normal[k+i*3]=q.x;batch.normal[k+i*3+1]=q.y;batch.normal[k+i*3+2]=q.z
 }
 if(fold){
   // Bend the centre away from the supporting branch. Each terminal tuft
   // has depth even when seen from an acute angle at road level.
   const center=k/3+4
   const plane=vec().crossVectors(x,y).normalize()
   q.subVectors(point,parent).normalize()
   const l=max(w,h)*(plane.dot(q)>0?.578:-.578)
   batch.pos.push(point.x+plane.x*l,point.y+plane.y*l,point.z+plane.z*l)
   batch.normal.push(q.x,q.y,q.z);batch.color.push(color.r,color.g,color.b)
   batch.uv.push(u+.248,v+.248)
   batch.index.length-=6
   for(let i=0;i<4;i++)batch.index.push(center-4+i,center-4+(i+1)%4,center)
 }
}

function twig(batch,a,b,r,tone) {
 const delta=vec().subVectors(b,a).normalize()
 const side=vec().crossVectors(delta,abs(delta.y)>.89?vec(1,0,0):up).normalize()
 const edge=(v,t)=>v.clone().addScaledVector(side,r*t)
 batch.quad(edge(a,-1),edge(a,1),edge(b,.46),edge(b,-.46),tone,.1,.213,.133,.611)
}

function bough(batch,a,b,c,d,r,tone,random){
 const points=[a],radii=[r]
 const curve=new T.CatmullRomCurve3([a,b,c,d])
 const n=a.distanceToSquared(d)>13?8:5
 for(let i=1;i<=n;i++){
   const t=i/n
   points.push(curve.getPoint(t))
   radii.push(r*(1-.924*t)**.806)
 }
 woodTube(batch,points,radii,tone,5,random)
}

const pineColors=[0x7f893e,0x738239,0x727d36,0x697e37,0x797c39,0x6b7d3a]
const cypColors=[0x5e824f,0x6e8544,0x526d3c]
const palms=[0x628030,0x82a03f,0x6a8231,0x639349,0x7f902e]

function pine(z,p,H,R,detail,r,cypress=false){
 const {wood,pine}=z
 const spin=r()*tau, radius=H*(cypress?.012:.0128+r()*.0062)
 const origin=p.clone().addScaledVector(up,-min(H*.23,1.34))
 const lean=radial(spin,H*(.011+.03*r()))
 const center=p.clone().addScaledVector(up,H*(cypress?.549:.817)).addScaledVector(lean,cypress?.24:1)
 const color=pick(r,cypress?cypColors:pineColors),trunk=tint(0xe2d4bf,.812+r()*.238)
 // Evergreen oak and mastic in a thicket. The leafy outer sprays are
 // curved around a central mass, shading the twig except on the rim.
 if(detail===3){
   woodTube(wood,[origin,center],[radius*1.53,radius*.31],trunk,4,r)
   const high=H*(cypress?.83:.69), y=H*(cypress?.48:.355)
   const color=tint(pick(r,[0x587137,0x60783f,0x496734,0x4c642a,0x476043,0x4a5b26,0x5c6b30]),.67+.53*r())
   const pivot=p.clone().addScaledVector(up,high).add(lean)
   const a0=spin,bend=r()*.178+.51
   for(let j=0;j<17;j++){
    const t=(j+.77)/(17.8),v=2*t-1
    const a=a0+turn*j,reach=R*(.46+.48*r())*sqrt(1-v*v)
    const pt=pivot.clone().add(radial(a,reach,y*v*(.53+.28*r())))
    const w=R*(bend-.1+r()*.23),h=y*(.54+r()*.21)
    const tone=tint(color,(.44+.79*t)*(.777+.49*r()))
    if(j%3===0)twig(wood,p.clone().addScaledVector(up,H*.31),pt,radius*.48,trunk)
    cluster(pine,pt,pivot,w,h,a+PI*.5,.98+.7*r(),tone,j%5===1?0:3,1.59,true)
    if(j%3===1)cluster(pine,pt,pivot,w*.98,h*1.23,a+r()*.49,r()*.63,tone,3,1.25,true)
   }
   return
 }
 if(!detail){
   woodTube(wood,[origin,center],[radius*1.14,radius*.29],trunk,3,r)
   const h=H*(cypress?.446:.233)
   for(let i=0;i<4;i++){
     const a=spin+i*turn
     const pt=center.clone().add(radial(a,R*.148,h*(.16*i-.31)))
     cluster(pine,pt,center,R*1.04,h,a,i===3&&!cypress?.25:1.47,tint(color,.725+.17*i),cypress?2:0)
   }
   return
 }
 if(cypress){
   woodTube(wood,[origin,center],[radius*1.48,radius*.43],trunk,5,r)
   for(let j=0;j<18;j++){
     const t=j/18,f=.148+.812*t
     const crown=p.clone().addScaledVector(up,H*f).addScaledVector(lean,.34*t)
     const a=spin+j*turn,w=R*(.12+sin(.82+t*2.23)*.83)
     const pt=crown.clone().add(radial(a,w*.38,H*.022*(r()-.5)))
     cluster(pine,pt,crown,w*1.08,H*(.156-.062*t),a+PI*.5,1.35,tint(color,.74+.47*t+.33*r()),2)
   }
   return
 }
 const hero=detail===2
 const hinge=(f,s)=>
   p.clone().addScaledVector(up,H*f).addScaledVector(lean,s).add(radial(spin+.5*PI,H*.007*sin(11*f)))
 const base=hinge(.025,0),first=hinge(.319,.301),cross=hinge(.462,.67),high=hinge(.644,1.112),top=hinge(.824,.948)
 if(hero){
   woodTube(wood,[origin,base,first,cross,high,top],
     [radius*1.18,radius*1.116,radius*.83,radius*.722,radius*.491,radius*.11],trunk,11,r)
   for(let k=0;k<4;k++){
     const a=spin+1.53*k,root=base.clone().add(radial(a,.131,-.026))
     const end=base.clone().add(radial(a,radius*2.11,-.308))
     woodTube(wood,[root.clone().addScaledVector(up,radius*1.77),end],[radius*.591,radius*.201],trunk,4,r)
   }
 }else woodTube(wood,[origin,first,high,top],[radius*1.26,radius*.91,radius*.49,radius*.129],trunk,5,r)
 const n=hero?15+floor(r()*3):7
 const flatten=.9+r()*.282
 for(let j=0;j<n;j++){
   const t=(j+.53)/n,a=spin+turn*j+(r()-.5)*.59
   const f=sqrt(t),reach=R*f*(.756+.193*r())
   const low=hero&&j>n-(spin>3?4:3),Hv=low?.811:.861
   const height=H*(Hv-.088*f*f*flatten+.057*(r()-.55))
   const end=p.clone().addScaledVector(lean,.96).add(radial(a,reach,height))
   const stem=low?first.clone().lerp(cross,.27+.73*r()):f>.34?cross.clone().lerp(high,r()):high.clone().lerp(top,r()*.81)
   const sweep=R*(r()-.5)*.286
   const u=stem.clone().lerp(end,.364).add(radial(a+PI*.5,sweep,H*(r()-.711)*.137))
   const v=stem.clone().lerp(end,.748).add(radial(a+PI*.5,.41*sweep+R*.192*(r()-.5),-H*(.032+.044*r())))
   u.y=max(u.y,stem.y+.024*H)
   v.y=max(v.y,u.y+.047*H)
   const tintBark=tint(trunk,.65+.35*r()),rr=radius*(.286+.223*f)
   if(hero){
     bough(wood,stem,u,v,end,rr,tintBark,r)
   }
   else woodTube(wood,[stem,v,end],[rr,rr*.62,rr*.18],tintBark,3,r)
   const size=R*(hero?.226+.112*r():.362+.106*r())*(low?.891:1)
   const shade=.59+(height/H-.67)*1.429+.181*r()
   // A dense, slightly flattened underside, a broken edge and an irregular
   // collection of upward growing tips. Every lobe is anchored to a bough.
   for(let i=0;i<(hero?4:3);i++){
     const az=a+turn*i
     const tilt=i===0?.275+.153*r():1.126+.743*r()
     cluster(pine,end.clone().add(radial(az,.16*size,-.112*size)),end,
       size*1.06,size*(i===0?.969:.773),az,tilt,tint(color,shade*(.625+.18*r())),0)
   }
   const m=hero?5:3
   for(let k=0;k<m;k++){
     const b=a+turn*k+(r()-.5)*.61
     const lift=size*(-.102+.738*r()),extent=size*(.395+.533*r())
     const pt=end.clone().add(radial(b,extent,lift))
     const w=size*(hero?.452+.292*r():.648+.266*r()),h=w*(.671+.314*r())
     const light=tint(color,shade*(.907+.58*r()+.483*lift/size))
     if(hero&&k<3){
       const joint=k===0?u.clone().lerp(v,.51):v
       const toe=pt.clone().addScaledVector(up,-h*.13)
       const fork=joint.clone().lerp(toe,.657).add(radial(b+.927,w*.198,-.146*h))
       woodTube(wood,[joint,fork,toe],[rr*.453,rr*.211,rr*.058],tint(trunk,.75),3,r)
     }else if(hero)twig(wood,end,pt,rr*.175,trunk)
     cluster(pine,pt,end,w,h,b+1.37,.879+r()*.786,light,k%4===3?1:0,1.267,hero)
     if(hero){
       const flank=pt.clone().add(radial(b+.39,w*.107,-h*.064))
       cluster(pine,flank,end,w*.879,h*.924,b+.14,.916+r()*.679,tint(light,.946),0,1.311,true)
       for(let m=0;m<3;m++){
         const tipAngle=b+turn*m,up=m===0?.461:.581*r()-.168
         const tips=pt.clone().add(radial(tipAngle,w*(.223+.247*r()),h*up))
         cluster(pine,tips,pt,w*.539,h*.61,tipAngle+1.195+r(),.831+r()*.916,tint(light,1.018+.334*r()),1,1.289,true)
         if(!m)cluster(pine,tips,pt,w*.487,h*.524,tipAngle+.283,.977,tint(light,1.011),1,1.217)
         twig(wood,pt,tips,.0088,trunk)
       }
     }
   }
 }
}

function palm(z,p,H,scale,r,rich=false) {
 const {wood,leaf}=z
 const spin=r()*tau,slope=radial(spin,min(H*(.031+.059*r()),.89))
 const trunk=t=>p.clone().addScaledVector(up,H*t).addScaledVector(slope,.67*t+.33*t*t).add(radial(spin+1.44,sin(t*3.6)*.114))
 const center=trunk(1),radius=scale*(.183+r()*.101)
 const bark=tint(0xe4d2bd,.932+r()*.312)
 woodTube(wood,[-.18,.004,.12,.46,.8,.91,1].map(trunk),
   [1.31,1.28,1.038,.957,.988,1.159,1.09].map(k=>k*radius),bark,rich?11:7,r,true)
 if(rich){
   for(let i=0;i<28;i++){
     const t=.901+.012*floor(i/4),a=spin+i*turn
     const base=trunk(t).add(radial(a,.91*radius))
     const tip=trunk(t).add(radial(a,radius*(1.47+r()*.381),.116+r()*.105))
     woodTube(wood,[base,tip],[radius*.36,radius*.176],tint(bark,.633+.34*r()),4,r,true)
   }
 }
 const n=rich?49:24
 for(let j=0;j<n;j++){
   const t=j/(n-1),a=spin+j*turn+.36*r()
   const length=scale*(2.137+1.761*sin(.26+t*2.81)+.646*r())
   const incline=1.461-t*1.947+.319*(r()-.5)
   const bend=.614+.597*sin(PI*t)+.436*r()
   const w=scale*(.428+.147*r()),kink=(r()-.5)*.736,twist=r()-.5
   const pigment=t>.907?pick(r,[0xa48448,0xb59857,0x756131]):pick(r,palms)
   const steps=rich?7:4
   const edge=(i,d)=>{
     const f=i/steps,theta=incline-bend*f
     const lateral=kink*f*f,dx=length*(sin(incline)-sin(theta))/bend
     const dy=length*(cos(theta)-cos(incline))/bend-.54*t*t
     const pt=center.clone().add(radial(a,dx,dy)).add(radial(a+PI*.5,lateral))
     const rise=twist*d*f+.195*abs(d)
     const side=radial(a+PI*.5,d*w*cos(rise)).add(radial(a,w*sin(theta)*rise,-w*cos(theta)*rise))
     return pt.add(side)
   }
   let bottom=tint(pigment,.62+.16*r())
   for(let i=0;i<steps;i++){
     const f=(i+1)/steps
     const top=tint(pigment,.825+f*.693+.165*r())
     const segments=rich?2:1
     for(let j=0;j<segments;j++){
       const lo=j*2/segments-1,hi=(j+1)*2/segments-1
       leaf.quad(edge(i,lo),edge(i,hi),edge(i+1,hi),edge(i+1,lo),pigment,
         j/segments,i/steps,(j+1)/segments,f,[bottom,bottom,top,top])
     }
     bottom=top
   }
   if(rich&&j%2===0){
     const origin=center.clone().addScaledVector(up,-.54*t*t)
     woodTube(wood,[origin,edge(1,0),edge(2,0)],[.037,.028,.016],tint(0xb8be77,.77+r()*.27),3,r)
   }
 }
}

function shrub(batch,base,width,height,r,flower=false,detail=true) {
 const center=base.clone().addScaledVector(up,height*.48)
 const color=pick(r,[0x678338,0x507431,0x6b8a38,0x628839,0x628239])
 const start=r()*tau
 for(let i=0;i<(detail?7:4);i++){
   const a=start+i*turn,off=height*(r()-.41)*.25
   const point=center.clone().add(radial(a,width*(.25+.241*r()),off))
   cluster(batch,point,center,width*(.817+.24*r()),height*.588,a+1.56,i===0?.33:.972+.621*r(),tint(color,.787+.633*r()),3,1.483)
 }
 if(flower)for(let i=0;i<(detail?8:3);i++){
   const a=i*turn+start,tip=center.clone().add(radial(a,width*(.53+.33*r()),height*(.073+.394*r())))
   const w=width*(.086+.092*r())
   for(let j=0;j<(detail?3:1);j++){
     const end=tip.clone().add(radial(a+turn*j,w*.719,w*(r()-.51)))
     cluster(batch,end,center,w,w*.875,a+1.21+j,.59+r(),tint(flower,.63+.71*r()),3,1.35)
   }
 }
}

function planterTree(z,base,type,r,scale=1) {
 const h=.721*scale,radius=.512*scale
 const colors=pick(r,[[0xbf784e,0xd58b60],[0xdebc8e,0xf3dbbb],[0xd5cac0,0xf4eade]])
 const pot=z.pots
 const at=t=>base.clone().addScaledVector(up,h*t)
 woodTube(pot,[at(0),at(.068),at(.78),at(.953)],[.67,.72,.949,1].map(v=>v*radius),colors[0],9,r)
 pot.pole(at(.956),radius*1.021,h*.11,colors[1],9)
 pot.pole(at(1.017),radius*.889,h*.018,0x422f26,9)
 const site=at(1.013)
 if(type===0){
   pine(z,site,(2.74+1.86*r())*scale,.482*scale,1,r,true)
 }else if(type===1){
   palm(z,site,(1.953+r()*.809)*scale,.503*scale,r)
 }else{
   const k=site.clone().addScaledVector(up,1.037*scale)
   woodTube(z.wood,[site,k],[.072,.039],0xe7e9ce,5,r)
   for(let i=0;i<5;i++){
     const a=turn*i,to=k.clone().add(radial(a,scale*(.309+.31*r()),scale*(.23+.57*r())))
     woodTube(z.wood,[k,to],[.035,.018],0xeeecc7,3,r)
     for(let j=0;j<3;j++){
       const lobe=to.clone().add(radial(a+turn*j,.264*scale,.173*r()))
       cluster(z.pine,lobe,to,.572*scale,.488*scale,a+turn*j,1.24,tint(0x819550,.816+.43*r()),3,1.24,true)
     }
   }
 }
}

// The city supplies the centre and orientation of each usable roof. Keep
// the planting on the street side, away from the service block in the middle.
function roofGardens(roofs=[],zone,r) {
 let count=0
 for(const {x,y,z,w,d,angle,nearS,dist} of roofs){
   if(dist>60||(nearS>=420&&nearS<=1530)||w<3.1||d<2.15)continue
   const sx=cos(angle),sz=sin(angle)
   const place=(u,v)=>vec(x+u*sx+v*sz,y,z-u*sz+v*sx)
   const v=d*.5-min(.99,d*.21)
   const side=r()<.5?1:-1,corner=w>7.7&&d>3.8
   const length=min(w-(corner?2.925:.64),w*(.567+.381*r()))
   const start=(w-length-.49)*(corner?-.42*side:r()-.5)
   const center=place(start,v),z0=zone(center,true)
   const color=pick(r,[0xac855f,0xd9c9af,0x80685a,0xd0b1a1])
   z0.pots.box(center.clone().addScaledVector(up,.285),length,.57,.711,color,angle)
   z0.pots.box(center.clone().addScaledVector(up,.543),length+.102,.131,.813,tint(color,1.227),angle)
   z0.pots.box(center.clone().addScaledVector(up,.619),length-.103,.024,.657,0x3d3022,angle)
   const flowers=pick(r,[0xd83259,0xb61c5a,0xe66d7a,0xfbedd7])
   const rows=Math.ceil(length/1.1)
   for(let i=0;i<rows;i++){
     const u=start+length*((i+.5)/rows-.5)
     const site=place(u,v+(r()-.5)*.158).addScaledVector(up,.55)
     const cypress=i===0&&w>6.46&&r()<.364
     if(cypress)pine(z0,site,2.983+r()*1.88,.473+.251*r(),1,r,true)
     else shrub(z0.pine,site,.634+.273*r(),.83+.62*r(),r,r()<.616&&flowers,dist<31)
   }
   if(corner){
     const type=r()<.39?0:r()<.47?1:2
     planterTree(z0,place(side*(w*.5-1.23),v-.531),type,r,1.041)
     if(d>7.3){
       planterTree(z0,place(side*(w*.5-1.11),v-2.317),type===0?0:2,r,.797)
       if(w>13.83)planterTree(z0,place(-side*(w*.5-1.52),v-2.921),2,r)
     }
   }
   count++
 }
 return count
}

// At Maison des Glycines the long branches are pruned back from the iron
// gallery. Compress growth towards that wall and keep the over-road spread.
function galleryClearance(batch,offset,base,normal,limit){
 const p=batch.pos
 for(let i=offset;i<p.length;i+=3){
   const d=(base.x-p[i])*normal.rx+(base.z-p[i+2])*normal.rz
   if(d<.75)continue
   const cut=d-.75-(limit-.75)*Math.tanh((d-.75)/(limit-.75))
   p[i]+=normal.rx*cut
   p[i+2]+=normal.rz*cut
 }
}

/** own(helpers): plants of one particular city, after the surveyed trees. */
export function garden(scene,town={},{skip=()=>false,own=true}={}){
 const g=root(scene),sites=rng(81628),clock={value:0}
 const pineMaterial=canopy(shoots(),clock),palmMaterial=canopy(frond(),clock,true)
 const wood=lambert({map:bark(),side:T.DoubleSide}),pots=lambert()
 const zones=new Map(),groups=[]
 const nearRoute=Array.from({length:Math.ceil(L/8)},(_,i)=>sample(i*8))
 let trees=0,palmCount=0
 const cell=(p,near)=>{
   const size=near?230:760,key=(near?'a':'b')+floor(p.x/size)+' '+floor(p.z/size)
   if(!zones.has(key))zones.set(key,{wood:new Batch,pine:new Batch,leaf:new Batch,pots:new Batch,near})
   return zones.get(key)
 }
 // Seed geometry by position. Adding a branch leaves all the other sites
 // and their species stable.
 const shape=p=>rng(387221+floor(p.x*8349)-floor(p.z*15943))
 function stonePine(p,H,R,detail=1,cypress=false){
   if(skip(p.x,p.z))return
   pine(cell(p,detail>0 && detail!==3),p,H,R,detail,shape(p),cypress);trees++
 }
 function datePalm(p,H,scale=1,rich=false){
   if(skip(p.x,p.z))return
   palm(cell(p,true),p,H,scale,shape(p),rich);palmCount++;trees++
 }
 // build_land.py has already projected each site onto the terrain facets
 // and embedded the root collar by 13 cm. Keep that depth on hill slopes.
 for(let i=0;i<(footprints.trees??[]).length;i+=3){
   const p=vec(...footprints.trees.slice(i,i+3))
   let dist=1e12,near
   for(const a of nearRoute){
     const d=(p.x-a.x)**2+(p.z-a.z)**2
     if(d<dist){dist=d;near=a}
   }
   if(dist<8.5**2||own&&dist<220&&near.s>1500&&near.s<1945)continue
   if(own&&p.x>668&&p.x<706&&p.z< -526&&p.z> -570)continue
   // Casino forecourt. Move the two central rows back to the ends of
   // the oval parterres so the sight line to the clock stays open.
   if(own&&p.x>502&&p.x<540&&p.z< -424&&p.z> -466){
     const u=-.699*(p.x-556.5)+.715*(p.z+427.4)
     if(u>6&&u<24&&p.x>507){
       p.x+=14.2;p.z-=14.95;p.y=43.97
     }
   }
   const tall=sites()<.27,H=tall?7+sites()*9:3.4+sites()*7
   if(tall&&dist<1700&&sites()<.44)datePalm(p,H*.7,.86)
   else {
     const cypress=sites()<.12
     stonePine(p,H,H*(cypress?.108:.29+sites()*.32),dist<54**2?1:0,cypress)
   }
 }
 if(own){
 // Keep the specimens at 1186 and 1477 on the narrow pavement above
 // the retaining wall and inside the seawall.
 const promenade=(s,d,h,w,isPalm)=>{
   const p=pos(s,d,.025),zone=cell(p,true)
   const trunk=zone.wood,leaves=isPalm?zone.leaf:zone.pine
   const trunkStart=trunk.pos.length,leafStart=leaves.pos.length
   if(isPalm)datePalm(p,h,w,true)
   else stonePine(p,h,w,2)
   // Keep the flight corridor above the fence clear even at full wind.
   if(s===-175){
     const a=sample(s),out={rx:-a.rx,rz:-a.rz}
     for(const [batch,start] of [[trunk,trunkStart],[leaves,leafStart]]){
       galleryClearance(batch,start,p,out,2.969)
       galleryClearance(batch,start,p,a,2.626)
     }
   }
   if(s===-112||s===-119){
     const n=sample(-122.5),limit=d+10.51
     galleryClearance(trunk,trunkStart,p,n,limit)
     galleryClearance(leaves,leafStart,p,n,limit)
   }
 }
 const pineAt=(s,d,h,w=4)=>promenade(s,d,h,w,false)
 const palmAt=(s,d,h,w=1)=>promenade(s,d,h,w,true)
 for(const a of [[-234,8,11],[-204,8.2,14,5.25],[-181,8.3,10.8],[-155,8.35,12.4,5.38],[-124,8.4,13,4.6],[-92,8.7,11.5,4.4],[-61,8.2,12.2,4.6],[-32,8.7,10,4.8],[13,8.3,11.3],[50,8.48,12.9,5.5],[89,8.4,9.9],[124,8.3,10.2],[166,8.9,10.8],[245,-8.5,13,5.2],[268,-8.4,9.1],[297,8.8,12],[498,8.4,12.7],[527,8.5,12],[602,8,11],[677,8,14.7],[703,8,11.9],[754,8.45,11.6],[780,8.4,12.9],[850,9.7,11.8],[988,9.3,11],[1024,-8.7,14],[1090,-7.8,10.5],[1134,-9.4,11.6],[1242,8,12.4],[1390,9,12],[1420,9,11],[1462,-9,9],[1477,-8.58,12],[1989,8,9.5],[2071,8,10.4],[2245,-8,9.9],[2304,-8,13],[2419,9.4,11.1],[2864,9.9,10.7],[3001,-8.5,11]])pineAt(...a)
 for(const a of [[-211,-8.5,9],[-175,-8.3,8.8],[-119,-8.15,8.5],[-84,-8,7.9],[-28,-8.9,9.57],[24,-8.27,9],[87,-8.27,10],[155,-8.3,8.8],[285,8.39,10],[340,8.4,7],[405,8,8.8],[461,8.4,9],[568,8.45,8.5],[713,-8.4,7.8],[802,-8,8.3],[872,8.5,10],[910,9,7.8],[940,8.9,8.4],[969,7.8,9.4],[1043,-8.5,9.7],[1080,8.36,8],[1186,-6.08,8],[1312,8.9,7],[1458,8.3,8.6],[1502,-8.4,9.5],[1936,-10,8.6],[2006,-8.16,8.8],[2044,-8.16,7],[2256,-8.5,8],[2325,-8.1,7],[2582,8.1,8],[2670,8.2,7.8],[2743,8.6,7.6],[2912,9.31,9.66]])palmAt(...a)
 datePalm(vec(686.4,21.68,-548.15),8.45,1.03,true)
 datePalm(vec(682.16,21.94,-553.6),6.23,.74,true)
 datePalm(vec(688.28,21.2,-551.74),5.53,.69,true)
 // The garden of the opera house crests the top of the Massenet climb.
 pineAt(787,17.81,13.2,5.26)
 pineAt(793,18.912,18.38,6.81)
 pineAt(799,20.03,15.37,5.226)
 pineAt(806,17.41,17.16,6.062)
 palmAt(815,16.83,12.61,1.17)
 pineAt(-112,-8.4,14,6)
 pineAt(-143.72,-10.12,5.336,1.733)
 }
 const planting=rng(4373)
 const roofs=roofGardens(town.roofs,cell,planting)
 if(own){
 const border=(s,end,d,h,w,flower)=>{
   for(let q=s;q<end;q+=w*1.153){
     const p=pos(q,d,.027)
     shrub(cell(p,true).pine,p,w,h*(.873+.247*planting()),planting,planting()<.531&&flower)
   }
 }
 border(-163,-149.5,-10.33,1.296,.74,0xe34674)
 border(-106,-95,-10.166,1.291,.77,0xeeabbd)
 border(548,580,-10.52,1.59,1.27,0xe94272)
 border(619,652,12.4,1.71,1.12,0xf5f2c9)
 border(776,796,10.33,1.297,.978,0xbd406e)
 border(922,954,11.24,1.759,1.098,0xc43459)
 border(1268,1291,-11.22,1.39,.827,0xe44e71)
 }
 // Custom beds in the stepped galleries, the public squares and the hotels.
 for(const [type,p,h,w,detail=1] of town.beds||[]){
  if(type==='palm')datePalm(p,h,w,detail>1)
  else if(type==='hedge'||type==='rose')shrub(cell(p,true).pine,p,w,h,shape(p),type==='rose'&&0xc33454,detail!==0)
  else stonePine(p,h,w,detail,type==='cypress')
 }
 for(const z of zones.values()){
   const add=(b,m,n)=>{
     const obj=b.mesh(g,m,z.near,z.near,n)
     if(!obj)return
     if(!z.near&&obj.geometry.boundingSphere.center.z>150){
       obj.userData.staticCast=true
       obj.receiveShadow=true
     }
     obj.userData.standing=true // moves with the road as a whole: a crown is not squeezed
     if(m.userData.branchDepth)obj.customDepthMaterial=m.userData.branchDepth
     if(z.near)groups.push(obj)
   }
   add(z.wood,wood,'Pine trunks and boughs')
   add(z.pine,pineMaterial,'Umbrella pines and cypresses')
   add(z.leaf,palmMaterial,'Date palms')
   add(z.pots,pots,'Terrace garden planters')
 }
 return {g,trees,palms:palmCount,roofs,update({camera,time}){
   clock.value=time
   for(const obj of groups){
     const b=obj.geometry.boundingSphere
     obj.visible=camera.position.distanceToSquared(b.center)<(b.radius+574)**2
   }
 }}
}
