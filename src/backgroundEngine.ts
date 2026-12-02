import Phaser from 'phaser';

/**
 * Gamescape Background Engine — ABSTRACT STARS preset.
 * Four deliberately stylized 4-point stars, each in a different depth plane.
 * No galaxy, nebula, dust, arc or background texture.
 * Intro and game use exactly the same sparse visual language.
 */
export type BackgroundState={
  elapsed:number;defense:number;playing:boolean;danger:boolean;
  audioEnergy:number;paused:boolean;
};
type Star={
  node:Phaser.GameObjects.Container;
  cool:Phaser.GameObjects.Graphics;
  warm:Phaser.GameObjects.Graphics;
  glowCool:Phaser.GameObjects.Arc;
  glowWarm:Phaser.GameObjects.Arc;
  x:number;y:number;size:number;phase:number;depth:number;baseAlpha:number;
};
type Sky={container:Phaser.GameObjects.Container;stars:Star[]};
export class GamescapeBackground{
  private readonly skies:Sky[]=[];
  private time=0;
  private danger=0;
  private sound=0;
  constructor(private scene:Phaser.Scene,private width:number,private height:number){
    this.createSky().container.setDepth(-27).setScrollFactor(0);
  }
  private drawStar(g:Phaser.GameObjects.Graphics,r:number,color:number){
    // Four elongated points with diagonally recessed corners. Distinct from
    // dots or circles, but restrained enough to stay behind invader sprites.
    const short=r*.22,long=r;
    const points=[
      [0,-long],[short,-short],[long,0],[short,short],
      [0,long],[-short,short],[-long,0],[-short,-short]
    ];
    g.fillStyle(color,1);
    g.beginPath();
    points.forEach(([x,y],i)=>i===0?g.moveTo(x,y):g.lineTo(x,y));
    g.closePath();g.fillPath();
    g.lineStyle(.65,color,.35);
    g.lineBetween(-r*1.35,0,r*1.35,0);
    g.lineBetween(0,-r*1.35,0,r*1.35);
  }
  private createSky():Sky{
    const container=this.scene.add.container(0,0);
    // Four deliberately uneven, clearly recognisable stars. All are in
    // the open playfield rather than under HUD and weapon selection.
    const positions=[
      {x:.15,y:.32,size:3.2,alpha:.40,depth:.18},
      {x:.77,y:.38,size:5.0,alpha:.49,depth:.42},
      {x:.28,y:.56,size:6.4,alpha:.54,depth:.72},
      {x:.87,y:.69,size:4.1,alpha:.47,depth:1.0}
    ];
    const stars:Star[]=[];
    for(let i=0;i<positions.length;i++){
      const p=positions[i];
      const x=this.width*p.x,y=this.height*p.y;
      const node=this.scene.add.container(x,y);
      const glowCool=this.scene.add.circle(0,0,p.size*2.7,0x68bbd8,.055);
      const glowWarm=this.scene.add.circle(0,0,p.size*2.7,0x9a394d,0);
      const cool=this.scene.add.graphics(),warm=this.scene.add.graphics();
      this.drawStar(cool,p.size,0xb6dfeb);
      this.drawStar(warm,p.size,0xa65065);
      warm.setAlpha(0);
      node.add([glowCool,glowWarm,cool,warm]);
      container.add(node);
      stars.push({node,cool,warm,glowCool,glowWarm,x,y,size:p.size,
        phase:i*1.63+.21,depth:p.depth,baseAlpha:p.alpha});
    }
    const sky={container,stars};
    this.skies.push(sky);
    return sky;
  }
  /** An independent copy for opaque intro and menu screens. */
  createScreenSky():Phaser.GameObjects.Container{
    return this.createSky().container;
  }
  setLevel(_level:number){}
  update(dt:number,state:BackgroundState){
    if(state.paused)return;
    const step=Math.min(.05,Math.max(0,dt));
    this.time+=step;
    // Color fades to dark wine red only near a nearly empty defense meter.
    const target=state.playing?
      Phaser.Math.Clamp((42-state.defense)/42,0,1):0;
    this.danger=Phaser.Math.Linear(this.danger,target,Math.min(1,step*.65));
    // Sound influences a slow, small breathing effect; no hard flashes.
    const energy=Phaser.Math.Clamp(Math.sqrt(Math.max(0,state.audioEnergy)*2),0,1);
    this.sound=Phaser.Math.Linear(this.sound,energy,Math.min(1,step*1.05));
    this.skies.splice(0,this.skies.length,
      ...this.skies.filter(sky=>sky.container.active));
    for(const sky of this.skies){
      for(const star of sky.stars){
        const t=this.time*(.14+.09*star.depth)+star.phase;
        // Bigger, nearer stars drift fractionally further.
        star.node.x=star.x+Math.sin(t)*star.depth*2.5;
        star.node.y=star.y+Math.cos(t*.57)*star.depth*1.4;
        const twinkle=Math.sin(t*.85)*.055;
        const strength=Phaser.Math.Clamp(
          star.baseAlpha+twinkle+this.sound*.10,.27,.68);
        star.cool.setAlpha(strength*(1-this.danger));
        star.warm.setAlpha(strength*this.danger*.85);
        star.glowCool.setAlpha((.042+this.sound*.033)*(1-this.danger));
        star.glowWarm.setAlpha((.036+this.sound*.022)*this.danger);
      }
    }
  }
  destroy(){
    for(const sky of this.skies)sky.container.destroy();
    this.skies.length=0;
  }
}
