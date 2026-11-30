import Phaser from 'phaser';

// A screen-space "glass" effect, separate from enemy hit particles.
// Rare, translucent and slowly extending its own tendrils, rather than a
// constant shower of opaque streaks across the playfield.
type Blot={x:number;y:number;r:number;dx:number;dy:number};
type Streak={x:number;y:number;len:number;speed:number;width:number;phase:number};
type Splash={graphics:Phaser.GameObjects.Graphics;x:number;y:number;color:number;age:number;duration:number;size:number;blots:Blot[];drips:Streak[];boss:boolean};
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
    // Even in intense gameplay, reserve this treatment for notable moments.
    if(!boss&&(this.cooldown>0||this.items.length>=1))return false;
    if(boss)this.clear();
    const size=boss?1.35:1;
    const blots:Blot[]=[];
    const drips:Streak[]=[];
    const count=boss?12:8;
    for(let i=0;i<count;i++){
      const angle=Math.PI*2*i/count+Math.random()*.32;
      const distance=(26+Math.random()*40)*size;
      blots.push({x:Math.cos(angle)*distance,y:Math.sin(angle)*distance,
        r:(7+Math.random()*14)*size,dx:Math.cos(angle),dy:Math.sin(angle)});
    }
    for(let i=0;i<(boss?6:4);i++){
      drips.push({x:(Math.random()-.5)*95*size,y:(Math.random()-.5)*32,
        len:(60+Math.random()*100)*size,speed:14+Math.random()*18,
        width:5+Math.random()*7,phase:Math.random()*.8});
    }
    const graphics=this.scene.add.graphics().setDepth(78).setScrollFactor(0);
    this.items.push({graphics,x:Phaser.Math.Clamp(x,68,this.width-68),
      y:Phaser.Math.Clamp(y,185,Math.min(490,this.height-185)),color,
      age:0,duration:boss?8.5:6.5,size,blots,drips,boss});
    this.cooldown=boss?6.5:Phaser.Math.Between(10,17);
    return true;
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
      g.fillStyle(s.color,alpha*.26);
      g.fillCircle(s.x,s.y+descent,33*s.size);
      g.fillStyle(s.color,alpha*.29);
      for(const b of s.blots){
        const bx=s.x+b.x,by=s.y+descent+b.y;
        g.fillCircle(bx,by,b.r);
        g.fillRoundedRect(bx-b.r*.35,by-b.r*.3,b.r*.7,b.r*.9,b.r*.3);
      }
      g.fillStyle(s.color,alpha*.32);
      for(const d of s.drips){
        const grow=Phaser.Math.Clamp((s.age-d.phase)/1.8,0,1);
        if(grow<=0)continue;
        const px=s.x+d.x,py=s.y+descent+d.y;
        const length=d.len*grow+Math.max(0,s.age-2)*d.speed*.30;
        g.fillRoundedRect(px-d.width/2,py,d.width,length,d.width/2);
        g.fillCircle(px,py+length,d.width*.68);
      }
      // Subtle wet highlights communicate transparent material on glass.
      g.lineStyle(2,0xffffff,alpha*.18);
      g.strokeEllipse(s.x-12,s.y+descent-12,31*s.size,12*s.size);
      for(let i=0;i<4;i++){
        const b=s.blots[i];
        g.strokeCircle(s.x+b.x,s.y+descent+b.y,b.r*.62);
      }
    }
    this.items=this.items.filter(s=>{
      if(s.age<s.duration)return true;
      s.graphics.destroy();return false;
    });
  }
}
