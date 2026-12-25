import {molding,span,frame,lathe,turn} from '../classic.js'
import {vec,tint,rng} from '../mesh.js'
const {PI,sin,cos}=Math
const tau=2*PI,gold=0xcda757,clay=0xdfbc8c,pale=0xffebc4,green=0x456f5c
const coping=[[0,.01,.59],[.117,.431,.66],[.28,.456,.89],[.326,.702,.847],[.462,.863],[.519,-.01]]
// A second, taller volume joins the opera house to the hotel-side gallery of
// the casino. Follow the Massenet sightline with the backs of the boxes, the
// high arched nave, copper roof lanterns and the crown above the stage.
export function theatre(house,roof,town,origin,angle){
 const {stone,iron,glass,fine,plaster,pier,rail,addLabel}=house
 const world=frame(origin,angle),r=rng(11327)
 const box=(x,y,z,w,h,d,c,b=stone)=>b.box(vec(x,y,z),w,h,d,c)
 function lights(p,a,w,h,round=true){
   const q=frame(p,a),radius=w*.49,glazing=r()>.61?0x374248:0x24333d
   glass.quad(q(-radius,0,.136),q(radius,0,.136),q(radius,h,.136),q(-radius,h,.136),glazing)
   if(round){
    const pt=(i,f,z)=>q(f*cos(i/12*PI),h+f*sin(i/12*PI),z)
    for(let i=0;i<12;i++){
      glass.quad(pt(i,radius,.136),pt(i+1,radius,.136),q(0,h,.136),q(0,h,.136),glazing)
      stone.quad(pt(i,radius+.321,.258),pt(i+1,radius+.321,.258),pt(i+1,radius,.258),pt(i,radius,.258),pale)
      fine.beam(pt(i,radius+.287,.314),pt(i+1,radius+.287,.314),.048,clay,4)
      if(i%2===0)fine.beam(pt(i,radius,.164),q(0,h,.164),.027,gold,4)
    }
    stone.box(q(0,h+radius+.159,.273),.36,.615,.395,pale,a)
   }else stone.box(q(0,h+.108,.21),w+.842,.234,.482,pale,a)
   for(const k of [-1,1])stone.box(q(k*(radius+.111),h*.5,.12),.251,h,.361,pale,a)
   for(const k of [-1,0,1])fine.box(q(k*w*.254,h*.5,.196),.056,h,.091,clay,a)
   for(const k of [.028,.651,1])fine.box(q(0,h*k,.188),w,.07,.08,clay,a)
   stone.box(q(0,-.084,.276),w+.69,.189,.689,pale,a)
 }
 function elevation(x,z,w,a,n,h,party=false){
   const P=span(vec(x,0,z),a,w)
   plaster(P,-4,h,clay)
   for(let y of [.424,5.081,h-1.327,h-.211])molding(stone,P,y,coping,pale)
   for(let i=0;i<n;i++){
     const f=(i+.5)/n,u=i/n
     const width=w/n
     lights(P(f,1.158,.01),a,width*.437,2.77,false)
     lights(P(f,6.534,.01),a,width*.572,h-9.41-width*.272)
     pier(P(u+.104/n,.837,.101),a,4.25,.445,pale,0)
     const b=span(P(u+.024/n,0),a,.952*width)
     if(i%2===0||party){
       pier(P(u+.047/n,5.612,.087),a,h-6.813,.689,pale,0)
       molding(stone,b,5.906,[[0,0,.52],[.088,.762,.7],[.198,1.464,.747],[.426,1.464],[.437,.001]],pale)
       rail(b,6.322,1.307,.917)
       if(party){
        const from=world(...b(.086,6.349,.757).toArray()),to=world(...b(.917,6.349,.757).toArray())
        town.perches.push({from,to})
       }
     }
     for(let j=0;j<5;j++)fine.box(P(u+(j+.5)/(n*5),h-.471,.314),.292,.49,.404,pale,a)
     if(i%2===1){
       const loc=P(u,h+.31,.06)
       lathe(fine,loc,[[0,.43],[.27,.413],[.38,.252],[.721,.352],[1.223,.151],[1.376,.024]],pale,6)
     }
   }
   return P
 }
 box(3.917,4.661,-49.585,48.152,21.123,35.34,0xe2c596)
 box(3.917,-11.579,-49.585,48.148,18.71,35.317,0xac987b)
 for(const o of [0,1]){
  const a=o?-PI*.5:PI*.5,x=o?-20.185:28.014,z=o?-67.279:-31.902
  elevation(x,z,35.377,a,7,15.533,!o)
 }
 const back=elevation(28.046,-67.31,48.21,PI,9,15.561)
 elevation(23.564,-31.854,4.459,0,1,15.563)
 // Side eaves, clerestory and the theatre vault.
 box(3.93,15.47,-49.6,48.218,.545,35.32,0xaca797)
 box(4.096,16.94,-50.23,28.42,3.18,30.93,clay)
 for(const side of [-1,1]){
   const a=side*PI*.5
   const wing=span(vec(4.096+14.231*side,0,-50.23+15.445*side),a,30.89)
   molding(stone,wing,17.893,coping,pale)
   for(let k=0;k<9;k++)lights(wing((k+.5)/9,15.988),a,1.421,1.493,false)
   for(let j=0;j<2;j++){
    const z=-39.513-j*21.524
    const x=4+side*19.011
    box(x,16.843,z,5.762,2.732,5.278,pale)
    box(x,18.117,z,6.059,.45,5.58,clay)
    const loc=vec(x,18.032,z)
    lathe(roof,loc,[[0,2.761],[.562,2.691],[1.494,2.201],[2.782,1.53],[3.142,.579],[3.317,.177]],green,12)
    iron.pole(loc.clone().add(vec(0,3.734,0)),.101,1.5,gold,6)
    fine.oval(loc.clone().add(vec(0,4.348,0)),.249,.323,.231,gold,0,6)
   }
 }
 for(let j=0;j<20;j++){
   const f=j*PI/20,g=(j+1)*PI/20
   const P=(u,z)=>vec(4.096+14.612*cos(u),18.38+5.212*sin(u),z)
   roof.quad(P(f,-34.216),P(g,-34.216),P(g,-66.104),P(f,-66.104),tint(green,.846+.189*r()))
   for(let z of [-34.22,-66.1]){
    stone.quad(P(f,z),P(g,z),vec(4.096,18.38,z),vec(4.096,18.38,z),pale)
    fine.beam(P(f,z),P(g,z),.171,clay,5)
   }
   for(let i=1;i<=7;i++){
    const z=-34.236-3.951*i
    iron.beam(P(f,z),P(g,z),.092,0x769381,5)
   }
 }
 box(4.1,23.491,-50.07,2.386,.626,31.518,green,roof)
 for(let x of [-5.93,14.13]){
   box(x,17.231,-66.291,4.459,3.59,3.313,clay)
   lights(vec(x,16.091,-67.984),PI,1.721,1.697,true)
   box(x,19.11,-66.291,4.84,.31,3.592,pale)
   lathe(roof,vec(x,19.219,-66.29),[[0,2.129],[1.381,1.876],[2.172,1.178],[2.627,.236]],green,10)
 }
 addLabel(frame(vec(4.093,16.871,-66.209),PI),0,13.61,1.17,'O P É R A','#e9c897','#362f26','700 109px Georgia')
 // Cafe flank, with deep awnings over an occupied arcade. Two shallow
 // pavilion returns are stepped away from the hairpin descent.
 box(-36.714,4.917,35.51,16.27,19.471,42.274,clay)
 box(-36.714,-10.328,35.51,16.246,14.86,42.217,0xbc9b76)
 const cafe=elevation(-28.541,56.689,42.369,PI*.5,8,14.972,true)
 elevation(-44.896,56.699,16.366,0,3,14.973)
 elevation(-28.54,14.342,16.362,PI,3,14.978)
 for(let k=0;k<8;k++){
   const m=(k+.029)/8,n=(k+.971)/8
   const color=k%2?0xe5d4bc:0xf4e1c5
   stone.quad(cafe(m,5.182,.15),cafe(n,5.182,.15),cafe(n,3.949,4.731),cafe(m,3.949,4.731),color)
   stone.quad(cafe(m,3.623,4.718),cafe(n,3.623,4.718),cafe(n,3.95,4.718),cafe(m,3.95,4.718),color)
   iron.beam(cafe(m,.617,4.58),cafe(m,3.872,4.58),.063,0x33433b,5)
 }
 box(-36.67,14.874,35.513,16.361,.561,42.28,0xc5bba7)
 box(-38.56,16.782,35.513,11.966,3.239,35.429,0x756752)
 box(-38.56,18.332,35.513,12.866,.392,36.118,0xbcb7a6)
 for(let j=0;j<13;j++)box(-32.492,16.92,19.157+j*2.74,.164,2.409,2.561,0x243337,glass)
 addLabel(frame(cafe(.5,5.429,.877),PI*.5),0,12.441,.691,'C A F É    D E    L A    P L A C E','#e1cdb6','#3d3933','600 122px Georgia')
}
