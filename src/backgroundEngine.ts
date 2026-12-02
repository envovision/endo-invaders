import Phaser from 'phaser';

/**
 * Gamescape Background Engine — reusable atmosphere framework.
 * Preset: CLASSIC MILKY WAY.
 *
 * Depth layers: a softened diagonal galactic ribbon and sparse foreground stars.
 * Ambient motion: slow ribbon drift and a tiny parallax offset.
 * Reactive light: danger darkens the scene and adds a restrained warm hue.
 * Environmental events: rare distant glints, never projectile-like.
 * Sound-linked atmosphere: very low-amplitude response to real audio energy.
 *
 * Intentionally muted: gameplay sprites remain the brightest visual elements.
 */
export type BackgroundState={
  elapsed:number;defense:number;playing:boolean;danger:boolean;
  audioEnergy:number;paused:boolean;
};
type Dot={sprite:Phaser.GameObjects.Arc;x:number;y:number;phase:number;speed:number;drift:number;size:number};
type Streak={sprite:Phaser.GameObjects.Arc;life:number;duration:number;vx:number;vy:number};
export class GamescapeBackground{
  private readonly far:Dot[]=[];
  private readonly middle:Dot[]=[];
  private readonly near:Dot[]=[];
  private readonly events:Streak[]=[];
  private readonly galaxy:Phaser.GameObjects.Container;
  private readonly galaxyGlows:{shape:Phaser.GameObjects.Ellipse;alpha:number;color:number}[]=[];
  private readonly shade:Phaser.GameObjects.Rectangle;
  private readonly dangerGlow:Phaser.GameObjects.Ellipse;
  private time=0;
  private danger=0;
  private audio=0;
  private eventCountdown=15;

  constructor(private scene:Phaser.Scene,private width:number,private height:number){
    // A diagonal milky-way ribbon, tilted ~30 degrees. Multiple overlapping
    // translucent soft shapes evoke cosmic dust without photographic noise.
    // These are static draw objects with only a tiny, slow container motion.
    this.galaxy=scene.add.container(width*.5,height*.49)
      .setDepth(-27).setScrollFactor(0);
    const layers=[
      {w:570,h:170,color:0x264469,a:.075,dy:0},
      {w:535,h:121,color:0x35577b,a:.095,dy:-5},
      {w:493,h:83,color:0x637b91,a:.115,dy:3},
      {w:436,h:49,color:0x8ba7a7,a:.105,dy:-2},
      {w:356,h:23,color:0xb8c3b4,a:.070,dy:2},
      {w:284,h:11,color:0xd9d3bb,a:.043,dy:1}
    ];
    // Use individual ellipses with the same tilt to create a feathered band.
    for(const entry of layers){
      const shape=scene.add.ellipse(0,entry.dy,entry.w,entry.h,entry.color,entry.a)
        .setRotation(-.51);
      this.galaxy.add(shape);
      this.galaxyGlows.push({shape,alpha:entry.a,color:entry.color});
    }
    // A few uneven dust clouds prevent the ribbon looking like a straight bar.
    const dustPatches=[
      [-106,30,116,43,0x59748a,.052],
      [-12,0,139,49,0x78979a,.050],
      [95,-28,103,39,0x9ca5a5,.045],
      [173,-59,77,25,0x536e87,.052]
    ] as const;
    for(const [x,y,w,h,color,alpha] of dustPatches){
      const cloud=scene.add.ellipse(x,y,w,h,color,alpha).setRotation(-.48);
      this.galaxy.add(cloud);
    }
    // Star density reduced drastically. Most tiny points live IN the galactic
    // ribbon; only a handful of larger, almost stationary stars float outside.
    for(let i=0;i<32;i++){
      const along=(Math.random()-.5)*410;
      const across=(Math.random()-.5)*76;
      const angle=-.51;
      const x=along*Math.cos(angle)-across*Math.sin(angle);
      const y=along*Math.sin(angle)+across*Math.cos(angle);
      const size=.27+Math.random()*.42;
      const dot=scene.add.circle(x,y,size,
        i%9===0?0xcbd1c0:0x91aebb,.10+Math.random()*.12);
      this.galaxy.add(dot);
    }
    const add=(count:number,depth:number,alpha:number,radius:[number,number],
      tint:number,drift:number,speed:number,output:Dot[])=>{
      for(let i=0;i<count;i++){
        const x=Phaser.Math.Between(10,width-10);
        const y=Phaser.Math.Between(182,Math.min(height-115,652));
        const size=radius[0]+Math.random()*(radius[1]-radius[0]);
        const dot=scene.add.circle(x,y,size,tint,alpha*(.65+Math.random()*.35))
          .setDepth(depth).setScrollFactor(0);
        output.push({sprite:dot,x,y,phase:Math.random()*Math.PI*2,
          speed:speed*(.6+Math.random()*.7),drift,size});
      }
    };
    add(5,-25,.20,[.45,.95],0x819fbe,.22,.21,this.far);
    add(4,-23,.24,[.55,1.15],0xa1beca,.47,.29,this.middle);
    add(2,-21,.24,[.75,1.35],0xd0d5cd,.67,.40,this.near);
    this.dangerGlow=scene.add.ellipse(width*.5,height*.43,width*1.1,375,0x783c50,0)
      .setDepth(-24).setScrollFactor(0);
    this.shade=scene.add.rectangle(width*.5,(170+675)*.5,width,505,0x0b1021,0)
      .setDepth(-19).setScrollFactor(0);
  }
  setLevel(_level:number){
    // Preserving an identifiable look across levels is intentional.
  }
  update(dt:number,state:BackgroundState){
    if(state.paused)return;
    const step=Math.min(.05,Math.max(0,dt));
    this.time+=step;
    const dangerTarget=state.playing?
      Phaser.Math.Clamp((77-state.defense)/65,0,1):0;
    this.danger=Phaser.Math.Linear(this.danger,dangerTarget,Math.min(1,step*.55));
    // Gentle compression makes even quiet pad passages perceptible.
    // 0.7s smoothing prevents sharp flashes from weapons or impacts.
    const energy=Phaser.Math.Clamp(Math.sqrt(Math.max(0,state.audioEnergy)*2.8),0,1);
    this.audio=Phaser.Math.Linear(this.audio,energy,Math.min(1,step*1.35));
    // Barely perceptible drift on the milky-way as a single composition.
    this.galaxy.x=this.width*.5+Math.sin(this.time*.075)*3.2;
    this.galaxy.y=this.height*.49+Math.cos(this.time*.056)*2.1;
    this.galaxy.rotation=Math.sin(this.time*.035)*.006;
    const breathe=Math.sin(this.time*.22);
    // Color changes over tens of seconds, not beat-to-beat.
    // Cool cyan -> soft violet, with a warmer accent as defense declines.
    const hueMix=(Math.sin(this.time*.105)+1)*.5;
    const blend=(a:number,b:number,t:number)=>{
      const lerp=(shift:number)=>Math.round(
        ((a>>shift)&255)*(1-t)+((b>>shift)&255)*t);
      return (lerp(16)<<16)|(lerp(8)<<8)|lerp(0);
    };
    for(let i=0;i<this.galaxyGlows.length;i++){
      const layer=this.galaxyGlows[i];
      const violet=blend(layer.color,0x927cbd,.30+hueMix*.34);
      const warm=blend(violet,0xb08498,this.danger*.32);
      const soundLift=1+this.audio*.68;
      const slowPulse=1+breathe*.07;
      // Preserve the actual fill alpha; never set object alpha to 1
      // or accidentally erase the transparency of the Milky Way.
      layer.shape.setFillStyle(warm,
        Phaser.Math.Clamp(layer.alpha*soundLift*slowPulse,0,.24));
    }
    const animate=(dots:Dot[],multiplier:number)=>{
      for(const dot of dots){
        const t=this.time*dot.speed+dot.phase;
        dot.sprite.x=dot.x+Math.sin(t)*dot.drift*multiplier;
        dot.sprite.y=dot.y+Math.cos(t*.56)*dot.drift*.56;
        dot.sprite.setAlpha(Phaser.Math.Clamp(
          .20+Math.sin(t*.7)*.035+this.audio*.045,0,.34));
      }
    };
    animate(this.far,.65);animate(this.middle,.93);animate(this.near,1.18);
    this.shade.setAlpha(this.danger*.14);
    this.dangerGlow.setAlpha(this.danger*(.075+.018*this.audio+
      Math.sin(this.time*.39)*.007));
    this.eventCountdown-=step;
    if(this.eventCountdown<=0){
      this.eventCountdown=19+Math.random()*24;
      if(state.playing&&this.events.length<1)this.event();
    }
    for(const event of this.events){
      event.life+=step;event.sprite.x+=event.vx*step;
      event.sprite.y+=event.vy*step;
      event.sprite.setAlpha(Math.max(0,
        Math.sin(event.life/event.duration*Math.PI))*.16);
    }
    this.events.splice(0,this.events.length,...this.events.filter(ev=>{
      if(ev.life<ev.duration)return true;
      ev.sprite.destroy();return false;
    }));
  }
  private event(){
    const x=Phaser.Math.Between(25,this.width-25);
    const y=Phaser.Math.Between(190,450);
    // A single short-lived glint; never a bright streak mistaken for a shot.
    const sprite=this.scene.add.circle(x,y,1.2,0xaecbca,0)
      .setDepth(-22).setScrollFactor(0);
    this.events.push({sprite,life:0,duration:3.7,
      vx:.5+Math.random(),vy:1+Math.random()*2});
  }
  destroy(){
    this.galaxy.destroy();
    for(const dot of [...this.far,...this.middle,...this.near])dot.sprite.destroy();
    this.dangerGlow.destroy();this.shade.destroy();
    for(const ev of this.events)ev.sprite.destroy();
    this.events.length=0;
  }
}
