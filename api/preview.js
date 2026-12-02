import { deflateSync } from 'node:zlib';

// Compact 512x512 PNG rendition of the Endo Invaders tooth favicon.
// This uses built-in Node primitives so no additional dependencies are needed.
const SIZE=512;
function crc32(buf){
  let crc=-1;
  for(const b of buf){
    crc^=b;
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^(-1))>>>0;
}
function chunk(type,data){
  const name=Buffer.from(type,'ascii');
  const len=Buffer.alloc(4);len.writeUInt32BE(data.length,0);
  const sum=Buffer.alloc(4);sum.writeUInt32BE(crc32(Buffer.concat([name,data])),0);
  return Buffer.concat([len,name,data,sum]);
}
function draw(){
  const raw=Buffer.alloc(SIZE*(1+SIZE*4));
  function paint(x,y,color,opacity=1){
    if(x<0||y<0||x>=SIZE||y>=SIZE)return;
    const i=y*(1+SIZE*4)+1+x*4;
    for(let c=0;c<3;c++)raw[i+c]=Math.round(raw[i+c]*(1-opacity)+color[c]*opacity);
  }
  function disk(cx,cy,rad,color,opacity=1){
    const l=Math.max(0,Math.floor(cx-rad)),r=Math.min(SIZE-1,Math.ceil(cx+rad));
    for(let y=Math.max(0,Math.floor(cy-rad));y<=Math.min(SIZE-1,Math.ceil(cy+rad));y++)
      for(let x=l;x<=r;x++){
        const d=Math.hypot(x-cx,y-cy);
        if(d<=rad)paint(x,y,color,opacity);
      }
  }
  // Shape faithfully references the existing mint outlined tooth favicon.
  const path=[
    [147,132],[128,115],[115,117],[107,126],[98,150],[99,180],
    [110,220],[137,292],[173,387],[188,413],[204,419],[215,400],
    [223,352],[238,307],[256,291],[276,300],[288,347],
    [297,404],[314,421],[332,411],[350,378],[374,293],
    [400,217],[414,174],[412,143],[401,124],[384,116],
    [355,117],[326,127],[291,132],[256,130],[212,117],[176,116]
  ];
  function inside(x,y){
    let yes=false;
    for(let i=0,j=path.length-1;i<path.length;j=i++){
      const a=path[i],b=path[j];
      if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
    }
    return yes;
  }
  // Entire canvas and subtle vignette.
  for(let y=0;y<SIZE;y++){
    raw[y*(1+SIZE*4)]=0;
    for(let x=0;x<SIZE;x++){
      const i=y*(1+SIZE*4)+1+x*4;
      const d=Math.hypot(x-256,y-256)/370;
      raw[i]=Math.round(7+5*Math.max(0,1-d));
      raw[i+1]=Math.round(16+20*Math.max(0,1-d));
      raw[i+2]=Math.round(31+22*Math.max(0,1-d));
      raw[i+3]=255;
    }
  }
  disk(256,249,216,[45,160,160],.13);
  disk(256,249,197,[8,24,43],.86);
  const mint=[100,236,202],white=[241,255,242],dark=[20,51,67];
  for(let y=108;y<=425;y++)for(let x=90;x<=421;x++)if(inside(x,y))paint(x,y,mint);
  const shrunk=path.map(p=>[256+(p[0]-256)*.951,260+(p[1]-260)*.951]);
  function insideInner(x,y){
    let yes=false;
    for(let i=0,j=shrunk.length-1;i<shrunk.length;j=i++){
      const a=shrunk[i],b=shrunk[j];
      if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
    }return yes;
  }
  for(let y=108;y<=425;y++)for(let x=90;x<=421;x++)if(insideInner(x,y))paint(x,y,white);
  disk(206,220,17,dark);disk(303,220,17,dark);
  // Friendly curved smile, matching the original.
  for(let x=194;x<316;x++){
    const y=276+23*Math.sin((x-194)/122*Math.PI);
    disk(x,y,5,dark);
  }
  // Radiating sparkles.
  for(const [x,y] of [[62,259],[449,259],[256,60],[84,107],[431,117]])
    disk(x,y,5,mint,.96);
  const header=Buffer.alloc(13);header.writeUInt32BE(SIZE,0);header.writeUInt32BE(SIZE,4);header[8]=8;header[9]=6;
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',header),
    chunk('IDAT',deflateSync(raw,{level:9})),
    chunk('IEND',Buffer.alloc(0))
  ]);
}
let cache;
export default function handler(_request,response){
  if(!cache)cache=draw();
  response.setHeader('Content-Type','image/png');
  response.setHeader('Cache-Control','public, max-age=3600, s-maxage=86400');
  response.setHeader('Content-Length',String(cache.length));
  response.status(200).end(cache);
}
