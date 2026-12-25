// Small-scale shading on actual geometry. Three paper bracts surround
// a pale tube, the second cell of the atlas is a single veined leaf.
import {drawTex,rng} from './mesh.js'
let atlas
export function bougainvillea(){
 if(atlas)return atlas
 const r=rng(9385)
 atlas=drawTex(512,256,c=>{
  c.translate(128,128)
  for(let i=0;i<3;i++){
   c.save();c.rotate(Math.PI*(i*2/3+.06))
   let g=c.createLinearGradient(-47,-46,57,-40)
   g.addColorStop(0,'#c483b4');g.addColorStop(.42,'#fff2ef');g.addColorStop(.58,'#ffe4ea');g.addColorStop(.87,'#efaac0');g.addColorStop(1,'#ffefe9')
   c.fillStyle=g;c.beginPath();c.moveTo(0,10);c.bezierCurveTo(-82,-9,-54,-82,-3,-116);c.bezierCurveTo(22,-83,80,-25,0,10);c.fill();c.clip()
   c.strokeStyle='#73293385';c.lineWidth=2;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(11,-59,-5,-116);c.stroke()
   for(let k=0;k<75;k++){
     c.strokeStyle=r()<.5?'#58192b31':'#fffcea47';c.lineWidth=.4+r()*1.2
     c.beginPath();c.moveTo(2,10-r()*67)
     c.quadraticCurveTo(r()*45-18,-62,r()*122-61,-54-r()*72);c.stroke()
   }
   c.restore()
  }
  for(let i=0;i<3;i++){
    c.rotate(Math.PI*2/3);c.fillStyle='#fcff98';c.beginPath();c.ellipse(6,4,5,7,1,0,Math.PI*2);c.fill()
  }
  c.translate(256,0)
  c.save()
  c.beginPath();c.moveTo(-2,119);c.bezierCurveTo(-130,86,-115,-43,2,-123);c.bezierCurveTo(75,-41,141,72,-2,119);c.fillStyle='#fff';c.fill();c.clip()
  const stem=c.createLinearGradient(-90,-1,90,7)
  stem.addColorStop(0,'#bec79e');stem.addColorStop(.46,'#faffda');stem.addColorStop(.54,'#8b9d80');stem.addColorStop(1,'#eeffec')
  c.fillStyle=stem;c.fillRect(-128,-128,256,256)
  for(let k=0;k<1200;k++){
   c.fillStyle=r()>.33?'#224d211d':'#f4ffc62e'
   c.fillRect(r()*198-99,r()*256-128,r()*5,r()*2)
  }
  for(let sign of [-1,1])for(let i=0;i<10;i++){
    let a=92-i*18-r()*8
    c.lineWidth=2;c.strokeStyle='#e0ffb265'
    c.beginPath();c.moveTo(-5,a);c.quadraticCurveTo(sign*55,a-12,sign*103,a-109);c.stroke()
  }
  c.lineWidth=4;c.strokeStyle='#efffabae';c.beginPath();c.moveTo(0,122);c.quadraticCurveTo(-13,31,1,-109);c.stroke()
  c.restore()
 },false)
 atlas.anisotropy=4
 return atlas
}
