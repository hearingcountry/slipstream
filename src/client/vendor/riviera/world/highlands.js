// Distant Côte d’Azur, in the same metre frame as the foreground town.
// Wind-sheared canopies are lit as convex forms, with a second scale of
// detail for the clusters of needles that break up the silhouette.
import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {vec,rng,tint,root} from './mesh.js'
import {sunOnMap} from './lighting.js'
import {footprints} from './footprints.js'

export function hills(g,maps,beds){
 const canopy=root(g),r=rng(1917),patches=new Map()
 const ground=footprints.groves??[]
 const olives=[0x465233,0x425640,0x33422b,0x43513a,0x4a563b,0x4b5d3b,0x546037,0x465036]
 const scatter=(x,y,z,w,h,color,near)=>{
  const key=(near?'n':'f')+Math.floor(x/790)+','+Math.floor(z/790)
  if(!patches.has(key))patches.set(key,[])
  patches.get(key).push([x,y,z,w,h,color,near])
 }
 for(let i=0;i<ground.length;i+=4){
  let x=ground[i],y=ground[i+1],z=ground[i+2]
  const d=Math.hypot(x-footprints.centre[0],z-footprints.centre[1]),near=d<840
  const reach=d<850?1:d<1530?1.43:d<2790?1.92:2.3
  const t=r(),w=reach*(1.89+2.27*r()),h=w*(.57+.38*r())
  const c=tint(olives[Math.floor(olives.length*r())],(.59+.43*r())*(.7+.62*ground[i+3]/76))
  if(near){
   // The lower slopes can be seen at street level. The same surveyed root
   // point grows a real trunk and open canopy at each of these locations.
   beds.push([t<.11?'cypress':'pine',vec(x,y-.1,z),t<.11?h*4.4:h*2.25+2.1,t<.11?w*.41:w*1.15,0])
   continue
  }
  if(d<1120){
   if(t<.11)scatter(x,y+h*.9,z,w*.45,h*2.42,tint(c,.61),true)
   else{
    const b=y+h*.65
    scatter(x,b,z,w,h,c,true)
    for(let j=0;j<2;j++){
     const a=(j+r()*.33)*3.142
     scatter(x+Math.sin(a)*w*.67,b+h*(r()-.18),z+w*.6*Math.cos(a),.51*w,.62*h,tint(c,.97+.24*r()),true)
    }
   }
  } else if(i%8===0)scatter(x,y+h*.35,z,w*1.36,h*1.2,c,false) // every second one, a little wider
 }
 let m=new T.MeshBasicMaterial({})
 m.onBeforeCompile=s=>{
  s.uniforms.fleck={value:maps.noise}
  s.uniforms.sunDir={value:sunOnMap}
  s.vertexShader='varying vec3 crown,branchN; uniform vec3 sunDir;\n'+s.vertexShader
    .replace('#include <project_vertex>',`
      crown=(instanceMatrix*vec4(position,1.)).xyz;
      branchN=normalize(mat3(instanceMatrix)*normal);
      #include <project_vertex>
    `)
  s.fragmentShader='varying vec3 crown,branchN; uniform sampler2D fleck; uniform vec3 sunDir;\n'+s.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=(crown.xz+crown.y*vec2(.38,.87));
      vec3 speckle=texture2D(fleck,st*.00472).rgb;
      float light=max(.0,dot(normalize(branchN+(speckle.gbr-.5)*.85),sunDir));
      float sky=.31+.16*branchN.y+.085*speckle.r;
      float sun=light*(.69+.58*speckle.r);
      diffuseColor.rgb*=vec3(.71,.878,1.04)*sky+vec3(1.2,1.01,.85)*sun;
    `)
 }
 // Index the 12 shared corners of the near crowns. The subpixel canopy
 // on the remote escarpment only needs the six extremities of the ellipsoid.
 function indexed(g){
  g.deleteAttribute('uv');g.deleteAttribute('normal')
  const merged=mergeVertices(g)
  merged.setAttribute('normal',merged.attributes.position)
  return merged
 }
 const high=indexed(new T.IcosahedronGeometry(1,0)),low=indexed(new T.OctahedronGeometry(1,0))
 const dummy=new T.Object3D()
 for(let patch of patches.values()){
  const o=new T.InstancedMesh(patch[0][6]?high:low,m,patch.length)
  o.layers.set(1)
  for(let i=0;i<patch.length;i++){
   let [x,y,z,w,h,c,near]=patch[i]
   dummy.position.set(x,y,z)
   dummy.rotation.set(.16*r(),6.283*r(),r()*.15-.075)
   dummy.scale.set(w,h,w*(.67+.41*r()))
   dummy.updateMatrix()
   o.setMatrixAt(i,dummy.matrix);o.setColorAt(i,c)

  }
  o.computeBoundingSphere()
  o.name='Stone pine and holm oak · Alpes-Maritimes'
  canopy.add(o)
 }
 return canopy
}
