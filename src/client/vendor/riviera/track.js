// Metric frame along the centre line of the map: x east, z south, s metres from the line.
export let L=1
let table=[],tunnel=[0,0],step=4
export const wrap=x=>x-L*Math.floor(x/L)
export const diff=(s,ref)=>wrap(s-ref+L/2)-L/2
/** line: x,y,z,width every `every` metres, closed; under: from and to of the road tunnel. */
export function setTrack(line,every,length,under=[0,0]){
 table=line;step=every;L=length;tunnel=under
}
function at(s,k){
 const n=table.length/4,i=Math.min(n-1,Math.floor(s/step)),last=i===n-1,h=last?L-i*step:step,u=(s-i*step)/h
 const p=j=>table[((i+j+n)%n)*4+k],a=p(0),b=p(1),da=(b-p(-1))/2,db=(p(2)-a)/2
 return a+(b-a)*u*u*(3-2*u)+u*(1-u)*((1-u)*da-u*db)
}
export function sample(distance,out={}){
 const s=wrap(distance),a=wrap(s-1.5),b=wrap(s+1.5),dx=at(b,0)-at(a,0),dz=at(b,2)-at(a,2),l=Math.hypot(dx,dz)||1
 out.s=s;out.x=at(s,0);out.y=at(s,1);out.z=at(s,2);out.tx=dx/l;out.tz=dz/l;out.rx=-out.tz;out.rz=out.tx
 out.grade=(at(b,1)-at(a,1))/3;out.bank=0;out.k=0;out.width=at(s,3);out.half=out.width/2;out.tunnel=s>=tunnel[0]&&s<tunnel[1]
 return out
}
