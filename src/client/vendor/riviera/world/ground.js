// Land, quay walls, piers and side streets of a map. From world/terrain.js; the
// verges and the wall below Mirabeau are left out, the circuit brings its own.
import * as T from 'three'
import {Batch,vec,lambert} from './mesh.js'
import {footprints} from './footprints.js'

/** Land triangles as stored in the map: heights in 2 cm steps, index as differences. */
export function landGeometry({p,c,i}){
 const g=new T.BufferGeometry(),col=new Float32Array(c.length),idx=new Uint32Array(i.length)
 for(let k=0;k<c.length;k++)col[k]=Math.pow(c[k]/255,2.16)
 for(let k=0,at=0;k<i.length;k++)idx[k]=at+=i[k]
 g.setAttribute('position',new T.BufferAttribute(Float32Array.from(p,v=>v/50),3))
 g.setAttribute('color',new T.BufferAttribute(col,3));g.setIndex(new T.BufferAttribute(idx,1))
 return g
}
/** photos: aerial pictures {map, box:[west,north,east,south]} in map metres, the close one first. */
export function landMaterial(maps,photos){
 const mtl=lambert({side:T.DoubleSide}),[close,wide]=photos
 const box=b=>new T.Vector4(b[0],b[1],b[2]-b[0],b[3]-b[1])
 mtl.onBeforeCompile=s=>{
   Object.assign(s.uniforms,{noiseMap:{value:maps.noise},rock:{value:maps.stone},ortho:{value:wide.map},closeOrtho:{value:close.map},wideBox:{value:box(wide.box)},closeBox:{value:box(close.box)},centre:{value:new T.Vector2(...footprints.centre)}})
   s.vertexShader='varying vec3 landPos,landEye; varying float landSlope;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlandPos=position;landEye=(modelMatrix*vec4(position,1.)).xyz;landSlope=normal.y;')
   s.fragmentShader='varying vec3 landPos,landEye; varying float landSlope; uniform sampler2D noiseMap,rock,ortho,closeOrtho; uniform vec4 wideBox,closeBox; uniform vec2 centre;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 p=landPos.xz+landPos.y*vec2(-.36,1.);
   float patch1=texture2D(noiseMap,p*.00027).r;
   float patch2=texture2D(noiseMap,p*.00146).w;
   float patch3=texture2D(noiseMap,p*.0062).r;
   float patch4=texture2D(noiseMap,p*.031).w;
   float rocky=smoothstep(.12,.43,1.-landSlope+(patch1-.5)*.24+(patch2-.5)*.14);
   float outside=length(landPos.xz-centre);
   float town=1.-smoothstep(600.,1080.,outside);
   float relief=.8*(patch1-.5)+.59*(patch2-.5)+.61*(patch3-.5)+.27*(patch4-.5);
   diffuseColor.rgb*=clamp(1.+relief*(1.44-town*1.19),.26,1.9);
   vec3 stone=texture2D(rock,p*.039).rgb;
   // Between the houses of a town lies asphalt and paving, not sand; lawns keep their colour
   float lawn=smoothstep(.0,.045,diffuseColor.g-diffuseColor.r),grit=texture2D(noiseMap,p*.43).r-.5;
   vec3 paved=mix(vec3(.2,.192,.18),vec3(.335,.318,.285),smoothstep(.3,.7,patch2*.7+patch3*.3)*.6+.2)*(1.+.16*grit*(1.-smoothstep(30.,120.,distance(cameraPosition,landEye))));
   diffuseColor.rgb=mix(diffuseColor.rgb,paved,.82*town*(1.-lawn)*(1.-rocky));
   // Whatever is too steep for a street is planted
   float slope=smoothstep(.006,.03,1.-landSlope+(patch4-.5)*.012)*(1.-smoothstep(.2,.4,1.-landSlope))*town*(1.-lawn);
   diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.075,.1,.035),vec3(.15,.155,.07),patch4*.6+patch3*.4)*(.85+.5*(grit+.5)*.6),.9*slope);
   vec2 uv=(landPos.xz-wideBox.xy)/wideBox.zw;uv.y=1.-uv.y;
   vec2 margin=min(uv,1.-uv);
   vec3 survey=texture2D(ortho,uv).rgb;
   vec2 townUV=(landPos.xz-closeBox.xy)/closeBox.zw;townUV.y=1.-townUV.y;
   vec2 border=min(townUV,1.-townUV);
   float closeMap=smoothstep(.0,.16,min(border.x,border.y));
   survey=mix(survey,texture2D(closeOrtho,townUV).rgb,closeMap);
   float more=smoothstep(25.,120.,distance(cameraPosition,landEye));
   float cover=(1.-town*(1.-more*.56*(1.-rocky)))*smoothstep(.0,.05,min(margin.x,margin.y))*(1.-smoothstep(.53,.91,survey.b));
   float forest=1.-smoothstep(.034,.104,survey.r);
   vec3 woodTint=mix(vec3(1.15,1.08,1.035),vec3(.88,1.24,.78),forest);
   vec3 ridge=mix(vec3(.069,.076,.048),vec3(.256,.226,.17),smoothstep(.35,.79,rocky));
   ridge*=.79+.64*relief;
   vec3 nearCliff=mix(diffuseColor.rgb,stone*vec3(1.04,.98,.94),.74*rocky);
   diffuseColor.rgb=mix(ridge,nearCliff,town);
   diffuseColor.rgb=mix(diffuseColor.rgb,survey*woodTint*(.96+.32*rocky)*(.87+.43*patch2),cover);
   diffuseColor.rgb*=mix(.87,1.,town);
   `)
 }
 return mtl
}
/** Quay walls with their coping, piers and the side streets. `free(x,z)` keeps the streets off the circuit, `height(x,z,fallback)` is the land. */
export function quaysAndStreets(g,free=()=>true,height=null){
 const quay=new Batch,roads=new Batch,edge=footprints.shore??[]
 for(let i=3;i<edge.length;i+=3){
  const a=vec(edge[i-3],edge[i-2],edge[i-1]),b=vec(edge[i],edge[i+1],edge[i+2])
  if(b.distanceTo(a)>400)continue
  const ad=a.clone(),bd=b.clone();ad.y=bd.y=-2.35
  quay.quad(ad,bd,b,a,0x917c66)
  if(Math.hypot(a.x-footprints.centre[0],a.z-footprints.centre[1])<600&&Math.abs(b.y-a.y)<1.2&&b.distanceTo(a)<110)quay.beam(a,b,.23,0xdcceb4,4)
 }
 for(const pts of footprints.piers??[]){
  for(let j=2;j<pts.length;j+=2){
   const a=vec(pts[j-2],.71,pts[j-1]),b=vec(pts[j],.71,pts[j+1]),l=a.distanceTo(b)
   if(l>170)continue
   const rot=Math.atan2(b.x-a.x,b.z-a.z),mid=a.clone().lerp(b,.5)
   quay.box(mid,1.73,.51,l+.1,0xaaa399,rot)
   quay.box(mid.add(vec(0,.28,0)),1.5,.082,l,0xc5a27a,rot)
   for(let k=.1;k<l;k+=13)quay.pole(a.clone().lerp(b,k/l).add(vec(.74,-.26,.1)),.11,1.65,0x4d5256,6)
  }
 }
 // Streets lie on the land: a point every few metres, each edge at its own height
 for(const [width,pts] of footprints.roads??[]){
  if(Math.hypot(pts[0]-footprints.centre[0],pts[2]-footprints.centre[1])>950)continue // the photo shows the others
  const line=[];let prev=null
  for(let j=0;j<pts.length;j+=3){
   const p=vec(pts[j],pts[j+1],pts[j+2])
   if(prev){const n=Math.max(1,Math.ceil(prev.distanceTo(p)/8));for(let k=1;k<=n;k++)line.push(prev.clone().lerp(p,k/n))}else line.push(p)
   prev=p
  }
  let last=null
  for(let i=0;i<line.length;i++){
   const p=line[i],a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1,nx=(b.z-a.z)/l,nz=(a.x-b.x)/l
   if(!free(p.x,p.z)){last=null;continue}
   const row=[-.5*width-1.5,-.5*width,.5*width,.5*width+1.5].map((o,k)=>{const x=p.x+nx*o,z=p.z+nz*o;return vec(x,(height?height(x,z,p.y):p.y)+(k%3?.07:.13),z)})
   // On a retaining wall or a bridge the street has no slope of its own
   if(Math.abs(row[3].y-row[0].y)>.5*width){last=null;continue}
   if(last&&Math.abs(row[1].y-last[1].y)<4)for(let k=0;k<3;k++)roads.quad(last[k],row[k],row[k+1],last[k+1],k===1?0x55544f:0x8d8980)
   last=row
  }
 }
 const surface=lambert({side:T.DoubleSide})
 quay.mesh(g,surface,false,true,'Seawall & pontoon');roads.mesh(g,lambert({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),false,true,'Neighbourhood streets')
}
export function noiseTexture(n=256,random){
 const pixels=new Uint8Array(n*n*4),p=(x,y)=>pixels[(((x+n)%n)+((y+n)%n)*n)*4]
 for(let i=0;i<n*n;i++)pixels[i*4]=random()*256
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=(y*n+x)*4
  let dx=0,dy=0
  for(let v=-3;v<=3;v++)for(let u=-3;u<=3;u++){
    const s=Math.exp(-.63*(v*v+u*u)),val=p(x+u,y+v)-127
    dx+=val*s*u;dy+=val*s*v
  }
  pixels[i+1]=T.MathUtils.clamp(128+dx*.63,0,255);pixels[i+2]=T.MathUtils.clamp(128+dy*.63,0,255);pixels[i+3]=random()*256
 }
 const map=new T.DataTexture(pixels,n,n,T.RGBAFormat)
 map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 return map
}
