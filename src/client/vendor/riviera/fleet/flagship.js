// Private charters moored side-to along Jules Soccal. Dimensions are metres.
// Local +Z points toward the stem. Each level has its own windscreen spline,
// exterior gallery, roof and cantilever supports. Only the antenna array and
// filled hull silhouettes are retained in the very distant/mirror template.
import {
  PI,TAU,sin,cos,smooth,clamp,mix,min,max,lerp,shift,outline,white,shade,ivory,chrome,
  carbon,teak,oak,glass,steel,pool,pennant,pillow,canvas,title,red,green,ink,cable,
  brass,fender
} from './yard.js'
import {rails} from './hull.js'

const cream=[0xf8f8f4,.216,.061,11,.731]
const cornice=[0xfffffd,.204,.08,11,.994]
const frost=[0xe2e6eb,.283,.149,11,.466]
const underside=[0xa9a5a3,.52,.03]
const belt=[0x172634,.217,.38]
const cobalt=[0x184467,.56,.072]
const marine=[0x0f1420,.36,.26]
const wire=[0x879096,.318,.551]
const darkSeat=[0x24394e,.59,.038]
const champagne=[0xedd8ab,.63,.094]
const island=[0x3c511e,.775,.054]
const lower=[0xf2f2ef,.25,.079,11,.121]
// Negative parameters request an ordered depth bias for applied trim.
const trim=(f,k=1)=>[f[0],f[1],f[2],f[3]||0,-k]
const sides=[-1,1]
const vessels=[
 {
  // Overall 124 m. Heights rise from the bathing deck to the enclosed bridge
  // and a shorter observation salon set back above its windscreen.
  deck:7.372,aft:-54.498,stem:61.936,flat:26.49,
  hull:[[-54.498,.728],[-52.82,.807],[-46.19,.905],[-35.35,.984],[-20,1],
   [9.33,.999],[17.11,.987],[27.6,.909],[35.51,.799],[45.37,.626],
   [52.18,.424],[57.864,.212],[61.936,.012]],
  // rise, cabin half beam, aft/fore, roof half beam, aft/fore, screen rake
  tiers:[
   [4.147,8.716,-33.37,26.23,9.707,-45.173,30.107,-2.76],
   [4.063,7.66,-27.11,29.413,8.947,-36.22,30.736,-4.125],
   [3.944,6.778,-20.385,22.119,8.12,-27.466,23.614,-2.339],
   [3.614,5.24,-14.213,6.147,6.255,-17.216,8.215,-3.866]
  ],
  sheer:2.34,guard:1.479,satellite:-7.914,step:.868
 },
 {
  deck:4.433,aft:-22.538,stem:26.714,flat:11.6,
  hull:[[-22.538,.832],[-21.1,.902],[-16.5,.964],[-11.11,.999],
   [1.334,1],[7.7,.956],[10.666,.927],[14.219,.839],[18.981,.649],
   [22.85,.419],[25.37,.208],[26.714,.021]],
  tiers:[
   [3.311,4.476,-12.97,11.842,4.866,-19.052,12.921,-2.364],
   [3.103,3.711,-9.046,10.846,4.418,-14.642,11.343,-3.133],
   [2.953,3.057,-5.514,6.617,3.786,-7.54,5.302,-2.584]
  ],sheer:1.207,guard:.712,satellite:-2.612,step:.626
 }
]

// Monotone cubic fit to the measured chine stations, with clamped end
// tangents. Ports, pilot door, belts, deck and rails inherit this contour.
function stationFn(controls){
 const slope=controls.slice(1).map(([x,y],i)=>(y-controls[i][1])/(x-controls[i][0]))
 const derivatives=slope.map((m,i)=>{
   if(!i)return m
   const a=slope[i-1]
   return a*m<=0?0:2*a*m/(a+m)
 })
 derivatives.push(slope.at(-1))
 return x=>{
   let i=0
   while(i<controls.length-2&&controls[i+1][0]<x)i++
   const [a,b]=controls[i],[c,d]=controls[i+1],h=c-a
   const t=clamp((x-a)/h)
   return b+(d-b)*t*t*(3-2*t)+t*(1-t)*h*((1-t)*derivatives[i]-t*derivatives[i+1])
 }
}

function shipHull(b,model,def,big){
 const q=b.q,high=q>1,hi=q===3
 const {length:L,beam:B}=model,W=B*.5
 const {deck:h,aft,stem,flat,hull,guard:up,sheer,step}=def
 b.aft=aft;b.deck=h
 const width=stationFn(hull)
 const n=[13,23,42,73][q]
 const yAt=z=>h+sheer*smooth(flat,stem,z)
 const freeboard=z=>mix(.362,up,smooth(-.235*L,.287*L,z))+.17*smooth(.16*L,stem,z)
 // Finite-width stem, raked into the waterline and flared out at deck height.
 const hullAt=(z,r,s,offset=0)=>{
   const along=smooth(.052*L,stem,z)
   const slender=1-(.048+.175*along**1.67)*(1-r)**2-.24*max(0,.058-r)
   const x=W*width(z)*slender
   const rake=big?4.478:3.635
   return [s*(x+offset),yAt(z)*r,z-rake*along**2.771*(1-r)]
 }
 const topAt=(z,s,y=0,d=0)=>[s*(W*width(z)+d),yAt(z)+y,z]
 const edge=(z,s,y=0,d=0)=>topAt(z,s,freeboard(z)+y,d)
 const sections=q<2?[-.24,0,.251,.81,1]:[-.24,.001,.115,.38,.76,.923,.987,1]
 for(const s of sides){
   b.patch(n,sections.length-1,(u,v,i,j)=>{
    const z=mix(aft,stem,u),t=sections[j]
    const point=hullAt(z,t,s)
    return [...point,u,v,(.566+.434*smooth(-.04,.41,t))*(1-.066*smooth(.884,1,t))]
   },lower)
   b.patch(n,1,(u,v)=>{const z=mix(aft,stem,u);return topAt(z,s,v*freeboard(z),-.064*v)},cream)
   if(q){
    b.patch(n,1,(u,v)=>edge(mix(aft,stem,u),s,0,-.06-.139*v),cornice)
    // The lacquered bulwark is double-sided. A second inner skin only
    // centimetres behind it would shimmer at the apartment's focal length.
    b.patch(n,1,(u,v)=>hullAt(mix(aft,stem,u),.017+.051*v,s,.016),trim(belt))
    b.patch(n,1,(u,v)=>hullAt(mix(aft,stem,u),.888+.018*v,s,.016),trim(chrome))
    b.patch(n,1,(u,v)=>edge(mix(aft,stem,u),s,-.067+.073*v,-.027),trim(chrome))
    if(high)b.patch(n,1,(u,v)=>hullAt(mix(aft,stem,u),.116+.014*v,s,.042),trim(marine))
    const panel=(a,c,g,k,depth,color,sub=1,r=.12)=>{
      const corner=min(.49*(c-a),h*(k-g)*min(.494,r))
      const fillet=r>.2?high?7:4:3
      b.patch(sub,fillet,(u,v)=>{
        const offset=max(0,corner-h*(k-g)*min(v,1-v))
        const cut=corner-Math.sqrt(max(0,corner*corner-offset*offset))
        return hullAt(mix(a+cut,c-cut,u),mix(g,k,v),s,depth)
      },trim(color,color===glass?1.87:color===steel?2.81:.91))
    }
    const ports=big?[[-50.159,-44.418],[-42.29,-34.32],[-33.681,-30.17],
     [-28.417,-12.581],[-11.207,-7.42],[-5.7,10.72],[14.14,18.81],[19.51,25.48],
     [27.414,30.35],[31.11,33.83],[34.91,37.14]]
     :[[-18.7,-14.1],[-13.613,-3.378],[-1.109,8.7],[9.182,12.646],[13.2,15.2]]
    for(const [a,c] of ports){
      const pieces=Math.ceil((c-a)/(big?2.214:1.866))
      panel(a,c,.526,.806,.053,marine,Math.max(3,pieces))
      if(high){
        panel(a+.095,c-.095,.541,.79,.073,glass,Math.max(4,pieces))
        for(let i=1;i<pieces;i++){
          let z=mix(a,c,i/pieces)
          panel(z-.054,z+.054,.53,.796,.092,steel,1,.03)
        }
        if(big)for(let i=0;i<pieces;i++){
          const z=mix(a,c,(i+.5)/pieces)
          const lo=z-.688,hi=z+.688
          panel(lo,hi,.283,.39,.038,ink,3,.4)
        }
      }
    }
    const anchors=big?[39.914,42.29,44.899,47.185,49.163]:[16.62,17.812,18.894,19.877]
    for(let j=0;j<anchors.length;j++){
      const z=anchors[j],w=(big?.779:.413)*(1-.433*j/anchors.length)
      panel(z-w,z+w,.633,.739,.076,belt,3,.69)
      if(hi)panel(z-w+.05,z+w-.05,.649,.72,.089,glass,3,.69)
    }
    const nose=big?53.381:22.126,span=big?1.394:.81
    panel(nose-span,nose+span,.502,.683,.10,marine,6,.745)
    if(high){
      const knot=hullAt(nose,.58,s,.134)
      b.ball(knot,[.146,.32,.44],steel,8,5)
      b.rod(knot,shift(knot,-.21*s,.524,-.142),.12,chrome)
      const fairleads=big?[-49.88,-31.1,-9.697,7.288,21.362,43.615]:[-20.45,-8.712,10.81,15.696]
      const cleats=[]
      for(const z of fairleads){
        const d=big?.526:.344
        const span=freeboard(z)*.35
        b.patch(3,1,(u,v)=>topAt(z+(u-.5)*d*2,s,span+.16*v,.033),trim(ink))
        if(s<0)cleats.push(topAt(z,s,span+.086,.044))
      }
      if(s<0){
        const gate=big?-6.565:-2.23,floor=2.422,H=big?2.349:1.958
        const point=hullAt(gate,floor/h,s,.065),x=point[0]
        b.patch(4,4,(u,v)=>hullAt(gate+1.577*(u-.5),(floor+H*v)/h,s,.037),trim(steel))
        b.patch(4,4,(u,v)=>hullAt(gate+1.449*(u-.5),(floor+.041+(H-.111)*v)/h,s,.066),trim(marine,2))
        b.box([x-.145,floor-.015,gate],[.616,.155,1.724],teak)
        for(const hand of sides){
          const a=[x-.278,floor,gate+hand*.744]
          b.rod(a,shift(a,.042,1.092,0),.047,chrome)
          b.rod(shift(a,.042,1.092,0),shift(a,.281,1.111,0),.038,chrome)
        }
        b.sideDock={cleats,landing:shift(point,-.264,.034,0)}
      }
      const count=big?8:4
      for(let j=0;j<count;j++){
        const z=mix(aft+L*.061,L*.245,j/(count-1))
        const size=big?.356:.261
        const center=topAt(z,s,size*3.1-yAt(z)-.025,size+.068)
        const upper=shift(center,0,size*2.09,0)
        b.rod(edge(z,s,.025,.052),upper,.021,belt,4)
        b.ball(center,[size,2.471*size,size],fender,hi?10:6,hi?7:4)
        if(hi){
          b.disc(shift(center,0,1.71*size,0),size*.752,.086,ivory,9)
          b.disc(shift(center,0,2.353*size,0),size*.232,.13,belt,7)
        }
      }
    }
    const stanchions=[0,9,23,43][q]
    const section=Array.from({length:stanchions},(_,i)=>{
      const z=mix(aft,stem-.368,i/(stanchions-1))
      return edge(z,s,.024,-.119)
    })
    rails(b,section,big?.821:.692,big?2.137:1.614)
   }
 }
 b.patch(n,1,(u,v)=>topAt(mix(aft,stem,u),v?1:-1),teak)
 for(const z of [aft,stem]){
   b.patch(1,sections.length-1,(u,v,i,j)=>hullAt(z,sections[j],u?1:-1),cream)
 }
 if(q){
   for(const s of sides){
    b.patch(n,1,(u,v)=>topAt(mix(aft,stem,u),s,.016,-.062-v*.452),ivory)
    if(high)for(const z of (big?[-52.6,-33.08,-15.713,11.42,27.456,46.013]:[-21.438,-11.372,1.421,15.884])){
      const p=topAt(z,s,.068,-.677)
      b.disc(p,.193,.145,steel,7)
      b.rod(shift(p,0,.126,-.299),shift(p,0,.126,.299),.047,chrome)
    }
   }
   const k=topAt(stem-.488,0,.258),y=k[1]+freeboard(stem)
   b.rod(k,[0,y+1.457,k[2]],.047,chrome)
   if(high)b.ball([0,y+1.457,k[2]],[.105,.088,.104],white)
 }
 // Beach club. Paired staircases descend from the flared transom to the
 // swim platform, which has a low toe rail and stainless boarding ladder.
 const floor=step,z0=-L*.499,w=W*.761
 b.layer([[floor-.546,w*.926,z0+.26,aft+.36,.913],[floor-.129,w,z0,aft+.426,1.286],[floor,w-.111,z0+.044,aft+.443,1.287]],cream,teak,high?5:1)
 const stair=big?1.963:1.189
 const steps=q>1?Math.round((h-floor)/.199):5
 for(const s of sides){
   const x=s*(w-.587*stair)
   const a=z0+(big?1.485:.781),c=aft+.102
   for(let i=0;i<steps;i++){
      const start=mix(a,c,i/steps),end=mix(a,c,(i+1)/steps)
      const l=mix(floor,h,i/steps),u=mix(floor,h,(i+1)/steps)
      b.face([x-stair*.5,l,start],[x+stair*.5,l,start],[x+stair*.5,u,start],[x-stair*.5,u,start],ivory)
      b.face([x-stair*.5,u,start],[x+stair*.5,u,start],[x+stair*.5,u,end],[x-stair*.5,u,end],teak)
   }
   for(const side of sides){
     const X=x+stair*.515*side,wall=side===s?.554:.177
     b.face([X,floor-.066,a],[X,floor-.066,c],[X,h+wall,c],[X,floor+wall,a],cream)
     if(q)rails(b,[[X,floor+wall,a],[X,h+wall,c]],1.016-wall*.566)
   }
   if(high){
     for(let j=0;j<2;j++){
       const x=s*(.942+.871*j)
       b.rod([x,-.246,z0-.119],[x,floor+.482,z0-.119],.026,chrome,6)
       b.rod([x,floor+.482,z0-.119],[x,floor+.49,z0+.27],.026,chrome,6)
       b.rod([x,floor+.482,z0+.27],[x,floor,z0+.27],.025,chrome,6)
     }
     for(let j=0;j<4;j++)b.box([s*1.368,.11+j*.216,z0-.103],[.839,.064,.146],teak)
   }
 }
 const portal=w-1.252*stair,mt=min(3.34,h-step-.63)
 b.box([0,floor+.5*(h-floor),aft-.05],[portal*2.063,h-floor,.117],cream)
 b.box([0,floor+mt*.5+.077,aft-.111],[portal*1.959,mt,.089],marine)
 if(q){
  for(let j=0;j<6;j++){
   const x=portal*.317*(j-2.5)
   b.box([x,floor+mt*.5+.109,aft-.173],[portal*.301,mt-.173,.074],glass)
   if(high)b.box([x+portal*.158,floor+mt*.5+.108,aft-.22],[.056,mt,.052],chrome)
  }
  if(high&&big){
   const home=h-1.293,d=3.45
   b.face([d,home-.451,aft-.127],[-d,home-.451,aft-.127],[-d,home+.451,aft-.127],[d,home+.451,aft-.127],title)
  }
 }
 return {width,edge,topAt,hullAt,yAt,sideAt:z=>W*width(z)}
}

// Rounded salon shells use a different radius at the aft glass and the bow.
// The roof is a much wider independent loft, so the brow casts a deep shadow
// past the raked glazing. Full detail adds perforated stanchions and reveals.
function flyingBridge(b,level,y,prevW){
 const [height,w,,,rw,ra,rz]=level
 const h=y+height,t=b.q>1?6:3
 const end=rz+1.116
 // The smaller yacht's top deck is open aft of a low, frameless spray
 // screen. A carbon hard-top is carried by two pairs of raked struts.
 b.layer([[y,w,-1.496,end,.399,w*.921],[y+.471,w-.093,-1.486,end-.118,.399,w*.874]],cream,teak,t)
 b.layer([[y+.472,w-.053,-1.384,end-.111,.378,w*.892],[y+1.256,w-.314,-.95,end-1.189,.313,w*.84]],glass,null,t)
 b.layer([[y+1.234,w-.31,-.946,end-1.188,.313,w*.84],[y+1.279,w-.302,-.917,end-1.188,.313,w*.84]],chrome,null,t)
 b.layer([[h-.366,rw-.024,ra,rz,1.862,3.399,.54],[h-.238,rw,ra-.14,rz+.153,1.883,3.417]],carbon,carbon,t)
 b.layer([[h-.236,rw-.026,ra-.143,rz+.146,1.915,3.364],[h-.067,rw-.171,ra-.057,rz+.085,1.949,3.36],
   [h,rw-.629,ra+.398,rz-.474,1.448,2.991]],cornice,cream,t)
 for(const s of sides){
   const c=s*(prevW-.644),tip=s*(rw-.317)
   b.face([c,y,-6.591],[c,y,-5.954],[tip,h-.283,-1.113],[tip,h-.288,-3.883],cream)
   b.rod([c,y,-5.918],[tip,h-.31,-1.08],.077,chrome)
   b.rod([s*(w-.073),y+.368,3.297],[tip,h-.298,.492],.124,carbon)
   b.rod([s*2.37,y+.544,4.735],[s*2.744,h-.232,2.689],.056,steel)
   if(!b.q)continue
   b.box([s*1.334,y+.792,2.776],[1.997,.89,.891],cream,true)
   b.box([s*1.334,y+1.256,2.751],[1.822,.107,.878],marine,true)
   b.disc([s*1.166,y+.808,1.66],.089,.941,steel)
   b.cushion([s*1.166,y+1.114,1.566],[.79,.26,.793],pillow)
   b.cushion([s*1.166,y+1.402,1.212],[.79,.628,.127],pillow)
   b.guest(s*1.416,y+.036,-2.536,s*1.491)
   b.guest(s*2.286,y+.036,-2.461,s*1.743)
   b.guest(s*2.417,y+.036,-4.671,2.861)
 }
}

// Consecutive decks on Azzurra share a single swept arch. Inner and outer
// faces meet through a radius on each edge, with a recessed bronze rail.
function arch(b,s,level,y,h,w0,w1){
 const top=level===2
 const a=top?[-4.12,4.394]:[-19.62,-13.698]
 const c=top?[-16.1,-10.24]:[-4.12,4.394]
 const n=b.q>1?12:5
 const loft=(u,v,off=0)=>{
    const z0=mix(a[0],a[1],u),z1=mix(c[0],c[1],u)
    const radial=sin(PI*v)
    const x=mix(w0-.057,w1-.108,v)+.118*radial+off
    const z=mix(z0,z1,v)+radial*(1.972-4.33*u)
    return [s*x,mix(y-.042,h+.025,v),z]
 }
 b.patch(3,n,(u,v)=>loft(u,v,.058*sin(u*PI)),cornice)
 if(b.q>1){
   for(const e of [0,1]){
    b.patch(1,n,(u,v)=>loft(e,v,-.175*u),e?frost:ivory)
   }
   b.patch(1,n,(u,v)=>loft(.819+.018*u,v,.046),trim(brass))
 }
}

function deckhouse(b,base,level,y,prevAft,prevW,big,shape){
 const [height,w,a,z,rw,ra,rz,slope]=base
 const q=b.q,near=q>1,detail=q===3
 const t=[2,3,6,9][q],bridge=level===(big?2:1),top=level===(big?3:2)
 if(top&&!big){
   flyingBridge(b,base,y,prevW)
   return
 }
 const y1=y+height,d=big?(level===1?.82:.707):.513
 const k=big?(bridge?.732:top?.859:.946):.683
 const h=y1-d,m=y+k
 const sx=w*.935,radius=w*(bridge?.971:.835),turn=w*.359
 const aft=a+(top?1.569:.6),fore=z+slope
 const r0=rw*(top?.56:.369),r1=rw*(bridge?.842:.991)
 const p=(s,t,l,extra=0)=>[s*(mix(w,sx,t)+extra),mix(m,h,t),l]
 // Salon sill, swept side panes and their slim graphite top seals.
 b.layer([[y,w-.163,a+.11,z-.12,turn,radius,.42],[m-.14,w,a,z,turn,radius,.83],[m,w,a,z,turn,radius,.93]],cream,null,t)
 b.layer([[m,w,a,z,turn,radius,.941],[h,sx,aft,fore,turn,radius,.67]],glass,null,t)
 if(q){
  b.layer([[h-.13,sx+.013,aft-.071,fore+.037,turn,radius,.519],[h+.026,sx+.074,aft-.043,fore+.091,turn,radius,.632]],belt,null,t)
  b.layer([[m-.089,w+.038,a-.041,z+.041,turn,radius],[m+.041,w+.041,a-.043,z+.042,turn,radius]],chrome,null,t)
 }
 // The rolled leading edge changes curvature as it wraps around the bridge.
 const rim=[
  [h-.059,rw-.273,ra+.161,rz-.361,r0,r1,.42],
  [h+.04,rw-.112,ra+.085,rz-.092,r0,r1,.827],
  [h+.154,rw-.033,ra+.023,rz-.02,r0,r1,1.03],
  [y1-.121,rw,ra,rz,r0,r1,1.018],
  [y1-.029,rw-.031,ra+.035,rz-.06,r0,r1],
  [y1,rw-.109,ra+.109,rz-.129,r0,r1]
 ]
 const fascia=!big&&level===1?frost:cornice
 b.layer(!q?[rim[0],rim[5]]:q===1?[rim[0],rim[2],rim[5]]:rim,fascia,top?cream:ivory,t)
 if(q){
   b.layer([[h-.121,rw-.422,ra+.322,rz-.493,r0,r1,.571],[h-.041,rw-.284,ra+.221,rz-.346,r0,r1,.51]],underside,shade,t)
   if(!top){
     b.layer([[y1,rw-.542,ra+.472,rz-.581,r0,r1],[y1+.027,rw-.585,ra+.508,rz-.639,r0,r1]],teak,teak,t)
   }
 }
 // White deck edge connects the glasshouse to the gallery. The aft flying
 // pillars splay in opposite directions at the two ends of the social deck.
 for(const s of sides){
   const pillar=(qa,qb,ca,cb,stretch,f)=>{
      const x0=s*(prevW-.366),x1=s*(rw-.283)
      const l=[x0,y,qa],r=[x0,y,qb],u=[x1,h,ca],v=[x1,h,cb]
      const bend=big?.17:.093
      const surface=(u0,v0,off=0)=>{
        const sea=lerp(l,r,u0),sky=lerp(u,v,u0)
        const k=sin(PI*v0)
        return shift(lerp(sea,sky,v0),s*(bend*k+off),0,k*stretch*(1-.68*u0))
      }
      b.patch(1,near?6:2,(u0,v0)=>surface(u0,v0),f)
      if(near){
       for(const x of [0,1]){
        b.patch(1,6,(u0,v0)=>surface(x,v0,-.254*u0),x?frost:ivory)
       }
       b.patch(1,5,(u0,v0)=>surface(u0,v0,-.254),shade)
       if(detail)b.patch(1,5,(u0,v0)=>surface(.079+.05*u0,v0,.017),brass)
      }
   }
   const span=big?2.38:1.344
   const lean=big?3.843:1.54
   pillar(ra+.43,ra+.826,ra+.668+lean,ra+span*1.193+lean,.63,cream)
   const leading=a+turn+span*1.593
   if(big&&(level===1||level===2))arch(b,s,level,y,h,prevW,rw)
   else if(!top)pillar(leading,leading+span*.881,leading+span*1.637,leading+span*2.105,-.571,big?cream:marine)
   if(q&&big&&level<2){
     const frontPost=fore-radius
     const start=[s*(w+.38),y,frontPost-2.837]
     const end=[s*(rw-.186),h,frontPost-1.23]
     b.face(start,shift(start,0,0,.848),shift(end,0,0,1.69),end,frost)
     if(near)b.rod(shift(start,-.22*s,0,1.179),shift(end,-.194*s,0,2.107),.064,chrome)
   }
   if(q){
     const count=near?Math.max(4,Math.ceil((z-a-radius-turn)/2.062)):4
     for(let i=0;i<=count;i++){
       const u=i/count
       const za=mix(a+turn+.071,z-radius-.16,u)
       const zb=mix(aft+turn+.102,fore-radius-.11,u)
       const half=(i===0||i===count?big?.113:.075:i%4?.023:.045)
       const f=i===0||i===count?cornice:i%5===2?chrome:carbon
       b.face(p(s,0,za-half,.033),p(s,0,za+half,.033),p(s,1,zb+half,.041),p(s,1,zb-half,.041),trim(f))
       if(detail&&i>0&&i<count&&i%2===1){
         b.rod(p(s,.127,mix(za,zb,.127),.079),p(s,.427,mix(za,zb,.427),.083),.024,chrome,5)
       }
     }
     // Frameless wraparound windscreen. The top and bottom arches have
     // slightly different centers because the glass leans in both axes.
     for(let i=0;i<t;i++){
       const angle=i/t*PI*.5
       const tap=(theta,upper)=>{
         const R=radius+.034
         return [s*((upper?sx:w)-radius+R*sin(theta)),upper?h:m,(upper?fore:z)-radius+R*cos(theta)]
       }
       const w0=bridge&&i===0?.0141:.0066
       b.face(tap(angle-w0,false),tap(angle+w0,false),tap(angle+w0,true),tap(angle-w0,true),trim(i===t-1?frost:steel))
     }
     if(near){
      const pieces=big?8:4
      for(let i=0;i<=pieces;i++){
        const x=(i/pieces-.5)*2*(sx-turn)
        b.rod([x,m,a-.051],[x,h,aft-.042],.029,i%2?steel:carbon,5)
      }
      // Recessed air outlets in each bulwark.
      for(let i=0;i<4;i++){
        const z0=leading+span*.667+i*(span*.179)
        b.strip([s*(w+.023),m-.474,z0],[s*(w+.024),m-.474,z0+.166],.224,marine)
      }
      if(bridge){
        // Projecting wing stations with a glazed windbreak.
        const u=fore-radius*.823,l=rw+.65
        b.layer([[y+.092,.95,u-1.472,u+1.522,.427,.871,.754],[y+.317,1.157,u-1.595,u+1.893,.606,.957]],cream,teak,4,s*l*.891)
        b.layer([[y+.318,1.123,u-1.58,u+1.864,.586,.938],[y+1.342,1.071,u-1.407,u+1.65,.523,.9]],glass,null,4,s*l*.891)
        b.layer([[y+1.341,1.093,u-1.458,u+1.7,.594,.95],[y+1.407,1.111,u-1.437,u+1.696,.599,.953]],chrome,null,4,s*l*.891)
        b.disc([s*l*.933,y+1.473,u+.348],.128,.151,s>0?red:green)
      }
     }
   }
 }
 if(!q)return
 // Railing on the actual perimeter. Avoid covering the forward cap with
 // posts where the screen and sun visor meet.
 const edgeY=y1+(top?.011:.027)
 const arcPts=outline(rw-.201,ra+.213,rz-.269,r0-.123,r1-.148,near?5:2)
 const points=arcPts.map(([x,z])=>[x,edgeY,z])
 points.push(points[0])
 if(!top){
   const height=big?1.024:.928
   rails(b,points,height,big?2.17:1.62)
   for(let i=1;i<points.length;i++){
      const last=points[i-1],next=points[i]
      b.strip(last,next,big?.473:.301,cream)
      if(near)b.strip(shift(last,0,height-.062,0),shift(next,0,height-.062,0),.063,oak)
   }
 }else if(near){
   rails(b,points,.537,2.426)
 }
 // On the guest decks people cluster by the rail facing the track.
 const turnAng=s=>s*PI*.5
 const exposed=ra-prevAft
 const spacing=big?1.585:1.357
 const anchors=Math.floor((a-prevAft-2.809)/spacing)
 for(const s of sides){
   for(let j=0;j<anchors;j++){
     const z=prevAft+1.837+j*spacing
     if(Math.abs(z-ra-2.469)<1.976||j%4===3&&s>0)continue
     if(j===0||j===anchors-1||(!big&&level===0&&j===1))continue
     const aisle=level?prevW-.817:min(prevW-.817,shape.sideAt(z)-.682)
     b.guest(s*aisle,y+.029,z,turnAng(s)+.174*sin(j*2.546),j%5)
   }
   if(big&&level<3){
     for(let i=0;i<15;i++){
       const c=a+turn+9.145+i*1.374+.327*cos(i*2.346+level*1.963+s)
       if(c>fore-radius-4)continue
       if(i%4===3||s>0&&i%3)continue
       b.guest(s*(w+.533+.142*sin(i*2.336)),y+.029,c,turnAng(s)+.361*cos(i*1.36),2)
     }
   }
 }
 if(level>0&&exposed>1.391){
   const count=big?11:6
   for(let j=0;j<count;j++){
     const u=j/(count-1),x=mix(-prevW*.414,prevW*.414,u)
     b.guest(x,y+.035,prevAft+1.03+.137*cos(j*2.45),PI+.42*sin(j*2.691),j%3)
   }
 }
}

function lounge(b,y,z0,z1,w,big,k){
 const q=b.q,d=z1-z0,near=q>1
 if(!q||d<1.3)return
 const r=big?3.53:1.98
 const mid=(z0+z1)*.5
 if(k===0){
   const l=big?9.84:4.33,cz=z0+.61*l+.992
   b.layer([[y,r+.48,cz-.5*l-.414,cz+.5*l+.414,.917],[y+.51,r+.36,cz-.5*l-.26,cz+.5*l+.26,.818]],cream,ivory,near?4:1)
   b.layer([[y+.503,r,cz-.5*l,cz+.5*l,.683],[y+.552,r,cz-.5*l,cz+.5*l,.674]],pool,pool,near?6:2)
   if(near)for(const s of sides){
    const x=s*(r+.349),p=[x,y+.44,cz-l*.322]
    b.rod(p,shift(p,0,.354,0),.039,chrome)
    b.rod(shift(p,0,.354,0),shift(p,0,.354,.737),.039,chrome)
    b.rod(shift(p,0,.354,.737),shift(p,0,0,.737),.039,chrome)
    const count=big?4:2
    for(let j=0;j<count;j++){
      const x=s*(r+.959+j*1.074)
      couch(b,x,y,cz,.944,2.39,j===1?cobalt:pillow)
    }
   }
   if(big){
     for(const s of sides){
       const x=s*5.133,z=z1-3.617
       b.box([x,y+.534,z],[1.161,1.091,5.281],oak)
       b.cushion([x,y+1.122,z],[1.292,.127,5.403],ivory)
       if(near)for(let j=0;j<14;j++){
         b.disc([x,y+1.361,z+(j-6.5)*.288],.059,.386,j%2?green:brass,6,.043)
         if(q===3)b.disc([x,y+1.619,z+(j-6.5)*.288],.023,.129,pillow,6)
       }
     }
   }
 }else if(near){
   // Twin seating groups and low portable tables.
   for(const s of sides){
    const x=s*w*.414,z=z0+d*.597
    const l=big?3.42:2.096
    const color=k===1?pillow:darkSeat
    b.cushion([x,y+.242,z],[l,.529,.867],color)
    b.cushion([x,y+.638,z+.341],[l,.567,.252],color)
    b.cushion([x+s*l*.47,y+.276,z-1.189],[.761,.582,1.653],color)
    b.cushion([x+s*l*.539,y+.639,z-1.189],[.27,.669,1.665],color)
    b.disc([x,y+.628,z-1.52],.529,.132,teak,9)
    b.rod([x,y,z-1.52],[x,y+.615,z-1.52],.088,chrome,6)
    if(q===3){
      for(let i=0;i<3;i++)b.cushion([x+(i-1)*.594,y+.674,z-.094],[.459,.411,.189],i===k%3?champagne:cobalt)
      b.disc([x,y+.833,z-1.571],.079,.273,brass,7)
      b.disc([x,y+1.021,z-1.571],.033,.127,pillow,7)
      for(let i of sides)b.disc([x+.254*i,y+.787,z-1.456],.053,.207,glass,7)
    }
   }
 }else if(big) b.box([0,y+.391,mid+.741],[w*.939,.758,.929],pillow,true)
 if(near)for(const s of sides)for(const edge of [0,1]){
   const x=s*(w-(big?2.154:1.27)),z=edge?z1-.673:z0+(k?2.457:.846)
   planter(b,x,y,z,big?.945:.774)
 }
}

function couch(b,x,y,z,w,l,f){
 b.box([x,y+.215,z],[w,.431,l],oak,true)
 if(b.q===3){
   b.cushion([x,y+.474,z-l*.102],[w-.034,.189,l*.788],f)
   b.cushion([x,y+.602,z+l*.392],[w-.039,.375,l*.199],f)
   b.cushion([x,y+.863,z+l*.359],[w*.71,.16,l*.137],pillow)
 }else b.box([x,y+.517,z],[w,.237,l],f,true)
}
function planter(b,x,y,z,k){
 b.disc([x,y+.314*k,z],.286*k,.642*k,cream,8,.414*k)
 b.ball([x,y+.907*k,z],[.458*k,.485*k,.478*k],island,7,5)
 if(b.q===3)for(let j=0;j<9;j++){
   const a=j*TAU/9,r=.561*k
   b.face([x-.063,y+.666*k,z],[x+.068,y+.637*k,z],[x+r*cos(a),y+1.072*k+.169*cos(113*j),z+r*sin(a)],[x+r*.773*cos(a-.352),y+1.144*k,z+r*.771*sin(a-.352)],green)
 }
}

function bowTerrace(b,hull,big){
 const near=b.q>1
 const z=big?39.125:17.108,r=big?5.673:2.693
 const y=hull.yAt(z+r)+.203
 const n=[8,14,24,40][b.q]
 const p=(j,r0=r)=>[r0*cos(j*TAU/n),y,z+r0*sin(j*TAU/n)]
 b.patch(n,1,(u,v,i)=>{
  const [x,,z]=p(i,r*(.933+.067*v))
  return [x,v?y:hull.yAt(z)-.019,z]
 },cream,true)
 b.disc([0,y,z],r,.069,teak,n)
 if(b.q){
   b.patch(n,1,(u,v,i)=>shift(p(i,r*(.893+.037*v)),0,.039,0),ivory,true)
   for(const s of sides){
     const x=r*.579*s
     const c=big?3:2
     if(near){
       for(let j=0;j<c;j++)couch(b,x+.987*(j-(c-1)*.5),y+.037,z-.168,big?.927:.691,big?2.226:1.679,j%2?pillow:champagne)
     }else b.box([x,y+.369,z],[r*.426,.727,r*.537],pillow,true)
     if(big){
       const a=[s*r*.881,y,z+r*.124]
       b.rod(a,shift(a,s*.257,2.544,-.555),.054,chrome)
       b.guest(x,y+.038,z+2.476,s*1.7,0)
     }
   }
   if(big){
     // Three taut triangular panels sharing the central spar.
     b.rod([0,y,z-r*.791],[0,y+3.117,z-r*.844],.081,steel)
     const k=near?8:4
     for(let j of sides)b.patch(k, k,(u,v)=>{
       const span=r*.881+.257
       const zz=mix(-r*.844,r*.124-.555,v)
       const yy=mix(3.117,2.544,v)
       return [span*u*j*v,y+yy-.159*sin(u*PI)*v-.081*sin(v*PI),z+zz+.198*sin(u*PI)*v]
     },canvas)
     const pt=[0,hull.yAt(52.4),52.4]
     for(const s of sides){
      b.disc(shift(pt,s*1.122,.359,-.432),.462,.63,chrome,near?10:5)
      b.disc(shift(pt,s*1.122,.688,-.432),.473,.121,steel,near?10:5)
      if(near)b.rod(shift(pt,s*1.122,.467,-.432),shift(pt,s*.496,.655,4.11),.073,steel)
     }
   }
 }
}

function radarArch(b,y,z,big){
 const q=b.q,high=q>1,hero=q===3
 const size=big?1:.569
 const p=(x,h,d=0)=>[x*size,y+h*size,z+d*size]
 const R=(x,z,h,w,dy,d,c)=>b.box(p(x,h,z),[w*size,dy*size,d*size],c)
 const horn=(x,h,d,r)=>{
   const base=p(x,h,d)
   const radius=r*size
   b.disc(shift(base,0,.19*radius,0),radius*.674,.416*radius,shade,high?10:6,radius*.817)
   b.ball(shift(base,0,1.102*radius,0),[radius,1.121*radius,radius],cornice,[7,8,12,18][q],[4,5,7,12][q])
   if(high){
     b.disc(shift(base,0,.888*radius,0),radius*.993,radius*.041,steel,hero?18:12)
     b.disc(shift(base,0,.284*radius,0),radius*.871,radius*.051,ivory,hero?18:12)
     if(hero)for(const s of sides)b.strip(shift(base,s*(radius+.003),radius*1.049,-.291),shift(base,s*(radius+.003),radius*1.049,.302),.084,0x25344f)
   }
 }
 // Sculpted mast with a raked windward face and a broken graphite insert.
 const base=b.q?1.886:1.575
 const profile=[
   [0,base,-3.54,4.432,1.143,.717],
   [.611,base*.994,-3.843,4.316,.948,.681],
   [2,1.391,-4.309,2.31,.634,.617],
   [4.18,.873,-4.226,-1.164,.512,.564],
   [5.237,.682,-4.141,-1.63,.419,.528]
 ]
 b.layer(profile.map(row=>[y+row[0]*size,row[1]*size,z+row[2]*size,z+row[3]*size,row[4]*size,row[5]*size]),cream,cornice,high?4:1)
 for(const s of sides){
   const dark=big?cream:carbon
   const foot=p(s*4.007,0,2.764),peak=p(s*3.053,4.345,-3.088)
   const foot2=shift(foot,0,0,-1.926*size),peak2=shift(peak,0,0,-1.103*size)
   b.face(foot,foot2,peak2,peak,dark)
   b.rod(foot,peak,.159*size,dark,q?6:3,.199*size)
   b.rod(foot2,peak2,.086*size,dark,q?6:3,.192*size)
   b.face(p(s*1.807,.852,-2.684),p(s*1.8,.852,.613),p(s*.949,3.416,-2.455),p(s*.937,3.402,-3.718),belt)
   horn(s*3.56,4.449,-3.492,big?1.62:1.253)
   if(q){
     horn(s*3.374,1.694,5.682,.916)
     b.rod(p(s*3.374,.008,5.682),p(s*3.374,1.698,5.682),.126*size,cream,6)
     b.rod(p(s*2.437,4.497,-3.392),p(s*2.609,9.536-s*.54,-3.817),.043*size,wire,4)
     b.rod(p(s*4.412,.066,-.826),p(s*4.571,6.48+s*.43,-1.768),.04*size,cream,4)
     if(high){
       const tip=p(s*4.571,6.48+s*.43,-1.768)
       b.ball(tip,[.06,.108,.06],cream,6,4)
       b.rod(peak,p(0,8.574,-3.72),.017*size,cable,4)
       b.rod(p(s*.781,4.526,-2.667),p(s*2.869,4.542,-3.616),.147*size,steel,6)
       b.rod(p(s*3.68,0,4.411),p(s*2.464,3.998,-2.764),.073*size,chrome)
       R(s*3.648,2.45,.231,1.63,.478,4.1,cream)
       b.disc(p(s*3.841,4.663,-2.003),.154*size,.351*size,s>0?red:green,8)
     }
   }
 }
 R(0,-3.509,4.276,9.899,.357,2.156,cornice)
 b.rod(p(0,4.998,-3.509),p(0,10.449,-4.273),.373*size,white,high?9:5,.142*size)
 b.rod(p(0,10.442,-4.273),p(0,13.463,-4.315),.069*size,carbon,4,.033*size)
 R(0,-3.741,8.109,6.715,.192,.411,white)
 if(!q)return
 R(0,-3.137,5.661,4.623,.207,.396,steel)
 R(0,-4.206,10.424,3.611,.156,.359,cornice)
 b.disc(p(0,8.461,-3.879),.432*size,.594*size,cream,8)
 b.disc(p(0,10.821,-4.292),.21*size,.759*size,white,7)
 if(high){
    b.rod(p(-3.359,8.108,-3.732),p(0,6.794,-3.836),.027*size,steel,4)
    b.rod(p(3.359,8.108,-3.732),p(0,6.794,-3.836),.027*size,steel,4)
    b.rod(p(1.704,10.419,-4.208),p(1.704,11.689,-4.252),.034*size,white,5)
    b.rod(p(-1.704,10.419,-4.208),p(-1.704,11.087,-4.252),.034*size,white,5)
    horn(-1.704,11.078,-4.251,.237)
    b.disc(p(1.704,11.74,-4.25),.072*size,.15*size,red,6)
 }
}

function colors(b,y,z,big){
 if(!b.q)return
 const h=big?4.23:3.244,origin=[0,y,z+.19],tip=shift(origin,0,h,-h*.275)
 b.rod(origin,tip,.058,chrome,6,.036)
 b.ball(tip,[.089,.092,.089],brass,6,4)
 const scale=big?1:.712
 b.patch(b.q>1?14:6,b.q>1?5:3,(u,v)=>{
   const y=-.131-(1-v)*1.476*scale
   return [u*2.164*scale,tip[1]+y-u*.645*scale,tip[2]-y*.276-u*1.756*scale+.137*u*sin(u*13.8),u,v]
 },pennant)
}

export function flagship(b,model){
 const big=model.style===14
 const def=vessels[big?0:1]
 const shape=shipHull(b,model,def,big)
 bowTerrace(b,shape,big)
 let y=def.deck,z=def.aft,w=model.beam*.463
 for(const [k,level] of def.tiers.entries()){
   deckhouse(b,level,k,y,z,w,big,shape)
   lounge(b,y,z,level[2],w,big,k)
   y+=level[0]
   z=level[5];w=level[4]
 }
 radarArch(b,y,def.satellite,big)
 colors(b,def.deck,def.aft,big)
}
