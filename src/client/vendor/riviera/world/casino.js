import {theatre} from './casino/theatre.js'
import {forecourt} from './casino/garden.js'
import {hotel} from './casino/hotel.js'
import * as T from 'three'
import {atelier,span,frame,lathe,molding,turn} from './classic.js'
import {Batch,vec,tint,drawTex,lambert,std} from './mesh.js'

const {PI,cos,sin,abs,sqrt}=Math
const tau=PI*2
const limestone=0xeac997,milk=0xffefcc,butter=0xfce2b3,bronze=0x273530,lead=0x427264,gilt=0xcba969
const rim=[[0,0,.6],[.045,.18,.65],[.12,.28,.73],[.24,.27],[.25,.42,.84],[.319,.48],[.334,.54,.88],[.421,.58],[.435,0,.88]]
const coping=[[0,0,.54],[.076,.29,.64],[.171,.36,.65],[.23,.64,.89],[.29,.66],[.334,.55,.81],[.46,.55],[.49,.79,.71],[.65,.79],[.68,-.07]]
// Draw the dial to a small material patch. Surround, crown, arch and hands
// are solid forms, so their shadow lengths change with the viewer's angle.
function dial(){
 return drawTex(512,512,(ctx,w,h)=>{
   ctx.translate(w/2,h/2);ctx.textAlign='center';ctx.textBaseline='middle'
   for(let [r,c] of [[256,'#262523'],[247,'#b39860'],[237,'#373833'],[223,'#f4e9c8'],[136,'#64533b'],[129,'#e2d6af']]){
     ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fillStyle=c;ctx.fill()
   }
   for(let n=0;n<60;n++){
     ctx.fillStyle='#322a22'
     ctx.fillRect(-2,-222,4,n%5===0?16:7)
     if(n%5===0){ctx.font='700 45px Georgia';ctx.fillText(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][n/5],0,-174)}
     ctx.rotate(tau/60)
   }
 },false)
}
export function casino(parent,maps,town){
 const origin=vec(556.5,44.06,-427.4),angle=-2.345
 const palace=atelier(parent,maps,origin,angle,'Casino de Monte-Carlo',1671)
 const {g,stone,iron,glass,fine,plaster,pier,rail,frenchDoor,corbel,addLabel,r}=palace
 const roof=new Batch,clocks=new Batch,flags=new Batch
 const p=frame(origin,angle)
 const box=(x,y,z,w,h,d,c,b=stone)=>b.box(vec(x,y,z),w,h,d,c)
 const bead=(x,y,z,r,c=milk)=>fine.oval(vec(x,y,z),r,r,r,c,0,6)
 const ridge=(x,y,z,w,k=1)=>{
   const at=frame(vec(x,y,z))
   const h=w*k*.46
   for(const side of [-1,1]){
     const v=at(side*w*.51,0,0),a=at(0,h,0),b=at(side*w*.47,0,-.22)
     stone.quad(v,a,at(0,h,-.24),b,butter)
     stone.quad(at(0,0,0),v,a,at(0,h,0),tint(limestone,.85))
     fine.beam(v,a,.089,milk,5)
     bead(x+side*w*.47,y+.07,z,.122)
   }
   bead(x,y+h+.103,z,.177,milk)
 }
 function roundel(x,y,z,r,clock=false){
   // Face in the facade plane. Raised concentric mouldings model the bezel.
   const P=(t,f,v)=>vec(x+r*f*cos(t),y+r*f*sin(t),z+v)
   for(let i=0;i<32;i++){
     const a=tau*i/32,b=tau*(i+1)/32
     for(let [u,v,w,s,col] of [[1.32,0,1.25,.17,limestone],[1.25,.17,1.14,.17,milk],[1.14,.17,1.11,.091,limestone],[1.11,.091,1,.143,milk],[1,.143,.951,.06,bronze]]){
       stone.quad(P(a,u,v),P(b,u,v),P(b,w,s),P(a,w,s),col)
     }
     if(!clock)glass.quad(P(a,.98,.08),P(b,.98,.08),P(b,0,.08),P(a,0,.08),0x182731)
     if(i%4===0)bead(x+r*1.19*cos(a),y+r*1.19*sin(a),z+.191,.071)
   }
   if(!clock){
     for(let i=-1;i<=1;i++){
       const l=r*sqrt(.94-.19*i*i)
       box(x+i*r*.43,y,z+.125,.05,2*l,.064,gilt,iron)
       box(x,y+i*r*.43,z+.121,2*l,.05,.06,gilt,iron)
     }
   }else{
     const radius=r*.976
     clocks.quad(vec(x-radius,y-radius,z+.092),vec(x+radius,y-radius,z+.092),vec(x+radius,y+radius,z+.092),vec(x-radius,y+radius,z+.092))
     for(const [a,f,d] of [[.613,.712,.045],[2.363,.522,.068]])iron.beam(P(a,-.136,.159),P(a,f,.159),d,bronze)
     bead(x,y,z+.16,.131,gilt)
   }
 }
 function baluster(x,y,z,len){
   box(x,y+.087,z,len,.17,.26,butter)
   box(x,y+.873,z,len+.056,.122,.29,milk)
   for(let k=-1;k<=1;k+=2){
     box(x+k*len*.467,y+.44,z,.306,.768,.31,limestone)
     box(x+k*len*.467,y+.85,z,.351,.176,.352,milk)
   }
   for(let i=1,n=Math.ceil(len/.329);i<n;i++){
    const a=vec(x+len*(i/n-.5),y,z)
    lathe(fine,a,[[.15,.084],[.245,.103],[.323,.091],[.58,.052],[.729,.089],[.855,.091]],butter,4)
   }
 }
 // A low base and steps raise the stage above the sloping boulevard.
 box(0,-7.735,-14,49.54,16.62,39.56,0xccae7e)
 box(0,.671,-13.41,49.77,.327,39.749,milk)
 for(let j=0;j<6;j++)box(0,.746-.147*j,6.61+j*.411,48.63,.177,.49,tint(butter,.961-.045*j))
 box(0,7.56,-17.115,47.99,14.532,29.8,0xe6c698)
 box(0,15.081,-17.164,48.217,.489,30.2,0xb5a987)
 // Recessed facade, end pavilions and the projecting team of clock towers.
 function wing(x,w,z,h,bays){
   const base=span(vec(x-w/2,0,z),0,w)
   box(x,7.56,z-2.452,w-.018,14.49,4.865,limestone)
   plaster(base,.831,h,limestone)
   for(const [y,profile] of [[.918,rim],[6.573,rim],[13.4,rim],[h-.371,coping]])molding(stone,base,y,profile,milk)
   for(let j=0;j<bays;j++){
     const cx=x+w*((j+.5)/bays-.5)
     const entrance=abs(cx)<6
     frenchDoor(vec(cx,entrance?.881:1.597,z),0,entrance?2.562:1.769,entrance?4.47:3.85,1)
     frenchDoor(vec(cx,7.476,z),0,1.923,4.572,1)
     if(!entrance){
       ridge(cx,5.767,z+.302,2.76,.56)
       ridge(cx,12.429,z+.36,2.92,.5)
       box(cx,7.225,z+.62,3.176,.323,1.528,milk)
       baluster(cx,7.376,z+1.267,3.08)
       for(const side of [-1,1])corbel(vec(cx+side*1.061,7.2,z),0)
       if(r()>.19)town.patrons.push([p(cx,7.387,z+.856),angle+PI+.32*(r()-.5),5,879])
     }
   }
   for(let j=0;j<=bays;j++){
     const cx=x+(j/bays-.5)*(w-.586)
     pier(vec(cx,.851,z+.124),0,5.712,.459,milk,0)
     pier(vec(cx,7.091,z+.124),0,6.317,.566,butter)
   }
   for(let i=0;i<Math.floor(w/.46);i++)box(x-w/2+.22+.46*i,h-.49,z+.23,.221,.402,.48,butter,fine)
   for(let j=0;j<=bays*2;j++){
     const ax=x-w*.47+w*.94*j/(2*bays)
     bead(ax,h+.36,z+.49,.106,milk)
   }
 }
 wing(0,11.94,.32,14.91,3)
 for(const sign of [-1,1]){
   wing(sign*17.701,12.718,-1.02,14.685,2)
   // Mansard roof dormers.
   const u=sign*17.685
   box(u,16.68,-1.84,3.134,3.324,2.734,limestone)
   frenchDoor(vec(u,15.454,-.44),0,1.548,2.411,1)
   ridge(u,18.21,-.155,3.613,.67)
   for(const k of [-1,1])pier(vec(u+k*1.378,15.31,-.313),0,2.921,.271,milk,0)
 }
 // French metal seam roofing. Keep the patina mottled without losing the
 // clean silhouette of the main break and the ridge cap.
 const roofProfile=[[-.79,14.84],[-1.25,15.386],[-2.892,18.75],[-3.287,18.927],[-14.59,20.223],[-17.6,20.223],[-28.779,18.716],[-31.806,15.207]]
 for(let j=1;j<roofProfile.length;j++){
   const [za,ha]=roofProfile[j-1],[zb,hb]=roofProfile[j]
   for(let i=0;i<40;i++){
     const x=-24+i*1.2
     roof.quad(vec(x,ha,za),vec(x+1.2,ha,za),vec(x+1.2,hb,zb),vec(x,hb,zb),tint(lead,.747+.391*r()))
     fine.beam(vec(x,ha,za),vec(x,hb,zb),.047,0x85a192,4)
   }
   for(const side of [-1,1]){
    const x=side*23.991
    stone.quad(vec(x,14.314,za),vec(x,14.314,zb),vec(x,hb,zb),vec(x,ha,za),limestone)
    stone.beam(vec(x,ha,za),vec(x,hb,zb),.17,butter,5)
   }
 }
 for(let side of [-1,1]){
   const x=side*8.63
   box(x,9.74,-.901,5.435,18.012,5.73,limestone)
   for(let [y,d,w,t,c]of [[1.124,5.919,5.641,.482,butter],[6.78,6.22,5.73,.305,milk],[13.762,6.11,5.845,.32,milk],[14.349,6.12,5.76,.526,butter],[14.99,6.312,6.019,.441,milk],[18.928,6.496,5.841,.474,milk],[19.49,6.055,5.721,.801,limestone]]){
     box(x,y,-.881,w,t,d,c)
   }
   for(let s of [-1,1]){
    const a=x+2.126*s
    pier(vec(a,.914,2.019),0,5.73,.693,milk)
    pier(vec(a,7.074,2.019),0,6.527,.724,butter)
    pier(vec(a,15.247,2.044),0,3.607,.521,milk)
    box(a,14.61,2.317,.796,.941,.615,milk)
    lathe(fine,vec(a,14.9,2.316),[[0,.391],[.23,.309],[.43,.327],[.619,.174],[.73,.231],[.849,.07]],butter,8)
    bead(a,15.77,2.32,.137,gilt)
   }
   roundel(x,16.975,2.002,1.123)
   // Carved acanthus sprays over the shoulders of the round opening.
   for(let k of [-1,1]){
     const u=x+k*1.947
     for(let j=0;j<7;j++){
       const t=-.942+j*.314
       const tip=vec(u+.392*sin(t),17.913+.479*cos(t),2.434+.084*cos(t))
       fine.beam(vec(u,17.71,2.444),tip,.071,tint(milk,.79+j*.051),4)
       fine.oval(tip,.096,.133,.109,milk,0,5)
     }
     fine.oval(vec(u,17.654,2.418),.213,.217,.134,0xe5c098,0,7)
   }
   for(let j=0;j<13;j++)fine.box(vec(x-2.665+j*.444,18.685,2.236),.232,.337,.37,milk)
   for(let k of [-1,1]){
     box(x+1.947*k,19.97,1.724,.297,1.053,.301,milk)
     bead(x+1.947*k,20.577,1.721,.209,gilt)
   }
   // Sculptural bronze figures over the porte-cochère.
   box(x,7.414,2.641,1.778,.642,1.408,milk)
   lathe(iron,vec(x,7.71,2.625),[[0,.701],[.41,.613],[1.47,.466],[2.13,.369],[2.64,.465],[2.961,.277]],0x385349,10)
   iron.oval(vec(x,10.966,2.669),.29,.385,.309,0x4a6356,0,8)
   for(let k of [-1,1]){
     const arm=vec(x+k*.571,10.286,2.88)
     iron.beam(vec(x+k*.223,10.45,2.631),arm,.161,bronze)
     iron.beam(arm,vec(x+k*.727,10.414+k*.56,3.06),.121,0x557564)
     fine.beam(vec(x+k*.441,8.127,3.002),vec(x-k*.316,10.057,3.016),.06,0x567769,4)
   }
   const dome=vec(x,0,-.816)
   // The tower roof uses individually ribbed, tapering curved copper sheets.
   const sections=[[19.452,2.72],[19.818,2.84],[20.063,2.741],[20.551,2.665],[21.156,2.542],[21.849,2.232],[22.429,1.746],[22.998,1.141],[23.284,.517]]
   lathe(roof,dome,sections,0x548471,24)
   for(let b=0;b<12;b++){
     const phi=tau*b/12,v=(y,r)=>turn(0,y,r+.026,phi).add(dome)
     for(let j=1;j<sections.length;j++)fine.beam(v(...sections[j-1]),v(...sections[j]),.043,gilt,4)
     const knot=v(19.944,2.764)
     fine.oval(knot,.119,.259,.159,gilt,phi,6)
     const bud=v(21.632,2.316)
     fine.oval(bud,.101,.207,.142,gilt,phi,6)
   }
   lathe(roof,dome,[[23.209,.729],[23.43,.501],[23.614,.545],[23.838,.261],[24.321,.272],[24.458,.421],[24.872,.155],[25.764,.051]],bronze,12)
   bead(x,25.817,-.816,.171,gilt)
   for(const k of [-1,1])for(const m of [-1,1]){
     const v=vec(x+k*2.489,19.81,-.816+m*2.516)
     lathe(fine,v,[[0,.227],[.431,.269],[.65,.109],[.777,.173],[1.34,.056]],bronze,6)
     fine.oval(v.clone().add(vec(0,1.338,0)),.108,.181,.108,gilt,0,6)
   }
 }
 // Central clock, masonry arch and flame finial.
 box(0,16.49,-.306,3.723,3.727,2.144,limestone)
 roundel(0,17.492,.772,1.491,true)
 for(let i=0;i<18;i++){
   const pt=(t,d)=>vec(cos(t)*d,17.557+sin(t)*d,.831)
   const a=PI*i/18,b=PI*(i+1)/18
   stone.quad(pt(a,1.892),pt(b,1.892),pt(b,2.43),pt(a,2.43),butter)
   fine.beam(pt(a,2.371),pt(b,2.371),.112,milk,5)
 }
 lathe(iron,vec(0,19.892,.733),[[0,.232],[.257,.452],[.519,.36],[.712,.137],[1.175,.063]],gilt,8)
 for(const j of [-1,1]){
  const x=j*3.852
  box(x,15.717,.026,2.239,1.356,1.48,limestone)
  roundel(x,16.117,.784,.615)
  ridge(x,16.794,.91,2.525,.67)
 }
 // Long garden return visible to the driver at Massenet.
 for(const side of [-1,1]){
   const a=PI*.5*side
   const P=span(vec(24.039*side,0,-17.16+14.962*side),a,29.924)
   plaster(P,.912,14.544,limestone)
   for(const y of [1.19,6.464,13.68,14.42])molding(stone,P,y,rim,milk)
   for(let i=0;i<7;i++){
     const t=(i+.5)/7
     for(let y of [1.87,7.396])frenchDoor(P(t,y,.026),a,1.84,y<3?3.814:4.816,1)
     if(i%2===0){
       const A=span(P(t-.061,0),a,3.651)
       molding(stone,A,6.712,[[0,0],[.141,1.535],[.513,1.535],[.552,0]],butter)
       rail(A,7.257,1.46)
       town.perches.push({from:p(...A(0,7.258,.852).toArray()),to:p(...A(1,7.258,.852).toArray())})
     }
   }
   for(let i=0;i<=7;i++)pier(P(.006+.988*i/7,1.23,.18),a,12.421,.502,ivoryTint())
 }
 function ivoryTint(){return tint(milk,.92+r()*.092)}
 // Iron-and-glass entrance canopy with visible trusses and a crest.
 const awning=span(vec(-9.631,0,6.415),0,19.262)
 rail(awning,6.216,0,.562)
 box(0,6.136,4.221,19.166,.097,4.463,0x7b8673,glass)
 for(const z of [2.214,4.13,6.379])box(0,6.105,z,19.245,.114,.143,bronze,iron)
 for(let j=-10;j<=10;j++){
   const x=j*.935
   box(x,6.147,4.191,.077,.116,4.423,bronze,iron)
   for(const k of [-1,1])fine.beam(vec(x,6.038,6.323),vec(x+k*.464,5.731,6.323),.026,bronze,4)
 }
 for(let x of [-8.767,-4.286,0,4.286,8.767]){
   if(x){
    const v=vec(x,0,6.094)
    lathe(iron,v,[[.851,.23],[1.261,.195],[1.438,.117],[4.77,.094],[5.385,.172],[5.671,.166],[5.978,.261],[6.122,.329]],bronze,8)
    for(let sign of [-1,1]){
      iron.beam(v.clone().add(vec(0,4.481,0)),v.clone().add(vec(sign*1.268,6.137,0)),.063,bronze)
      fine.beam(v.clone().add(vec(0,4.817,0)),v.clone().add(vec(sign*.484,5.918,0)),.04,gilt)
    }
   }
 }
 addLabel(frame(vec(0,6.132,6.482)),0,8.052,.723,'C A S I N O','#202d28','#efd798','600 113px Georgia')
 // Flags curve around their pole. Clipped geometry is visible from both sides.
 function flag(x,y,z){
   iron.beam(vec(x,y,z),vec(x,y+3.723,z+2.414),.056,bronze)
   bead(x,y+3.746,z+2.436,.146,gilt)
   function q(k,l){return vec(x-k*1.44+.176*sin(k*4),y+3.63-l*2.63-k*.317,z+2.441+.211*sin(k*8.58+l*1.41)+.509*k)}
   for(let i=0;i<9;i++)for(let h=0;h<2;h++)flags.quad(q(i/9,h/2),q((i+1)/9,h/2),q((i+1)/9,(h+1)/2),q(i/9,(h+1)/2),h?0xfff7e3:0xd50534)
 }
 for(let x of [-18.26,18.26])flag(x,7.612,-.231)
 flag(.332,6.771,5.91)
 for(let row=0;row<3;row++){
   for(let j=0;j<44;j++){
    let x=(j-21.5)*1.07+.46*(r()-.5)
    if(r()<.23||abs(x)<2.9&&row===2||abs(x)>20&&row===0)continue
    town.patrons.push([p(x,row<2?.834:.691,5.501+row*.766),angle+PI+.46*(r()-.5),5,879])
   }
 }
 theatre(palace,roof,town,origin,angle)
 const gardens=forecourt(palace,town,origin,angle)
 const hotelFront=hotel(parent,maps,town)
 clocks.mesh(g,lambert({map:dial()}),false,true,'Roman dial')
 flags.mesh(g,lambert({side:T.DoubleSide}),true,true,'Monégasque standards')
 // Warm limestone bounce from the plaza across this north-west facade.
 for(const b of [stone,fine]){
   for(let i=0;i<b.normal.length;i+=3){
     const face=Math.max(0,b.normal[i+2]),high=Math.min(1,Math.max(0,b.pos[i+1]/15))
     const k=1.+face*(.752+.523*high)
     b.color[i]*=k;b.color[i+1]*=k;b.color[i+2]*=k
   }
 }
 // Highlight the copper facing on the dome without affecting the hotel.
 for(let i=0;i<roof.normal.length;i+=3){
    const k=1+Math.max(0,roof.normal[i+2])*.512
    roof.color[i]*=k;roof.color[i+1]*=k;roof.color[i+2]*=k
 }
 roof.mesh(g,std({roughness:.516,metalness:.283,side:T.DoubleSide}),true,true,'Seamed copper roof and lanterns')
 const court=palace.finish()
 return {update(ctx){court.update(ctx);hotelFront.update(ctx);gardens.update(ctx)}}
}
