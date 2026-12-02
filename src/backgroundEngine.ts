import Phaser from 'phaser';

/**
 * Gamescape Background Engine — CLASSIC GALACTIC DOME preset.
 *
 * One common visual language for game and intro:
 *  - four differently sized stars, moving slowly on three depth planes;
 *  - a feathered, curved Milky Way canopy rather than a straight stripe;
 *  - gentle sound-linked breathing (no reaction to individual shots);
 *  - a soft burgundy tint on the GALAXY itself as defense turns red.
 *
 * The whole artwork stays behind the game and should never steal attention.
 */
export type BackgroundState={
  elapsed:number;defense:number;playing:boolean;danger:boolean;
  audioEnergy:number;paused:boolean;
};
type Star={sprite:Phaser.GameObjects.Arc;
  x:number;y:number;size:number;phase:number;depth:number;baseAlpha:number};
type Sky={
  container:Phaser.GameObjects.Container;
  stars:Star[];
  dome:Phaser.GameObjects.Graphics;
  warmDome:Phaser.GameObjects.Graphics;
  haze:Phaser.GameObjects.Ellipse[];
};
export class GamescapeBackground{
  private readonly skies:Sky[]=[];
  private time=0;
  private danger=0;
  private sound=0;
  constructor(private scene:Phaser.Scene,private width:number,private height:number){
    const sky=this.createSky();
    sky.container.setDepth(-27).setScrollFactor(0);
  }
  private drawCanopy(graphics:Phaser.GameObjects.Graphics,warm:boolean){
    // Arc crown at the top, fading gently across the playfield.
    // Thick translucent concentric strokes give a soft, curved dome
    // without an image asset, shader or expensive per-frame redraw.
    const rings=warm?[
      {rx:248,ry:245,thick:80,alpha:.040,col:0x9d3e51},
      {rx:216,ry:221,thick:55,alpha:.056,col:0x9b4866},
      {rx:181,ry:193,thick:32,alpha:.048,col:0xbd6879}
    ]:[
      {rx:279,ry:258,thick:100,alpha:.029,col:0x295178},
      {rx:254,ry:244,thick:82,alpha:.038,col:0x42658c},
      {rx:232,ry:225,thick:60,alpha:.054,col:0x657aa0},
      {rx:213,ry:209,thick:48,alpha:.062,col:0x67999b},
      {rx:190,ry:195,thick:32,alpha:.063,col:0x9ba6b7},
      {rx:171,ry:179,thick:17,alpha:.040,col:0xd0c8b7}
    ];
    // The arch is a segment of an ellipse. Discontinuous lengths
    // make its edge organically wispy, rather than a geometric rainbow.
    const cx=this.width/2,cy=this.height*.57;
    for(let i=0;i<rings.length;i++){
      const r=rings[i];
      graphics.lineStyle(r.thick,r.col,r.alpha);
      graphics.beginPath();
      for(let j=0;j<=96;j++){
        const a=Math.PI+(j/96)*Math.PI;
        const irregular=1+.016*Math.sin(a*7+i*.85)+.010*Math.sin(a*13-i);
        const x=cx+Math.cos(a)*r.rx*irregular;
        const y=cy+Math.sin(a)*r.ry*irregular;
        if(j===0)graphics.moveTo(x,y);
        else graphics.lineTo(x,y);
      }
      graphics.strokePath();
    }
  }
  private createSky():Sky{
    const container=this.scene.add.container(0,0);
    // Outer shadows, curved light/ribbon, and subtle uneven dust clouds.
    const haze=[
      this.scene.add.ellipse(this.width*.29,this.height*.32,254,182,0x346789,.035),
      this.scene.add.ellipse(this.width*.76,this.height*.35,237,157,0x67609b,.035),
      this.scene.add.ellipse(this.width*.51,this.height*.47,330,132,0x477f83,.024)
    ];
    const dome=this.scene.add.graphics(),warmDome=this.scene.add.graphics();
    this.drawCanopy(dome,false);
    this.drawCanopy(warmDome,true);
    warmDome.setAlpha(0);
    container.add([...haze,dome,warmDome]);
    // Only four visually identifiable stars, distributed asymmetrically.
    // Their sizes and motion amplitudes imply different distances.
    const placements=[
      {x:.17,y:.24,size:.85,alpha:.30,depth:.18},
      {x:.78,y:.30,size:1.55,alpha:.42,depth:.44},
      {x:.32,y:.50,size:2.05,alpha:.45,depth:.74},
      {x:.88,y:.63,size:2.65,alpha:.50,depth:1.0}
    ];
    const stars:Star[]=[];
    for(let i=0;i<placements.length;i++){
      const p=placements[i];
      const sprite=this.scene.add.circle(
        this.width*p.x,this.height*p.y,p.size,0xb6d6de,p.alpha);
      container.add(sprite);
      stars.push({sprite,x:this.width*p.x,y:this.height*p.y,size:p.size,
        phase:i*1.72+.35,depth:p.depth,baseAlpha:p.alpha});
    }
    const sky={container,stars,dome,warmDome,haze};
    this.skies.push(sky);
    return sky;
  }
  /** An independent copy sits OVER opaque intro/menu panels, but BEHIND text. */
  createScreenSky():Phaser.GameObjects.Container{
    return this.createSky().container;
  }
  setLevel(_level:number){
    // Same recognizable dome across levels; only the state changes.
  }
  update(dt:number,state:BackgroundState){
    if(state.paused)return;
    const step=Math.min(.05,Math.max(0,dt));
    this.time+=step;
    // Red tint appears principally below 40% defense; at full red it
    // remains dark burgundy, never a bright alarm light.
    const target=state.playing?
      Phaser.Math.Clamp((42-state.defense)/42,0,1):0;
    this.danger=Phaser.Math.Linear(this.danger,target,Math.min(1,step*.70));
    // Energy compression makes quiet ambient pads influence the image.
    // Strong smoothing means explosion peaks do not produce sharp flashes.
    const energy=Phaser.Math.Clamp(Math.sqrt(Math.max(0,state.audioEnergy)*2.1),0,1);
    this.sound=Phaser.Math.Linear(this.sound,energy,Math.min(1,step*1.10));
    const breathe=Math.sin(this.time*.23);
    this.skies.splice(0,this.skies.length,...this.skies.filter(sky=>sky.container.active));
    for(const sky of this.skies){
      const offsetX=Math.sin(this.time*.052)*2.5;
      const offsetY=Math.cos(this.time*.043)*1.8;
      sky.container.x=offsetX;
      sky.container.y=offsetY;
      // Preserve graphics fill opacity: set alpha on display object
      // only, without overriding the alpha in the drawn path.
      sky.dome.setAlpha(Phaser.Math.Clamp(
        1+.17*this.sound+breathe*.035,0,1.25));
      sky.warmDome.setAlpha(this.danger*.67);
      sky.haze[0].setAlpha(1+.15*this.sound);
      sky.haze[1].setAlpha(1+.14*this.sound);
      sky.haze[2].setAlpha(1+.16*this.sound);
      sky.haze[1].setFillStyle(
        this.danger>.1?0x755166:0x67609b,.035);
      for(const star of sky.stars){
        const t=this.time*(.15+.09*star.depth)+star.phase;
        star.sprite.x=star.x+Math.sin(t)*star.depth*2;
        star.sprite.y=star.y+Math.cos(t*.55)*star.depth*1.1;
        const twinkle=Math.sin(t*.8)*(.05+.03*star.depth);
        const brightness=star.baseAlpha+twinkle+this.sound*.07;
        star.sprite.setAlpha(Phaser.Math.Clamp(brightness,.18,.62));
        star.sprite.setFillStyle(
          this.danger>.3?0xc1acb9:0xb6d6de);
      }
    }
  }
  destroy(){
    for(const sky of this.skies)sky.container.destroy();
    this.skies.length=0;
  }
}
