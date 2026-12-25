import * as T from 'three';
import {sunDir} from '../world/lighting.js';

function transoms(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d');
  const first=['ALBA','ALTA','VITA','MAREA','GIOIA','DOLCE','VELA','LUCE','RIVA','PRIMA','VILLA','ISOLA'];
  const last=['BLU','ROSSA','CHIARA','D’ORO','NUOVA','BELLA','LIBERA','DI MARE','DEL SOLE','SERENA','D’ESTATE'];
  ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#fff';
  for(let i=0;i<128;i++){
    const x=(i%4)*512,y=(i>>2)*64;
    const name=i===126?'A Z Z U R R A':i===127?'CAP FERRAT':first[(i*7)%first.length]+' '+last[(i*31)%last.length];
    ctx.font=i%2?'italic 600 51px Georgia, serif':'bold 46px Helvetica Neue, Arial, sans-serif';
    ctx.fillText(name,x+256,y+34,504);
  }
  const texture=new T.CanvasTexture(canvas);texture.anisotropy=4;
  texture.name='Stern engravings';
  return texture;
}

export function marineMaterial(time,low=false,maps={}){
  const mat=low?new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}):
    new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1,metalness:1});
  mat.name=low?'Fleet • distant':'Fleet • glazed marine finishes';
  const labels=low?null:transoms();
  mat.customProgramCacheKey=()=>low?'harbor-distant':'harbor-near';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fleetTime=time;
    shader.uniforms.marineSun={value:sunDir};
    shader.uniforms.anchorage={value:maps.reflection};
    if(labels)shader.uniforms.fleetLetters={value:labels};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        attribute vec4 vessel,finish;
        uniform float fleetTime;
        varying vec3 vShip;
        varying vec4 vMarine;
        varying vec2 vCode;
      `)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        float type=finish.z;
        float hue=vessel.x;
        vShip=position;vMarine=finish;vCode=uv;
        vec3 navy=vec3(.012,.026,.045);
        vec3 marine=vec3(.076,.133,.188);
        vec3 cloud=mix(vec3(.918,.891,.826),vec3(.824,.87,.899),vessel.y);
        vec3 hull=hue<.56?cloud:hue<.722?vec3(.518,.544,.56):hue<.85?navy:hue<.915?vec3(.051,.061,.064):vec3(.247,.304,.306);
        if(type>.5&&type<1.5){
          vColor.rgb*=hull;
        }else if(type>1.5&&type<2.5){
          vColor.rgb*=mix(vec3(.018,.018,.017),vec3(.012,.026,.032),vessel.y);
          vMarine.w=vessel.y+(vessel.z>125.5?2.:0.);
        }else if(type>2.5&&type<3.5){
          vColor.rgb*=mix(vec3(.741,.691,.596),vec3(1.02,1.101,1.207),vessel.y);
          if(vessel.z>125.5)vMarine.w=vessel.z-124.;
        }else if(type>3.5&&type<4.5){
          vColor.rgb*=vessel.y<.48?cloud:navy;
        }else if(type>4.5&&type<5.5){
          vColor.rgb*=hue>.72?cloud:marine;
        }else if(type>5.5&&type<6.5){
          float t=fleetTime*3.8+vessel.y*25.;
          transformed.z+=uv.x*(.176*sin(t+uv.x*7.83)+.092*sin(13.*uv.x-t*1.9+uv.y*.9));
          transformed.y+=uv.x*.072*sin(t*.78+uv.x*4.66);
          vMarine.w=vessel.x;
        }else if(type>6.5&&type<7.5){
          vCode=(vec2(mod(vessel.z,4.),31.-floor(vessel.z/4.))+uv)/vec2(4.,32.);
          vColor.rgb*=navy;
        }else if(type>8.5&&type<9.5){
          vColor.rgb*=vessel.y<.62?cloud:vessel.y<.76?vec3(.115,.204,.309):vessel.y<.91?vec3(.617,.51,.38):vec3(.715,.308,.128);
        }else if(type>9.5&&type<10.5){
          transformed.x+=.23*sin(.72*fleetTime+position.y*.151+vessel.y*4.)*uv.x*(1.-uv.y);
        }
        float farDock=smoothstep(81.,428.,distance(cameraPosition,(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz));
        vColor.rgb*=1.-(.07+.09*vessel.y)*farDock;
      `)
      .replace('#include <project_vertex>',`#include <project_vertex>
        // The balcony lens focuses down to 21 mm. The 24-bit depth buffer
        // cannot resolve the 2 cm reveals of a portlight from 220 m away.
        // Shift only the stamped appliqués by their layer order in clip
        // space. Leave shadow, oblique and rear-facing cameras untouched.
        if(finish.w<0. && projectionMatrix[3].z>-.099 && projectionMatrix[3].z<0.){
          gl_Position.z+=finish.w*0.000000212*min(239.,gl_Position.w);
        }
      `);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform sampler2D fleetLetters;
        uniform sampler2D anchorage;
        uniform vec3 marineSun;
        uniform float fleetTime;
        varying vec3 vShip;
        varying vec4 vMarine;
        varying vec2 vCode;
      `)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float hullKind=vMarine.z;
        if(hullKind>5.5&&hullKind<6.5){
          vec3 red=vec3(.679,.015,.023),blue=vec3(.012,.055,.244);
          float f=vMarine.w;
          vec3 white=vec3(.89,.858,.803);
          vec3 flags=vCode.y>.5?red:white;
          if(f>.43&&f<.69)flags=vCode.x<.333?blue:vCode.x>.663?red:white;
          else if(f>.69&&f<.85)flags=vCode.x<.333?vec3(.041,.25,.112):vCode.x>.663?red:white;
          else if(f>.85)flags=vCode.y>.671?red:vCode.y<.33?blue:white;
          diffuseColor.rgb*=flags;
        }
        ${low?'':`
        if(hullKind>6.5&&hullKind<7.5){
          if(texture2D(fleetLetters,vCode).a<.378)discard;
        }
        if(hullKind>2.5&&hullKind<3.5){
          float u=vShip.x*8.51;
          float grain=.5+.5*cos(2.73*floor(u));
          float width=max(fwidth(u),.001);
          float seam=1.-smoothstep(.028-width*.5,.028+width*.5,abs(fract(u)-.5));
          float end=abs(fract(vShip.z*.343+floor(u)*.339)-.5);
          diffuseColor.rgb*=1.-.117*grain-.317*seam*(1.-smoothstep(.21,.79,width))-.183*(1.-smoothstep(.001,.008,end));
          if(vMarine.w>1.5){
            // The deck above projects its shade onto the teak well beyond
            // the dynamic shadow camera's 80 metre trackside footprint.
            float level=vShip.y;
            vec4 roof=vec4(0.);
            if(vMarine.w<2.5){
              if(level<10.6)roof=vec4(9.71,-45.17,30.11,11.52);
              else if(level<14.6)roof=vec4(8.95,-36.22,30.74,15.58);
              else if(level<18.7)roof=vec4(8.12,-27.47,23.61,19.53);
              else roof=vec4(6.26,-17.22,8.21,23.14);
            }else{
              if(level<7.17)roof=vec4(4.87,-19.05,12.92,7.74);
              else if(level<10.2)roof=vec4(4.42,-14.64,11.34,10.85);
              else roof=vec4(3.78,-7.54,5.30,13.80);
            }
            vec2 p=vShip.xz+vec2(.714,.865)*(roof.w-level);
            float radius=p.y>0.?roof.x*.816:roof.x*.384;
            vec2 q=vec2(abs(p.x)-roof.x,max(roof.y-p.y,p.y-roof.z))+radius;
            float edge=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-radius;
            float lit=smoothstep(-.166,.168,edge);
            diffuseColor.rgb*=mix(vec3(.248,.303,.417),vec3(1.),lit);
          }
        }
        `}
      `);
    if(!low)shader.fragmentShader=shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        roughnessFactor*=vMarine.x;
        metalnessFactor*=vMarine.y;
      `);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        vec3 r=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float lightAngle=max(0.,dot(r,marineSun));
        float shine=smoothstep(.36,.843,vMarine.y);
        float drop=1.-smoothstep(.28,.481,vMarine.x);
        outgoingLight+=vec3(1.,.936,.812)*drop*(.336+shine*5.27)*pow(lightAngle,128.);
        if(hullKind>7.5&&hullKind<8.5){
          // Sun refracted onto the turquoise tiled floor of the aft pool.
          // The shorter waves fade once their pitch falls below two pixels.
          vec2 p=vShip.xz;
          vec2 phase=vec2(dot(p,vec2(4.78,3.24)),dot(p,vec2(3.31,-4.94)));
          float t=fleetTime*.728;
          vec2 rip=sin(phase+t+sin(phase.yx*.729-1.46*t));
          float ray=abs(rip.x+rip.y+.461*sin(dot(p,vec2(1.83,6.16))+t));
          float focus=1.-smoothstep(.021,.167,ray);
          float weight=1.-smoothstep(.082,.271,max(length(dFdx(p)),length(dFdy(p))));
          vec2 tile=abs(fract(4.88*p+.177*rip)-.5);
          float grout=smoothstep(.456,.492,max(tile.x,tile.y));
          float sun=pow(max(0.,.5+.25*(rip.x+rip.y)),37.);
          outgoingLight*=.78+.105*rip.y+weight*(.157*grout+.377*focus);
          outgoingLight+=vec3(.011,.084,.128)+weight*vec3(.286,.377,.438)*sun;
        }
        if(hullKind>1.5&&hullKind<2.5){
          float charter=step(1.5,vMarine.w);
          float glassSeed=vMarine.w-2.*charter;
          float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
          float panel=floor(vShip.z*.637)+floor(vShip.x*.804);
          float tilt=sin(panel*111.9+glassSeed*29.13);
          float elevation=r.y*.439+.037*tilt;
          vec2 af=vec2(fract(.427+atan(r.z,r.x)*.159155+.0026*tilt),.51+asin(clamp(elevation,-1.,1.))*.31831);
          vec3 sky=mix(vec3(.014,.021,.024),vec3(.096,.128,.145),smoothstep(-.17,.22,r.y));
          vec3 image=min(vec3(1.53),texture2D(anchorage,af).rgb);
          vec3 tint=mix(vec3(.739,.657,.552),vec3(.547,.657,.702),glassSeed);
          outgoingLight=outgoingLight*.663+sky*(.214+.397*grazing);
          outgoingLight+=image*tint*(.136+.298*grazing+.094*charter)*(.819+.354*glassSeed+.078*tilt);
          outgoingLight*=.816+.184*smoothstep(-.142,.181,r.y);
          outgoingLight+=charter*vec3(.004,.011,.021)*(1.+.33*tilt);
          if(charter>.5){
            // A deep roof brow above a bank of individually framed panes.
            // Warm drawn shades are visible behind a few of the side lights.
            float blind=smoothstep(.438,.511,tilt)*step(.5,cos(panel*4.71));
            float hem=smoothstep(.064,.127,vCode.y)*smoothstep(.18,.29,1.-vCode.y);
            float slats=.68+.32*cos(vShip.z*42.);
            outgoingLight+=vec3(.053,.046,.034)*blind*hem*slats;
            outgoingLight*=vec3(.821,.887,.943)*(.697+.303*hem);
            outgoingLight+=vec3(.019,.027,.049)*smoothstep(.335,.864,vCode.y);
          }
        }
        if(hullKind>10.5){
          // Gelcoat picks up the blue color of the water low on the hull.
          // The bulwark and rolled brow catch a broad secondary highlight
          // from the white ships opposite, even on the shaded side.
          vec3 n=inverseTransformDirection(normal,viewMatrix);
          float face=1.-smoothstep(.24,.96,abs(n.y));
          float shadow=1.-smoothstep(-.26,.658,dot(n,marineSun));
          float depth=smoothstep(.08,3.741,vShip.y);
          float broad=.531+.469*smoothstep(-.653,.739,n.z);
          float slope=smoothstep(-.229,.117,n.y);
          vec3 tint=mix(vec3(.088,.181,.273),vec3(.246,.321,.427),depth);
          outgoingLight+=tint*shadow*face*(.39+.61*slope)*(.569+1.108*vMarine.w)*broad;
          outgoingLight+=vec3(1.,.94,.81)*.138*vMarine.w*smoothstep(-.18,.163,n.y);
          outgoingLight*=.376+.624*smoothstep(-.112,1.291,vShip.y);
          float bounce=(1.-smoothstep(1.311,8.527,vShip.y))*face;
          outgoingLight*=mix(vec3(1.),vec3(.489,.655,.883),bounce);
        }
        if(hullKind>.5&&hullKind<1.5){
          float depth=1.-smoothstep(-.24,2.19,vShip.y);
          outgoingLight=mix(outgoingLight,outgoingLight*vec3(.53,.81,.855)+vec3(.003,.021,.023),depth*.839);
        }
        #include <opaque_fragment>
      `);
  };
  return mat;
}
