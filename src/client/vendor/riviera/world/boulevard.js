import * as T from 'three'
import {atelier,arc,span,frame,molding,lathe,turn} from './classic.js'
import {Batch,root,vec,at,pos,rng,col,tint,drawTex,std,lambert,basic,yaw} from './mesh.js'
import {sample} from '../track.js'
const {PI,sin,cos,abs,ceil,round}=Math
// The curved corner at the next house is only a dozen metres from the terrace.
// Its gallery has actual recessed shadow lines, separate rails and French windows.
export function albertI(parent,maps,town,apartment){
 const s=-122.5,origin=pos(s,-12.94,.045),a=yaw(sample(s))+PI/2
 const house=atelier(parent,maps,origin,a,'Maison des Glycines',438)
 const {g,stone,ivory,chalk,iron,fine,glass,plaster,pier,flowers,rail,corbel,frenchDoor,addLabel,r}=house
 const street=frame(origin,a)
 const rad=3.28,x=-11.70,z=-rad
 const corn=vec(x,0,z),bay=3.83,width=bay*7
 const row=span(vec(x,0,0),0,width),bend=arc(corn,-PI/2,0,rad)
 const ret=span(vec(x-rad,0,-19.28),-PI/2,16)
 const end=span(vec(x+width,0,0),PI/2,19.28),back=span(vec(x+width,0,-19.28),PI,width+rad)
 const profiles=[ret,bend,row,end,back],h=3.965,start=4.49,n=6,top=start+n*h
 const limestone=0xf2d9b3,cream=0xf3dfc6
 const deck=[[-.52,0],[-.47,.57,.56],[-.27,1.54,.66],[-.255,1.73,.75],[-.199,1.735,.92],[-.171,1.632,.61],[-.068,1.65,.88],[-.048,1.77,.64],[.022,1.77],[.025,0,.82]]
 const cap=[[-.84,0],[-.81,.213,.61],[-.73,.246,.81],[-.48,.213,.73],[-.34,.369,.8],[-.25,.71,.65],[-.16,.787,.84],[-.115,.91,.74],[.01,.91],[.025,0,.85]]
 function guest(P,u,y,offset,style,da=0){
    const c=P(u,y+.032,offset),v=street(c.x,c.y,c.z)
    let angle=a+P.a(u)+PI+da
    if(style!=null&&apartment?.neighbor){
      let actor=apartment.neighbor(v.x,v.y,v.z,angle,style)
      parent.add(actor)
    }else town.patrons.push([v,angle,5,s+c.x])
 }
 stone.box(vec(1.01,-3.01,-10.31),27.22,5.9,17.81,0x9e8b76)
 stone.box(vec(1,top+.01,-10.13),28.16,.26,18.44,0xbda18c)
 stone.pole(vec(x+.1,top+.035,-rad-.03),rad+.071,.18,cream,24)
 // Café level. Polished walnut doors sit behind the scalloped canvas valances.
 for(let P of profiles){
   plaster(P,-2,start,0xcbb59d)
   molding(stone,P,.51,[[-.76,.021],[-.69,.22],[0,.22],[.06,.086]],0x866f59)
   let bays=round(P.w/3.84)
   for(let j=0;j<bays;j++){
     let u=(j+.5)/bays,b=P.w/bays
     frenchDoor(P(u,.07,P===bend?.071:0),P.a(u),Math.min(b*.734,P===bend?2.2:3.15),3.712,1)
     pier(P(j/bays,0),P.a(j/bays),start,.56,ivory,0)
   }
 }
 for(let k=0;k<n;k++){
   let bot=start+k*h
   const loggia=k<4||k===n-1
   for(let P of profiles){
     const visible=P===bend||P===row||P===ret
     plaster(P,bot,bot+h,limestone)
     const balcony=visible&&loggia
     if(balcony){
       molding(stone,P,bot,deck,ivory)
       rail(P,bot+.025,1.642,1.059)
     }else molding(stone,P,bot,cap,cream)
     let bays=P===bend?2:round(P.w/3.85)
     for(let j=0;j<bays;j++){
       let u=(j+.5)/bays,u0=j/bays,rich=(P===bend||P===row&&j<4||P===ret&&j>1)&&k<4
       if(balcony)corbel(P(u0,bot-.144,.052),P.a(u0),cream)
       if(visible){
          pier(P(u0,bot),P.a(u0),h,P===bend?.35:.443,cream,rich?1:0)
          const dist=P===bend?.097:0
          frenchDoor(P(u,bot,dist),P.a(u),P===bend?1.417:1.776,2.836,(k===2||k===0)&&P!==bend?3:k%3===0&&P!==bend?2:0)
          if(k===1||k===2){
            const p=frame(P(u,bot+3.244,dist),P.a(u))
            for(let l=-3;l<4;l++){
              let v=p(.167*l,-Math.abs(l)*.032,.187)
              fine.oval(v,.119,.063,.085,tint(cream,.85+r()*.18),P.a(u),5)
            }
          }
          if(!balcony){
            const w=1.98
            let at=frame(P(u,bot,.28),P.a(u))
            rail(span(at(-w*.5),P.a(u),w),bot-bot+.08,.22,.96)
          }
       }else{
         let v=P(u,bot+1.6,.01)
         glass.box(v,1.65,2.425,.149,0x46565b,P.a(u))
         stone.box(P(u,bot+2.94,.086),2.1,.157,.282,ivory,P.a(u))
       }
       if(P===row&&loggia){
         if(j>=2&&r()>.25)for(let q=0;q<(r()>.35?3:1);q++)guest(P,u-.03+.029*q,bot,1.024+.233*r(),null,r()*.32)
         if((r()<.44&&j>=2)||j===0&&k===2||j===1&&k===1){
           let v=u-(.02+r()*.03)
           flowers(P(v,bot+.47,1.578),P.a(v),1.353,1.121,rich,r()>.42?0xf11756:0xff4b5e)
         }
       }
     }
   }
   if(k<4){
     flowers(bend(0.094,bot+.45,1.539),bend.a(.094),1.442,.928,true,k%2?0xf82e79:0xec114e)
     flowers(bend(.265,bot+.414,1.584),bend.a(.265),1.257,k===1?1.507:.73,true,0xc81152)
     flowers(bend(.863,bot+.464,1.561),bend.a(.863),1.063,.871,true,0xf70f4f)
   }
   if(k===0){
     guest(bend,.55,bot,1.072,4,.58);guest(bend,.662,bot,.97,1,.53)
     guest(row,.105,bot,.94,null);guest(row,.154,bot,1.04,null)
   }else if(k===1){
     guest(bend,.51,bot,.999,3,.497);guest(bend,.625,bot,1.166,2,.544)
     guest(row,.006,bot,1.077,0,-.224);guest(row,.033,bot,.98,5,-.018)
   }else if(loggia){
     for(let j=0;j<3;j++)guest(bend,.46+j*.124,bot,.986+.166*r(),null,.56*r())
   }
 }
 for(let P of profiles){
   molding(stone,P,top,cap,ivory)
   if(P===row||P===ret||P===bend)rail(P,top,.61,.91)
 }
 // Mansard and zinc ridge, dormers and chimneys.
 for(let P of profiles)molding(stone,P,top,[[.093,0],[.294,0],[3.7,-1.172,.82],[3.77,-1.3,.91]],0x596473)
 stone.box(vec(1,top+3.64,-9.51),25.87,.14,16.61,0x737b82)
 for(let j=0;j<7;j++){
  const u=(j+.5)/7,p=row(u,top+1.67,-.272)
  stone.box(p,1.8,2.647,1.48,0xaab0ad)
  glass.box(p.clone().add(vec(0,0,.751)),1.207,1.84,.048,0x344657)
  stone.box(p.clone().add(vec(0,1.362,0)),2.131,.15,1.63,cream)
  if(j%2===0)stone.box(p.clone().add(vec(-.91,2.522,-2.207)),1.135,1.887,.94,0xbd9072)
 }
 // Continuous pavement under the café with a distinct stone curb line.
 const side=new Batch()
 for(let i=-169;i<-103;i++){
   const p=sample(i),q=sample(i+1),v=(a,d,h)=>at(a,-d,h)
   side.quad(v(p,7.54,.118),v(q,7.54,.118),v(q,16.15,.118),v(p,16.15,.118),tint(0xd3c2aa,.966+r()*.043))
   side.quad(v(p,7.44,-.14),v(p,7.54,.118),v(q,7.54,.118),v(q,7.44,-.14),0xb29d88)
   side.quad(v(p,7.54,.12),v(q,7.54,.12),v(q,7.75,.12),v(p,7.75,.12),0xdbcdb5)
 }
 side.mesh(parent,lambert({side:T.DoubleSide}),false,true,'Promenade')
 const marquee=(x,y,z,w,d,balcony=false)=>{
   const q=frame(vec(x,y,z),0)
   for(let sg of [-1,1]){
     let u=sg*(w*.5-.114)
     fine.beam(q(u,-.014,0),q(u,-.66,d),.031,0x9f9b87,6)
     fine.beam(q(u,-1.126,0),q(u,-.66,d-.192),.025,0x9f9b87,6)
     if(!balcony){
        iron.pole(q(u,-1.96,d-.14),.043,2.766,0x536065)
        iron.oval(q(u,-.549,d-.14),.072,.09,.072,0xc4b084)
     }
   }
   for(let j=0;j<10;j++){
     let l=w*(j/10-.5),h=w*((j+1)/10-.5)
     stone.quad(q(l,0,0),q(l,-.62,d),q(h,-.62,d),q(h,0,0),tint(0xfff7e5,.935+.065*(j%2)))
     stone.quad(q(l,-.62,d),q(l,-.795,d),q(h,-.795,d),q(h,-.62,d),0xf1e7d6)
     fine.oval(q((h+l)*.5,-.793,d),w*.05,.071,.016,0xf1e7d6,0,8)
   }
 }
 for(let i=0;i<4;i++)marquee(x+3.19+i*6.48,3.548,.14,6.414,4.388)
 marquee(-7.86,start+3.388,.094,7.581,2.043,true)
 addLabel(frame(vec(x+3.18,3.827,.288),0),0,6.365,.544,'C A F É   D E S   G L Y C I N E S','#283b36','#f8deb6')
 for(let i=0;i<11;i++){
   const x=-11.44+i*2.23,z=2.39+.189*(r()-.5)
   iron.pole(vec(x,.508,z),.051,.76,0x353430)
   stone.pole(vec(x,.926,z),.481,.063,0xfff7e6,14)
   iron.pole(vec(x,.157,z),.302,.066,0x262729)
   for(let j=0;j<3;j++){
     let angle=j*1.94+.61,p=frame(vec(x,0,z),angle)
     fine.pole(p(0,.579,.641),.234,.085,0xbe8564,7)
     for(let k of [-1,1]){
       iron.pole(p(.14*k,.375,.54),.023,.474,0x3a3c3d,4)
       iron.pole(p(.14*k,.56,.824),.023,.876,0x3a3c3d,4)
     }
     fine.box(p(0,.914,.842),.36,.204,.044,0x935f48,angle)
     fine.pole(p(0,1.064,.328),.048,.212,0xbfa884,6)
   }
 }
 for(let i=-155;i<-109;i++){
   let p=sample(i)
   if(i>=-121&&i<=-118||i%19===0)continue
   for(let j=0;j<2;j++){
    if(r()<.14)continue
    let d=-7.932-.636*j-r()*.324
    let pt=at(p,d,.128,r()*.45)
    town.patrons.push([pt,yaw(p)-PI/2+.46*(r()-.5),5,i])
   }
 }
 // Flower boxes lining the outdoor dining area.
 for(let i=-147;i<-106;i+=3){
    let d=9.284+(i<-138?1.096:0)
    flowers(vec(i-s,.448,12.94-d),0,2.61,.38,false,i%2?0xf4ebe5:0xed3a46)
    stone.box(vec(i-s,.29,12.94-d),2.566,.447,.438,0x665a45)
 }
 return house.finish()
}
