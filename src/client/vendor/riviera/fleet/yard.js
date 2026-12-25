// Single-material shipyard geometry. Every component in a hull template,
// from the cabin shell to deck chairs, can be drawn as a single instance.
import * as T from 'three';

export const PI=Math.PI,TAU=2*PI;
export const {cos,sin,abs,min,max,sqrt}=Math;
export const mix=(a,b,t)=>a+(b-a)*t;
export const clamp=(x,a=0,b=1)=>min(b,max(a,x));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
export const lerp=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
export const shift=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]};

// Base tint, roughness, metalness, procedural surface and optional parameter.
export const white=[0xf3f2eb,.26,.105],ivory=[0xe7e4d6,.33,.085],shade=[0xb0b4ba,.46,.17];
export const under=[0x555b63,.55,.12],carbon=[0x222830,.33,.48],ink=[0x101822,.43,.23];
export const chrome=[0xcbd2d5,.189,.89],steel=[0x959ca4,.287,.79],brass=[0xdaae74,.255,.82];
export const teak=[0xc9a77f,.57,.04,3],oak=[0xa38266,.55,.05,3],canvas=[0xf2f2e9,.78,.022];
export const paint=[0xffffff,.226,.165,1],glass=[0xffffff,.102,.606,2],roof=[0xffffff,.274,.31,4];
export const stripe=[0xffffff,.264,.2,5],pennant=[0xffffff,.67,.04,6],title=[0xffffff,.262,.43,7];
export const pool=[0x45c7d9,.089,.42,8],seat=[0xffffff,.68,.013,9],fender=[0x172330,.6,.082];
export const pillow=[0xfffbf3,.73,.032],sail=[0xf2f1eb,.61,.021,10],cable=[0x48525d,.43,.37];
export const red=[0xd33419,.52,.08],green=[0x286044,.636,.03];
const colors=new Map();
function color(c){if(!colors.has(c))colors.set(c,new T.Color(c).toArray());return colors.get(c)}
const flat=new Map();
function simple(c){if(!flat.has(c))flat.set(c,[c,.51,.085]);return flat.get(c)}
export function tint(f,k){
  if(typeof f==='number')f=simple(f);
  const c=color(f[0]);
  return [new T.Color(c[0]*k,c[1]*k,c[2]*k).getHex(),...f.slice(1)];
}

// Perimeter with genuinely straight flanks, rounded transom and a broad,
// bowed windscreen. Segment count is held constant between successive decks.
export function outline(half,aft,fore,rear,front,seg=2){
  const r=clamp(rear,.002,half*.999),s=clamp(front,.002,half*.999),p=[];
  for(const [x,z,q,r0] of [[half-r,aft+r,-1,r],[half-s,fore-s,0,s],[-half+s,fore-s,1,s],[-half+r,aft+r,2,r]]){
    for(let i=0;i<=seg;i++){
      const a=PI*.5*(q+i/seg);
      p.push([x+r0*cos(a),z+r0*sin(a)]);
    }
  }
  return p;
}

export class Yard{
  constructor(q=1){
    this.q=q;this.p=[];this.c=[];this.uv=[];this.s=[];this.i=[];this.seams=[];this.guests=[];
  }
  patch(nx,ny,fn,f=white,wrap=false){
    if(typeof f==='number')f=simple(f);
    const base=this.p.length/3,cc=color(f[0]);
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny;
      const p=fn(u,v,i,j),ao=p[5]??1;
      this.p.push(p[0],p[1],p[2]);this.uv.push(p[3]??u,p[4]??v);
      this.c.push(cc[0]*ao,cc[1]*ao,cc[2]*ao);
      this.s.push(f[1],f[2],f[3]||0,f[4]||0);
      const k=base+j*(nx+1)+i;
      if(i<nx&&j<ny)this.i.push(k,k+1,k+nx+1,k+1,k+nx+2,k+nx+1);
      if(wrap&&i===nx)this.seams.push(k,k-nx);
    }
  }
  face(a,b,c,d,f=white){this.patch(1,1,(u,v)=>v?(u?c:d):(u?b:a),f)}
  box([x,y,z],[w,h,l],f=white,noBottom=false){
    w*=.5;h*=.5;l*=.5;
    for(const s of [-1,1]){
      this.face([x-w,y-h,z+s*l],[x+w,y-h,z+s*l],[x+w,y+h,z+s*l],[x-w,y+h,z+s*l],f);
      this.face([x+s*w,y-h,z-l],[x+s*w,y-h,z+l],[x+s*w,y+h,z+l],[x+s*w,y+h,z-l],f);
      if(!noBottom||s>0)this.face([x-w,y+s*h,z-l],[x+w,y+s*h,z-l],[x+w,y+s*h,z+l],[x-w,y+s*h,z+l],f);
    }
  }
  rod(a,b,r,f=chrome,n=this.q>1?6:4,rb=r){
    const z=unit([b[0]-a[0],b[1]-a[1],b[2]-a[2]]);
    const x=unit(cross(abs(z[1])>.92?[0,0,1]:[0,1,0],z)),y=cross(z,x);
    this.patch(n,1,(u,v)=>{
      const p=v?b:a,r0=v?rb:r,c=cos(u*TAU)*r0,s=sin(u*TAU)*r0;
      return [p[0]+x[0]*c+y[0]*s,p[1]+x[1]*c+y[1]*s,p[2]+x[2]*c+y[2]*s];
    },f,true);
  }
  strip(a,b,h,f=chrome){
    this.face(a,b,shift(b,0,h,0),shift(a,0,h,0),f);
  }
  ball([x,y,z],[rx,ry,rz],f=white,n=this.q>1?10:6,h=this.q>1?6:3){
    this.patch(n,h,(u,v)=>{
      const a=TAU*u,b=PI*(v-.5),r=cos(b);
      return [x+rx*r*cos(a),y+ry*sin(b),z+rz*r*sin(a)];
    },f,true);
  }
  disc([x,y,z],r,h,f=white,n=9,rt=r){
    this.rod([x,y-h*.5,z],[x,y+h*.5,z],r,f,n,rt);
    this.patch(n,1,(u,v)=>[x+v*rt*cos(u*TAU),y+h*.5,z+v*rt*sin(u*TAU)],f,true);
  }
  // Extruded loft. Each station is [y, half beam, aft Z, forward Z,
  // transom corner radius, bow corner radius, optional interior shading].
  layer(stations,f=white,top=white,seg=this.q>1?3:1,x=0){
    const rings=stations.map(([y,w,a,z,r,s=r,ao=1])=>outline(w,a,z,r,s,seg).map(([u,v])=>[u+x,y,v,0,0,ao]));
    const n=rings[0].length;
    this.patch(n,rings.length-1,(u,v,i,j)=>{
      const vertex=rings[j][i%n];
      if(f===glass)vertex[4]=v;
      return vertex;
    },f,true);
    if(top){
      const points=rings.at(-1),[y,,a,z]=stations.at(-1);
      this.patch(n,1,(u,v,i)=>v?points[i%n]:[x,y,(a+z)*.5],top,true);
    }
  }
  cushion([x,y,z],[w,h,l],f=pillow,r=.15,seg=1){
    const a=z-l*.5,b=z+l*.5,k=min(h*.23,.038,w*.13,l*.13);
    r=min(w*.49,l*.49,r);
    this.layer([[y-h*.5,w*.5,a,b,r],[y+h*.5-k,w*.5,a,b,r],[y+h*.5,w*.5-k,a+k,b-k,r*.93]],f,f,seg,x);
  }
  guest(x,y,z,yaw=PI,pose=0){this.guests.push({x,y,z,yaw,pose})}
  geometry(){
    const g=new T.BufferGeometry();
    for(const [name,src,n] of [['position',this.p,3],['color',this.c,3],['uv',this.uv,2],['finish',this.s,4]]){
      g.setAttribute(name,new T.Float32BufferAttribute(src,n));
    }
    // Collapse the duplicate pole triangle in each cap or dish segment.
    let n=0;
    const p=this.p,i=this.i;
    for(let j=0;j<i.length;j+=3){
      const a=i[j]*3,d=i[j+1]*3,c=i[j+2]*3;
      const u=p[d]-p[a],v=p[d+1]-p[a+1],w=p[d+2]-p[a+2];
      const x=p[c]-p[a],y=p[c+1]-p[a+1],z=p[c+2]-p[a+2];
      if((v*z-w*y)**2+(w*x-u*z)**2+(u*y-v*x)**2<1e-17)continue;
      i[n++]=i[j];i[n++]=i[j+1];i[n++]=i[j+2];
    }
    i.length=n;
    g.setIndex(i);g.computeVertexNormals();
    const a=g.attributes.normal;
    for(let j=0;j<this.seams.length;j+=2){
      const i=this.seams[j],k=this.seams[j+1];
      const x=a.getX(i)+a.getX(k),y=a.getY(i)+a.getY(k),z=a.getZ(i)+a.getZ(k);
      const r=Math.hypot(x,y,z)||1;
      a.setXYZ(i,x/r,y/r,z/r);a.setXYZ(k,x/r,y/r,z/r);
    }
    g.computeBoundingSphere();
    g.userData.guests=this.guests;
    g.userData.aft=this.aft;g.userData.deck=this.deck;
    if(this.sideDock)g.userData.sideDock=this.sideDock;
    return g;
  }
}
