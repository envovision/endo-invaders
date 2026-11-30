import Phaser from 'phaser';
import './style.css';

const W = 390, H = 780;
type Enemy = { node: Phaser.GameObjects.Container; hp:number; hpMax:number; kind:number; vx:number; vy:number; wobble:number; phase:number; tint:number; alive:boolean };
type Shot = { sprite:Phaser.GameObjects.Arc; vy:number; damage:number; kind:number };
type Goo = { sprite:Phaser.GameObjects.Arc; vx:number; vy:number; life:number };
const palette=[0x92f6e5,0xf3b568,0xd3a0ff];
const weaponNames=['ENDO FILE','AIR POLISHER','CARPULE'];
class Game extends Phaser.Scene {
  private player!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Rectangle;
  private enemies:Enemy[]=[];
  private shots:Shot[]=[];
  private goo:Goo[]=[];
  private score=0; private integrity=100; private wave=1; private weapon=1;
  private lastShot=0; private lastWave=0; private lastSpawn=0; private timeAlive=0;
  private scoreText!:Phaser.GameObjects.Text; private stateText!:Phaser.GameObjects.Text;private gauge!:Phaser.GameObjects.Rectangle;
  private title!:Phaser.GameObjects.Text;private overlay!:Phaser.GameObjects.Container;private muted=false;
  private soundReady=false;private audioCtx?:AudioContext;private gameEnded=false;private started=false;
  private moveTo=W/2;private keys?:{left:Phaser.Input.Keyboard.Key;right:Phaser.Input.Keyboard.Key;space:Phaser.Input.Keyboard.Key;one:Phaser.Input.Keyboard.Key;two:Phaser.Input.Keyboard.Key;three:Phaser.Input.Keyboard.Key};
  constructor(){super('Game')}
  create(){
    this.cameras.main.setBackgroundColor('#090e1b');
    for(let i=0;i<65;i++){const x=Math.random()*W,y=Math.random()*H;this.add.circle(x,y,Math.random()*1.5+0.4,0x44688f,Math.random()*0.55+0.15)}
    this.add.text(W/2,24,'ENDO INVADERS',{fontFamily:'monospace',fontSize:'25px',fontStyle:'bold',color:'#9afae2'}).setOrigin(0.5);
    this.add.text(W/2,49,'BY ENVOVISION',{fontFamily:'monospace',fontSize:'10px',color:'#acc4e0',letterSpacing:3}).setOrigin(0.5);
    this.scoreText=this.add.text(18,76,'SCORE 00000',{fontFamily:'monospace',fontSize:'14px',color:'#ffffff'});
    this.stateText=this.add.text(W-18,76,'WAVE 01',{fontFamily:'monospace',fontSize:'14px',color:'#ffffff'}).setOrigin(1,0);
    this.add.rectangle(W/2,108,350,10,0x25344b).setStrokeStyle(1,0x466278);
    this.gauge=this.add.rectangle(20,108,346,6,0x69e4ab).setOrigin(0,0.5);
    this.add.text(20,120,'DEFENSE INTEGRITY',{fontFamily:'monospace',fontSize:'10px',color:'#8ca5c3'});
    this.add.rectangle(W/2,685,W,1,0x40536e,0.8);
    this.body=this.add.rectangle(0,0,22,48,0xc8f7ff).setStrokeStyle(2,0x51b9d1);
    const head=this.add.rectangle(0,-27,28,12,0x61dbe8);
    const tip=this.add.rectangle(0,-36,23,7,0xf7ffff);
    this.player=this.add.container(W/2,628,[this.body,head,tip]);
    const positions=[75,195,315];
    positions.forEach((x,i)=>{const bg=this.add.rectangle(x,722,112,62,0x172742,0.94).setStrokeStyle(2,0x46657e).setInteractive();
       bg.on('pointerdown',()=>this.selectWeapon(i));this.add.text(x,711,['1  FILE','2  AIR','3  CARPULE'][i],{fontFamily:'monospace',fontSize:'12px',color:'#dff5ff'}).setOrigin(.5);
       this.add.text(x,732,['CONTACT','SPRAY','SHARP'][i],{fontFamily:'monospace',fontSize:'10px',color:'#90b0ca'}).setOrigin(.5);
       (bg as any).weaponIndex=i;
    });
    this.title=this.add.text(W/2,657,'AIR POLISHER',{fontFamily:'monospace',fontSize:'13px',color:'#9afae2'}).setOrigin(.5);
    this.input.on('pointermove',(p:Phaser.Input.Pointer)=>{if(this.started&&!this.gameEnded&&p.y<683)this.moveTo=Phaser.Math.Clamp(p.x,20,W-20)});
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{this.initAudio();if(this.started&&!this.gameEnded&&p.y<683)this.moveTo=Phaser.Math.Clamp(p.x,20,W-20)});
    if(this.input.keyboard){this.keys=this.input.keyboard.addKeys({left:'A',right:'D',space:'SPACE',one:'ONE',two:'TWO',three:'THREE'}) as typeof this.keys;}
    this.add.text(W/2,768,'DRAG TO MOVE  ·  1/2/3 TO SWITCH',{fontFamily:'monospace',fontSize:'9px',color:'#69829c'}).setOrigin(.5);
    this.overlay=this.add.container(0,0);
    this.showOverlay('THEY DON\'T PLAY BY THE RULES','Drag to move. Fire automatically.\\nSwap between 3 dental weapons.','START GAME');
  }
  private initAudio(){if(this.soundReady)return;try{this.audioCtx=new AudioContext();this.soundReady=true}catch{}}
  private beep(freq:number,dur:number,type:OscillatorType='square',vol=0.025){if(!this.soundReady||!this.audioCtx)return;const ctx=this.audioCtx;const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,ctx.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+dur);o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+dur)}
  private showOverlay(head:string,body:string,cta:string){
    this.overlay.removeAll(true);const dim=this.add.rectangle(W/2,H/2,W,H,0x090e1b,0.89);
    const t=this.add.text(W/2,290,head,{fontFamily:'monospace',fontSize:'19px',color:'#9afae2',align:'center',wordWrap:{width:350}}).setOrigin(.5);
    const b=this.add.text(W/2,363,body.replace('\\n','\n'),{fontFamily:'monospace',fontSize:'13px',color:'#d0e7f7',align:'center',lineSpacing:10,wordWrap:{width:320}}).setOrigin(.5);
    const btn=this.add.rectangle(W/2,465,206,62,0x49d5b6).setInteractive({useHandCursor:true});
    const label=this.add.text(W/2,465,cta,{fontFamily:'monospace',fontSize:'17px',fontStyle:'bold',color:'#071626'}).setOrigin(.5);
    btn.on('pointerdown',()=>{this.initAudio();if(this.audioCtx?.state==='suspended')void this.audioCtx.resume();this.overlay.setVisible(false);this.reset()});
    this.overlay.add([dim,t,b,btn,label]);this.overlay.setDepth(100);
  }
  private reset(){this.enemies.forEach(e=>e.node.destroy());this.shots.forEach(s=>s.sprite.destroy());this.goo.forEach(g=>g.sprite.destroy());this.enemies=[];this.shots=[];this.goo=[];
    this.score=0;this.integrity=100;this.wave=1;this.timeAlive=0;this.lastSpawn=0;this.lastShot=0;this.lastWave=0;this.gameEnded=false;this.started=true;this.moveTo=W/2;this.selectWeapon(1);
  }
  private selectWeapon(i:number){this.weapon=i;this.title?.setText(weaponNames[i]);if(this.soundReady)this.beep(300+i*100,.09,'triangle',.022)}
  private spawn(){const kind=Phaser.Math.Between(0,2),x=Phaser.Math.Between(30,W-30),y=145;const color=palette[kind];
    const parts:Phaser.GameObjects.GameObject[]=[];
    const disk=this.add.circle(0,0,kind===1?17:14,color).setStrokeStyle(2,0xffffff,0.55);parts.push(disk);
    for(let i=0;i<(kind===1?6:4);i++){const angle=i*Math.PI*2/(kind===1?6:4);parts.push(this.add.circle(Math.cos(angle)*19,Math.sin(angle)*19,3,color));}
    parts.push(this.add.circle(-5,-3,3,0x15213b),this.add.circle(5,-3,3,0x15213b));
    const node=this.add.container(x,y,parts);const hp=kind===2?5:kind===1?3:2;
    this.enemies.push({node,hp,hpMax:hp,kind,vx:(Phaser.Math.Between(0,1)?1:-1)*(25+this.wave*8),vy:kind===2?46:32+this.wave*5,wobble:Math.random()*Math.PI*2,phase:0,tint:color,alive:true});
  }
  private fire(t:number){
    const intervals=[310,95,540];if(t-this.lastShot<intervals[this.weapon])return;
    if(this.weapon===0){this.lastShot=t;this.player.setScale(1.05,1.15);this.time.delayedCall(90,()=>this.player?.setScale(1));this.beep(480,.035,'triangle');
      for(const e of this.enemies)if(e.alive&&Phaser.Math.Distance.Between(e.node.x,e.node.y,this.player.x,this.player.y)<64)this.hit(e,6);return;}
    this.lastShot=t;const kind=this.weapon,bullet=this.add.circle(this.player.x,this.player.y-42,kind===1?3:5,kind===1?0x9fffe7:0xff9f9f);
    this.shots.push({sprite:bullet,vy:kind===1?-650:-890,damage:kind===1?1:6,kind});
    this.beep(kind===1?740:190,kind===1?.027:.11,kind===1?'triangle':'sawtooth',kind===1?.007:.035);
  }
  private splat(e:Enemy){e.alive=false;this.score+=(e.kind+1)*25;this.scoreText.setText('SCORE '+String(this.score).padStart(5,'0'));const x=e.node.x,y=e.node.y;const color=e.tint;e.node.destroy();this.beep(100+e.kind*70,.16,'sawtooth',.045);
    for(let i=0;i<14;i++){const dot=this.add.circle(x,y,Phaser.Math.Between(3,8),color,0.9);const a=Math.random()*Math.PI*2,s=Math.random()*170+30;this.goo.push({sprite:dot,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.45+Math.random()*.4});}
  }
  private hit(e:Enemy,dmg:number){e.hp-=dmg;e.node.setAlpha(Math.max(.4,e.hp/e.hpMax));e.node.setScale(1.15);this.time.delayedCall(80,()=>{if(e.alive)e.node.setScale(1)});if(e.hp<=0)this.splat(e)}
  update(t:number,delta:number){if(!this.started||this.gameEnded)return;const dt=Math.min(.04,delta/1000);this.timeAlive+=dt;
    const k=this.keys;if(k){if(k.left.isDown)this.moveTo-=280*dt;if(k.right.isDown)this.moveTo+=280*dt;if(Phaser.Input.Keyboard.JustDown(k.one))this.selectWeapon(0);if(Phaser.Input.Keyboard.JustDown(k.two))this.selectWeapon(1);if(Phaser.Input.Keyboard.JustDown(k.three))this.selectWeapon(2);}
    this.moveTo=Phaser.Math.Clamp(this.moveTo,20,W-20);this.player.x=Phaser.Math.Linear(this.player.x,this.moveTo,Math.min(1,dt*12));
    this.fire(t);
    if(this.timeAlive-this.lastWave>23){this.wave++;this.lastWave=this.timeAlive;this.beep(920,.12,'square',.035);}
    this.stateText.setText('WAVE '+String(this.wave).padStart(2,'0'));
    if(this.timeAlive-this.lastSpawn>Math.max(.34,1.25-this.wave*.12)){this.spawn();this.lastSpawn=this.timeAlive;}
    for(const e of this.enemies){if(!e.alive)continue;e.phase+=dt;e.node.y+=e.vy*dt;e.node.x+=e.vx*dt+Math.sin(e.phase*2.7+e.wobble)*20*dt;
      if(e.node.x<23||e.node.x>W-23)e.vx*=-1;
      if(e.node.y>657){e.alive=false;e.node.destroy();this.integrity=Math.max(0,this.integrity-(e.kind===2?16:10));this.cameras.main.shake(100,.007);this.beep(90,.25,'sawtooth',.05);
        this.gauge.width=346*this.integrity/100;this.gauge.setFillStyle(this.integrity>40?0x69e4ab:0xff6d82);if(this.integrity<=0){this.gameEnded=true;this.showOverlay('OUTBREAK!','Score: '+this.score+'  ·  Wave: '+this.wave,'PLAY AGAIN');}}
    }
    for(const s of this.shots){s.sprite.y+=s.vy*dt;if(s.sprite.y<133){s.sprite.destroy();continue;}for(const e of this.enemies){if(!e.alive)continue;if(Phaser.Math.Distance.Between(s.sprite.x,s.sprite.y,e.node.x,e.node.y)<19){this.hit(e,s.damage);s.sprite.destroy();break;}}}
    for(const g of this.goo){g.life-=dt;g.sprite.x+=g.vx*dt;g.sprite.y+=g.vy*dt;g.vy+=250*dt;g.sprite.setAlpha(Math.max(0,g.life/.8));if(g.life<=0)g.sprite.destroy();}
    this.enemies=this.enemies.filter(e=>e.alive);this.shots=this.shots.filter(s=>s.sprite.active);this.goo=this.goo.filter(g=>g.life>0);
  }
}
new Phaser.Game({type:Phaser.AUTO,parent:'game',backgroundColor:'#090e1b',scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH,width:W,height:H},scene:[Game],render:{antialias:true},input:{activePointers:3}});
