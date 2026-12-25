import {Yard,min,max,mix,PI,TAU,sin,cos,shift,white,ivory,shade,chrome,steel,teak,carbon,glass,seat,roof,stripe,canvas,brass,pool,paint,pillow,ink,red,green,sail,cable} from './yard.js';
import {hull,rails} from './hull.js';
import {ensign,sunDeck,radar,cabin,foreDeck,canopy} from './salons.js';
import {classes} from './berths.js';
import {flagship} from './flagship.js';

const profiles=[
  // Freeboard, deck pitch, transom cut and the successive observation decks.
  // Each salon is defined by aft and forward limits and roof overhangs.
  [2.81,2.674,-.426,[[-.226,.24,-.379,.244],[-.151,.181,-.308,.199],[-.054,.121,-.137,.131]]],
  [2.559,2.658,-.412,[[-.187,.22,-.338,.23],[-.084,.154,-.221,.167]]],
  [3.753,2.835,-.43,[[-.241,.249,-.384,.265],[-.173,.206,-.328,.216],[-.072,.142,-.194,.156]]],
  [2.106,2.468,-.42,[[-.201,.197,-.336,.226],[-.019,.12,-.171,.149]]],
  [1.791,2.367,-.429,[[-.146,.194,-.297,.205]]],
  [1.183,1.853,-.432,[[-.139,.162,-.193,.176]]]
];

// The fast twin-deck motor yacht has a low continuous roof arch. The
// expedition charter carries its wheelhouse farther forward and leaves
// the long working deck aft clear for a pair of recovered tenders.
profiles[12]=[2.341,2.475,-.434,[[-.236,.217,-.374,.251],[-.111,.128,-.188,.168]]];
profiles[13]=[3.83,2.731,-.421,[[-.111,.221,-.166,.235],[-.084,.169,-.176,.192],[.019,.174,-.041,.196]]];

function boatDeck(b,w,y,z0,z1){
  const z=(z0+z1)*.5;
  for(const s of [-1,1]){
    const x=s*w*.496;
    b.layer([[y+.138,.739,z-2.852,z+3.073,.32,.578],[y+.872,1.129,z-3.18,z+3.672,.747,1.119]],shade,white,b.q>1?3:1,x);
    if(!b.q)continue;
    b.layer([[y+.91,1.163,z-3.235,z+3.772,.686,1.137],[y+1.12,1.122,z-3.178,z+3.65,.683,1.119]],carbon,teak,b.q>1?3:1,x);
    b.layer([[y+1.088,.599,z-.621,z+.821,.22,.51],[y+1.923,.433,z-.511,z+.427,.22,.433]],glass,ivory,1,x);
    b.box([x,y+.834,z-3.295],[.619,1.023,.465],carbon);
    if(b.q>1){
      for(const d of [-1.9,1.96])b.box([x,y+.194,z+d],[2.182,.388,.239],steel);
      b.cushion([x,y+1.25,z-2.186],[1.781,.341,.866],pillow);
      const foot=[s*w*.865,y,z+3.217],boom=shift(foot,0,2.331,0);
      b.rod(foot,boom,.209,white,8);
      b.rod(boom,shift(boom,-.17*s,.515,-3.621),.21,white,8,.124);
      b.rod(shift(boom,0,-.743,0),shift(boom,-.108*s,.29,-2.19),.065,chrome,6);
    }
  }
}

function motorYacht(b,model){
  const {length:L,beam:B,style}=model;
  const [deck,dh,transom,tiers]=profiles[style];
  const {aft,at}=hull(b,model,{deck,transom,flare:style===12?1.46:style%2?.66:1.05,rise:style===12?.406:1});
  const W=.5*B;
  let y=deck,lip=aft,width=W*.867;
  for(let j=0;j<tiers.length;j++){
    const [a,z,lipA,lipZ]=tiers[j].map(f=>L*f);
    const top=j===tiers.length-1,h=dh-(top?.113:0);
    const w=W*(.872-j*.079);
    const lipW=W*(.94-j*.086);
    cabin(b,model,{y,h,w,a,z,lipA,lipZ,lipW,top,layer:j});
    if(style===13&&j===0)boatDeck(b,width,y,lip,a);
    else sunDeck(b,model,width,y,lip,a,j,lipA);
    if(j===0)foreDeck(b,model,deck,at,z);
    y+=h;lip=lipA;width=lipW;
  }
  if(b.q){
    ensign(b,0,deck,aft+.118,Math.min(1.15,L*.028));
    if(L>24&&b.q===1){
      if(style===0||style===2)canopy(b,[0,y,lip+2.053],width*1.391,3.146,2.278,.238);
      else b.box([0,y+.355,lip+1.379],[width*1.103,.62,1.185],seat,true);
    }
    if(L>24&&b.q>1){
      const fwd=L*.071;
      rails(b,[[-width+.228,y,lip+.671],[-width*.705,y,lip+.125],[width*.705,y,lip+.125],[width-.228,y,lip+.671]],.829);
      const w=width*.547;
      const lounge=lip+.78;
      b.cushion([0,y+.276,lounge+.721],[w*1.818,.544,1.036],seat);
      for(const s of [-1,1]){
        b.cushion([s*w*.81,y+.431,lounge+1.6],[.833,.597,2.419],seat);
        b.disc([s*(w+.569),y+.591,lounge+1.251],.413,.108,teak,9);
        b.rod([s*(w+.569),y,lounge+1.251],[s*(w+.569),y+.556,lounge+1.251],.038,chrome,5);
        b.guest(s*(width-.526),y,lip+1.221,s*2.4,1);
      }
      if(style===0||style===2)canopy(b,[0,y,lip+2.053],w*2.543,3.146,2.278,.238);
      if(style===2){
        const x=width*.714;
        b.box([0,y+.083,fwd],[2*x,.169,2.23],white);
        b.box([0,y+.173,fwd],[2*x-.213,.029,2.05],pool);
        b.guest(-x-.36,y,fwd,PI*.764,0);
      }
    }
  }
  if(style===12){
    for(const s of [-1,1]){
      const p=(x,h,z)=>[s*width*x,y+h,z];
      b.face(p(.904,0,-2.611),p(.913,0,.343),p(.874,1.847,-1.826),p(.857,1.847,-3.248),carbon);
      b.rod(p(.741,.023,-2.975),p(.794,1.844,-3.119),.118,steel);
    }
    b.layer([[y+1.759,width*.914,-3.511,1.223,.724,1.286],[y+1.971,width*.848,-3.376,1.11,.754,1.163]],shade,carbon,1);
  }
  radar(b,model,y,style===13?4.876:style===12?2.921:Math.min(1.419,L*.04),style===12?.687:Math.min(1.22,L*.0278));
}

function sloop(b,model){
  const {length:L,beam:B}=model;
  const q=b.q,k=L/14,W=B*.5,deck=.0862*L;
  const {aft}=hull(b,model,{deck,transom:-.436,flare:1.4,rise:.7});
  const H=L*1.332,z=.058*L;
  const mast=[0,H+deck,z];
  b.rod([0,deck,z],mast,[.154,.094,.072,.069][q]*k,white,q>1?6:4,[.112,.078,.05,.045][q]*k);
  b.rod([0,deck+.131*L,z],[0,deck+.131*L,-.297*L],.067*k,chrome,5);
  b.layer([[deck,W*.824,-.155*L,.23*L,W*.438],[deck+.051*L,W*.671,-.141*L,.176*L,W*.518]],glass,white,q>1?2:1);
  if(model.sails){
    for(const s of [-1,1]){
      b.patch(q>1?12:5,q>1?17:7,(u,v)=>{
        const t=1-v;
        return [L*t*(.121*sin(PI*u)+.151*u),deck+L*(.153+1.16*v+u*t*.019),z+s*L*(.009+.385*u*t),u,v];
      },s===1?sail:canvas);
    }
  }else{
    b.rod([0,deck+.14*L,z],[0,deck+.14*L,-.287*L],.177*k,roof,6,.109*k);
  }
  if(!q){
    for(const s of [-1,1]){
      b.rod([0,deck,s<0?aft:L*.486],mast,.031*k,shade,3);
      b.rod([0,deck+H*.549,z],[s*W,deck+H*.549,z],.051*k,white,3);
    }
    return;
  }
  for(const s of [-1,1]){
    const foot=[s*W*.874,deck,.018*L];
    b.rod(foot,mast,.017*k,cable,3);
    b.rod([0,deck,s<0?aft:L*.486],mast,.015*k,cable,3);
    b.rod([0,deck+H*.549,z],[s*W,deck+H*.549,z],.034*k,white,4);
    if(q>1){
      b.rod([0,deck+H*.776,z],[s*W*.693,deck+H*.776,z],.023*k,white,4);
      b.rod(foot,[0,deck+H*.571,z],.011*k,cable,3);
      b.cushion([s*W*.59,deck+.313,aft+L*.127],[.481,.473,L*.214],seat);
      for(let j=0;j<3;j++)b.disc([s*W*.707,deck+.43,aft+L*(.107+.049*j)],.086,.221,chrome,7);
    }
    b.guest(s*W*.303,deck+.071,-L*.292,s*2.67,s<0?1:0);
  }
  if(q>1){
    b.rod([0,deck,aft+.829],[0,deck+.739,aft+.829],.049,steel);
    canopy(b,[0,deck,-L*.297],B*.671,L*.161,1.899,.108);
    ensign(b,0,deck,aft,.66);
  }
}

function launch(b,model){
  const {length:L,beam:B,style}=model;
  const q=b.q,W=B*.5,deck=style===8?.593:.764;
  const {aft}=hull(b,model,{deck,transom:-.421,flare:1.273,rise:.733,open:true});
  const cab=style===9,near=q>1,seg=near?3:1;
  const y=deck,x=B*.23;
  if(!q){
    b.box([0,y+.395,L*.037],[x*2,.789,L*.217],ivory,true);
    b.box([0,y+.931,L*.05],[x*1.89,.31,L*.073],glass,true);
    if(cab)b.box([0,y+1.994,-.053*L],[B*.746,.128,.343*L],roof,true);
    for(const s of [-1,1]){
      if(!cab)b.rod([s*W*.88,y,-L*.409],[s*W*.916,y,L*.158],.156,carbon,4);
      b.box([s*.33,y*.916,-L*.459],[.431,.73,.543],carbon,true);
    }
    if(cab)b.box([0,y+.203,.293*L],[W*1.155,.317,1.649],seat,true);
    return;
  }
  // A raked console, swept curved screen and upholstered helm seat.
  b.layer([[y,x*.972,-.076*L,.156*L,.137,.37],[y+.584,x,-.081*L,.151*L,.138,.375],[y+.906,x*.88,-.067*L,.096*L,.181,.388]],ivory,ivory,seg);
  b.layer([[y+.851,x*.931,-.037*L,.102*L,.071,.293],[y+1.352,x*.872,-.048*L,.065*L,.087,.279]],glass,null,seg);
  b.layer([[y+1.351,x*.877,-.048*L,.065*L,.087,.279],[y+1.397,x*.881,-.048*L,.065*L,.087,.279]],steel,steel,seg);
  const bench=-.224*L;
  b.layer([[y,.622,bench-.232,bench+.232,.142],[y+.519,.598,bench-.219,bench+.219,.125]],white,seat,seg);
  for(const s of [-1,1]){
    const ax=s*(cab?.331:.317),az=-L*.458;
    b.layer([[y*.183,.126,az-.14,az+.18,.061],[y*.711,.208,az-.245,az+.308,.115],[y*1.368,.23,az-.271,az+.269,.136],[y*1.526,.165,az-.202,az+.171,.12]],carbon,carbon,seg,ax);
    if(near){
      b.layer([[y*1.283,.228,az-.271,az+.28,.135],[y*1.366,.233,az-.275,az+.277,.131]],steel,null,seg,ax);
      b.strip([ax-.12,y*1.068,az-.276],[ax+.12,y*1.068,az-.276],.066,stripe);
      b.rod([ax,.116,az],[ax,.961*y,az+.46],.076,carbon,6);
      b.cushion([s*.318,y+.566,bench],[.608,.159,.562],pillow);
      b.cushion([s*.318,y+.741,bench-.216],[.606,.424,.138],seat);
      b.cushion([s*W*.599,y+.28,aft+.463],[.516,.49,.782],seat);
      b.cushion([s*W*.601,y+.602,aft+.141],[.518,.693,.182],pillow);
      b.rod([s*W*.862,y+.142,-L*.348],[s*W*.861,y+.151,-L*.182],.033,chrome,6);
      b.rod([s*(x+.012),y+.164,-.064*L],[s*(x-.079),y+1.388,-.048*L],.024,chrome,6);
      b.rod([s*(x-.079),y+1.388,-.048*L],[s*(x-.087),y+1.391,.038*L],.022,steel,6);
    }
    if(!cab){
      const pts=[[.894,0,-.409],[.937,.016,.092],[.882,.052,.206],[.653,.094,.321],[.424,.121,.387],[.034,.137,.472]];
      let prev=null;
      for(let i=0;i<pts.length;i++){
        const [x,dy,z]=pts[i],p=[s*W*x,y+dy,z*L],r=.163-i*.006;
        if(prev)b.rod(prev,p,r+.006,carbon,near?9:5,r);
        if(near)b.ball(p,[r,r,1.17*r],carbon,7,4);
        if(near&&i>0&&i<4){
          b.rod(p,[p[0]+.009*s,p[1]+.007,p[2]+.114],r+.009,shade,8);
        }
        prev=p;
      }
      if(near){
        b.rod([s*W*.958,y+.151,-.385*L],[s*W*.973,y+.183,.166*L],.024,steel,5);
        for(let i=0;i<4;i++)b.rod([s*W*.938,y+.143,L*(-.381+.173*i)],[s*W*.981,y+.205,L*(-.37+.173*i)],.03,ink,4);
      }
    }
  }
  if(cab){
    const h=y+2.081;
    const w=B*.396;
    b.layer([[h-.096,w*.961,-.226*L,.149*L,.216,.321],[h,w,-.233*L,.151*L,.225,.383],[h+.074,w*.937,-.23*L,.145*L,.218,.328]],white,roof,seg);
    for(const s of [-1,1]){
      b.rod([s*W*.527,y,-.091*L],[s*W*.546,h,-.141*L],.043,steel,5);
      b.rod([s*W*.579,y,.114*L],[s*W*.522,h,.064*L],.037,chrome,5);
      if(near)b.rod([s*W*.568,h-.166,.113*L],[s*W*.557,h-.166,-.189*L],.026,chrome,5);
    }
    if(near){
      b.disc([.19,h+.155,-.123*L],.152,.221,white,7);
      b.rod([.19,h+.196,-.123*L],[.19,h+1.03,-.154*L],.024,steel,4);
      b.rod([-.48,h+.132,-.068*L],[.48,h+.132,-.068*L],.041,white,6);
    }
  }
  b.guest(-.316,y,-.131*L,0,0);
  b.guest(.321,y,-.129*L,.131,0);
  if(near){
    const z=.286*L;
    b.layer([[y+.013,W*.752,z-1.017,z+1.04,.253,.765],[y+.316,W*.753,z-.997,z+1.046,.24,.719]],ivory,ivory,3);
    for(let j=-1;j<=1;j++){
      const a=Math.abs(j);
      b.cushion([j*W*.442,y+.389,z-.101*a],[W*.431,.143,1.88-.258*a],j?pillow:seat);
    }
    b.box([-.281,y+.949,-.072*L],[.457,.291,.071],ink);
    b.box([-.281,y+.953,-.073*L-.043],[.389,.223,.013],0x285568,true);
    b.rod([-.299,y+.817,-.074*L],[-.299,y+.917,-.104*L],.03,steel);
    for(let i=0;i<14;i++){
      const at=k=>[-.299+.137*cos(k*TAU/14),y+.917+.106*sin(k*TAU/14),-.104*L+.076*sin(k*TAU/14)];
      b.rod(at(i),at(i+1),.016,ink,5);
      if(i%5===0)b.rod([-.299,y+.917,-.104*L],at(i),.014,chrome,4);
    }
    ensign(b,-W*.682,y,aft+.031,.458);
  }
}

function liner(b,model){
  const {length:L,beam:B}=model,W=B*.5,q=b.q,deck=8.714;
  hull(b,model,{deck,transom:-.471,flare:1.461});
  const levels=q?7:4;
  for(let j=0;j<levels;j++){
    const k=j/levels,y=deck+18.779*k,h=18.779/levels;
    const a=L*(-.441+.105*k),z=L*(.377-.052*k);
    const w=W*(.94-.041*k);
    b.layer([[y,w,a,z,1.869,5.71],[y+h*.574,w*.987,a+.349,z-.218,1.869,5.71]],white,null,1);
    b.layer([[y+h*.574,w*.987,a+.349,z-.218,1.869,5.71],[y+h,w*.981,a+.357,z-.229,1.869,5.71]],glass,white,2);
    if(q)for(const s of [-1,1]){
      for(let i=0;i<32;i++){
        const at=mix(a+2.89,z-6.44,i/31);
        b.box([s*w*.984,y+h*.77,at],[.239,h*.48,.37],white,true);
      }
    }
  }
  for(const s of [-1,1]){
    for(let j=0;j<8;j++){
      const z=L*(-.238+j*.073);
      b.box([s*(W-.91),deck+3.11,z],[2.071,1.646,10.71],0xe56025);
      b.box([s*(W-.911),deck+4.051,z],[1.982,.317,10.555],white);
    }
    b.box([s*.827*W,28.432,-.026*L],[3.96,2.461,L*.515],white);
    for(let j=0;j<3;j++)b.ball([s*5.92,31.03,L*(-.104+.18*j)],[2.081,2.533,2.081],white,8,4);
  }
  b.box([0,27.778,.126*L],[10.821,1.291,L*.156],teak);
  b.box([0,28.493,.126*L],[7.882,.211,L*.139],pool);
  b.layer([[27.375,12.857,.251*L,.362*L,1.132,5.71],[31.073,13.911,.25*L,.37*L,1.132,5.71]],white,white,2);
  b.layer([[30.178,13.937,.247*L,.369*L,1.127,5.709],[31.055,14.32,.242*L,.381*L,1.172,5.709]],glass,white,2);
  b.rod([0,27.39,-.221*L],[0,36.85,-.251*L],4.014,0xbc302a,10);
  b.disc([0,37.13,-.253*L],4.181,2.337,carbon,12);
  radar(b,model,31.117,L*.262,2.728);
}

export function vessel(type,quality){
  const model=classes[type],b=new Yard(quality);
  if(model.flagship)flagship(b,model);
  else if(model.rig)sloop(b,model);
  else if(model.launch)launch(b,model);
  else if(model.liner)liner(b,model);
  else motorYacht(b,model);
  return b.geometry();
}
