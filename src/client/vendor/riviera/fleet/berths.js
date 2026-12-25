import {footprints} from '../world/footprints.js';

// Coordinates are in the same metric frame as the circuit survey. Local +Z
// points from the swim platform toward the bow, local X spans the beam.
export const classes=[
  {name:'Rivage',length:49,beam:9.4,style:0,levels:3},
  {name:'Nacre',length:39,beam:8.15,style:1,levels:2},
  {name:'Céleste',length:64,beam:11.4,style:2,levels:3},
  {name:'Tramontane',length:31,beam:6.95,style:3,levels:2},
  {name:'Mirage',length:22,beam:5.51,style:4,levels:1},
  {name:'Sol',length:14,beam:4.24,style:5,levels:1},
  {name:'Brise',length:12,beam:3.81,style:6,rig:true},
  {name:'Aurore',length:22,beam:5.51,style:7,rig:true},
  {name:'Cap',length:7.8,beam:2.65,style:8,launch:true},
  {name:'Flèche',length:10.8,beam:3.2,style:9,launch:true},
  {name:'Riviera',length:187,beam:28,style:10,liner:true},
  {name:'Levante',length:32,beam:7,style:11,rig:true,sails:true},
  {name:'Ariane',length:46,beam:8.56,style:12,levels:2},
  {name:'Colombe',length:57,beam:10.8,style:13,levels:3},
  {name:'Azzurra',length:124,beam:20.88,style:14,levels:4,flagship:true},
  {name:'Cap Ferrat',length:53.6,beam:10.8,style:15,levels:3,flagship:true}
];

export function random(seed){
  let state=seed>>>0;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}

export function obb(x,z,heading,length,beam){
  return {x,z,heading,length,beam,nx:Math.sin(heading),nz:Math.cos(heading),reach:.5*Math.hypot(length,beam)};
}
// Oriented separating-axis test. Avoids overlaps between consecutive rows,
// including through the curve at Tabac and at the ends of the piers.
export function overlap(a,b,pad=0){
  const dx=b.x-a.x,dz=b.z-a.z;
  if(dx*dx+dz*dz>(a.reach+b.reach+pad)**2)return false;
  const c=Math.abs(a.nx*b.nx+a.nz*b.nz),s=Math.abs(a.nx*b.nz-a.nz*b.nx);
  return 2*Math.abs(dx*a.nx+dz*a.nz)<a.length+c*b.length+s*b.beam+2*pad
      && 2*Math.abs(dx*a.nz-dz*a.nx)<a.beam+c*b.beam+s*b.length+2*pad
      && 2*Math.abs(dx*b.nx+dz*b.nz)<b.length+c*a.length+s*a.beam+2*pad
      && 2*Math.abs(dx*b.nz-dz*b.nx)<b.beam+c*a.beam+s*a.length+2*pad;
}

export function isWater(x,z){
  const e=footprints.shore;
  let pass=true;
  for(let i=3;i<e.length;i+=3){
    const az=e[i-1],bz=e[i+2];
    if((az>z)===(bz>z))continue;
    if(x<e[i-3]+(e[i]-e[i-3])*(z-az)/(bz-az))pass=!pass;
  }
  return pass;
}

export function moorings(){
  const rng=random(271493),rand=(a,b)=>a+(b-a)*rng();
  const boats=[],obstacles=[],pontoons=[],reservations=[];
  function dock(x,z,xx,zz,w,temporary=false){
    const l=Math.hypot(xx-x,zz-z);
    if(!l)return;
    const d=obb(.5*(x+xx),.5*(z+zz),Math.atan2(xx-x,zz-z),l,w);
    obstacles.push(d);
    if(temporary)pontoons.push(d);
  }
  const e=footprints.shore;
  for(let i=3;i<e.length;i+=3){
    if(e[i]<-40||e[i]>1810||e[i+2]<-800||e[i+2]>1250)continue;
    dock(e[i-3],e[i-1],e[i],e[i+2],.14);
  }
  for(const p of footprints.piers)for(let i=2;i<p.length;i+=2){
    if(Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1])<170)dock(p[i-2],p[i-1],p[i],p[i+1],1.74);
  }
  // Race-week pontoon set offshore along the Quai des États-Unis. A narrow
  // channel runs behind the sterns, with access from the east and the center.
  dock(111,-128.4,271.2,-152,3.85,true);
  dock(266.4,-151.25,263.7,-171,2.67,true);
  dock(177.3,-138.19,174.3,-158,2.17,true);
  dock(285.9,-106,367.9,-118,2.83,true);
  dock(363,-117.5,356.1,-167,2.2,true);
  dock(365,-71,466,-70,2.87,true);
  dock(180.8,-56.8,246.1,-66.4,2.91,true);
  function free(b,pad=.22){
    for(const dock of obstacles)if(overlap(b,dock,.19))return false;
    for(const other of boats)if(overlap(b,other,pad))return false;
    return isWater(b.x,b.z);
  }
  function add(b,type,quay,zone,flags={}){
    const id=boats.length;
    boats.push({...b,id,type,quay,zone,seed:rng(),nameIndex:id%106,paint:rng(),...flags});
  }
  function select(l,sail=0){
    if(l<9.2)return 8;
    if(l<16.8&&rng()<sail)return 6;
    if(l<12.2)return 9;
    if(l<17.6)return 5;
    if(l<28&&rng()<sail)return 7;
    if(l<25.8)return 4;
    if(l<34)return 3;
    if(l<38.5)return rng()<.25?3:1;
    if(l<45)return rng()<.18?0:1;
    if(l<54.5)return 0;
    if(l<59)return rng()<.28?0:2;
    return 2;
  }
  function dims(length,type){
    const model=classes[type];
    return model.beam*Math.pow(length/model.length,.705)*rand(.956,1.053);
  }
  // Row sign selects the wet side. The berth pitch accounts for each
  // vessel's beam and the clearance required by its side fenders.
  function row(zone,a,b,sign,min,max,opts={}){
    const first=boats.length;
    const [ax,az]=a,dx=b[0]-ax,dz=b[1]-az,l=Math.hypot(dx,dz),tx=dx/l,tz=dz/l;
    const yaw=Math.atan2(-tz*sign,tx*sign);
    const gap=opts.gap??(min>=30?1.69:min>=12?1.23:.849);
    let d=.14;
    while(d<l-1.8){
      let length=rand(min,max);
      let ok=false;
      for(let j=0;j<3;j++){
        const type=select(length,opts.sail);
        const width=dims(length,type),t=d+width*.5;
        if(d+width>l+.1||length<5.2)break;
        const qx=ax+tx*t,qz=az+tz*t;
        const angle=yaw+rand(-.014,.014);
        const away=(opts.space??(min>=30?1.4:1.61))+rand(0,.79);
        const cx=qx+Math.sin(angle)*(away+length*.5),cz=qz+Math.cos(angle)*(away+length*.5);
        const box=obb(cx,cz,angle,length,width);
        if(free(box,min<12?.18:.28)){
          add(box,type,[qx,opts.height??1.09,qz],zone,{busy:opts.busy??false,space:away});
          d+=width+gap*rand(.77,1.41);
          // A mix of occupied and vacant slips leaves occasional clear
          // water between groups, especially among the smaller day boats.
          if(rng()<(opts.free??(min>=30?.05:.127)))d+=width*rand(.68,1.36);
          ok=true;
          break;
        }
        length*=.889;
      }
      if(!ok)d+=.89;
    }
    // The width reserved at a superyacht berth is its *capacity*. Sailing
    // charters and day boats use the same berths without filling the slot.
    // Shorter bows leave room for the launch routes and views across them.
    if(opts.charters)for(const [i,entry] of opts.charters.entries()){
      if(entry&&i+first<boats.length)reservations.push([boats[i+first],entry]);
    }
  }
  function assignCharters(){
    for(const [berth,entry] of reservations){
      const [type,loa,paint,scale=1,turn=0]=entry;
      const model=classes[type];
      const length=Math.min(loa,berth.length);
      const beam=Math.min(berth.beam,model.beam*(length/model.length)**.705);
      const heading=berth.heading+turn;
      const [px,,pz]=berth.quay,arm=.5*length+berth.space;
      const refit=obb(px+arm*Math.sin(heading),pz+arm*Math.cos(heading),heading,length,beam);
      if(!boats.some(o=>o!==berth&&overlap(refit,o,.28))&&!obstacles.some(o=>overlap(refit,o,.19))){
        Object.assign(berth,refit,{type,paint,scale});
      }
    }
  }
  function selected(zone,a,b,list,opts={}){
    const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);
    const tx=dx/l,tz=dz/l;
    for(const [d,length,type,paint=rng(),height=1,angle=0] of list){
      const qx=a[0]+tx*d,qz=a[1]+tz*d;
      const yaw=Math.atan2(tz,-tx)+angle;
      const away=(opts.space??2.3)+rand(0,.74);
      const cx=qx+Math.sin(yaw)*(away+.5*length),cz=qz+Math.cos(yaw)*(away+.5*length);
      const box=obb(cx,cz,yaw,length,dims(length,type));
      if(free(box,.41))add(box,type,[qx,opts.height??2.53,qz],zone,{busy:true,space:away,paint,scale:height});
    }
  }
  const busy={busy:true,height:2.54};
  // Sterns of the trackside yachts follow the curved wall below Tabac.
  row('Tabac',[79,-130],[58.8,-77],-1,33,49,{...busy,space:2.1,gap:1.5});
  row('Tabac',[58.3,-76],[54.1,-35],-1,28,37,{...busy,space:1.88});
  row('Tabac',[54.35,-35],[55.34,-13.8],-1,21,32,{...busy,space:1.71});
  row('États-Unis',[111.5,-128.4],[270.8,-152],1,29,53,{busy:true,space:3.16,gap:1.35});
  row('Chicane',[286,-106],[367.3,-118],1,17,42,{busy:true,space:2.52,sail:.12,
    charters:[null,[5,13,.72],[12,39,.82],null,[6,14,.3],null,[1,33,.66],[7,24,.84],null,[3,29,.55]]});
  row('Chicane',[285,-173],[305.4,-175],1,32,48,busy);
  row('Louis II',[365.3,-184.8],[451.4,-196.4],1,47,79,{...busy,space:2.69,charters:[
    [2,67,.23,1.065],[7,24,.69,.944,-.069],[12,46,.884,.96,.022],
    [13,57,.603,1.028],[1,34,.13,.986,-.031],[3,28.6,.794,.94,.039],[0,53,.32,1.051]
  ]});
  row('Jarlan',[452.9,-188],[476.9,-72],1,22,68,{height:2.35,charters:[
    [12,47,.15,.98],[1,38,.766,.959],[13,49,.302,.982],[7,21,.67,1.014,-.041]
  ]});
  row('Jarlan',[462.1,-70],[365,-71],1,16,29,{height:2.33,sail:.22,
    charters:[null,null,null,[5,14.9,.25,1.096], [4,22.2,.879]]});
  // Jules Soccal carries the largest yachts. Smaller day boats use the
  // secondary pontoons between the quay and the municipal pool.
  selected('Soccal',[144.7,-73],[156.6,-1.32],[
    [5.9,39,1,.29],[16,29,3,.88],[26.6,35,1,.21],[37,19,7,.57],
    [46.6,12.8,5,.17],[52.7,16,5,.41],[64,21,4,.84]
  ],{height:1.09});
  // Large charters, their launch berths, and two open channels. The
  // elevated sight line from the apartments passes between these groups.
  selected('Soccal',[161.2,1.36],[189.03,146.4],[
    [6.2,12.2,5,.76],[15.9,66.4,2,.198,1.108,-.064],[26,10.5,9,.33],
    [36.3,19.7,7,.314],[48,26.4,4,.923],[55.9,13.6,5,.872],[67.8,15.9,6,.158],
    [79.9,54.8,0,.108,1.012,.047],[91.4,16.2,5,.54],[98.8,9.7,9,.735],
    [107.2,22.6,7,.198],[119.4,10.6,9,.211],[128,26.1,4,.656],
    [139.6,21.73,7,.363,1.0]
  ]);
  row('Soccal',[186.24,150],[195.4,197.7],-1,14,36,{space:2.13,sail:.28});
  row('Piscine',[141,-71.5],[153.9,-1.2],1,11.4,18.6,{sail:.23});
  row('Piscine',[150.1,2.5],[161,60],1,11.6,19.7,{height:2.33,sail:.24,
    charters:[null,[6,11.4,.22,1.015,-.025],null,[9,10.33,.69],null,[8,8.9,.24],null,[6,11.37,.19,.94,.056]]});
  row('Piscine',[166,89],[178.9,149],1,10,22,{height:2.33,sail:.34});
  row('Piscine',[182.1,152],[192.3,199],1,10.4,18.8,{sail:.21});
  row('Piscine',[103.8,-74],[98.8,-46],-1,8.3,14.2);
  row('Piscine',[100,-45],[109.5,12.6],-1,8.2,13);
  row('Piscine',[111.6,15],[121.4,71.6],-1,7.3,12.2,{height:2.33});
  row('Piscine',[106.3,15.3],[116.8,72.9],1,7,11,{height:2.33});
  row('Piscine',[121,97],[132.4,153.7],1,6,9.6,{height:2.33});
  row('Piscine',[126.4,96.7],[137.9,153],-1,7.1,11.87,{height:2.33});
  row('Piscine',[137.8,155.2],[149.3,211.8],-1,7.1,12.8);
  row('Piscine',[133.4,155.2],[145.8,213.2],1,6.5,10.9);
  row('Rascasse',[183.4,226.1],[202.92,297],1,8.5,16,{sail:.07,busy:true});
  row('Rascasse',[187.5,225.6],[207.5,295.3],-1,8.3,12.3,{sail:.24});
  row('Rascasse',[216,214],[235.28,288],1,7.7,11.8,{sail:.32});
  row('Rascasse',[218.8,213.4],[237.96,287.4],-1,7.5,11.2,{sail:.24});
  row('Rascasse',[247.3,206],[269.5,278],1,8.8,12.9,{height:2.33,sail:.16});
  row('Antoine I',[254,204],[275.93,276],-1,14,20,{height:2.33,sail:.2});
  row('Antoine I',[296.9,126],[332.2,259.7],1,18,31,{sail:.19});
  row('Antoine I',[299.9,126],[334.6,258],-1,12.2,20.1,{sail:.27});
  row('Antoine I',[355.6,146.32],[380.5,244.51],1,13.4,21.5,{sail:.25});
  row('Antoine I',[357.48,146.32],[383.4,244.31],-1,9,19,{sail:.22});
  row('Antoine I',[415.5,174.62],[429,231.3],1,10.84,16.6,{sail:.19});
  row('Antoine I',[418.4,174.48],[431.5,231.3],-1,8.4,13.4,{sail:.28});
  row('Rainier III',[508.08,88.3],[530.03,201.31],1,17,61,{height:2.4,sail:.31});
  row('Rainier III',[489.4,54.19],[496.32,89.12],1,22,68,{height:2.4});
  row('Lucciana',[482.9,-189.7],[511.5,-40.6],-1,23,73,{height:2.35,space:2.17,sail:.33,charters:[
    [12,48,.19,1.06],[0,51,.727,.99],[4,21,.13],[7,23,.29,1.01],[13,58,.73,.95],
    [1,36,.07],[12,46,.63],[3,33,.408,.94],[2,63,.11],[6,13.5,.76],null,[4,24,.87]
  ]});
  row('Yacht Club',[484,-191.5],[647,-236.2],1,14,33,{height:2.34,sail:.29});
  row('Yacht Club',[658.2,-205.3],[701.1,-102.7],1,22,51,{height:2.33,sail:.16});
  row('Yacht Club',[471.9,-33.42],[510.7,-40],1,8,15.9,{height:2.34});
  row('Yacht Club',[408.1,-41.7],[414.1,-12],1,9.6,18.9);
  row('Chicane',[318.7,-162],[355.4,-167],1,24,32,{busy:true,height:1.06,space:2.24,
    charters:[[3,31,.78], [4,22,.17],[6,13.1,.14],[3,26,.33,.924]]});
  row('Jarlan',[181.4,-56.9],[246,-66.4],1,12,31,{space:2.84,sail:.09});
  for(const [x,z,heading,length] of [[267,-20,.41,29],[322,47,1.8,47]]){
    const type=select(length),b=obb(x,z,heading,length,dims(length,type));
    if(free(b,3))add(b,type,null,'Hercule',{busy:true});
  }
  // Offshore fleet. The liner lies parallel to the long breakwater.
  for(const [x,z,l,yaw] of [[734,-6,186,-.692],[1207,267,204,1.08]]){
    const ship=obb(x,z,yaw,l,l*.151);
    if(free(ship,2))add(ship,10,null,'Croisière');
  }
  for(let i=0;i<71;i++){
    const x=rand(716,1655),z=rand(-557,684);
    const length=rand(14,69),type=i%7===0?11:select(length,.13);
    const l=type===11?rand(28,44):length;
    if(x<950&&z<234)continue;
    const b=obb(x,z,rand(-2.64,2.25),l,dims(l,type));
    if(free(b,49))add(b,type,null,'Rade');
  }
  assignCharters();
  // A pair of parallel charters replaces the daily stern-to slips on the
  // seaward side of Jules Soccal. Preserve every other quay's berth choices.
  for(const [x,z,heading,type,seed] of [[176.2,15.42,.193,14,.373],[189.99,106,.193,15,.267]]){
    const model=classes[type],hull=obb(x,z,heading,model.length,model.beam);
    for(let i=boats.length-1;i>=0;i--){
      if(boats[i].zone==='Soccal'&&overlap(boats[i],hull,.28))boats.splice(i,1);
    }
    add(hull,type,null,'Soccal',{busy:true,sideDock:true,seed,paint:.126,scale:1,nameIndex:type===14?126:127});
  }
  boats.forEach((b,i)=>{b.id=i});
  return {boats,pontoons,obstacles};
}
