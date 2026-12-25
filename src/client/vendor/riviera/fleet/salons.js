import {PI,TAU,min,max,mix,cos,sin,clamp,shift,white,ivory,shade,chrome,steel,teak,oak,carbon,glass,seat,roof,stripe,canvas,pennant,brass,pool,paint,pillow,ink,red,green} from './yard.js';
import {rails} from './hull.js';

export function ensign(b,x,y,z,k=1){
  if(!b.q)return;
  const mast=[x,y+2.07*k,z-.29*k];
  b.rod([x,y,z],mast,.028*k,chrome,b.q>1?6:3);
  const w=1.47*k,h=.929*k;
  b.patch(b.q>1?9:3,b.q>1?4:2,(u,v)=>{
    const a=u-.5;
    return [x+u*w*.79,mast[1]-h*(1-v)-u*h*.32,mast[2]-u*w*.65+.125*u*sin(12*a),u,v];
  },pennant);
}

export function canopy(b,[x,y,z],w,l,h,arch=.22){
  const near=b.q>1;
  for(const s of [-1,1])for(const t of [-1,1])b.rod([x+s*w*.5,y,z+t*l*.5],[x+s*w*.51,y+h,z+t*l*.51],near?.028:.043,steel,near?5:3);
  b.patch(near?7:3,near?7:2,(u,v)=>{
    const a=u*2-1,c=v*2-1;
    return [x+.507*w*a,y+h+arch*(a*c-.559*(1-a*a)*(1-c*c)),z+.507*l*c];
  },canvas);
}

function lounger(b,x,y,z,w,l,f=seat){
  const q=b.q;
  b.box([x,y+.143,z],[w,.283,l],teak,true);
  if(q===3){
    b.cushion([x,y+.347,z-l*.119],[w*.983,.202,l*.74],f);
    const sz=l*.113;
    b.cushion([x,y+.44,z+l*.348],[w*.969,.336,sz*2],f);
    b.cushion([x,y+.629,z+l*.343],[w*.686,.154,sz*1.09],pillow);
  }else b.box([x,y+.365,z],[w,.222,l],f,true);
}

function planter(b,x,y,z){
  b.disc([x,y+.229,z],.198,.467,shade,7,.298);
  b.ball([x,y+.63,z],[.363,.337,.351],green,7,4);
  if(b.q===3){
    for(let j=0;j<8;j++){
      const a=j*TAU/8;
      b.face([x-.05,y+.454,z],[x+.05,y+.454,z],[x+.405*cos(a),y+.75+.13*cos(j*53),z+.405*sin(a)],[x+.267*cos(a-.41),y+.826,z+.267*sin(a-.41)],0x557653);
    }
  }
}

function banquet(b,w,y,z,k){
  const hi=b.q===3;
  // Recessed dining booth and a free-standing pedestal table.
  const bw=Math.min(w*1.22,3.9);
  b.box([0,y+.182,z+.66],[bw,.361,.755],oak,true);
  if(hi){
    b.cushion([0,y+.418,z+.668],[bw,.191,.78],seat);
    b.cushion([0,y+.722,z+.965],[bw,.613,.203],seat);
    for(const s of [-1,1]){
      b.cushion([s*bw*.382,y+.696,z+.684],[.51,.4,.198],s>0?roof:pillow);
      b.cushion([s*bw*.494,y+.435,z+.148],[.53,.151,1.58],seat);
      b.cushion([s*(bw*.494+.247),y+.535,z+.143],[.19,.773,1.623],seat);
    }
  }else b.box([0,y+.526,z+.667],[bw,.366,.719],seat,true);
  b.rod([0,y,z-.171],[0,y+.672,z-.171],.135,steel,6);
  if(k%2)b.disc([0,y+.714,z-.171],.581,.092,teak,12);
  else b.cushion([0,y+.714,z-.171],[bw*.579,.108,.874],teak);
  if(hi)for(let i=0;i<5;i++){
    const x=(i-2)*.186,az=z+(i%2?.02:-.322);
    b.disc([x,y+.772,az],.051,.012,chrome,6);
    b.rod([x,y+.776,az],[x,y+.87,az],.006,chrome,4);
    b.disc([x,y+.902,az],.041,.121,i<4?brass:glass,7,.055);
  }
}

export function sunDeck(b,model,w,y,z0,z1,j,nextLip){
  const {length:L,style}=model;
  const d=z1-z0;
  if(d<.49)return;
  const dressing=style===1||style===3,large=L>31;
  if(b.q&&dressing&&j===1&&nextLip>z0+2.88){
    const len=nextLip-z0;
    canopy(b,[0,y,z0+.474*len],w*1.813,len*.867,2.246,.151);
  }
  if(b.q===1&&large&&d>3.36){
    if(j===0&&dressing)b.box([0,y+.244,z0+d*.481],[w*1.207,.463,min(d*.66,3.55)],pool,true);
    else b.box([0,y+.43,z0+d*.645],[w*1.178,.845,1.019],seat,true);
  }
  if(b.q>=2){
    if(large&&d>3.42&&j===0&&dressing){
      // A shallow stern pool with a pale stone coping.
      const len=Math.min(d*.66,3.55);
      b.cushion([0,y+.23,z0+d*.481],[w*1.24,.458,len],white,.35,2);
      b.cushion([0,y+.452,z0+d*.481],[w*1.147,.026,len-.267],pool,.267,2);
    }else if(d>5.61&&j===2){
      for(let i=0;i<4;i++)lounger(b,(i-1.5)*1.026,y,z0+d*.548,.96,2.083,i%3===0?pillow:seat);
    }else if(d>3.36){
      banquet(b,w,y,z0+d*.586,j);
    }else if(w>1.8&&d>2.28){
      for(const s of [-1,1])lounger(b,s*.53,y,z0+d*.5,.922,d*.746);
    }
    if(large&&b.q===3){
      for(const s of [-1,1])planter(b,s*(w-.65),y,z1-.4);
      if(d>6.28&&j===1){
        const x=w*.716;
        b.cushion([x,y+.536,z0+d*.578],[.716,1.074,2.276],ivory);
        b.cushion([x,y+1.074,z0+d*.578],[.782,.077,2.366],teak);
        for(let i=0;i<6;i++){
          const t=z0+d*.578+.152*(i-2.5);
          b.disc([x,y+1.214,t],.045,.211,green,6);
          b.disc([x,y+1.36,t],.016,.096,brass,6);
        }
      }
    }
  }
  // Stern rail, stanchions and open side galleries overlook the race.
  const xs=w*.758;
  rails(b,[[-w+.191,y,z1],[-w+.18,y,z0+.651],[-xs,y,z0+.118],[xs,y,z0+.118],[w-.18,y,z0+.651],[w-.19,y,z1]],.903,1.24);
  if(!b.q)return;
  const n=clamp(Math.floor(w*2/.77),2,12);
  for(let i=0;i<n;i++){
    const x=mix(-xs+.086,xs-.086,i/max(1,n-1));
    if(abs0(x)<.49&&j===0)continue;
    if(x<-.27*model.beam&&j===0&&L>26)continue;
    b.guest(x,y,z0+.413+((i+j)%3)*.149,PI+(.176*cos(i*29)),i%4);
  }
  if(large&&d>3.42){
    for(const s of [-1,1]){
      b.guest(s*(w-.478),y,z0+1.499,s*1.73,2);
      if(d>4.8)b.guest(s*(w-.493),y,z0+2.629,s*1.46,4);
    }
  }
}
const abs0=Math.abs;

export function foreDeck(b,model,deck,at,cabinEnd){
  const L=model.length,W=model.beam*.5;
  if(L<13)return;
  const start=cabinEnd+.48,end=L*.369;
  const dt=end-start;
  if(dt>2.29){
    const z=mix(start,end,.48);
    const aft=at(0,1,1)[2];
    const h=at(1-Math.pow(1-(z-aft)/(L*.499-aft),1/1.34),1,1)[1]+.046;
    const count=L>35?4:2;
    const w=clamp(W*.369,.688,.985);
    if(!b.q){
      b.face([-w,h+.144,z-.833],[w,h+.144,z-.833],[w,h+.29,z+.841],[-w,h+.29,z+.841],seat);
      return;
    }else if(b.q>1){
      for(let j=0;j<count;j++){
        const x=(j-(count-1)*.5)*w;
        lounger(b,x,h,z,w*.963,1.951,j===2?pillow:seat);
      }
    }else b.box([0,h+.246,z],[count*w*.961,.37,1.922],seat,true);
    for(const s of [-1,1]){
      if(L>28)b.guest(s*W*.599,h+.085,z,-s*2.25,0);
    }
    if((model.style===0||model.style===1)&&L>34){
      canopy(b,[0,h,z],w*count+.44,2.611,2.334,.23);
    }
  }
}

// Radar arch, paired satellite radomes, VHF aerials and open scanner.
export function radar(b,model,y,z,size){
  const k=size,hi=b.q>1;
  const dark=model.style%3===1,coat=dark?carbon:white;
  const p=(x,h,t=0)=>[x*k,y+h*k,z+t*k];
  if(!b.q){
    b.box(p(0,1.18),[.427*k,2.36*k,.58*k],shade);
    b.box(p(0,2),[3.49*k,.173*k,.3*k],white);
    for(const s of [-1,1])b.ball(p(1.23*s,2.529),[.47*k,.466*k,.47*k],coat,5,3);
    b.rod(p(0,1.4),p(0,4.79),.068*k,chrome,3);
    return;
  }
  for(const s of [-1,1]){
    const x=s*1.287;
    b.rod(p(x*1.213,0,.245),p(x,1.903,-.51),.137*k,coat,hi?7:4,.195*k);
    b.box(p(x*.78,1.899,-.505),[1.38*k,.153*k,.552*k],coat,true);
    b.disc(p(x,2.052,-.478),.364*k,.242*k,shade,hi?9:5,.434*k);
    b.ball(p(x,2.478,-.478),[.496*k,.552*k,.496*k],coat,hi?12:7,hi?7:4);
    b.rod(p(x*.921,1.971),p(x*.968,4.793+s*.29),.023*k,chrome,hi?5:3);
    if(hi){
      b.disc(p(x,2.401,-.478),.504*k,.045*k,steel,11);
      b.rod(p(x*.386,2.143),p(x*.511,3.051),.024*k,chrome,5);
      b.ball(p(x*.511,3.048),[.164*k,.179*k,.164*k],white,7,4);
      b.disc(p(x*1.18,2.013,-.349),.046*k,.31*k,s>0?red:green,7);
      b.rod(p(x*.812,0,.13),p(x*.419,1.87,-.51),.072*k,steel,5);
    }
  }
  b.rod(p(0,.012,.427),p(0,2.994,-.789),.414*k,coat,hi?8:5,.141*k);
  b.rod(p(0,2.804,-.705),p(0,5.156,-.724),.06*k,steel,5,.032*k);
  b.box(p(0,3.015,-.757),[2.177*k,.127*k,.173*k],white);
  b.box(p(0,2.035,-.367),[3.151*k,.17*k,.441*k],coat);
  if(hi){
    b.disc(p(0,3.21,-.767),.184*k,.181*k,chrome,9);
    b.disc(p(0,3.691,-.725),.081*k,.19*k,white,7);
    b.rod(p(-.52,3.878,-.721),p(.52,3.878,-.721),.026*k,chrome);
    for(const s of [-1,1]){
      b.rod(p(.63*s,1.891,-.478),p(1.82*s,4.56,-.46),.011*k,cable,4);
      b.box(p(1.21*s,.096,.117),[.831*k,.214*k,1.81*k],white,true);
    }
  }
}
const cable=[0x424b57,.43,.45];

// The pilothouse is a loft with a rounded transom, sloping windscreen and
// overhanging upper deck. Each model has a distinct rake and roof profile.
export function cabin(b,model,{y,h,w,a,z,lipA,lipZ,lipW,top=false,layer=0}){
  const q=b.q,seg=q===1&&model.length>=37?3:[1,1,2,5][q];
  const style=model.style;
  const sport=style===1||style===3||style===4||style===12;
  const slope=(style===13?(top?.729:-.313):style===12?-3.27:sport?-1.735:style===5?-1.115:-1.057)*(top?.95:1);
  const cap=top&&sport?roof:white,lip=top&&sport?carbon:white;
  const radius=min(1.461,w*.378),front=w*(style===13?.376:sport?.956:.884);
  const d=top?.376:.425,ys=y+h;
  const hk=y+h*(style===13?.411:sport?.221:.269);
  const w1=w*(sport?.891:.934);
  const k=style===1?.312:style===3?.234:.087;
  const lipRadius=min(lipW*.595,style===1?1.522:1.102),lipFront=lipW*(sport?.974:.903);
  b.layer([[y,w,a,z,radius,front,.537],[hk,w,a,z,radius,front,.852]],ivory,null,seg);
  b.layer([[hk,w,a,z,radius,front,.881],[ys-d,w1,a+k,z+slope,radius,front,.728]],glass,null,seg);
  if(q&&model.length>=31){
    // Split the broad wrap-around windscreen. Raked white corner posts
    // remain legible from the quays when chrome trim is subpixel.
    const r0=min(front,w*.999),r1=min(front,w1*.999);
    for(const s of [-1,1]){
      for(const [angle,width] of [[0,.036],[.61,.023],[1.21,.048]]){
        const pane=(x,f,r,bow)=>[s*(f-r+(r+.046)*sin(x)),bow?ys-d:hk,z+(bow?slope:0)-r+(r+.046)*cos(x)];
        b.face(pane(angle-width,w,r0,0),pane(angle+width,w,r0,0),pane(angle+width,w1,r1,1),pane(angle-width,w1,r1,1),angle>1?ivory:steel);
      }
    }
  }
  if(!q){
    b.layer([[ys-d,lipW,lipA,lipZ,lipRadius,lipFront,.733],[ys,lipW*.994,lipA+.038,lipZ-.142,lipRadius,lipFront]],cap,top?cap:ivory,seg);
    for(const s of [-1,1]){
      const x=s*lipW;
      b.face([x*.943,y,lipA+.11],[x*.944,y,lipA+.591],[x*.902,ys-d,a+.512],[x*.899,ys-d,a-.582],white);
    }
    return;
  }
  // The top of each awning rolls down over the windscreen. A separate
  // interior lip and contrasting reveal shade the glass underneath it.
  if(q>1)b.layer([[ys-d-.078,lipW*.907,lipA+.23,lipZ-.474,radius,lipFront,.259],[ys-d,lipW*.952,lipA+.113,lipZ-.171,lipRadius,lipFront,.669]],carbon,shade,seg);
  const rim=[[ys-d,lipW*.962,lipA+.106,lipZ-.154,lipRadius,lipFront,.456],[ys-d*.552,lipW,lipA,lipZ,lipRadius,lipFront],[ys-.084,lipW,lipA,lipZ-.041,lipRadius,lipFront],[ys,lipW-.097,lipA+.127,lipZ-.282,lipRadius,lipFront]];
  b.layer(q===1?[rim[0],rim[3]]:rim,lip,top?cap:ivory,seg);
  if(!top){
    const edge=lipW*.127;
    b.layer([[ys-.013,lipW-edge,lipA+edge,lipZ-edge,lipRadius,lipFront],[ys+.016,lipW-edge,lipA+edge,lipZ-edge,lipRadius,lipFront]],teak,teak,seg);
  }
  for(const s of [-1,1]){
    const x=w*s,x1=w1*s;
    const z0=a+radius+.241,z1=z-front-.136;
    const rake=sport?-1.041:.721;
    const sideMold=sport&&layer===0?roof:ivory;
    b.face([x+s*.021,hk,z0],[x+s*.021,hk,z0+.931],[x1+s*.029,ys-d,z0+1.232+rake],[x1+s*.029,ys-d,z0+rake],sideMold);
    b.face([x+s*.035,hk,z1-.316],[x+s*.035,hk,z1+.015],[x1+s*.024,ys-d,z1+slope+.051],[x1+s*.024,ys-d,z1+slope-.301],ivory);
    const px=lipW*.875*s,zl=lipA+.596;
    if(lipA<a-.633){
      const start=[px,y,zl-.524],end=[s*lipW*.918,ys-d,zl+(sport?1.586:.671)];
      b.rod(start,end,.097,white,q>1?6:4,.133);
      b.face(start,shift(start,0,0,.256),shift(end,0,0,.986),end,white);
      if(q>1)b.rod(shift(start,-.126*s,0,.073),shift(end,-.126*s,0,.073),.031,chrome,5);
    }
    if(model.length>22){
      // These broad swept side frames extend beyond the glazing at the
      // aft staircase. Profile, inclination and frame tint vary by class.
      const span=sport?1.957:1.228;
      const low=a+(sport?1.227:.871);
      const upper=a+(sport?3.281:1.391);
      const point=(v,u)=>{
        const t=v*v;
        const along=mix(low,upper,.37*v+.63*t)-span*(.223+.234*v+.543*t)*u;
        return [s*(mix(w+.088,w1+.153,v)+.074*sin(v*PI)),mix(y,ys-d,v),along];
      };
      b.patch(1,q>1?6:2,(u,v)=>point(v,u),white);
      if(q>1){
        b.patch(1,6,(u,v)=>shift(point(v,1),-.148*s*u,0,0),shade);
        b.patch(1,6,(u,v)=>shift(point(v,0),-.148*s*u,0,0),ivory);
        b.patch(1,6,(u,v)=>shift(point(v,.1+u*.083),.011*s,0,0),chrome);
      }
    }
    if(q<2)continue;
    const panes=max(2,Math.round((z1-z0)/1.86));
    for(let j=1;j<panes;j++){
      const t=j/panes,u=mix(z0,z1,t);
      const py=[x+s*.028,hk,u],p1=[x1+s*.037,ys-d,u+t*slope];
      const width=j%4===0?.101:.067;
      b.face(py,shift(py,0,0,width),shift(p1,0,0,width),p1,j%4===0?shade:ink);
      if(q===3)b.face(shift(py,s*.007,0,.007),shift(py,s*.007,0,.022),shift(p1,s*.007,0,.022),shift(p1,s*.007,0,.007),chrome);
    }
    b.strip([x+s*.034,hk-.037,z0],[x+s*.034,hk-.037,z1],.041,chrome);
    b.strip([x1+s*.043,ys-d-.126,z0],[x1+s*.043,ys-d-.126,z1+slope],.087,carbon);
    b.strip([s*(lipW+.011),ys-.213,lipA+lipRadius],[s*(lipW+.011),ys-.213,lipZ-lipFront],.047,chrome);
    if(q===3){
      b.strip([x+s*.036,y+.168,z0],[x+s*.036,y+.168,z1],.074,stripe);
      b.rod([x*.684,y+.427,a-.019],[x1*.673,y+h*.81,a+k-.021],.038,chrome,4);
    }
  }
  if(q>1){
    const end=w-radius;
    const n=max(4,Math.round(end*1.55));
    for(let i=1;i<n;i++){
      const x=mix(-end,end,i/n);
      const x1=x*(w1-radius)/end;
      b.rod([x,hk,a-.027],[x1,ys-d,a+k-.026],.039,steel,4);
    }
    for(const s of [-1,1]){
      b.rod([s*.181,hk+.062,a-.048],[s*.181,hk+.971,a+k*.327-.061],.018,chrome,5);
      b.disc([s*(lipW-.543),ys+.06,lipA+.677],.065,.132,steel,6);
    }
    if(q===3&&model.length>22){
      // Elliptical external downlights under the aft sunshade.
      for(const x of [-.71,-.328,.328,.71]){
        b.disc([x*lipW,ys-d-.018,lipA+1.181],.087,.042,steel,7);
        b.disc([x*lipW,ys-d-.043,lipA+1.181],.063,.014,pillow,6);
      }
    }
  }
}
