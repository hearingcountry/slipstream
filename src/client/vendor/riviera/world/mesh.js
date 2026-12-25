import * as T from 'three'
import {sample} from '../track.js'
export function rng(seed){
 return ()=>{seed=(Math.imul(1664525,seed>>>0)+1013904223)>>>0;return seed/4294967296}
}
export const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const at=(p,d=0,h=0,a=0)=>vec(p.x+p.rx*d+p.tx*a,p.y+h+p.grade*a+p.bank*d,p.z+p.rz*d+p.tz*a)
export const pos=(s,d,h)=>at(sample(s),d,h)
export const yaw=p=>Math.atan2(-p.tx,-p.tz)
export const root=(parent)=>{let g=new T.Group;parent.add(g);return g}
const cols=new Map()
export function col(c){if(typeof c==='object')return c; if(!cols.has(c))cols.set(c,new T.Color(c));return cols.get(c)}
const tmp=new T.Color
export const tint=(c,v)=>col(c).clone().multiplyScalar(v)
const cube=new T.BoxGeometry(1,1,1)
const qa=new T.Quaternion,mat=new T.Matrix4,normal=new T.Matrix3, v=new T.Vector3,dim=new T.Vector3,side=new T.Vector3(1,0,0),up=new T.Vector3(0,1,0),along=new T.Vector3(0,0,1)
const edgeA=vec(),edgeB=vec(),n=vec()
const cyls=[],spheres=[]
export function cylinder(ns=8){return cyls[ns]??=new T.CylinderGeometry(1,1,1,ns)}
export function sphere(ns=8){return spheres[ns]??=new T.SphereGeometry(1,ns,Math.max(4,Math.floor(ns*.6)))}
// Bake repeatable details to a single indexed draw per zone/material, in world space.
export class Batch{
 constructor(){this.pos=[];this.uv=[];this.normal=[];this.color=[];this.index=[]}
 quad(a,b,c,d,color=0xffffff,u0=0,v0=0,u1=1,v1=1,colors=null){
  n.crossVectors(edgeA.subVectors(b,a),edgeB.subVectors(d,a)).normalize()
  const i=this.pos.length/3
  this.pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z)
  this.uv.push(u0,v0,u1,v0,u1,v1,u0,v1)
  let cc=col(color)
  for(let k=0;k<4;k++){if(colors)cc=col(colors[k]);this.normal.push(n.x,n.y,n.z);this.color.push(cc.r,cc.g,cc.b)}
  this.index.push(i,i+1,i+2,i,i+2,i+3)
  return this
 }
 add(geo,center,size,color,rotation=0){
  const j=this.pos.length/3,cc=col(color)
  const {position:P,normal:N,uv:U}=geo.attributes
  if(typeof rotation==='number')qa.setFromAxisAngle(up,rotation)
  else if(rotation.isQuaternion)qa.copy(rotation)
  else qa.setFromEuler(rotation)
  mat.compose(center,qa,size)
  normal.getNormalMatrix(mat)
  for(let i=0;i<P.count;i++){
   v.fromBufferAttribute(P,i).applyMatrix4(mat)
   this.pos.push(v.x,v.y,v.z)
   v.fromBufferAttribute(N,i).applyNormalMatrix(normal)
   this.normal.push(v.x,v.y,v.z)
   this.color.push(cc.r,cc.g,cc.b)
   this.uv.push(U.getX(i),U.getY(i))
  }
  if(geo.index){for(const i of geo.index.array)this.index.push(j+i)}
  else for(let i=0;i<P.count;i++)this.index.push(j+i)
  return this
 }
 box(p,x,y,z,c,r=0){return this.add(cube,p,dim.set(x,y,z),c,r)}
 oval(p,x,y,z,c,r=0,ns=8){return this.add(sphere(ns),p,dim.set(x,y,z),c,r)}
 pole(p,r,h,c,ns=8){return this.add(cylinder(ns),p,dim.set(r,h,r),c)}
 beam(a,b,r,c,ns=6){
  const dir=edgeB.subVectors(b,a),l=dir.length()
  return this.add(cylinder(ns),edgeA.lerpVectors(a,b,.5),dim.set(r,l,r),c,qa.setFromUnitVectors(up,dir.normalize()))
 }
 geometry(){
  const g=new T.BufferGeometry()
  for(const [name,arr,size] of [['position',this.pos,3],['normal',this.normal,3],['color',this.color,3],['uv',this.uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(arr,size))
  g.setIndex(this.index)
  g.computeBoundingSphere()
  this.pos=this.uv=this.normal=this.color=this.index=null
  return g
 }
 mesh(parent,material,cast=false,receive=true,name=''){
  if(!this.index.length)return null
  const obj=new T.Mesh(this.geometry(),material)
  obj.castShadow=cast;obj.receiveShadow=receive;obj.name=name
  parent.add(obj)
  return obj
 }
}
export function drawTex(w,h,draw,repeat=true){
 const c=document.createElement('canvas'); c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
 if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping
 t.anisotropy=8
 return t
}
// Matt, but lit by the sky picture of the scene like everything around the town
export const lambert=(params={})=>new T.MeshStandardMaterial({color:0xdedede,vertexColors:true,roughness:.93,envMapIntensity:.9,...params})
export const std=(params={})=>new T.MeshStandardMaterial({vertexColors:true,...params})
export const basic=(params={})=>new T.MeshBasicMaterial({vertexColors:true,...params})
