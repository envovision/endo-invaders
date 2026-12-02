import Phaser from 'phaser';

// A rare translucent smear on the screen glass. Irregular lobes, softened
// tendrils and asymmetrical teardrops instead of circles and vertical bars.
type Lobe={angle:number;distance:number;radius:number;stretch:number};
type Drip={x:number;y:number;len:number;speed:number;width:number;phase:number;lean:number;bulb:number};
type Splash={
  graphics:Phaser.GameObjects.Graphics;x:number;y:number;color:number;
  age:number;duration:number;size:number;lobes:Lobe[];drips:Drip[];
  contour:number[];boss:boolean;seed:number
};
export class GlassSlime{
  private items:Splash[]=[];
  private cooldown=0;
  constructor(private scene:Phaser.Scene,private width:number,private height:number){}
  clear(){
    for(const entry of this.items)entry.graphics.destroy();
    this.items=[];
    this.cooldown=0;
  }
  trigger(x:number,y:number,color:number,boss=false){
    if(!boss&&(this.cooldown>0||this.items.length>=1))return false;
    if(boss)this.clear();
    const size=boss?1.35:1;
    const lobes:Lobe[]=[],drips:Drip[]=[];
    const count=boss?11:8;
    for(let i=0;i<count;i++){
      const angle=Math.PI*2*(i+.22*Math.random())/count;
      lobes.push({
        angle,distance:(15+Math.random()*40)*size,
        radius:(8+Math.random()*14)*size,stretch:.65+Math.random()*.9
      });
    }
    for(let i=0;i<(boss?6:4);i++){
      drips.push({
        x:(Math.random()-.5)*95*size,y:(Math.random()-.5)*33,
        len:(60+Math.random()*100)*size,speed:14+Math.random()*18,
        width:4+Math.random()*9,phase:Math.random()*.8,
        lean:(Math.random()-.5)*15,
        bulb:.65+Math.random()*.55
      });
    }
    const contour=Array.from({length:15},(_,i)=>
      (27+(Math.random()-.5)*17+8*Math.sin(i*2.7))*size);
    const graphics=this.scene.add.graphics().setDepth(78).setScrollFactor(0);
    this.items.push({graphics,
      x:Phaser.Math.Clamp(x,68,this.width-68),
      y:Phaser.Math.Clamp(y,185,Math.min(490,this.height-185)),
      color,age:0,duration:boss?8.5:6.5,size,
      lobes,drips,contour,boss,seed:Math.random()*6.28});
    this.cooldown=boss?6.5:Phaser.Math.Between(10,17);
    return true;
  }
  private quadratic(g:Phaser.GameObjects.Graphics,
    x0:number,y0:number,x1:number,y1:number,x2:number,y2:number){
    for(let i=1;i<=7;i++){
      const t=i/7,u=1-t;
      g.lineTo(u*u*x0+2*u*t*x1+t*t*x2,u*u*y0+2*u*t*y1+t*t*y2);
    }
  }
  private cubic(g:Phaser.GameObjects.Graphics,
    x0:number,y0:number,x1:number,y1:number,x2:number,y2:number,x3:number,y3:number){
    for(let i=1;i<=10;i++){
      const t=i/10,u=1-t;
      g.lineTo(u*u*u*x0+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3,
        u*u*u*y0+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3);
    }
  }
  private drawOrganic(g:Phaser.GameObjects.Graphics,cx:number,cy:number,
    radii:number[],rotate=0,flatten=1){
    const count=radii.length;
    const points=radii.map((r,i)=>{
      const theta=rotate+i*Math.PI*2/count;
      return {x:cx+Math.cos(theta)*r,y:cy+Math.sin(theta)*r*flatten};
    });
    const first=points[0],last=points[count-1];
    g.beginPath();
    let fromX=(first.x+last.x)/2,fromY=(first.y+last.y)/2;
    g.moveTo(fromX,fromY);
    for(let i=0;i<count;i++){
      const p=points[i],next=points[(i+1)%count];
      const toX=(p.x+next.x)/2,toY=(p.y+next.y)/2;
      this.quadratic(g,fromX,fromY,p.x,p.y,toX,toY);
      fromX=toX;fromY=toY;
    }
    g.closePath();g.fillPath();
  }
  update(dt:number){
    this.cooldown=Math.max(0,this.cooldown-dt);
    for(const s of this.items){
      s.age+=dt;
      const g=s.graphics;g.clear();
      const entry=Math.min(1,s.age/.25);
      const exit=Math.min(1,(s.duration-s.age)/1.8);
      const alpha=Math.max(0,entry*exit);
      const descent=Math.min(s.age*11,s.boss?85:55);
      const cy=s.y+descent;
      // Semi-transparent core made from a smooth but irregular contour.
      g.fillStyle(s.color,alpha*.19);
      this.drawOrganic(g,s.x,cy,s.contour,s.seed,.80);
      // Different elliptical lobes create a soft, biological splash silhouette.
      g.fillStyle(s.color,alpha*.25);
      for(const b of s.lobes){
        const bx=s.x+Math.cos(b.angle)*b.distance;
        const by=cy+Math.sin(b.angle)*b.distance;
        const radii=[1,.94,1.12,.87,1.03,.86,1.15,.9].map(v=>b.radius*v);
        this.drawOrganic(g,bx,by,radii,b.angle,b.stretch);
      }
      // Curved, tapering trails, with a hanging tear at the tip.
      g.fillStyle(s.color,alpha*.34);
      for(const d of s.drips){
        const grow=Phaser.Math.Clamp((s.age-d.phase)/1.8,0,1);
        if(grow<=0)continue;
        const px=s.x+d.x,py=cy+d.y;
        const length=d.len*grow+Math.max(0,s.age-2)*d.speed*.30;
        const w=d.width,ex=px+d.lean*grow,ey=py+length;
        g.beginPath();
        g.moveTo(px-w*.72,py-5);
        this.cubic(g,px-w*.72,py-5,px-w*1.35,py+length*.16,
          ex-w*.24,py+length*.62,ex-w*.32,ey);
        this.cubic(g,ex-w*.32,ey,ex-w*.95,ey+w*.65,
          ex-w*.55,ey+w*1.50,ex,ey+w*1.45*d.bulb);
        this.cubic(g,ex,ey+w*1.45*d.bulb,ex+w*.65,ey+w*1.45,
          ex+w*.88,ey+w*.6,ex+w*.32,ey);
        this.cubic(g,ex+w*.32,ey,ex+w*.20,py+length*.50,
          px+w*.9,py+length*.15,px+w*.72,py-5);
        g.closePath();g.fillPath();
      }
      // Wet glass highlights follow the organic surface rather than circles.
      g.lineStyle(1.7,0xffffff,alpha*.16);
      g.beginPath();
      g.moveTo(s.x-26*s.size,cy-7*s.size);
      this.cubic(g,s.x-26*s.size,cy-7*s.size,
        s.x-22*s.size,cy-26*s.size,s.x+3*s.size,cy-32*s.size,
        s.x+21*s.size,cy-15*s.size);
      g.strokePath();
      for(let i=0;i<Math.min(5,s.lobes.length);i++){
        const b=s.lobes[i],bx=s.x+Math.cos(b.angle)*b.distance;
        const by=cy+Math.sin(b.angle)*b.distance;
        g.beginPath();
        g.moveTo(bx-b.radius*.58,by-b.radius*.15);
        this.cubic(g,bx-b.radius*.58,by-b.radius*.15,
          bx-b.radius*.39,by-b.radius*.72,
          bx+b.radius*.12,by-b.radius*.78,bx+b.radius*.41,by-b.radius*.33);
        g.strokePath();
      }
      // A few tiny irregular satellite droplets add spatter detail.
      g.fillStyle(s.color,alpha*.19);
      for(let i=0;i<Math.min(4,s.lobes.length);i++){
        const b=s.lobes[(i*2)%s.lobes.length];
        const bx=s.x+Math.cos(b.angle)*(b.distance+b.radius*1.4);
        const by=cy+Math.sin(b.angle)*(b.distance+b.radius*1.4);
        this.drawOrganic(g,bx,by,[2.8,3.8,2.4,4.2,3.0,2.3],b.angle);
      }
    }
    this.items=this.items.filter(s=>{
      if(s.age<s.duration)return true;
      s.graphics.destroy();return false;
    });
  }
}
