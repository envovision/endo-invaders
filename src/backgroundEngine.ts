import Phaser from 'phaser';

/**
 * Gamescape Background Engine — reusable Phaser background framework.
 *
 * Five interchangeable elements:
 *  1. Depth layers: near / middle / far elements with distinct parallax.
 *  2. Ambient motion: low-frequency floating stars and breathing haze.
 *  3. Reactive light: environmental warmth/darkness driven by game tension.
 *  4. Environmental events: rare distant streaks and drifting glints.
 *  5. Sound-linked atmosphere: smoothed analyser energy, never sharp flashes.
 *
 * This classic-space preset deliberately stays dark and visually quiet so
 * enemies, projectiles, and game HUD remain easy to track on smartphones.
 */
export type BackgroundState={
  elapsed:number;
  defense:number;
  playing:boolean;
  danger:boolean;
  audioEnergy:number;
  paused:boolean;
};
type Dot={sprite:Phaser.GameObjects.Arc;x:number;y:number;phase:number;speed:number;drift:number;size:number};
type Streak={sprite:Phaser.GameObjects.Rectangle;life:number;duration:number;vx:number;vy:number};
export class GamescapeBackground{
  private far:Dot[]=[];
  private middle:Dot[]=[];
  private near:Dot[]=[];
  private events:Streak[]=[];
  private haze:Phaser.GameObjects.Ellipse[]=[];
  private shade:Phaser.GameObjects.Rectangle;
  private dangerGlow:Phaser.GameObjects.Ellipse;
  private time=0;
  private glow=0;
  private sound=0;
  private eventCountdown=13;
  private lastLevel=1;

  constructor(private scene:Phaser.Scene,private width:number,private height:number){
    const add=(count:number,depth:number,alpha:number,radius:[number,number],
      tint:number,drift:number,speed:number,output:Dot[])=>{
      for(let i=0;i<count;i++){
        const x=Phaser.Math.Between(7,width-7);
        const y=Phaser.Math.Between(167,Math.min(height-102,677));
        const size=radius[0]+Math.random()*(radius[1]-radius[0]);
        const dot=scene.add.circle(x,y,size,tint,alpha*(.54+Math.random()*.55))
          .setDepth(depth).setScrollFactor(0);
        output.push({sprite:dot,x,y,phase:Math.random()*Math.PI*2,
          speed:speed*(.6+Math.random()*.7),drift,size});
      }
    };
    // A truly classic starfield in three almost imperceptible depth planes.
    add(45,-25,.30,[.35,1.05],0x7596be,.24,.25,this.far);
    add(24,-23,.35,[.55,1.45],0x8db7c7,.55,.42,this.middle);
    add(9,-21,.27,[.6,1.65],0xb2deeb,1.0,.62,this.near);
    const hazeA=scene.add.ellipse(width*.21,height*.33,width*.84,150,0x18446c,.036)
      .setDepth(-26).setScrollFactor(0);
    const hazeB=scene.add.ellipse(width*.85,height*.63,width*.69,230,0x1d6b79,.033)
      .setDepth(-26).setScrollFactor(0);
    this.haze=[hazeA,hazeB];
    this.dangerGlow=scene.add.ellipse(width*.5,height*.35,width*1.14,345,0x733348,0)
      .setDepth(-24).setScrollFactor(0);
    // Shadowing rises with danger but only under the actual gameplay field.
    this.shade=scene.add.rectangle(width/2,(170+675)/2,width,505,0x090b20,0)
      .setDepth(-19).setScrollFactor(0);
  }
  setLevel(level:number){
    this.lastLevel=level;
    // Keep a consistent art direction, allowing only subtle level-dependent
    // environmental motion rather than entire background replacements.
  }
  update(dt:number,state:BackgroundState){
    if(state.paused)return;
    const step=Math.min(.05,Math.max(0,dt));
    this.time+=step;
    const urgency=state.playing?Phaser.Math.Clamp((77-state.defense)/65,0,1):0;
    this.glow=Phaser.Math.Linear(this.glow,urgency,Math.min(1,step*.55));
    this.sound=Phaser.Math.Linear(this.sound,
      Phaser.Math.Clamp(state.audioEnergy,0,1),Math.min(1,step*2.7));
    const breathe=Math.sin(this.time*.23);
    const activity=1+this.glow*.15+Math.min(.16,this.sound*.22);
    const parallax=(list:Dot[],multiplier:number)=>{
      for(const dot of list){
        const t=this.time*dot.speed+dot.phase;
        // Very slow drift, tiny amplitude: avoid visual competition with targets.
        dot.sprite.x=dot.x+Math.sin(t)*dot.drift*multiplier;
        dot.sprite.y=dot.y+Math.cos(t*.58)*dot.drift*.68;
        const base=dot.size<.7?.22:.32;
        dot.sprite.setAlpha(Phaser.Math.Clamp(
          base+Math.sin(t*.8)*.055+this.sound*.038,0,.46));
      }
    };
    parallax(this.far,.8);parallax(this.middle,1.2);parallax(this.near,1.65);
    this.haze[0].x=this.width*.21+Math.sin(this.time*.09)*9;
    this.haze[1].x=this.width*.85+Math.sin(this.time*.07+1.6)*11;
    this.haze[0].setAlpha((.72+.1*breathe+.14*this.sound)*activity);
    this.haze[1].setAlpha((.75+.1*Math.sin(this.time*.19)+.2*this.sound)*activity);
    this.shade.setAlpha(this.glow*.28);
    this.dangerGlow.setAlpha(this.glow*(.10+.014*Math.sin(this.time*.55)));
    this.eventCountdown-=step;
    if(this.eventCountdown<=0){
      this.eventCountdown=11+Math.random()*14;
      if(state.playing&&this.events.length<2)this.event();
    }
    for(const ev of this.events){
      ev.life+=step;ev.sprite.x+=ev.vx*step;ev.sprite.y+=ev.vy*step;
      const progress=ev.life/ev.duration;
      ev.sprite.setAlpha(Math.max(0,Math.sin(progress*Math.PI))*.20);
    }
    this.events=this.events.filter(ev=>{
      if(ev.life<ev.duration)return true;
      ev.sprite.destroy();return false;
    });
  }
  private event(){
    const x=Phaser.Math.Between(33,this.width-33);
    const y=Phaser.Math.Between(188,420);
    // One faint distant mote, not a meteor shower or false projectile.
    const sprite=this.scene.add.rectangle(x,y,1.4,13,0x8dd3cc,.0)
      .setDepth(-22).setRotation(.22+Math.random()*.17).setScrollFactor(0);
    this.events.push({sprite,life:0,duration:3.3,vx:1+Math.random()*2,vy:5+Math.random()*4});
  }
  destroy(){
    for(const dot of [...this.far,...this.middle,...this.near])dot.sprite.destroy();
    for(const layer of this.haze)layer.destroy();
    this.dangerGlow.destroy();this.shade.destroy();
    for(const ev of this.events)ev.sprite.destroy();this.events=[];
  }
}
