// Fairmont Hairpin. The kerbs, catch fence and Armco stay on the circuit
// survey. The raised parterre starts behind the back channel of the rail.
import * as T from 'three'
import {sample} from '../track.js'
import {Batch,root,at,vec,tint,rng,drawTex,lambert,std} from './mesh.js'
import {bougainvillea} from './bracts.js'

const {sin,cos,PI,max,min,sqrt}=Math
const tau=2*PI
const white=0xeeeae1,iron=0x3d4447,pearl=0xfffdf6,lime=0xe1c9af,brass=0xa58b67

// Elliptical clusters of actual leaves tipped with bracts. Neighbouring
// plants share pigments, keeping large bands of flower colour legible
// through the railings at the distance of the helicopter.
function nursery(r,wood,green,sprays){
 function leaf(p,a,l,w,h,c,bloom=false){
   const side=vec(-sin(a)*w,.024*l,cos(a)*w)
   const stem=vec(l*cos(a),h,l*sin(a))
   const q=p.clone().add(stem)
   sprays.quad(p.clone().sub(side),p.clone().add(side),
     q.clone().add(side),q.clone().sub(side),c,bloom?.003:.504,.005,bloom?.495:.997,.995)
 }
 function laurel(p,w,h,color=null,count=126){
   green.oval(p.clone().add(vec(0,h*.423,0)),w*.669,h*.418,w*.643,0x304517,r(),7)
   for(let j=0;j<count;j++){
     const a=j*2.39996+r()*.298,t=.026+r()*.972
     const radius=w*sqrt(1-(t-.114)**2)*(.591+.321*r())
     const from=p.clone().add(vec(radius*cos(a),h*t*.874,radius*sin(a)))
     const blade=(.147+.166*r())*min(1,w*2.63)
     const pigment=tint(j%7===1?0xa5ab35:j%3?0x65832d:0x749a38,.313+.696*t+.554*r())
     leaf(from,a,blade,blade*.49,blade*(1.14*r()-.19),pigment)
     if(color&&t>.367&&r()<.321){
       const bud=from.clone().add(vec(.181*cos(a),.164,.181*sin(a)))
       for(let n=0;n<5;n++){
         const b=a+2.3*n
         leaf(bud,b,.079+.076*r(),.074,.114*r(),tint(color,1.09+.73*r()),true)
       }
     }
   }
 }
 function agave(p,size){
   for(let i=0;i<35;i++){
     const a=i*2.39996,s=i/35,k=.926+r()*.213
     const c=i%2?0x6d842f:0x97ab4d
     const point=(t,edge)=>{
       const sp=size*k*t*(.16+.951*s)
       const tip=size*(1.74*t-.717*s*t-1.006*s*t*t)
       const width=edge*size*(.031+.054*sin(t*PI))*(1-t**4)
       return p.clone().add(vec(cos(a)*sp-width*sin(a),tip-.412*Math.abs(width),sin(a)*sp+width*cos(a)))
     }
     for(const side of [-1,1])for(let j=0;j<6;j++){
       const t=j/6,u=(j+1)/6
       green.quad(point(t,0),point(u,0),point(u,side),point(t,side),tint(c,.31+.643*u+.109*side))
     }
   }
 }
 function bush(p,k){
   const top=p.clone().add(vec(.064,1.679*k,-.173))
   wood.beam(p,top,.068*k,0x695038,7)
   for(let j=0;j<8;j++){
     const a=j*2.399
     const elbow=top.clone().add(vec(k*.529*cos(a),k*r()*.841,k*.529*sin(a)))
     wood.beam(p.clone().lerp(top,.43+.39*r()),elbow,.028*k,0x604630,5)
     laurel(elbow.clone().sub(vec(0,.379*k,0)),.513*k,.854*k,null,126)
   }
 }
 return {laurel,agave,bush}
}

// Curved hotel facing the entry to the turn. Every balcony and reveal
// follows the same set of radial bays, above a continuous stone plinth.
function hotel(g,town,r,stone,metal,plants){
 const R=34.46,X=679.584,Z=-492.1
 const P=(u,y,d=0)=>vec(X+(R+d)*sin(u/R),y,Z-(R+d)*cos(u/R))
 const panes=new Batch,sign=new Batch
 const bay=2.907,n=10,half=n*bay*.5
 const cream=0xefe4d4,sill=0xfff4dd,dark=0x31343a
 function band(batch,a,b,y0,y1,d0,d1,c){
   batch.quad(P(a,y0,d0),P(b,y0,d0),P(b,y1,d1),P(a,y1,d1),c,
     a*.367,y0*.319,b*.367,y1*.319+Math.abs(d1-d0)*.307)
 }
 function rail(a,b,y,d){
   for(const z of [a,(a+b)*.5]){
     metal.beam(P(z,y,d),P(z,y+1.132,d),.031,iron,6)
     metal.pole(P(z,y+.051,d),.075,.091,iron,7)
   }
   for(let j=0;j<5;j++){
     const h=y+.147+j*.24
     metal.beam(P(a,h,d),P(b,h,d),j===4?.041:.017,j===4?white:iron,6)
   }
 }
 const clothes=[0xeee4da,0xede3d5,0xeee6de,0xcda389,0x191d22,0x373439,0x0b3354,0xceddf4,0xcd3c21,0xf6f3e8]
 function guests(a,b,y,d,spacing){
   for(let u=a;u<b;u+=spacing+.29*r()){
     if(r()<.208)continue
     town.patrons.push([P(u,y+.014,d-.239*r()),-u/R+.376*(r()-.5),5,1270+u*.637,clothes[Math.floor(r()*clothes.length)]])
   }
 }
 function parasol(u,y,d,size){
   const c=P(u,y,d),at=(j,h,k=1)=>c.clone().add(vec(k*size*cos(j*PI/4),h,k*size*sin(j*PI/4)))
   metal.pole(at(0,1.406,0),.043,2.788,brass)
   metal.pole(at(0,.169,0),.317,.32,iron)
   metal.pole(at(0,.978,0),.608,.089,white,12)
   for(let i=0;i<8;i++){
     const a=at(i,2.381),b=at(i+1,2.381)
     metal.quad(at(i,2.877,.08),at(i+1,2.877,.08),b,a,i%2?cream:pearl)
     metal.quad(a,b,at(i+1,2.274),at(i,2.274),white)
     metal.beam(at(i,2.613,0),a,.017,iron,4)
   }
   metal.pole(at(0,2.904,0),.136,.084,pearl,8)
 }
 const base=25.719,step=3.779,levels=5,roof=base+levels*step
 for(let j=0;j<n;j++){
   const a=bay*j-half,b=a+bay,u=.5*(a+b)
   const front=.418
   // Marble apron, a band of dark shopfronts and the breakfast terrace.
   band(stone,a,b,16.5,base-.325,front,front,0xdec6b2)
   band(stone,a,b,base-.347,base-.256,front,2.34,0xb89b87)
   band(stone,a,b,base-.267,base,2.34,2.34,sill)
   band(stone,a,b,base,base,2.34,-11.84,cream)
   band(stone,a,b,18,21.663,3.089,3.089,0xc7ae94)
   band(stone,a,b,21.663,21.663,3.089,.04,lime)
   if(j!==3&&j!==4&&j!==5){
     band(panes,a+.112,b-.112,21.841,24.798,.446,.446,0x23313b)
     for(const x of [a+.141,u,b-.141])metal.beam(P(x,21.779,.473),P(x,24.921,.473),.054,dark)
     band(metal,a+.036,b-.036,24.797,24.937,.551,.522,iron)
   }
   rail(a,b,base,2.172)
   for(let i=0;i<levels;i++){
     const y=base+i*step,z=y+step
     const face=i===0?-1.787:-.929
     const lip=i===0?.934:1.319
     // The top floor steps back into a low roofline.
     band(stone,a,b,z-.533,z-.413,face-.342,lip,0xc1aea1)
     band(stone,a,b,z-.412,z-.036,lip,lip,cream)
     band(stone,a,b,z-.036,z+.007,lip+.029,lip+.028,sill)
     band(stone,a,b,z,z,lip,-11.84,0xd9c8b2)
     band(metal,a,b,z-.456,z-.411,lip-.013,lip+.003,iron)
     band(panes,a,b,y+.044,z-.526,face,face,r()<.37?0x263542:0x39424c)
     const curtain=r()>.473
     if(curtain){
       const amount=.319+r()*.657
       band(metal,a,a+amount,y+.062,z-.553,face+.028,face+.026,tint(0xbda795,.41+.44*r()))
       for(let v=a+.078;v<a+amount;v+=.126)band(metal,v,v+.031,y+.053,z-.564,face+.055,face+.044,0x716a60)
     }
     for(const x of [a,u,b]){
       metal.beam(P(x,y,face+.082),P(x,z-.428,face+.082),.046,dark)
       if(i===0)metal.beam(P(x,y+.031,face+.102),P(x,z-.537,face+.102),.021,brass)
     }
     band(metal,a,b,y+.147,y+.209,face+.094,face+.098,dark)
     if(i)rail(a,b,y,.998)
     if(i&&r()>.476){
       const edge=P(u-.817,y+.255,.374)
       metal.box(edge,.962,.479,.582,0x92806e,-u/R)
       plants.laurel(P(u-.817,y+.416,.374),.458,.445,r()>.54?0xe04042:null,48)
     }
     if(i&&r()<.434)guests(u-.144,b-.173,y,.497,.763)
     if(j%2===0){
       const h=y+step*.432
       metal.pole(P(a,h,face+.207),.172,step-.491,cream,10)
       metal.pole(P(a,y+.156,face+.207),.19,.304,brass)
     }
   }
   band(stone,a,b,16.5,roof,-11.84,-11.84,0xd7c1af)
   band(stone,a,b,roof,roof+.74,1.117,1.117,cream)
   metal.beam(P(a,roof+.748,1.11),P(b,roof+.748,1.11),.081,sill)
   if(j%2===0)parasol(u,base,-.236,1.293)
   if(j%3===2)parasol(u,roof,-2.987,1.482)
 }
 for(const x of [-half,half]){
   stone.quad(P(x,16.5,-11.84),P(x,16.5,.487),P(x,roof,.487),P(x,roof,-11.84),cream,0,0,4,9)
   for(let i=0;i<levels;i++){
     const y=base+i*step
     for(const z of [-9,-5.939,-2.873]){
       const u=x+.041*Math.sign(x)
       panes.quad(P(u,y+.751,z),P(u,y+.751,z+1.973),P(u,y+2.911,z+1.973),P(u,y+2.911,z),0x37414b)
     }
   }
 }
 // The broad central stone fascia carries the hotel's script wordmark.
 const label=drawTex(1536,512,(ctx,w,h)=>{
   ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillStyle='#252126';ctx.font='italic bold 247px Georgia, serif'
   ctx.fillText('Belvédère',w*.5,h*.422)
   ctx.font='600 68px Helvetica Neue, Arial, sans-serif'
   ctx.fillText('G R A N D   H Ô T E L',w*.5,h*.792)
 },false)
 for(let j=0;j<8;j++){
   const u=2.102-5.986*j/8,v=u-5.986/8
   sign.quad(P(u,22.493,.517),P(v,22.493,.517),P(v,24.571,.517),P(u,24.571,.517),iron,j/8,0,(j+1)/8,1)
 }
 sign.mesh(g,lambert({map:label,transparent:true,depthWrite:false,side:T.DoubleSide}),false,true,'Fairmont • Monte Carlo')
 const glazing=std({side:T.DoubleSide,roughness:.228,metalness:.447,envMapIntensity:1.223})
 glazing.onBeforeCompile=s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
     vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
     float reflected=smoothstep(-.215,.144,ray.y);
     outgoingLight+=mix(vec3(.031,.021,.018),vec3(.052,.091,.133),reflected);
     outgoingLight+=vec3(.018,.019,.021)*sin(ray.z*127.);
     #include <opaque_fragment>
   `)
 }
 panes.mesh(g,glazing,false,true,'Fairmont • glass curtain wall')
 guests(-half+.389,half-.209,base,1.741,.581)
 for(let i=0;i<4;i++)guests((i<2?-13.552:4.322)+i%2*4.211,(i<2?-9.381:8.421)+i%2*4.211,21.681,1.811,.67)
 for(const [x,y,z,h,w] of [[665.82,22.15,-527.24,11.431,.964],[693.92,20.86,-525.54,10.387,.877],[668.75,21.221,-530.19,7.752,.774]]){
   town.beds.push(['palm',vec(x,y,z),h,w,2])
 }
 town.beds.push(['pine',vec(660.08,23.13,-524.34),8.927,3.345,2])
 town.beds.push(['pine',vec(655.03,25.19,-527.584),11.168,4.246,2])
 // A stepped roadside garden closes the cut in the hill beyond the west
 // end of the terrace. Each planter is embedded in the sloping ground.
 for(let i=0;i<5;i++){
   const x=663.482+i*2.182,y=24.89-i*.591,z=-531.977-.098*i
   stone.box(vec(x,y-2.871,z),2.194,5.742,1.439,lime)
   metal.box(vec(x,y+.046,z),2.193,.092,1.548,cream)
   for(let j=0;j<4;j++){
     plants.laurel(vec(x-.804+j*.553,y+.046,z),.49,.761+r()*.712,j%3?null:0xde3138,111)
   }
   if(i%2===0)plants.bush(vec(x,y+.017,z+.051),1.251)
 }
}

function island(town,r,stone,metal,earth,plants){
 const center=vec(684.906,22.987,-550.337)
 const point=(s,x,y)=>{
   const p=sample(s)
   return at(p,-p.half-x,y)
 }
 const bed=(s,v)=>{
   const k=point(s,.704,.903).lerp(center,v)
   k.y+=.215*sin(PI*v)
   return k
 }
 // The foot of the retaining wall drops by almost three metres around
 // the curve. Stones and posts follow the bank and height of both roads.
 let prev=1249,distance=0,last=-4
 const cream=0xf3ead8
 for(let j=1;j<=108;j++){
   const s=1249+j*.5
   const v=point(s,.392,.997),u=point(prev,.392,.997)
   const run=distance+u.distanceTo(v)
   stone.quad(point(prev,.333,-.139),point(s,.333,-.139),v,u,lime,distance*.413,0,run*.413,.51)
   stone.quad(u,v,point(s,.79,.997),point(prev,.79,.997),0xffebd1,distance*.432,0,run*.432,.2)
   for(const h of [1.053,1.276,1.52,1.767]){
     metal.beam(point(prev,.484,h),point(s,.484,h),h===1.767?.037:.013,h===1.767?pearl:cream,6)
   }
   if(run-last>.892||j===108){
     const a=point(s,.484,.973)
     metal.beam(a,point(s,.484,1.782),.029,pearl,7)
     metal.pole(a.clone().add(vec(0,.052,0)),.064,.09,white,7)
     last=run
   }
   for(let k=0;k<5;k++){
     earth.quad(bed(prev,k*.2),bed(s,k*.2),bed(s,(k+1)*.2),bed(prev,(k+1)*.2),j%3?0x66533b:0x665138)
   }
   prev=s;distance=run
 }
 // The terrace tapers out between the two opposed runs of barrier.
 earth.quad(bed(1303,0),bed(1249,0),center,center,0x65533b)
 const tones=[0xe7222c,0xd80d37,0xfff5d4,0xfff8e2,0xe33935,0xef922c,0xf40e34]
 let lastPos=null,k=0
 for(let s=1249.6;s<1302.7;s+=.328){
   const p=bed(s,.113)
   if(lastPos&&p.distanceTo(lastPos)<.51)continue
   lastPos=p
   const color=tones[Math.floor(k/4)%tones.length]
   const plant=p.clone().sub(vec(0,.102,0))
   plants.laurel(plant,.339+.111*r(),.646+.571*r(),k%6===1?null:color,112)
   if(k%2===0)plants.laurel(bed(s,.298),.55,.838+.518*r(),k%4?null:0xfff2d2,102)
   if(k%7===3)plants.agave(bed(s,.425),.694)
   k++
 }
 // The rear of the bank rises into a densely planted laurel hedge.
 for(let s=1250;s<1302;s+=2.857){
   const p=bed(s,.531+.163*r())
   plants.laurel(p,.714,.838+r()*.641,s%4<1?0xffd8a1:null,148)
 }
 for(let k=0;k<7;k++){
   const p=center.clone().add(vec(cos(k*.897)*.751,-.121,sin(k*.897)*.751))
   plants.laurel(p,.603,.83+r()*.67,k%3===0?0xc21137:null,123)
 }
 // Three shorter palms already sit in the survey. The high crown stands
 // inland of them, spanning both lanes above the camera clearance volume.
 town.beds.push(['palm',vec(683.127,22.429,-551.441),10.624,1.168,2])
 for(const [s,v,h] of [[1253,.27,1.16],[1262,.374,.92],[1274,.58,1.231],[1286,.47,.79],[1298,.41,.73]]){
   plants.bush(bed(s,v),h)
 }
 for(const [s,v] of [[1259,.493],[1267,.304],[1278,.457],[1291,.339],[1297,.612]]){
   plants.agave(bed(s,v),.839)
 }
}

export function hairpin(parent,maps,town){
 const g=root(parent),r=rng(1278275)
 g.name='Fairmont • garden and hotel'
 const stone=new Batch,metal=new Batch,green=new Batch,wood=new Batch,sprays=new Batch,earth=new Batch
 const plants=nursery(r,wood,green,sprays)
 island(town,r,stone,metal,earth,plants)
 hotel(g,town,r,stone,metal,plants)
 const double={side:T.DoubleSide}
 // The hotel uses light sawn limestone, with narrow recessed joints. Sky
 // bounce from the opposite façades keeps the shaded arcade warm.
 const limestone=lambert(double)
 limestone.onBeforeCompile=s=>{
   s.uniforms.flint={value:maps.noise}
   s.vertexShader='varying vec2 vSlab;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSlab=uv;')
   s.fragmentShader='varying vec2 vSlab; uniform sampler2D flint;\n'+s.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec2 p=vSlab*vec2(2.821,5.839);
     float natural=texture2D(flint,p*.064).r;
     float tooth=texture2D(flint,p*.277).a;
     float mineral=texture2D(flint,p*.013+natural*.016).a;
     vec2 joint=abs(fract(p)-.5);
     vec2 shade=1.-smoothstep(vec2(.001),max(fwidth(p)*.63,vec2(.007)),joint);
     float crease=max(shade.x,shade.y);
     diffuseColor.rgb*=.871+.091*natural+.136*mineral+.048*tooth-.127*crease;
   `).replace('#include <opaque_fragment>',`
     vec3 n=inverseTransformDirection(normal,viewMatrix);
     float face=smoothstep(-.681,.131,n.y);
     outgoingLight+=diffuseColor.rgb*vec3(.249,.263,.298)*(.343+.657*face);
     #include <opaque_fragment>
   `)
 }
 stone.mesh(g,limestone,true,true,'Hairpin • cut limestone')
 metal.mesh(g,std({...double,roughness:.41,metalness:.218}),true,true,'Hairpin • white enamel')
 earth.mesh(g,lambert(double),false,true,'Hairpin • parterre')
 const leaves=lambert(double)
 leaves.onBeforeCompile=s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
     outgoingLight+=vec3(.349,.341,.135)*diffuseColor.rgb;
     #include <opaque_fragment>
   `)
 }
 green.mesh(g,leaves,true,true,'Hairpin • agaves and laurel')
 wood.mesh(g,lambert(double),true,true,'Hairpin • branches')
 const foliage=lambert({...double,map:bougainvillea(),alphaTest:.395,alphaToCoverage:true})
 foliage.onBeforeCompile=s=>{
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
     outgoingLight+=vec3(.556,.529,.434)*diffuseColor.rgb;
     #include <opaque_fragment>
   `)
 }
 const flowers=sprays.mesh(g,foliage,true,true,'Hairpin • bougainvillea and orange blossom')
 const anchor=vec(685,23,-548)
 return {g,update({camera}){
    const d=camera.position.distanceToSquared(anchor)
    g.visible=d<649*649
    flowers.visible=d<202*202
 }}
}
