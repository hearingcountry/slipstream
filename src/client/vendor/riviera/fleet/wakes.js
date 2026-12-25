import * as T from 'three';

// Swept strips sample each launch's previous course. At the tight turns
// near the upper quay this leaves a curved trail behind the stern.
export function wakes(parent,boats,maps,time){
  const slices=43,rows=slices+1,n=rows*boats.length*2;
  const geo=new T.BufferGeometry(),tri=[];
  const vectors=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  const coordinates=new T.BufferAttribute(new Float32Array(n*4),4);
  for(const [k,b] of boats.entries()){
    const run=b.speed*5.61+b.length;
    b.trail=run;
    for(let j=0;j<rows;j++){
      const d=run*j/slices;
      const half=b.beam*.917+Math.max(0,d-.201*b.length)*.343;
      const i=(k*rows+j)*2;
      for(let a=0;a<2;a++)coordinates.setXYZW(i+a,(a?1:-1)*half,d,b.length,run);
      if(j<slices)tri.push(i,i+1,i+2,i+3,i+2,i+1);
    }
  }
  geo.setAttribute('position',vectors);geo.setAttribute('course',coordinates);geo.setIndex(tri);
  const mat=new T.ShaderMaterial({
    name:'Tender wake • bow wash and propeller trail',
    uniforms:{noiseMap:{value:maps.noise},clock:time},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 course;
      varying vec4 vRoute;
      varying vec2 water;
      void main(){
        vRoute=course;
        water=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D noiseMap;
      uniform float clock;
      varying vec4 vRoute;
      varying vec2 water;
      float band(float x,float w){
        x/=w;return exp(-x*x);
      }
      void main(){
        float d=vRoute.y,L=vRoute.z;
        float stern=d-.93*L;
        float t=max(0.,stern)/(vRoute.w-.93*L);
        float w=L<9.0?1.27:1.52;
        float x=abs(vRoute.x);
        vec3 fine=texture2D(noiseMap,water*.047+vec2(.002,-.008)*clock).rgb;
        vec3 coarse=texture2D(noiseMap,water*.005+vec2(.0006,.002)*clock+fine.gb*.0014).rgb;
        float fade=(1.-smoothstep(.018,1.,t))*(1.-smoothstep(370.,835.,distance(cameraPosition.xz,water)));
        float rough=(coarse.r-.5)*.414+(fine.r-.5)*.303;
        float neck=w*(.09+.91*smoothstep(.0,.37,d/L));
        float shadow=(1.-smoothstep(neck*.774,neck+.58,x))*(1.-smoothstep(.886,1.05,d/L))*smoothstep(-.019,.07,d/L);
        float crest=w*.428+d*.244;
        float spread=x-crest+rough*(.57+.078*d);
        float wave=(band(spread,.124+d*.013)+.37*band(spread+.558+d*.043,.171+d*.013));
        float bow=wave*smoothstep(.36,2.061,d)*(.71+.28*cos(1.701*d-.97*clock));
        float eddy=band(x+.321*rough,.81+max(0.,stern)*.084)*smoothstep(-.59,1.,stern);
        float ripple=sin(stern*5.73-x*x*.91+2.71*clock+coarse.r*4.8);
        float whirl=eddy*(.774+.136*ripple+.859*rough);
        float foam=clamp((bow+whirl)*(.539+.711*fine.r+.34*coarse.g),0.,1.);
        vec3 bubbles=mix(vec3(.18,.491,.551),vec3(.972,1.,.998),smoothstep(.073,.77,foam));
        vec3 color=mix(vec3(.003,.033,.047),bubbles,smoothstep(.022,.327,foam));
        float alpha=max(.732*shadow,.842*foam)*fade;
        if(alpha<.01)discard;
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.name='Water taxi • wake ribbons';
  mesh.layers.set(1);mesh.renderOrder=2;parent.add(mesh);
  const p={},sphere=new T.Sphere();
  return {mesh,update(camera,frustum,stats){
    let changed=false;
    for(let k=0;k<boats.length;k++){
      const b=boats[k];
      sphere.center.set(b.x,0,b.z);sphere.radius=b.trail;
      if(camera.position.distanceTo(sphere.center)>871||!frustum.intersectsSphere(sphere)){
        if(b.foam){
          vectors.array.fill(0,k*rows*6,(k+1)*rows*6);b.foam=false;changed=true;
        }
        continue;
      }
      b.foam=true;changed=true;
      for(let j=0;j<rows;j++){
        const i=(k*rows+j)*2;
        const lateral=coordinates.getX(i+1),d=coordinates.getY(i);
        b.path.at(b.travel+b.length*.439-d,p);
        const y=.067+.009*Math.sin(d*.83+time.value);
        vectors.setXYZ(i,p.x-lateral*p.nz,y,p.z+lateral*p.nx);
        vectors.setXYZ(i+1,p.x+lateral*p.nz,y,p.z-lateral*p.nx);
      }
    }
    mesh.visible=boats.some(b=>b.foam);
    if(changed)vectors.needsUpdate=true;
    if(mesh.visible){stats.calls++;stats.triangles+=tri.length/3}
  }};
}
