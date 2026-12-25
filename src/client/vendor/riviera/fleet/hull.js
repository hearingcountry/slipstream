import {abs,min,max,mix,sin,cos,PI,TAU,clamp,smooth,lerp,shift,white,ivory,shade,under,carbon,ink,chrome,steel,brass,teak,oak,paint,glass,stripe,title,fender} from './yard.js';

export function rails(b,points,h=.89,spacing=1.64){
  if(!b.q||points.length<2)return;
  const hi=b.q===3,post=hi?.019:.026;
  for(let j=1;j<points.length;j++){
    const a=points[j-1],c=points[j];
    const p=shift(a,0,h,0),r=shift(c,0,h,0);
    if(hi)b.rod(p,r,.026,chrome,4);
    else b.strip(p,r,b.q===2?.044:.065,steel);
    if(b.q<2)continue;
    b.strip(shift(a,0,h*.505,0),shift(c,0,h*.505,0),.019,steel);
    if(hi)b.strip(shift(a,0,h*.254,0),shift(c,0,h*.254,0),.012,steel);
    let n=Math.ceil(Math.hypot(a[0]-c[0],a[2]-c[2])/spacing);
    for(let i=j===1?0:1;i<=n;i++){
      b.rod(lerp(a,c,i/n),lerp(p,r,i/n),post,chrome,hi?5:3);
    }
  }
}

// A flared hull measured at successive longitudinal stations. A common
// interpolant is also used by the rubbing strake, ports, rails and fenders.
export function hull(b,model,{deck,transom=-.43,flare=1,rise=1,open=false}){
  const {length:L,beam:B,style}=model;
  const W=.5*B,aft=L*transom,fore=L*.499;
  b.aft=aft;b.deck=deck;
  const n=[6,10,19,32][b.q],q=b.q;
  const long=L>18,large=L>27;
  const stem=style===13?.005:style===12?.137:style===1||style===2?.034:.076;
  const raised=large&&!model.rig&&!model.liner;
  const guard=u=>raised?deck*(style===12?.49:1)*(.061+.341*smooth(.379,.654,u)-.072*smooth(.701,.943,u)):0;
  const knots=[];
  for(let j=0;j<=n;j++){
    const t=1-Math.pow(1-j/n,1.34);
    const a=mix(aft,fore,t);
    const y=deck*(1+rise*.262*smooth(.619,1,t));
    const fullness=style===13?5.12:style===12?3.27:style===1?4.5:3.67;
    const w=W*(.855+.145*smooth(0,.256,t))*(.014+.986*Math.pow(max(0,1-t**fullness),.65));
    knots.push({a,y,w,s:stem*L*t**5.1});
  }
  const evaluate=(i,h,s,off=0)=>{
    const k=knots[i],f=1-h;
    const x=k.w*(1-.082*f*flare+.235*min(h-.033,0))+off;
    return [s*x,k.y*h,k.a-k.s*f];
  };
  const at=(u,h,s,off=0)=>{
    const t=clamp(u)*n,i=min(n-1,Math.floor(t));
    return lerp(evaluate(i,h,s,off),evaluate(i+1,h,s,off),t-i);
  };
  const sideBand=(s,u,v,low,high,f,pad=.03,steps=1)=>{
    b.patch(steps,1,(x,y)=>at(mix(u,v,x),mix(low,high,y),s,pad),f);
  };
  for(const s of [-1,1]){
    const sections=q>1?[-.34,.021,.081,.935,1]:[-.38,.085,1];
    b.patch(n,sections.length-1,(u,v,i,j)=>{
      const f=sections[j];
      return [...evaluate(i,f,s),u,v,.48+.52*smooth(-.12,.46,f)];
    },paint);
    if(raised){
      // Sheer rises to a deep bulwark over the foredeck. The inside face
      // and rounded cap carry down to the aft stairs at a shallower height.
      const lip=(u,f,pad=0)=>shift(at(u,1,s,pad),0,guard(u)*f,0);
      b.patch(n,1,(u,v)=>lip(u,v,.004-.043*v),white);
      if(q){
        b.patch(n,1,(u,v)=>lip(u,1,-.039-v*.172),ivory);
        b.patch(n,1,(u,v)=>lip(u,v,-.211),shade);
        b.patch(n,1,(u,v)=>lip(u,.66+.23*v,.011),stripe);
      }
      if(q>1){
        b.patch(n,1,(u,v)=>shift(lip(u,1,-.028),0,v*.046,0),chrome);
        for(const t of [.225,.321,.623,.77,.931]){
          const center=lip(t,.366,-.004);
          b.ball(center,[.025,.053,.225],ink,6,3);
        }
      }
    }
    if(!q)continue;
    sideBand(s,0,1,.048,.096,ink,.009,n);
    if(long){
      sideBand(s,0,1,.889,.966,white,.016,n);
      sideBand(s,0,1,.912,.928,chrome,.022,n);
      if(q>1)sideBand(s,.013,.821,.143,.158,stripe,.018,n);
      // Side glazing sits inside the upper contour of the chine.
      const banks=large?[[.064,.248],[.272,.481],[.498,.628]]:[[.15,.5]];
      for(const [a,z] of banks){
        sideBand(s,a,z,.394,.705,ink,.033,q>1?7:3);
        if(q>1){
          sideBand(s,a+.002,z-.002,.413,.684,glass,.044,8);
          const panes=Math.ceil((z-a)*L/1.87);
          for(let i=1;i<panes;i++){
            const u=mix(a,z,i/panes);
            sideBand(s,u-.0015,u+.0015,.407,.687,steel,.06);
          }
        }
      }
      if(q>1){
        for(let j=0;j<(large?5:3);j++){
          const p=at(.663+j*.026,.629,s,.021);
          b.ball(p,[.044,.143,.167],steel,7,4);
          b.ball(shift(p,.031*s,.003,0),[.03,.111,.138],ink,7,4);
        }
        sideBand(s,.838,.88,.733,.817,ink,.035,3);
        b.ball(at(.854,.762,s,.061),[.083,.076,.136],chrome,7,4);
      }
    }else if(!open){
      sideBand(s,.151,.531,.455,.755,glass,.024,5);
    }
    const edge=(t,h=.01)=>shift(at(t,1,s,raised?-.133:-.062),0,h+guard(t),0);
    if(long&&q>1){
      // Bulwark upstand, painted lip and stainless cap rail.
      if(!raised)b.patch(n,1,(u,v)=>shift(edge(u),0,.149*v,0),ivory);
      const points=Array.from({length:q===3?18:9},(_,i)=>{
        const t=mix(.018,.986,i/(q===3?17:8));
        return edge(t,raised?.054:.17);
      });
      rails(b,points,.729,q===3?1.7:3);
    }else if(q&&L>10){
      rails(b,[edge(.624),edge(.792),edge(.876),edge(.99)],raised?.51:.59);
    }
    if(q>1&&L>9&&!open){
      // Inflatable side fenders on individual lanyards.
      const count=large?5:3;
      for(let j=0;j<count;j++){
        const t=.113+j*.52/(count-1);
        const r=clamp(B*.034,.08,.253);
        const base=at(t,.455,s,r+.078),tip=shift(base,0,r*2,0);
        b.rod(edge(t,.16),tip,.014,ink,4);
        b.ball(base,[r,r*2.41,r],fender,8,5);
        if(q===3)b.disc(shift(base,0,r*1.125,0),r*.917,.056,shade,7);
      }
    }
  }
  b.patch(n,1,(u,v,i)=>evaluate(i,1,v?1:-1),L>9.5?teak:ivory);
  if(long&&q)for(const s of [-1,1]){
    b.patch(n,1,(u,v,i)=>shift(evaluate(i,1,s,v?-.079:-.037*B),0,.024,0),white);
  }
  for(const k of [0,n])b.patch(1,2,(u,v)=>evaluate(k,mix(-.28,1,v),u?1:-1),paint);
  if(!q)return {at,aft,fore};
  if(long){
    const th=clamp(L*.013,.33,.69),wp=W*.822;
    // Stern beach club, teak landing and the twin stairs to the main deck.
    b.layer([[th-.25,wp*.955,-L*.496,aft+.12,.195],[th-.04,wp,-L*.5,aft+.18,.25],[th,wp*.971,-L*.498,aft+.19,.23]],white,teak,q>1?3:1);
    const width=clamp(B*.121,.64,1.17);
    for(const s of [-1,1]){
      const x=s*(wp-width*.6);
      const start=-L*.486,end=aft+.047;
      const steps=q>1?max(4,Math.round((deck-th)/.216)):2;
      const dz=(end-start)/steps,dy=(deck-th)/steps;
      for(let i=0;i<steps;i++){
        const z=start+dz*i,h=th+dy*i;
        b.face([x-width*.5,h,z],[x+width*.5,h,z],[x+width*.5,h+dy,z],[x-width*.5,h+dy,z],white);
        b.face([x-width*.5,h+dy,z],[x+width*.5,h+dy,z],[x+width*.5,h+dy,z+dz],[x-width*.5,h+dy,z+dz],teak);
      }
      for(const dir of [-1,1]){
        const px=x+dir*width*.512;
        b.face([px,th,start],[px,th,aft+.15],[px,deck+.14,aft+.11],[px,th+.14,start],white);
      }
      if(q>1)rails(b,[[x+s*width*.493,th+.126,start],[x+s*width*.493,deck+.122,end]],.716);
    }
    b.box([0,mix(th,deck,.371),aft-.022],[B*.484,(deck-th)*.729,.051],shade);
    b.face([wp*.545,th+.148,aft-.057],[-wp*.545,th+.148,aft-.057],[-wp*.545,deck-.686,aft-.057],[wp*.545,deck-.686,aft-.057],glass);
    b.box([0,deck-.328,aft-.056],[wp*1.2,.641,.114],ivory);
    if(q>1){
      const dx=min(1.76,wp*.487),h=deck-.318;
      b.face([dx,h-.221,aft-.118],[-dx,h-.221,aft-.118],[-dx,h+.221,aft-.118],[dx,h+.221,aft-.118],title);
      const anchor=at(.897,1,1);
      b.disc([0,anchor[1]+.061,anchor[2]],.265,.125,steel);
      b.rod([-.381,anchor[1]+.14,anchor[2]],[.381,anchor[1]+.14,anchor[2]],.052,chrome);
      b.rod([0,anchor[1]+.106,anchor[2]],at(.988,1,1),.03,cableColor,5);
      for(const s of [-1,1]){
        for(const [x,z] of [[wp*.93,aft+.57],[W*.817,L*.16]]){
          b.disc([s*x,deck+.074,z],.122,.141,steel,7);
          b.disc([s*x,deck+.142,z],.142,.032,chrome,7);
        }
      }
    }
  }else{
    b.box([0,deck*.52,-L*.464],[B*.685,deck*.201,L*.073],white);
    b.face([-W*.32,deck*.631,-L*.496],[W*.32,deck*.631,-L*.496],[W*.32,deck*.631,-L*.417],[-W*.32,deck*.631,-L*.417],teak);
  }
  return {at,aft,fore};
}
const cableColor=[0x594d3b,.51,.48];
