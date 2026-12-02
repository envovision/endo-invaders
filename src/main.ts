import Phaser from 'phaser';
import './style.css';
import {GameAudioEngine,MusicDirector} from './music';
import {SoundLab} from './soundLab';
import {GlassSlime} from './glassSlime';
import {GamescapeBackground} from './backgroundEngine';

const W=390, H=780;
// The dental instruments defend the molars from ABOVE, not from behind them.
const PLAYER_Y=565, MOLAR_Y=625, MOLAR_IMPACT_Y=639;
const COLORS=[0x92f6e5,0xf3b568,0xd3a0ff,0x82c7fc,0xfb88ad,0xb7e66c];
const LEVELS=[
 {name:'THE CLASSICS',tag:'Rows of bacteria. Learn the ropes.',quota:18,spawn:1.45,speed:25,integrity:100},
 {name:'BREAK FORMATION',tag:'They refuse to stay in formation.',quota:28,spawn:.96,speed:35,integrity:100},
 {name:'CLUSTER ATTACK',tag:'Spirochetes and viruses swarm.',quota:27,spawn:.92,speed:39,integrity:100},
 {name:'MUTATIONS',tag:'A damaged invader may divide.',quota:30,spawn:.85,speed:46,integrity:100},
 {name:'THE OUTBREAK',tag:'A massive invader takes command.',quota:1,spawn:1.0,speed:31,integrity:100}
] as const;
const SAVE='endo-invaders-progress-v1';
type Enemy={node:Phaser.GameObjects.Container;hp:number;max:number;kind:number;vx:number;vy:number;phase:number;alive:boolean;boss:boolean;split:boolean;group:number;mode:'formation'|'swarm'|'dive'|'rage'|'orbit';maneuver:'retreat'|'burst'|'feint'|'scatter'|null;maneuverLeft:number;maneuverCooldown:number;retreatLeft:number;maneuverDirection:number;rage:number;targetX:number;decision:number;turn:number;waveY:number;healthBar?:Phaser.GameObjects.Graphics;bossCore?:Phaser.GameObjects.Arc;bossSpikes?:Phaser.GameObjects.Arc[];damageStage?:number};
type Shot={obj:Phaser.GameObjects.Arc;vy:number;vx:number;damage:number};
type ToothInvader={node:Phaser.GameObjects.Container;age:number;seed:number;hp:number;lastHit:number;halo:Phaser.GameObjects.Arc};
type DefenseShot={obj:Phaser.GameObjects.Arc;target:Enemy|null;speed:number};
type Particle={obj:Phaser.GameObjects.Arc;vx:number;vy:number;ttl:number};
type Save={unlocked:number;bests:number[];lasts:number[];total:number};
function loadSave():Save{try{const raw=localStorage.getItem(SAVE);if(raw){const v=JSON.parse(raw) as Save;return {unlocked:Math.min(5,Math.max(1,v.unlocked||1)),bests:Array.from({length:5},(_,i)=>Number(v.bests?.[i])||0),lasts:Array.from({length:5},(_,i)=>Number(v.lasts?.[i])||0),total:v.total||0};}}catch{}return {unlocked:1,bests:[0,0,0,0,0],lasts:[0,0,0,0,0],total:0};}
class Game extends Phaser.Scene{
  private enemies:Enemy[]=[];private shots:Shot[]=[];private particles:Particle[]=[];private glass!:GlassSlime;
  private background!:GamescapeBackground;
  private player!:Phaser.GameObjects.Container;private pen!:Phaser.GameObjects.Graphics;private scoreLabel!:Phaser.GameObjects.Text;
  private header!:Phaser.GameObjects.Text;private meter!:Phaser.GameObjects.Rectangle;private progressLabel!:Phaser.GameObjects.Text;
  private weaponLabel!:Phaser.GameObjects.Text;private soundLabel!:Phaser.GameObjects.Text;
  private soundBg!:Phaser.GameObjects.Rectangle;
  private buttons:Phaser.GameObjects.Rectangle[]=[];private overlay!:Phaser.GameObjects.Container;
  private isPaused=false;private pausePanel?:Phaser.GameObjects.Container;
  private teeth:{art:Phaser.GameObjects.Graphics;x:number;intact:boolean}[]=[];
  private introVisuals:Phaser.GameObjects.GameObject[]=[];
  private outbreakReturn?:Phaser.Time.TimerEvent;
  private keyboard?:{left:Phaser.Input.Keyboard.Key;right:Phaser.Input.Keyboard.Key;one:Phaser.Input.Keyboard.Key;two:Phaser.Input.Keyboard.Key;three:Phaser.Input.Keyboard.Key};
  private saveData:Save=loadSave();private level=1;private score=0;private integrity=100;
  private started=false;private ended=false;private weapon=1;private spawned=0;private cleared=0;private missed=0;private lastSpawn=0;private lastShot=0;
  private timeInLevel=0;private clock=0;private targetX=W/2;
  private hitsInRow=0;private lastKillTime=0;private aggression=0;private groupSerial=0;private lastVolley=0;
  private bossDeathPending=false;
  private bossDefeated=false;private escortKills=0;private escortSpawned=0;
  private readonly escortTarget=7;
  // Auto-fire is active while the player is actually steering, not when left unattended.
  private activeControlPointerId:number|null=null;
  private audioEngine?:GameAudioEngine;private muted=false;
  private retroSoundOn=true;private soundtrack=new MusicDirector();
  private soundLab?:SoundLab;
  private lastSpatialMovement=0;
  private toothInvader?:ToothInvader;
  private toothInvaderCount=0;
  private toothDefenseLeft=0;
  private toothDefenseCooldown=0;
  private toothRescueActive=false;
  private defenseShots:DefenseShot[]=[];
  private toothHint?:Phaser.GameObjects.Text;
  private toothHintUntil=0;
  constructor(){super('Game');}
  private text(x:number,y:number,value:string,size=14,color='#e5f7ff'){
    const t=this.add.text(x,y,value,{fontFamily:'Arial, sans-serif',fontSize:size+'px',fontStyle:'bold',color});
    t.setResolution(3);return t;
  }
  create(){
    this.cameras.main.setBackgroundColor('#07101f');
    // Classic dark starfield, now managed by the reusable five-part Gamescape background system.
    this.background=new GamescapeBackground(this,W,H);
    const homeTitle=this.text(W/2,24,'ENDO INVADERS',25,'#9bffe6').setOrigin(.5)
      .setInteractive({useHandCursor:true});
    homeTitle.on('pointerdown',()=>{
      if(!this.started||this.ended||this.isPaused)return;
      // Leave an unfinished round without recording it as a result.
      this.started=false;this.ended=true;this.bossDeathPending=false;
      this.clearWorld();this.menu('select');
    });
    this.text(W/2,50,'A RETROGAME · BY ENVOVISION',13,'#c7e9ef').setOrigin(.5);
    const pauseButton=this.add.rectangle(357,49,58,31,0x1b4051,.95)
      .setStrokeStyle(1,0x69d8c8).setInteractive({useHandCursor:true});
    this.text(357,49,'PAUSE',12,'#b8ffe6').setOrigin(.5);
    pauseButton.on('pointerdown',()=>this.setPaused(!this.isPaused));
    this.scoreLabel=this.text(16,78,'SCORE 00000',14);
    this.header=this.text(W-16,78,'LEVEL 1/5',14).setOrigin(1,0);
    this.add.rectangle(W/2,107,354,12,0x21364f).setStrokeStyle(1,0x63849e);
    this.meter=this.add.rectangle(20,107,350,8,0x6aebb0).setOrigin(0,.5);
    this.text(20,121,'DEFENSE',13,'#a8c6df');
    // High-contrast amber pill: visually distinct from the ordinary HUD.
    this.soundBg=this.add.rectangle(W-86,134,157,30,0x9c5b10,1)
      .setStrokeStyle(2,0xffd17c).setInteractive({useHandCursor:true}).setDepth(5);
    this.soundLabel=this.text(W-86,134,'RETROSOUND ON ♪',12,'#fff5cd')
      .setOrigin(.5).setDepth(6);
    const toggleRetro=()=>{
      this.initAudio();
      this.retroSoundOn=!this.retroSoundOn;
      this.soundLabel.setText(this.retroSoundOn?'RETROSOUND ON ♪':'RETROSOUND OFF');
      this.soundLabel.setColor(this.retroSoundOn?'#fff5cd':'#b9d1da');
      this.soundBg.setFillStyle(this.retroSoundOn?0x9c5b10:0x233d51,1)
        .setStrokeStyle(2,this.retroSoundOn?0xffd17c:0x66869a);
      this.soundtrack.setMuted(!this.retroSoundOn||this.isPaused);
      this.soundLab?.setRetroMode(this.retroSoundOn);
      // Browsers cannot share locally imported music between devices.
      // Give mobile players a direct, tappable import route instead of silence.
      if(!this.retroSoundOn)this.soundLab?.showMissingShiny();
    };
    this.soundBg.on('pointerdown',toggleRetro);
    this.progressLabel=this.text(W/2,146,'0 / 12 NEUTRALIZED',14,'#c9dded').setOrigin(.5);
    this.add.rectangle(W/2,694,W-25,1,0x526680);
    this.pen=this.add.graphics();this.player=this.add.container(W/2,PLAYER_Y,[this.pen]);
    this.createTeeth();
    [0,1,2].forEach((i)=>{
      const x=75+i*120;
      const bg=this.add.rectangle(x,722,112,65,0x182940).setStrokeStyle(2,0x527a95).setInteractive({useHandCursor:true});
      this.buttons.push(bg);bg.on('pointerdown',()=>this.switchWeapon(i));
      this.text(x,708,['1 · ENDO FILE','2 · AIR','3 · CARPULE'][i],13).setOrigin(.5);
      this.text(x,736,['CLOSE COMBAT','TWIN SPRAY','DOUBLE SHOT'][i],12,'#e1efff').setOrigin(.5);
    });
    this.weaponLabel=this.text(W/2,680,'AIR · TWIN SPRAY',14,'#b7ffe9').setOrigin(.5).setDepth(4);
    this.text(W/2,769,'DRAG TO MOVE · SELECT A WEAPON',12,'#afc6db').setOrigin(.5);
    this.input.on('pointermove',(p:Phaser.Input.Pointer)=>{
      if(this.started&&!this.ended&&!this.isPaused&&p.isDown&&
         this.activeControlPointerId===p.id){
        this.targetX=Phaser.Math.Clamp(p.x,20,W-20);
      }
    });
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{
      this.initAudio();
      // Only a held pointer in the actual game field controls and fires.
      // Weapon/menu/header taps do not arm autofire.
      if(this.started&&!this.ended&&!this.isPaused&&p.y>157&&p.y<675){
        this.activeControlPointerId=p.id;
        this.targetX=Phaser.Math.Clamp(p.x,20,W-20);
      }
    });
    const release=(p:Phaser.Input.Pointer)=>{
      if(this.activeControlPointerId===p.id)this.activeControlPointerId=null;
    };
    this.input.on('pointerup',release);
    this.input.on('pointerupoutside',release);
    this.input.on('gameout',()=>{this.activeControlPointerId=null;});
    if(this.input.keyboard)this.keyboard=this.input.keyboard.addKeys({left:'A',right:'D',one:'ONE',two:'TWO',three:'THREE'}) as typeof this.keyboard;
    this.overlay=this.add.container(0,0).setDepth(100);
    this.glass=new GlassSlime(this,W,H);
    this.drawWeapon();
    // A saved, locally imported pad can play behind the original score on
    // regular game pages too. The controls only appear on the Sound Lab URL.
    this.soundLab=new SoundLab(
      ()=>this.initAudio(),
      new URLSearchParams(location.search).get('soundlab')==='1'
    );
    this.introScreen();
  }
  private createTeeth(){
    // Molars sit BELOW the moving instruments; the endo file can intercept
    // invaders before they cross the final defense line.
    for(let i=0;i<12;i++){
      const x=24+i*31;
      const art=this.add.graphics().setDepth(2);
      art.fillStyle(0xf6f5e9,1);
      art.fillRoundedRect(x-11,MOLAR_Y,22,17,5);
      art.fillTriangle(x-9,MOLAR_Y+13,x-6,MOLAR_Y+30,x,MOLAR_Y+15);
      art.fillTriangle(x+1,MOLAR_Y+15,x+7,MOLAR_Y+30,x+9,MOLAR_Y+13);
      art.lineStyle(1.2,0xa4cee0,.8);
      art.strokeRoundedRect(x-11,MOLAR_Y,22,17,5);
      art.lineStyle(1,0xa7cddd,.36);
      art.lineBetween(x,MOLAR_Y+2,x,MOLAR_Y+10);
      this.teeth.push({art,x,intact:true});
    }
  }
  private strikeTooth(x:number,boss:boolean){
    if(boss){
      // Full dramatic breach: the complete row breaks apart before OUTBREAK.
      for(const tooth of this.teeth){
        if(!tooth.intact)continue;
        tooth.intact=false;
        for(let i=0;i<4;i++)this.bossFragment(tooth.x+Phaser.Math.Between(-9,9),
          MOLAR_Y+10+Phaser.Math.Between(-8,8),i%2===0?0xf9f8ef:0x9fe5e5,true);
        this.tweens.add({targets:tooth.art,y:25+Math.random()*18,
          x:Phaser.Math.Between(-22,22),angle:Phaser.Math.Between(-45,45),
          alpha:0,duration:450+Math.random()*300,ease:'Cubic.easeIn',
          onComplete:()=>tooth.art.setVisible(false)});
      }
      this.cameras.main.shake(420,.015);
      this.audioEngine?.implosion(x,MOLAR_IMPACT_Y,true);
      this.audioEngine?.toothExplosion(x,MOLAR_IMPACT_Y,true);
      return;
    }
    let target:typeof this.teeth[number]|undefined;
    let distance=Infinity;
    for(const tooth of this.teeth){
      if(!tooth.intact)continue;
      const d=Math.abs(tooth.x-x);
      if(d<distance){distance=d;target=tooth;}
    }
    if(!target)return;
    target.intact=false;
    this.audioEngine?.toothExplosion(target.x,MOLAR_IMPACT_Y,false);
    this.cameras.main.shake(120,.009);
    const art=target.art;
    this.tweens.add({targets:art,alpha:0,y:art.y+13,angle:Phaser.Math.Between(-15,15),
      duration:450,ease:'Sine.easeIn',onComplete:()=>art.setVisible(false)});

  }
  private drawWeapon(){
    const g=this.pen;g.clear();
    if(this.weapon===0){
      g.fillStyle(0x56dceb);g.fillRoundedRect(-8,3,16,30,4);g.fillStyle(0xeeffff);g.fillRect(-3,-34,6,38);
      g.lineStyle(2,0x6bbbd6);for(let y=-29;y<-12;y+=5)g.lineBetween(-4,y,4,y+2);
      g.lineStyle(2,0xffffff);g.lineBetween(0,-35,0,-49);
    }else if(this.weapon===1){
      g.fillStyle(0xc8faff);g.fillRoundedRect(-12,-9,24,44,5);g.fillStyle(0x42c7e5);g.fillRoundedRect(-12,-14,24,17,4);
      g.lineStyle(7,0xf0ffff);g.lineBetween(0,-15,0,-30);g.lineBetween(0,-30,10,-40);
      g.fillStyle(0x4681b6);g.fillRoundedRect(-7,16,14,9,2);
    }else{
      g.lineStyle(3,0xffffff);g.lineBetween(0,25,0,-62);
      g.fillStyle(0xc0e7f5);g.fillRoundedRect(-10,-19,20,40,4);g.fillStyle(0xff9f9f);g.fillRoundedRect(-6,-15,12,30,2);
      g.lineStyle(4,0xe9f9ff);g.lineBetween(-17,11,17,11);g.lineBetween(-9,27,9,27);
    }
  }
  private initAudio(){
    try{
      if(!this.audioEngine){
        this.audioEngine=new GameAudioEngine();
        this.soundtrack.unlock(this.audioEngine.ctx,this.audioEngine.musicBus);
        this.soundtrack.setMuted(!this.retroSoundOn);
        this.soundLab?.setRetroMode(this.retroSoundOn);
        this.soundLab?.onAudioReady(this.audioEngine);
      }
      this.audioEngine.unlock();
      this.audioEngine.setMuted(this.muted);
    }catch{}
  }
  private tone(freq:number,dur:number,volume=.05,type:OscillatorType='square',x?:number,y?:number){
    if(!this.muted)this.audioEngine?.tone(freq,dur,volume,type,x,y);
  }
  private noise(dur=.15,volume=.035,x?:number,y?:number){
    if(!this.muted)this.audioEngine?.noise(dur,volume,x,y);
  }
  private musicTick(){
    const active=this.started&&!this.ended;
    // Keep the entire soundscape aligned with the real defense meter.
    // On the intro and level-select screens use the spacious green mix.
    this.audioEngine?.setDefenseMix(this.integrity,active);
    // In retro mode, fade the original score out as the red-zone Pad rises.
    const normalized=active?this.integrity:100;
    let green=Math.max(0,Math.min(1,(normalized-38)/36));
    green=green*green*(3-2*green);
    this.soundtrack.setMixLevel(this.retroSoundOn?green:0);
    this.soundtrack.tick(active?Math.max(0,Math.min(1,(85-this.integrity)/65)):0);
  }
  private clearOverlay(){
    if(this.outbreakReturn){this.outbreakReturn.remove(false);this.outbreakReturn=undefined;}
    for(const obj of this.overlay.list)this.tweens.killTweensOf(obj);
    this.overlay.removeAll(true);this.overlay.setVisible(true);
  }
  private button(y:number,label:string,callback:()=>void,width=260){
    const bg=this.add.rectangle(W/2,y,width,49,0x35d7b4).setStrokeStyle(2,0xd1fff3).setInteractive({useHandCursor:true});
    const tx=this.text(W/2,y,label,16,'#061b27').setOrigin(.5);this.overlay.add([bg,tx]);bg.on('pointerdown',()=>{this.initAudio();this.tone(650,.13,.09);callback();});return bg;
  }
  // A separate cinematic attract screen: no level cards or gameplay HUD competing for attention.
  private introScreen(){
    this.started=false;this.ended=false;this.soundtrack.setCue('menu');this.clearOverlay();
    const bg=this.add.rectangle(W/2,H/2,W,H,0x07121d,1);
    const softGlow=this.add.circle(W/2,360,155,0x267d86,.10);
    const ring1=this.add.circle(W/2,367,125,0x206c82,.035).setStrokeStyle(1,0x61d0cb,.24);
    const ring2=this.add.circle(W/2,367,178,0x206c82,.025).setStrokeStyle(1,0x61d0cb,.13);
    this.overlay.add([bg,softGlow,ring1,ring2]);

    // Quiet cinematic movement; the copy, not a row of cartoon enemies, is the focus.
    for(let i=0;i<17;i++){
      const angle=Math.PI*2*i/17;
      const radius=95+(i%5)*27;
      const dot=this.add.circle(W/2+Math.cos(angle)*radius,370+Math.sin(angle)*radius*.95,
        i%4===0?2.3:1.25,i%3===0?0xf9bd93:0x82e8d9,.25+i%3*.1);
      this.overlay.add(dot);
      this.tweens.add({targets:dot,alpha:{from:.15,to:.6},scale:{from:.75,to:1.4},
        duration:1700+i*127,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
    }

    // Three species move along distinct short patrol routes, like their in-game
    // counterparts. Their lanes avoid the headline, slogan and main button.
    const addIntroInvader=(x:number,y:number,kind:'bacterium'|'spirochete'|'virus')=>{
      const actor=this.add.container(x,y);
      const body=this.add.container(0,0);
      const children:Phaser.GameObjects.GameObject[]=[];
      const color=kind==='bacterium'?0x98f5df:kind==='spirochete'?0xffc28c:0xc9a3ff;
      if(kind==='bacterium'){
        children.push(this.add.ellipse(0,0,40,26,color,.84).setStrokeStyle(1.7,0xf0ffff,.55));
        for(let i=0;i<6;i++){
          const a=i*Math.PI/3;
          children.push(this.add.circle(Math.cos(a)*23,Math.sin(a)*16,2.4,color,.78));
        }
        children.push(this.add.circle(-7,-3,2.8,0x183447),this.add.circle(7,-3,2.8,0x183447));
      }else if(kind==='spirochete'){
        for(let i=0;i<8;i++){
          const yy=(i-3.5)*7.5;
          children.push(this.add.circle(Math.sin(i*1.1)*9,yy,5.4,color,.86)
            .setStrokeStyle(1,0xfdf6e8,.3));
        }
      }else{
        children.push(this.add.circle(0,0,17,color,.78).setStrokeStyle(1.8,0xf7eaff,.48));
        for(let i=0;i<10;i++){
          const a=i*Math.PI/5;
          children.push(this.add.circle(Math.cos(a)*24,Math.sin(a)*24,3.8,color,.81));
        }
        children.push(this.add.circle(-5,-3,2.4,0x27314b),this.add.circle(5,-3,2.4,0x27314b));
      }
      body.add(children);actor.add(body);actor.setAlpha(.76);
      this.overlay.add(actor);
      const routes:Record<'bacterium'|'spirochete'|'virus',Array<[number,number]>>={
        bacterium:[[55,368],[145,350],[103,408],[39,376],[92,334],[55,368]],
        spirochete:[[336,385],[252,349],[346,327],[281,406],[344,375],[336,385]],
        virus:[[319,131],[228,110],[128,142],[78,104],[189,86],[319,131]]
      };
      const route=routes[kind];let next=1;
      const patrol=()=>{
        if(!actor.active)return;
        const [tx,ty]=route[next];next=(next+1)%route.length;
        const duration=kind==='bacterium'?2800:kind==='spirochete'?2350:3200;
        this.tweens.add({targets:actor,x:tx,y:ty,duration,
          ease:kind==='spirochete'?'Sine.easeInOut':'Sine.easeInOut',
          onComplete:()=>patrol()});
      };
      patrol();
      if(kind==='bacterium'){
        this.tweens.add({targets:body,angle:{from:-10,to:10},duration:2300,
          yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
      }else if(kind==='spirochete'){
        this.tweens.add({targets:body,angle:{from:-16,to:16},scaleX:{from:.90,to:1.10},
          duration:1800,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
      }else{
        this.tweens.add({targets:body,scale:{from:.93,to:1.08},angle:{from:-8,to:8},
          duration:2650,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
      }
      actor.once(Phaser.GameObjects.Events.DESTROY,()=>this.tweens.killTweensOf(body));
    };
    addIntroInvader(55,368,'bacterium');
    addIntroInvader(336,385,'spirochete');
    addIntroInvader(319,131,'virus');

    const title1=this.text(W/2,226,'ENDO',52,'#efffff').setOrigin(.5);
    const title2=this.text(W/2,280,'INVADERS',46,'#86f4d8').setOrigin(.5);
    const gamescape=this.text(W/2,329,'A RETROGAME',20,'#dbfff4').setOrigin(.5);
    const line=this.add.rectangle(W/2,360,104,2,0x82f4db,.72);
    const slogan=this.text(W/2,438,"THEY DON'T PLAY BY THE RULES.",18,'#e5f7fb').setOrigin(.5);
    const question=this.text(W/2,483,'DO YOU?',32,'#ffc58a').setOrigin(.5);
    const earIcon=this.text(32,582,'◉',19,'#a4e7df').setOrigin(.5);
    const earphones=this.text(W/2+3,582,'USE EARPHONES FOR BEST EFFECTS',15,'#e1f3f5').setOrigin(.5);
    const panel=this.add.rectangle(W/2,660,354,66,0x49d8b8).setStrokeStyle(1,0xc0fff0).setInteractive({useHandCursor:true});
    const label=this.text(W/2,660,'TAP TO ENTER',20,'#09242b').setOrigin(.5);
    this.overlay.add([title1,title2,gamescape,line,slogan,question,earIcon,earphones,panel,label]);
    title1.setAlpha(0);title2.setAlpha(0);gamescape.setAlpha(0);line.setAlpha(0);slogan.setAlpha(0);question.setAlpha(0);
    earIcon.setAlpha(0);earphones.setAlpha(0);panel.setAlpha(0);label.setAlpha(0);
    this.tweens.add({targets:[title1,title2],alpha:1,y:'-=7',duration:850,delay:170,ease:'Sine.easeOut'});
    this.tweens.add({targets:gamescape,alpha:1,duration:760,delay:650,ease:'Sine.easeOut'});
    this.tweens.add({targets:line,alpha:.8,scaleX:1.35,duration:800,delay:910,ease:'Sine.easeOut'});
    this.tweens.add({targets:slogan,alpha:1,duration:750,delay:950});
    this.tweens.add({targets:question,alpha:1,y:'-=9',duration:690,delay:1800,ease:'Sine.easeOut',
      onComplete:()=>{if(question.active)this.tweens.add({targets:question,scale:1.055,duration:1700,repeat:-1,yoyo:true,ease:'Sine.easeInOut'});}});
    this.tweens.add({targets:[earIcon,earphones],alpha:1,duration:750,delay:2350});
    this.tweens.add({targets:[panel,label],alpha:1,duration:660,delay:2550});
    this.tweens.add({targets:ring1,scale:1.11,alpha:.55,duration:3400,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
    this.tweens.add({targets:softGlow,scale:1.13,alpha:.18,duration:2800,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
    panel.on('pointerdown',()=>{
      this.initAudio();this.menu('select');
    });
  }
  // Brief animated defeat interstitial; no full level selector over the message.
  // Return automatically to the cinematic intro, or allow an immediate skip.
  private outbreakScreen(){
    this.soundtrack.setCue('lose');
    this.clearOverlay();
    const bg=this.add.rectangle(W/2,H/2,W,H,0x081625,1);
    const halo=this.add.circle(W/2,376,154,0x97466b,.13);
    const thin=this.add.circle(W/2,376,130,0x9b577c,.04).setStrokeStyle(1,0xef9fba,.20);
    this.overlay.add([bg,halo,thin]);
    const heading=this.text(W/2,123,'OUTBREAK',37,'#ffb3c0').setOrigin(.5).setAlpha(0);
    const first=this.text(W/2,195,'YOU LOST THIS TIME.',21,'#e9f8ff').setOrigin(.5).setAlpha(0);
    const second=this.text(W/2,230,'NEXT TIME, YOU WIN!',21,'#a4ffe2').setOrigin(.5).setAlpha(0);
    const score=this.text(W/2,554,'LEVEL '+this.level+'  ·  SCORE '+this.score,16,'#ffc794').setOrigin(.5).setAlpha(0);
    const back=this.add.rectangle(W/2,658,344,60,0x35d7b4).setStrokeStyle(1,0xc0fff0).setInteractive({useHandCursor:true});
    const backText=this.text(W/2,658,'BACK TO START',19,'#09242b').setOrigin(.5);
    const tip=this.text(W/2,723,'RETURNING TO START...',13,'#b5cedb').setOrigin(.5);
    this.overlay.add([heading,first,second,score,back,backText,tip]);
    const colors=[0xf2b56c,0x92f6e5,0xd3a0ff,0xfb88ad,0x82c7fc,0xb7e66c];
    // Small coordinated swarm: swift enough to feel alive, sparse enough to
    // preserve legibility and the relaxed Gamescape character.
    for(let i=0;i<9;i++){
      const originX=24+(i%3)*137;
      const originY=330+Math.floor(i/3)*68;
      const color=colors[i%colors.length];
      const unit=this.add.container(originX,originY);
      const core=this.add.circle(0,0,i%3===0?11:8,color,.81).setStrokeStyle(1,0xf5ffff,.47);
      const nodes:Phaser.GameObjects.GameObject[]=[core];
      if(i%3===0){
        nodes.push(this.add.ellipse(0,0,23,14,color,.78));
      }else if(i%3===1){
        for(let j=0;j<6;j++){const a=j*Math.PI/3;nodes.push(this.add.circle(Math.cos(a)*15,Math.sin(a)*15,2.4,color,.86));}
      }else{
        for(let j=0;j<4;j++)nodes.push(this.add.circle(Math.sin(j*1.35)*5,(j-1.5)*7,3,color,.8));
      }
      unit.add(nodes);unit.setAlpha(.0);this.overlay.add(unit);
      const drift=(index:number)=>{
        if(!unit.active)return;
        const x=Phaser.Math.Clamp(originX+Math.sin(index*.92+i*.9)*43,21,W-21);
        const y=Phaser.Math.Clamp(originY+Math.cos(index*.75+i)*25,286,496);
        this.tweens.add({targets:unit,x,y,angle:Math.sin(index+i)*18,duration:900+(i%3)*190,
          ease:'Sine.easeInOut',onComplete:()=>drift(index+1)});
      };
      this.tweens.add({targets:unit,alpha:.84,duration:400,delay:260+i*90,onComplete:()=>drift(1)});
    }
    this.tweens.add({targets:heading,alpha:1,duration:520});
    this.tweens.add({targets:first,alpha:1,duration:480,delay:550});
    this.tweens.add({targets:second,alpha:1,duration:520,delay:1250});
    this.tweens.add({targets:score,alpha:1,duration:440,delay:1650});
    this.tweens.add({targets:halo,scale:1.13,alpha:.22,duration:1600,yoyo:true,repeat:-1});
    back.on('pointerdown',()=>this.menu('select'));
    this.outbreakReturn=this.time.delayedCall(5600,()=>this.menu('select'));
  }
  // Focused level select and compact transition screens, with no overlapping slogans.
  private menu(mode:'select'|'win'|'lose'|'complete'){
    this.soundtrack.setCue(mode==='win'?'win':mode==='lose'?'lose':mode==='complete'?'complete':'menu');
    this.clearOverlay();
    const backdrop=this.add.rectangle(W/2,H/2,W,H,0x091725,1);
    const accent=this.add.circle(340,105,125,0x1c8b96,.14);
    const soft=this.add.circle(30,595,111,0x3e608d,.11);
    this.overlay.add([backdrop,accent,soft]);
    const isSelect=mode==='select';
    const title=mode==='win'?'LEVEL CLEARED':mode==='lose'?'OUTBREAK':mode==='complete'?'MISSION COMPLETE':'CHOOSE YOUR LEVEL';
    const heading=this.text(W/2,isSelect?95:92,title,isSelect?26:29,mode==='lose'?'#ffb6bc':'#a3ffe6').setOrigin(.5);
    const subtitle=this.text(W/2,isSelect?132:133,isSelect?'Your next challenge awaits':mode==='lose'?'The colony got through. Try again.':
      mode==='win'?'Well played. Ready for more?':'You made it through every level.',16,'#d7e6f4').setOrigin(.5);
    this.overlay.add([heading,subtitle]);
    if(!isSelect){
      const summary=this.text(W/2,182,'LEVEL '+this.level+'   SCORE '+this.score,16,'#ffc88b').setOrigin(.5);
      this.overlay.add(summary);
    }else{
      const meta=this.text(W/2,179,'UNLOCKED '+this.saveData.unlocked+'/5  ·  SCORES SAVED',15,'#c3e6ee').setOrigin(.5);
      this.overlay.add(meta);
    }
    const names=['Classic formations','Unexpected divers','Swarming organisms','Changing enemies','The final boss'];
    LEVELS.forEach((lvl,i)=>{
      const y=248+i*73,open=i<this.saveData.unlocked;
      const bg=this.add.rectangle(W/2,y,364,65,open?0x1a3b4a:0x132537).setStrokeStyle(1,open?0x4ab7ae:0x31475a);
      const number=this.text(24,y-14,'0'+(i+1),16,open?'#65e1ce':'#8295ac');
      const name=this.text(66,y-14,lvl.name,18,open?'#f0fcff':'#8c9daf');
      const detail=open?(this.saveData.lasts[i]>0?'LAST '+this.saveData.lasts[i]+'  ·  BEST '+this.saveData.bests[i]:'BEST '+this.saveData.bests[i]+'  ·  '+names[i]):'LOCKED  ·  '+names[i];
      const desc=this.text(66,y+11,detail,14,open?'#c5dae6':'#8092a7');
      this.overlay.add([bg,number,name,desc]);
      if(open){
        bg.setInteractive({useHandCursor:true});
        bg.on('pointerdown',()=>{this.initAudio();this.startLevel(i+1);});
      }
    });
    let label='PLAY LEVEL 1',target=1;
    if(mode==='win'&&this.level<5){label='NEXT LEVEL';target=this.level+1;}
    else if(mode==='lose'){label='RETRY LEVEL';target=this.level;}
    else if(mode==='complete'){label='PLAY AGAIN';target=1;}
    else if(mode==='win'){label='PLAY AGAIN';target=1;}
    this.button(667,label,()=>this.startLevel(target),354);
    const back=this.text(W/2,737,'BACK TO INTRO',16,'#b6d6e0').setOrigin(.5).setInteractive({useHandCursor:true});
    back.on('pointerdown',()=>this.introScreen());this.overlay.add(back);
  }
  private setPaused(paused:boolean){
    if(!this.started||this.ended||this.isPaused===paused)return;
    this.isPaused=paused;
    this.activeControlPointerId=null;
    this.audioEngine?.setPaused(paused);
    this.soundtrack.setMuted(paused||!this.retroSoundOn);
    if(paused){
      this.time.timeScale=0;
      this.tweens.pauseAll();
      const panel=this.add.container(0,0).setDepth(150);
      this.pausePanel=panel;
      const shade=this.add.rectangle(W/2,H/2,W,H,0x06121e,.87).setInteractive();
      const title=this.text(W/2,258,'PAUSED',35,'#9bffe6').setOrigin(.5);
      const note=this.text(W/2,306,'LEVEL '+this.level+' · SCORE '+this.score,16,'#d1e8f4').setOrigin(.5);
      const button=(y:number,label:string,callback:()=>void)=>{
        const bg=this.add.rectangle(W/2,y,324,61,0x37d6b3)
          .setStrokeStyle(1,0xc0fff0).setInteractive({useHandCursor:true});
        const text=this.text(W/2,y,label,18,'#09242b').setOrigin(.5);
        bg.on('pointerdown',callback);panel.add([bg,text]);
      };
      panel.add([shade,title,note]);
      button(402,'RESUME',()=>this.setPaused(false));
      button(490,'LEVEL SELECT',()=>{
        this.setPaused(false);
        this.started=false;this.ended=true;this.bossDeathPending=false;
        this.clearWorld();this.menu('select');
      });
      panel.add(this.text(W/2,572,'Your progress stays here until you resume',13,'#b8d2dc').setOrigin(.5));
    }else{
      this.time.timeScale=1;
      this.tweens.resumeAll();
      this.pausePanel?.destroy(true);
      this.pausePanel=undefined;
      // Do not immediately autofire upon returning from a long pause.
      this.activeControlPointerId=null;
    }
  }
  private clearWorld(){
    this.enemies.forEach(e=>e.node.destroy());this.shots.forEach(s=>s.obj.destroy());
    this.particles.forEach(p=>p.obj.destroy());this.defenseShots.forEach(s=>s.obj.destroy());
    this.toothInvader?.node.destroy();this.toothInvader=undefined;
    this.toothHint?.destroy();this.toothHint=undefined;
    this.enemies=[];this.shots=[];this.particles=[];this.defenseShots=[];
    this.toothDefenseLeft=0;this.toothInvaderCount=0;this.toothRescueActive=false;
    this.teeth.forEach(t=>{if(t.intact)t.art.setAlpha(1)});
    this.glass.clear();
  }
  private startLevel(n:number){
    if(this.isPaused)this.setPaused(false);
    this.clearWorld();this.level=n;this.background.setLevel(n);this.score=0;this.integrity=LEVELS[n-1].integrity;this.spawned=0;this.cleared=0;this.missed=0;
    this.timeInLevel=0;this.clock=0;this.lastSpatialMovement=0;this.lastSpawn=0;this.lastShot=0;this.lastVolley=0;this.hitsInRow=0;this.lastKillTime=0;this.aggression=0;this.groupSerial=0;this.bossDeathPending=false;this.bossDefeated=false;this.escortKills=0;this.escortSpawned=0;this.activeControlPointerId=null;this.toothInvaderCount=0;this.toothDefenseLeft=0;this.toothDefenseCooldown=0;this.toothHintUntil=0;this.ended=false;this.started=true;this.targetX=W/2;this.player.x=W/2;
    this.overlay.setVisible(false);this.meter.width=350;this.meter.setFillStyle(0x6aebb0);
    this.teeth.forEach(t=>{t.intact=true;this.tweens.killTweensOf(t.art);t.art.setVisible(true).setAlpha(1).setY(0).setAngle(0);});
    this.header.setText('LEVEL '+n+'/5');this.scoreLabel.setText('SCORE 00000');this.progressLabel.setText(n===5?'BOSS + '+this.escortTarget+' INVADERS':'0 / '+LEVELS[n-1].quota+' NEUTRALIZED');
    this.switchWeapon(1);this.tone(730,.25,.085);this.soundtrack.setCue('intro');
  }
  private switchWeapon(n:number){
    this.weapon=n;this.drawWeapon();
    this.weaponLabel.setText(['ENDO FILE · DIRECT HIT','AIR · TWIN SPRAY','CARPULE · DOUBLE SHOT'][n]);
    this.buttons.forEach((b,i)=>b.setStrokeStyle(i===n?3:2,i===n?0x9bffe6:0x527a95));
    this.tone(390+n*135,.10,.043,'triangle');
  }
  private spawnEnemy(x?:number,y=166,kind?:number,boss=false,split=false,group=-1){
    const cfg=LEVELS[this.level-1];
    const k=kind??(this.level===1?Phaser.Math.Between(0,2):Phaser.Math.Between(0,5));
    const px=x??Phaser.Math.Between(36,W-36),r=boss?42:[14,16,15,14,18,16][k],color=COLORS[k];
    const parts:Phaser.GameObjects.GameObject[]=[];
    let bossCore:Phaser.GameObjects.Arc|undefined;
    const bossSpikes:Phaser.GameObjects.Arc[]=[];
    const disk=(dx:number,dy:number,rad:number)=>this.add.circle(dx,dy,rad,color).setStrokeStyle(1.6,0xffffff,.48);
    if(k===0||boss){ // cocci / boss with individually detachable spikes
      const core=disk(0,0,r);parts.push(core);if(boss)bossCore=core;
      for(let i=0;i<(boss?12:6);i++){
        const angle=i*Math.PI*2/(boss?12:6);
        const spike=disk(Math.cos(angle)*(r+5),Math.sin(angle)*(r+5),boss?7:3);
        parts.push(spike);if(boss)bossSpikes.push(spike);
      }
    }else if(k===1){ // bacillus, rod-shaped with flagella
      parts.push(this.add.ellipse(0,0,20,43,color).setStrokeStyle(2,0xf0ffff,.55));
      for(let i=0;i<4;i++){const ang=i*1.1;parts.push(this.add.ellipse(Math.sin(ang)*13,-20+i*13,3,14,0xd7faff,.6).setAngle(i%2?-28:28));}
    }else if(k===2){ // virus with outer spike crown
      parts.push(disk(0,0,r));
      for(let i=0;i<10;i++){const ang=i*Math.PI/5;parts.push(this.add.circle(Math.cos(ang)*22,Math.sin(ang)*22,3,color));}
    }else if(k===3){ // spirochete - linked curved segments
      for(let i=0;i<7;i++){const yy=(i-3)*9;parts.push(disk(Math.sin(i*1.35)*10,yy,5));}
    }else if(k===4){ // bacterial cluster of smaller cocci
      for(let i=0;i<7;i++){const ang=i*Math.PI*2/7;parts.push(disk(Math.cos(ang)*12,Math.sin(ang)*12,7));}
    }else{ // motile amoeboid organism
      parts.push(disk(0,0,13));
      for(let i=0;i<5;i++){const ang=i*6.28/5;parts.push(this.add.ellipse(Math.cos(ang)*15,Math.sin(ang)*15,9,17,color).setAngle(ang*180/Math.PI));}
    }
    parts.push(this.add.circle(-5,-3,boss?6:2.6,0x13263e),this.add.circle(5,-3,boss?6:2.6,0x13263e));
    const node=this.add.container(px,y,parts);
    const healthBar=boss?this.add.graphics():undefined;
    if(healthBar){node.add(healthBar);this.drawBossHealth(healthBar,1);}
    const hp=boss?76:[2.2,3.8,4.4,2.4,4.8,5.1][k];
    const initialMode=this.level===1?'formation':this.level>=3&&group>=0?'swarm':'formation';
    this.enemies.push({node,hp,max:hp,kind:k,vx:(Math.random()<.5?-1:1)*(cfg.speed*.75+k*3),vy:boss?8:cfg.speed*(k===3?1.18:.82),phase:Math.random()*6.2,
      alive:true,boss,split,group,mode:boss?'orbit':initialMode,maneuver:null,maneuverLeft:0,maneuverCooldown:4+Math.random()*5,retreatLeft:0,maneuverDirection:Math.random()<.5?-1:1,rage:0,targetX:px,decision:.7+Math.random()*1.5,turn:Math.random()<.5?1:-1,waveY:y,healthBar,bossCore,bossSpikes:boss?bossSpikes:undefined,damageStage:0});
  }
  private drawBossHealth(g:Phaser.GameObjects.Graphics,ratio:number){
    g.clear();
    g.fillStyle(0x10263a,.91);g.fillRoundedRect(-49,-65,98,11,4);
    g.fillStyle(ratio>.35?0x85e8d0:0xff9a91,1);
    g.fillRoundedRect(-47,-63,Math.max(1,94*Math.max(0,ratio)),7,3);
    g.lineStyle(1,0xe2fff9,.6);g.strokeRoundedRect(-49,-65,98,11,4);
  }
  private bossFragment(x:number,y:number,color:number,large=false){
    const p=this.add.circle(x,y,Phaser.Math.Between(large?4:2,large?8:5),color,.91).setDepth(15);
    const angle=Math.random()*Math.PI*2;
    const velocity=large?Phaser.Math.Between(105,185):Phaser.Math.Between(45,115);
    this.particles.push({obj:p,vx:Math.cos(angle)*velocity,vy:Math.sin(angle)*velocity-42,
      ttl:large?.65+Math.random()*.4:.34+Math.random()*.25});
  }
  private damageBoss(e:Enemy){
    if(!e.boss)return;
    const ratio=Phaser.Math.Clamp(e.hp/e.max,0,1);
    const stage=ratio<=.10?4:ratio<=.25?3:ratio<=.50?2:ratio<=.75?1:0;
    const previous=e.damageStage||0;
    e.damageStage=stage;
    const scales=[1,.92,.82,.71,.61];
    const scale=scales[stage];
    e.node.setScale(scale);
    // Keep health readable despite the shrinking biological body.
    if(e.healthBar)e.healthBar.setScale(1/scale);
    if(e.bossCore){
      const palette=[0xd3a0ff,0xc3a3f4,0xb79aeb,0xaa82de,0x9271bf];
      e.bossCore.setFillStyle(palette[stage],.92);
    }
    const spikes=e.bossSpikes||[];
    const hidden=[0,2,5,8,10][stage];
    const color=COLORS[e.kind];
    // Short, readable burst on each successful hit.
    for(let i=0;i<3+(stage>=3?2:0);i++){
      this.bossFragment(e.node.x+Phaser.Math.Between(-22,22),
        e.node.y+Phaser.Math.Between(-22,22),i%3===0?0xffc7ea:color);
    }
    if(stage>previous){
      for(let i=[0,2,5,8,10][previous];i<hidden;i++){
        const spike=spikes[i];if(!spike||!spike.visible)continue;
        // Fragment emerges where the detached spike was, then falls away.
        const worldX=e.node.x+spike.x*scale,worldY=e.node.y+spike.y*scale;
        spike.setVisible(false);
        for(let j=0;j<3;j++)
          this.bossFragment(worldX+Phaser.Math.Between(-5,5),worldY+Phaser.Math.Between(-5,5),
            j===0?0xf9a8d7:color,true);
      }
    }
  }
  // A deliberately non-hostile exception to the usual shooter rule.
  // From level 3 onwards the player benefits from NOT shooting this creature.
  private spawnToothInvader(){
    if(this.toothInvader||this.toothDefenseLeft>0)return;
    const seed=Math.random()*Math.PI*2;
    const x=Phaser.Math.Between(63,W-63),y=176;
    const body=this.add.container(0,0);
    const halo=this.add.circle(0,0,29,0x82ffdf,.10).setStrokeStyle(2,0x8cffe5,.58);
    const crown=this.add.graphics();
    crown.fillStyle(0xf4f8e9,1);
    crown.fillRoundedRect(-15,-18,30,27,9);
    crown.fillTriangle(-13,6,-8,24,-1,8);
    crown.fillTriangle(2,8,9,24,14,6);
    crown.lineStyle(2,0x77dfc6,.88);crown.strokeRoundedRect(-15,-18,30,27,9);
    const leftEye=this.add.circle(-6,-6,2.4,0x184b53);
    const rightEye=this.add.circle(6,-6,2.4,0x184b53);
    const smile=this.add.arc(0,3,7,18,162,false,0x257a79,0).setStrokeStyle(2,0x257a79);
    body.add([halo,crown,leftEye,rightEye,smile]);
    const node=this.add.container(x,y,[body]).setDepth(8);
    this.toothInvader={node,age:0,seed,hp:23,lastHit:-10,halo};
    this.toothInvaderCount++;
    this.tone(650,.18,.12,'sine',x,y);
    this.tone(930,.22,.07,'sine',x,y);
    this.showToothHint('A NEW INVADER?',2.4);
  }
  private showToothHint(message:string,seconds:number){
    this.toothHint?.destroy();
    const label=this.text(W/2,185,message,17,'#baffdf').setOrigin(.5).setDepth(20);
    this.toothHint=label;
    this.toothHintUntil=this.timeInLevel+seconds;
  }
  private hitFriendlyTooth(damage:number){
    const t=this.toothInvader;
    // Several rapidly arriving pellets count as a single accidental hit.
    if(!t||this.timeInLevel-t.lastHit<.55)return;
    t.lastHit=this.timeInLevel;
    t.hp=Math.max(0,t.hp-damage);
    if(t.hp<=0){this.shootFriendlyTooth();return;}
    // Warm flicker and a slight wobble signal that this visitor is NOT
    // an ordinary enemy; repeated hits are needed to make it disappear.
    t.halo.setStrokeStyle(3,0xffcb8b,.9);
    t.node.setAlpha(.62);
    this.tone(470,.11,.075,'sine',t.node.x,t.node.y);
    for(let i=0;i<3;i++)this.bossFragment(
      t.node.x+Phaser.Math.Between(-12,12),
      t.node.y+Phaser.Math.Between(-12,12),0xffd9a1);
    this.time.delayedCall(150,()=>{
      if(this.toothInvader===t&&t.node.active){
        t.node.setAlpha(1);
        t.halo.setStrokeStyle(2,0x8cffe5,.58);
      }
    });
  }
  private shootFriendlyTooth(){
    const t=this.toothInvader;if(!t)return;
    const {x,y}=t.node;
    for(let i=0;i<9;i++)this.bossFragment(x+Phaser.Math.Between(-12,12),
      y+Phaser.Math.Between(-14,14),0xb6fff1);
    t.node.destroy();this.toothInvader=undefined;
    this.tone(240,.28,.09,'triangle',x,y);
    this.showToothHint('NOT EVERYTHING IS YOUR ENEMY',3);
  }
  private activateToothDefense(){
    const t=this.toothInvader;if(!t)return;
    const {x}=t.node;
    t.node.destroy();this.toothInvader=undefined;
    const count=this.teeth.filter(tooth=>tooth.intact).length;
    if(count===0)return;
    this.toothDefenseLeft=5.2;
    this.toothDefenseCooldown=0;
    this.toothRescueActive=true;
    this.activeControlPointerId=null;
    for(const tooth of this.teeth){
      if(!tooth.intact)continue;
      for(let j=0;j<2;j++)this.bossFragment(tooth.x,MOLAR_Y+Phaser.Math.Between(-8,8),0x92ffdc);
    }
    this.audioEngine?.toothDefense(x,MOLAR_Y);
    this.showToothHint('TOOTH DEFENSE ACTIVATED!',4);
    this.cameras.main.flash(240,110,255,207,false);
  }
  // Finishing move: the friendly tooth really saves the level.
  // Stop enemy movement/spawning while the whole tooth row fires,
  // then credit the remaining invaders and show a dedicated result screen.
  private completeToothRescue(){
    if(!this.toothRescueActive||this.ended)return;
    this.toothRescueActive=false;
    this.started=false;this.ended=true;this.activeControlPointerId=null;
    this.bossDeathPending=false;
    this.toothHint?.destroy();this.toothHint=undefined;
    this.defenseShots.forEach(s=>s.obj.destroy());this.defenseShots=[];
    for(const enemy of this.enemies){
      if(!enemy.alive)continue;
      const {x,y}=enemy.node;
      enemy.alive=false;
      this.splash(x,y,COLORS[enemy.kind],enemy.boss);
      if(enemy.boss){
        for(let i=0;i<20;i++)this.bossFragment(
          x+Phaser.Math.Between(-34,34),y+Phaser.Math.Between(-27,27),
          i%3===0?0xc6ffde:COLORS[enemy.kind],true);
        this.bossDefeated=true;
      }
      enemy.node.destroy();
      this.cleared++;
      if(this.level===5&&!enemy.boss)this.escortKills++;
      this.score+=enemy.boss?1500:Math.round((enemy.kind+1)*25);
    }
    this.enemies=[];
    this.shots.forEach(s=>s.obj.destroy());this.shots=[];
    this.teeth.forEach(t=>{if(t.intact)t.art.setAlpha(1)});
    this.scoreLabel.setText('SCORE '+String(this.score).padStart(5,'0'));
    this.saveData.unlocked=Math.max(this.saveData.unlocked,Math.min(5,this.level+1));
    this.persist();
    this.soundtrack.setCue(this.level===5?'complete':'win');
    this.cameras.main.flash(420,137,255,207,false);
    [660,880,1100].forEach((frequency,i)=>
      this.time.delayedCall(i*140,()=>this.tone(frequency,.27,.12,'triangle')));
    // Leave room for the final visual/sound flourish.
    this.time.delayedCall(560,()=>{
      if(this.ended&&!this.started)this.toothRescueScreen();
    });
  }
  private toothRescueScreen(){
    this.clearOverlay();
    const bg=this.add.rectangle(W/2,H/2,W,H,0x081a27,1);
    const glow=this.add.circle(W/2,215,155,0x3deac4,.13);
    const ring=this.add.circle(W/2,217,116,0x4fe9c5,.06)
      .setStrokeStyle(2,0xa0ffe4,.30);
    this.overlay.add([bg,glow,ring]);
    const heading=this.text(W/2,92,'CONGRATS!',38,'#a6ffe0').setOrigin(.5);
    const statement=this.text(W/2,145,"YOU'VE SAVED THE TEETH.",22,'#f1fff8').setOrigin(.5);
    const note=this.text(W/2,183,'The teeth fought back. The invaders are gone.',14,'#badce5')
      .setOrigin(.5);
    const status=this.text(W/2,267,'LEVEL '+this.level+' COMPLETE',19,'#9bffe6')
      .setOrigin(.5);
    const score=this.text(W/2,316,'SCORE '+String(this.score).padStart(5,'0'),23,'#ffd895')
      .setOrigin(.5);
    const teeth=this.text(W/2,365,
      this.teeth.filter(t=>t.intact).length+' TEETH SAVED',17,'#d7fcec')
      .setOrigin(.5);
    this.overlay.add([heading,statement,note,status,score,teeth]);
    if(this.level<5){
      this.button(460,'NEXT LEVEL',()=>this.startLevel(this.level+1),314);
    }else{
      this.button(460,'PLAY AGAIN',()=>this.startLevel(1),314);
    }
    this.button(526,'REPLAY LEVEL',()=>this.startLevel(this.level),314);
    this.button(592,'LEVEL SELECT',()=>this.menu('select'),314);
    const intro=this.text(W/2,686,'BACK TO INTRO',16,'#b6d6e0')
      .setOrigin(.5).setInteractive({useHandCursor:true});
    intro.on('pointerdown',()=>this.introScreen());
    this.overlay.add(intro);
  }
  private updateToothInvader(dt:number){
    if(this.level<3)return;
    // A single chance in level 3 / 4; two tactical chances in Outbreak.
    const spawnAt=this.toothInvaderCount===0?12:this.level===5&&this.toothInvaderCount===1?52:Infinity;
    if(!this.toothInvader&&this.toothDefenseLeft<=0&&this.timeInLevel>spawnAt)
      this.spawnToothInvader();
    const t=this.toothInvader;
    if(t){
      t.age+=dt;
      // Faster descent: the friendly tooth can trigger its defense before
      // the level ends, while still leaving enough time to avoid shooting it.
      const speed=(this.level===5?32:27);
      t.node.y+=dt*speed;
      t.node.x=Phaser.Math.Clamp(
        W/2+Math.sin(t.age*.81+t.seed)*133+Math.sin(t.age*1.76+t.seed*.7)*37,
        30,W-30);
      t.node.angle=Math.sin(t.age*1.6)*11;
      t.node.setScale(1+Math.sin(t.age*3.1)*.055);
      if(t.node.y>=MOLAR_Y-22)this.activateToothDefense();
    }
    if(this.toothHint&&this.timeInLevel>=this.toothHintUntil){
      this.toothHint.destroy();this.toothHint=undefined;
    }
  }
  private updateToothDefense(dt:number){
    if(this.toothDefenseLeft<=0&&this.defenseShots.length===0)return;
    if(this.toothDefenseLeft>0){
      this.toothDefenseLeft=Math.max(0,this.toothDefenseLeft-dt);
      this.toothDefenseCooldown-=dt;
      for(const tooth of this.teeth){
        if(tooth.intact)tooth.art.setAlpha(.70+.30*Math.abs(Math.sin(this.timeInLevel*9+tooth.x*.13)));
      }
      if(this.toothDefenseCooldown<=0){
        this.toothDefenseCooldown=.31;
        const intact=this.teeth.filter(t=>t.intact);
        const targets=this.enemies.filter(e=>e.alive);
        if(intact.length&&targets.length){
          // The player still has work to do; no instant-win laser barrage.
          const volleys=Math.min(3,Math.max(1,Math.ceil(intact.length/4)));
          for(let i=0;i<volleys;i++){
            const tooth=intact[(Math.floor(this.timeInLevel*7)+i*3)%intact.length];
            const target=targets[(i+Math.floor(this.timeInLevel*3))%targets.length];
            const obj=this.add.circle(tooth.x,MOLAR_Y-16,3.8,0x9fffe0,1)
              .setStrokeStyle(1,0xf6fffc).setDepth(9);
            this.defenseShots.push({obj,target,speed:360});
          }
          this.audioEngine?.toothVolley(intact[Math.floor(Math.random()*intact.length)].x,MOLAR_Y);
        }
      }
      if(this.toothDefenseLeft===0)this.teeth.forEach(t=>{if(t.intact)t.art.setAlpha(1)});
    }
    for(const shot of this.defenseShots){
      if(!shot.obj.active)continue;
      const e=shot.target?.alive?shot.target:null;
      const destinationX=e?e.node.x:shot.obj.x;
      const destinationY=e?e.node.y:100;
      const dx=destinationX-shot.obj.x,dy=destinationY-shot.obj.y;
      const distance=Math.hypot(dx,dy);
      const step=shot.speed*dt;
      if(distance<Math.max(15,step)){
        if(e&&e.alive){
          // A friendly volley can wound the boss, never finish him.
          const damage=e.boss?Math.max(0,Math.min(1.7,(e.hp-1)/1.25)):3.2;
          if(damage>0)this.hit(e,damage);
        }
        shot.obj.destroy();
      }else{
        shot.obj.x+=dx/distance*step;
        shot.obj.y+=dy/distance*step;
        if(shot.obj.y<90)shot.obj.destroy();
      }
    }
    this.defenseShots=this.defenseShots.filter(s=>s.obj.active);
  }
  private spawnGroup(){
    const cfg=LEVELS[this.level-1];
    const limit=cfg.quota+this.missed;
    if(this.spawned>=limit)return;
    const free=limit-this.spawned;
    // Smaller waves give each intelligent invader room to be noticed.
    const count=Math.min(free,this.level===1?5:this.level===2?3:this.level===3?2:3);
    const group=this.groupSerial++,center=Phaser.Math.Between(95,W-95);
    for(let i=0;i<count;i++){
      const column=i-(count-1)/2;
      const x=this.level===1?55+((this.spawned+i)%5)*69:Phaser.Math.Clamp(center+column*31,27,W-27);
      this.spawnEnemy(x,165-Math.abs(column)*10,undefined,false,false,group);
    }
    this.spawned+=count;
    this.lastSpawn=this.timeInLevel;
  }
  private steerEnemies(dt:number){
    const cfg=LEVELS[this.level-1],now=this.timeInLevel;
    const groups=new Map<number,Enemy[]>();
    for(const e of this.enemies)if(e.alive&&e.group>=0){
      const arr=groups.get(e.group)||[];arr.push(e);groups.set(e.group,arr);
    }
    // Only a minority of regular invaders perform an advanced maneuver at once.
    // Boss scripting and the friendly Tooth Invader are intentionally excluded.
    const regular=this.enemies.filter(e=>e.alive&&!e.boss);
    const cap=this.level>=3?Math.max(1,Math.floor(regular.length*.27)):0;
    let active=regular.filter(e=>e.maneuver!==null).length;
    for(const e of this.enemies){
      if(!e.alive)continue;
      e.phase+=dt;e.decision-=dt;
      if(e.maneuverCooldown>0)e.maneuverCooldown-=dt;
      if(e.maneuver){
        e.maneuverLeft-=dt;
        if(e.maneuverLeft<=0||(e.maneuver==='retreat'&&e.retreatLeft<=0)){
          e.maneuver=null;e.maneuverLeft=0;e.retreatLeft=0;
          e.maneuverCooldown=4+Math.random()*5;
          active=Math.max(0,active-1);
        }
      }
      // Intensity follows the player's performance, not merely the level.
      // Successful streaks make some creatures more evasive; struggling players
      // meet fewer special maneuvers. No additional spawns or health changes.
      if(this.level>=3&&!e.boss&&!e.maneuver&&e.maneuverCooldown<=0&&
        active<cap&&e.node.y>172&&e.node.y<475){
        const skill=Phaser.Math.Clamp(this.hitsInRow/6+.30*this.aggression/10,0,1);
        const chance=.25+skill*.27+(this.level-3)*.035;
        if(Math.random()<chance){
          const roll=Math.random();
          const type=e.kind===3&&roll<.34?'retreat':
            this.level===3?(roll<.47?'retreat':'burst'):
            this.level===4?(roll<.25?'retreat':roll<.57?'feint':roll<.79?'burst':'scatter'):
            roll<.22?'retreat':roll<.49?'feint':roll<.75?'burst':'scatter';
          e.maneuver=type;
          e.maneuverLeft=type==='retreat'?1.5:type==='burst'?.72:type==='feint'?.88:1.55;
          e.retreatLeft=type==='retreat'?55+Math.random()*35:0;
          e.maneuverDirection=e.vx>=0?1:-1;
          e.maneuverCooldown=5+Math.random()*4;
          active++;
        }else e.maneuverCooldown=1.6+Math.random()*2.2;
      }
      if(e.decision<=0){
        const pressure=Math.min(1,this.aggression/10);
        if(this.level>=2&&!e.boss){
          const chance=.09+this.level*.075+pressure*.09;
          if(Math.random()<chance)e.mode=Math.random()<.57?'dive':'swarm';
          else if(e.mode!=='rage')e.mode='formation';
        }
        if(e.boss)e.mode='orbit';
        e.targetX=Phaser.Math.Clamp(this.player.x+(Math.random()-.5)*140,32,W-32);
        e.decision=1.15+Math.random()*(this.level===1?2.5:1.8);
      }
      const mates=groups.get(e.group)||[];
      let forceX=0;
      if(e.mode==='swarm'&&mates.length>1){
        let sumX=0,neighbors=0,separation=0;
        for(const m of mates){if(m===e||!m.alive)continue;const d=e.node.x-m.node.x;sumX+=m.node.x;neighbors++;
          if(Math.abs(d)<35)separation+=(d>=0?1:-1)*(35-Math.abs(d))*1.6;}
        if(neighbors)forceX+=(sumX/neighbors-e.node.x)*.47+separation;
        forceX+=Math.sin(now*1.35+e.group)*29;
      }else if(e.mode==='dive'||e.mode==='rage'){
        forceX+=(e.targetX-e.node.x)*(e.mode==='rage'?1.1:.7);
      }else if(e.mode==='orbit'){
        // Broad patrol with occasional short bursts and clear changes of course.
        const target=W/2+Math.sin(now*.72)*102+Math.sin(now*1.95)*22;
        forceX+=(target-e.node.x)*1.15;
      }else{
        forceX+=Math.sin(now*.88+e.group*.65)*26;
      }
      if(e.maneuver==='burst'){
        // A brief lateral dash, followed by several seconds of recovery.
        forceX+=e.maneuverDirection*(83+this.level*9);
      }else if(e.maneuver==='feint'){
        // Sell the original direction, then reverse for a short surprise.
        const side=e.maneuverLeft>.44?e.maneuverDirection:-e.maneuverDirection;
        forceX+=side*119;
      }else if(e.maneuver==='scatter'){
        // Temporarily open up the cluster when shots approach.
        const center=mates.length>1?
          mates.reduce((sum,m)=>sum+m.node.x,0)/mates.length:W/2;
        const sign=e.node.x===center?e.maneuverDirection:
          e.node.x<center?-1:1;
        forceX+=sign*70+Math.sin(now*3+e.phase)*17;
      }
      // Even the Classics react to approaching projectiles. Predict the
      // shot's path (shots travel upward), then make a small evasive move.
      // Avoidance is imperfect: aiming and moving still reward the player.
      if(e.mode!=='rage'){
        let nearby=0;
        for(const shot of this.shots){
          const distanceY=shot.obj.y-e.node.y;
          if(distanceY<=0||distanceY>155||nearby>=2)continue;
          const timeToReach=distanceY/Math.max(1,-shot.vy);
          const predictedX=shot.obj.x+shot.vx*timeToReach;
          const dx=e.node.x-predictedX;
          const threshold=e.boss?78:this.level===1?28:37;
          if(Math.abs(dx)>=threshold)continue;
          nearby++;
          const dodge=e.boss?185:this.level===1?46:50+this.level*13+this.aggression*1.8;
          // Consistent separation avoids oscillation when two shots flank the target.
          const side=dx===0?(e.turn>=0?1:-1):(dx<0?-1:1);
          forceX+=side*dodge*(1-Math.abs(dx)/threshold)*Math.min(1,distanceY/28);
        }
      }
      const speed=(cfg.speed+e.kind*3)*(1+Math.min(.32,e.rage*.055)+Math.min(.16,this.aggression*.018));
      const burst=e.boss&&Math.sin(now*.68)>0.65?2.45:1;
      const maxX=e.boss?92*burst:speed*2.1*
        (e.maneuver==='burst'?1.95:e.maneuver==='feint'?1.55:1);
      const sideSpeed=e.maneuver==='burst'?1.35:1;
      e.node.x+=Phaser.Math.Clamp((e.boss?0:e.vx)*sideSpeed+forceX,-maxX,maxX)*dt;
      const dive=e.mode==='dive'||e.mode==='rage';
      if(e.boss){
        // Flee upward from time to time; later make a dangerous charge at
        // the molars. A successful breach removes the entire defense.
        const charge=now>64&&((now-64)%40)<5;
        if(charge)e.node.y+=92*dt;
        else {
          const flee=(now%17)>11&&(now%17)<15;
          const destination=flee?183:283+Math.sin(now*.58)*43;
          e.node.y=Phaser.Math.Linear(e.node.y,destination,Math.min(1,dt*(flee?2.2:1.6)));
        }
      }else if(e.maneuver==='retreat'&&e.retreatLeft>0){
        // A real upward escape, never off-screen or beyond ~90 pixels.
        const rise=Math.min(e.retreatLeft,80*dt,Math.max(0,e.node.y-155));
        e.node.y-=rise;e.retreatLeft-=rise;
      }else{
        const speedPulse=e.maneuver==='burst'?1.16:1;
        e.node.y+=cfg.speed*(e.kind===3?1.18:.8)*(dive?1.45:1)*
          (1+Math.min(.2,e.rage*.045))*speedPulse*dt;
      }
      if(e.kind===3)e.node.angle=Math.sin(now*2+e.phase)*26;
      else if(e.kind===5)e.node.angle=Math.sin(now*1.4+e.phase)*10;
      const edge=e.boss?54:27;
      if(e.node.x<edge){e.node.x=edge;e.vx=Math.abs(e.vx);}
      if(e.node.x>W-edge){e.node.x=W-edge;e.vx=-Math.abs(e.vx);}
    }
  }
  private shoot(time:number){
    if(this.weapon===0){
      if(time-this.lastShot<200)return;this.lastShot=time;this.player.setScale(1,1.14);
      this.time.delayedCall(70,()=>{if(this.player.active)this.player.setScale(1)});
      this.tone(520,.095,.15,'triangle',this.player.x,this.player.y);
      this.noise(.045,.07,this.player.x,this.player.y-40);
      // Prick near the actual endodontic file tip (PLAYER_Y - 49), not its handle.
      // A forgiving contact radius makes the short-range tool viable.
      const tipY=this.player.y-40;
      if(this.toothInvader&&Phaser.Math.Distance.Between(
        this.toothInvader.node.x,this.toothInvader.node.y,this.player.x,tipY)<42)
        this.hitFriendlyTooth(1.7);
      for(const e of this.enemies)if(e.alive&&Phaser.Math.Distance.Between(e.node.x,e.node.y,this.player.x,tipY)<43)this.hit(e,12);
      return;
    }
    const interval=this.weapon===1?190:530;
    if(time-this.lastShot<interval)return;
    this.lastShot=time;
    const offsets=this.weapon===1?[-5,5]:[-9,9];
    offsets.forEach((offset,i)=>{
      const obj=this.add.circle(this.player.x+offset,this.player.y-42,this.weapon===1?3.5:5,this.weapon===1?0x9effe1:0xffa4a4);
      this.shots.push({obj,vx:(i===0?-1:1)*(this.weapon===1?12:18),vy:this.weapon===1?-425:-590,damage:this.weapon===1?.65:2.5});
    });
    if(this.weapon===1){
      // Sharper, audible air pulse, still gentle enough for rapid autofire.
      this.tone(760,.095,.14,'triangle',this.player.x,this.player.y-44);
      this.noise(.065,.085,this.player.x,this.player.y-44);
    }else{
      // Carpule: stronger punch plus a short mechanical air burst.
      this.tone(225,.21,.24,'sawtooth',this.player.x,this.player.y-44);
      this.noise(.09,.14,this.player.x,this.player.y-44);
    }
  }
  private splash(x:number,y:number,color:number,big=false){
    // Every kill gets a brief impact in the game world, but glass is only
    // dirtied occasionally for special hits (and always for the final boss).
    this.audioEngine?.implosion(x,y,big);
    this.tone(big?88:155,big?.36:.19,big?.20:.13,'sawtooth',x,y);
    this.noise(big?.32:.15,big?.15:.085,x,y);
    const count=big?45:14;
    for(let i=0;i<count;i++){
      const p=this.add.circle(x,y,Phaser.Math.Between(2,big?11:6),color,Math.random()*.25+.60);
      const angle=Math.random()*Math.PI*2,speed=Math.random()*(big?240:120)+25;
      this.particles.push({obj:p,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,ttl:.3+Math.random()*.55});
    }
    // A notable splat is intentionally rare; ordinary shots never coat the glass.
    const special=big||(this.level>=2&&Math.random()<(this.level===2?.07:.11));
    if(special)this.glass.trigger(x,y,color,big);
  }
  private hit(e:Enemy,damage:number){
    if(!e.alive)return;
    e.hp-=e.boss?damage*1.25:damage;
    if(e.boss){
      if(e.healthBar)this.drawBossHealth(e.healthBar,Math.max(0,e.hp/e.max));
      this.damageBoss(e);
    }
    if(e.hp>0){
      if(this.level>=4&&!e.boss){
        e.rage=Math.min(5,e.rage+1);e.mode='rage';e.decision=1.1;e.targetX=this.player.x;
      }
      if(!e.boss){
        e.node.setAlpha(.38+e.hp/e.max*.62);e.node.setScale(1.13);
        this.time.delayedCall(75,()=>{if(e.alive)e.node.setScale(1)});
      }else{
        // Hit feedback does not reset permanent damage-stage shrinkage.
        const resting=[1,.92,.82,.71,.61][e.damageStage||0];
        e.node.setAlpha(.70);
        this.time.delayedCall(95,()=>{if(e.alive)e.node.setAlpha(.98).setScale(resting)});
      }
      return;
    }
    e.alive=false;
    const x=e.node.x,y=e.node.y;
    this.splash(x,y,COLORS[e.kind],e.boss);
    if(e.boss){
      // A deliberately visible fragmentation finale before the result overlay.
      for(let i=0;i<32;i++)this.bossFragment(x+Phaser.Math.Between(-38,38),
        y+Phaser.Math.Between(-35,35),i%4===0?0xffc2dc:COLORS[e.kind],true);
      this.bossDefeated=true;
      this.bossDeathPending=true;
      this.time.delayedCall(850,()=>{this.bossDeathPending=false;});
    }
    e.node.destroy();this.cleared++;
    if(this.level===5&&!e.boss)this.escortKills++;
    this.score+=e.boss?1500:Math.round((e.kind+1)*25);
    if(this.timeInLevel-this.lastKillTime<2.1)this.hitsInRow++;else this.hitsInRow=1;
    this.lastKillTime=this.timeInLevel;
    if(this.hitsInRow>=3)this.aggression=Math.min(12,this.aggression+1.5);
    this.scoreLabel.setText('SCORE '+String(this.score).padStart(5,'0'));
    if(this.level===4&&!e.split&&Math.random()<.33&&this.cleared<LEVELS[this.level-1].quota){
      this.spawnEnemy(x-18,y,0,false,true,e.group);
      this.spawnEnemy(x+18,y,3,false,true,e.group);
    }
  }
  private persist(){
    this.saveData.lasts[this.level-1]=this.score;
    this.saveData.bests[this.level-1]=Math.max(this.saveData.bests[this.level-1],this.score);
    this.saveData.total=Math.max(this.saveData.total,this.score);
    try{localStorage.setItem(SAVE,JSON.stringify(this.saveData))}catch{}
  }
  private finish(success:boolean){
    if(this.ended)return;
    if(this.isPaused)this.setPaused(false);this.started=false;this.ended=true;
    if(success){this.saveData.unlocked=Math.max(this.saveData.unlocked,Math.min(5,this.level+1));
      [740,920,1120].forEach((v,i)=>this.time.delayedCall(i*145,()=>this.tone(v,.26,.10)));
    }else{this.tone(120,.6,.11,'sawtooth');this.noise(.45,.09);}
    this.persist();if(success)this.menu(this.level===5?'complete':'win');else this.outbreakScreen();
  }
  update(_time:number,delta:number){
    if(this.started&&!this.ended){
      const danger=this.integrity<44||this.level===5;
      if(danger&&this.soundtrack.currentCue!=='danger')this.soundtrack.setCue('danger');
      else if(!danger&&this.soundtrack.currentCue==='danger')this.soundtrack.setCue('play');
    }
    this.musicTick();
    this.background.update(delta/1000,{
      elapsed:this.timeInLevel,defense:this.integrity,
      playing:this.started&&!this.ended,
      danger:this.started&&this.integrity<40,
      audioEnergy:this.audioEngine?.getAtmosphereEnergy()??0,
      paused:this.isPaused
    });
    if(this.isPaused||!this.started||this.ended)return;
    const dt=Math.min(.04,delta/1000);this.clock+=delta;this.timeInLevel+=dt;
    if(this.toothRescueActive){
      // Cinematic finish: no new waves, breaches or player shots.
      this.updateToothDefense(dt);
      for(const p of this.particles){
        p.ttl-=dt;p.obj.x+=p.vx*dt;p.obj.y+=p.vy*dt;p.vy+=230*dt;
        p.obj.setAlpha(Math.max(0,p.ttl));if(p.ttl<=0)p.obj.destroy();
      }
      this.particles=this.particles.filter(p=>p.ttl>0);
      this.glass.update(dt);
      if(this.toothDefenseLeft<=0)this.completeToothRescue();
      return;
    }
    if(this.bossDeathPending){
      for(const p of this.particles){
        p.ttl-=dt;p.obj.x+=p.vx*dt;p.obj.y+=p.vy*dt;p.vy+=230*dt;
        p.obj.setAlpha(Math.max(0,p.ttl));if(p.ttl<=0)p.obj.destroy();
      }
      this.particles=this.particles.filter(p=>p.ttl>0);
      this.glass.update(dt);
      return;
    }
    const key=this.keyboard;
    if(key){
      if(key.left.isDown)this.targetX-=280*dt;if(key.right.isDown)this.targetX+=280*dt;
      if(Phaser.Input.Keyboard.JustDown(key.one))this.switchWeapon(0);
      if(Phaser.Input.Keyboard.JustDown(key.two))this.switchWeapon(1);
      if(Phaser.Input.Keyboard.JustDown(key.three))this.switchWeapon(2);}
    this.targetX=Phaser.Math.Clamp(this.targetX,18,W-18);
    this.player.x=Phaser.Math.Linear(this.player.x,this.targetX,Math.min(1,dt*13));
    const cfg=LEVELS[this.level-1];
    this.aggression=Math.max(0,this.aggression-dt*.24);
    if(this.level===5){
      if(this.spawned===0&&this.timeInLevel>.6){
        this.spawnEnemy(W/2,182,2,true);this.spawned=1;
      }
      // Eight escorts must actually be neutralized, even after the boss dies.
      // Missed escorts are replaced, but each breach costs defense integrity.
      if(this.spawned===1&&this.escortKills<this.escortTarget&&
         this.timeInLevel-this.lastVolley>10){
        const escorts=this.enemies.filter(e=>e.alive&&!e.boss).length;
        if(escorts<2){
          const gid=this.groupSerial++;
          const count=Math.min(1,2-escorts);
          for(let i=0;i<count;i++)
            this.spawnEnemy(Phaser.Math.Between(105,W-105),168,Math.random()<.5?3:4,false,true,gid);
          this.escortSpawned+=count;
        }
        this.lastVolley=this.timeInLevel;
      }
    }else if(this.cleared<cfg.quota&&this.spawned<cfg.quota+this.missed&&
      // Cap live population, not just total spawns: the slower intelligent
      // invaders otherwise accumulate and make levels 3-4 feel hectic.
      (this.level<3||this.enemies.filter(e=>e.alive&&!e.boss).length<
        (this.level===3?5:6))&&
      this.timeInLevel-this.lastSpawn>(this.spawned===0?.65:cfg.spawn*(this.level>=3?4.1:3.5))){
      this.spawnGroup();
    }
    // Shooting is allowed ONLY while the weapon is actively controlled:
    // finger/mouse held in the field, or arrow / A-D key held.
    const holdingPointer=this.activeControlPointerId!==null&&
      this.input.manager.pointers.some(p=>p.id===this.activeControlPointerId&&p.isDown);
    const movingWithKeys=Boolean(key&&(key.left.isDown||key.right.isDown));
    if(holdingPointer||movingWithKeys)this.shoot(this.clock);
    this.steerEnemies(dt);
    this.updateToothInvader(dt);
    if(this.toothRescueActive){
      // The visitor may have touched the teeth during THIS frame:
      // immediately enter the scripted rescue, before checking breaches.
      this.updateToothDefense(dt);
      this.glass.update(dt);
      return;
    }
    this.updateToothDefense(dt);
    // One subtle moving source at a time; music always remains dominant.
    if(!this.muted&&this.timeInLevel-this.lastSpatialMovement>(this.level===5?2.8:4.7)){
      const boss=this.enemies.find(e=>e.alive&&e.boss);
      const moving=boss??this.enemies.find(e=>e.alive&&e.node.y<475);
      if(moving)this.audioEngine?.movement(moving.node.x,moving.node.y,moving.boss);
      this.lastSpatialMovement=this.timeInLevel;
    }
    for(const e of this.enemies){
      if(!e.alive)continue;
      if(e.node.y>MOLAR_IMPACT_Y){const impactX=e.node.x;e.alive=false;e.node.destroy();if(this.level!==5||e.boss)this.missed++;
        this.strikeTooth(impactX,e.boss);
        this.integrity=Math.max(0,this.integrity-(e.boss?100:Math.ceil(100/12)));
        this.meter.width=this.integrity*3.5;this.meter.setFillStyle(this.integrity>40?0x6aebb0:0xff7489);
        this.cameras.main.shake(100,.007);this.tone(115,.28,.16,'sawtooth',impactX,MOLAR_IMPACT_Y);
        if(e.boss){
          // Give the tooth-shattering effect time to play before OUTBREAK.
          this.bossDeathPending=true;
          this.time.delayedCall(780,()=>{
            if(this.bossDeathPending){this.bossDeathPending=false;this.finish(false);}
          });
          return;
        }
        if(this.integrity<=0){this.finish(false);return;}
      }
    }
    for(const s of this.shots){
      s.obj.y+=s.vy*dt;s.obj.x+=s.vx*dt;
      if(s.obj.y<112||s.obj.x<-8||s.obj.x>W+8){s.obj.destroy();continue;}
      // Intercept the special, non-hostile visitor before normal collisions.
      const visitor=this.toothInvader;
      if(visitor&&Phaser.Math.Distance.Between(s.obj.x,s.obj.y,
          visitor.node.x,visitor.node.y)<23){
        this.hitFriendlyTooth(s.damage===2.5?1.7:.55);s.obj.destroy();continue;
      }
      for(const e of this.enemies){if(!e.alive)continue;
        if(Phaser.Math.Distance.Between(s.obj.x,s.obj.y,e.node.x,e.node.y)<(e.boss?54:19)){
          this.hit(e,s.damage);s.obj.destroy();break;
        }
      }
    }
    for(const p of this.particles){p.ttl-=dt;p.obj.x+=p.vx*dt;p.obj.y+=p.vy*dt;p.vy+=230*dt;p.obj.setAlpha(Math.max(0,p.ttl));if(p.ttl<=0)p.obj.destroy();}
    this.glass.update(dt);
    this.enemies=this.enemies.filter(e=>e.alive);
    this.shots=this.shots.filter(s=>s.obj.active);
    this.particles=this.particles.filter(p=>p.ttl>0);
    const neutralized=this.cleared;
    if(this.level===5){
      this.progressLabel.setText((this.bossDefeated?'BOSS DEFEATED':'BOSS ACTIVE')+
        ' · '+this.escortKills+'/'+this.escortTarget+' INVADERS');
      if(this.bossDefeated&&this.escortKills>=this.escortTarget&&
         !this.enemies.some(e=>e.alive)){this.finish(true);return;}
    }else{
      this.progressLabel.setText(neutralized+' / '+cfg.quota+' INVADERS RESOLVED');
      if(this.cleared>=cfg.quota){this.finish(true);return;}
    }
  }
}
new Phaser.Game({type:Phaser.AUTO,parent:'game',backgroundColor:'#07101f',
  // Phaser 3.90 does not support a renderer resolution multiplier. On
  // desktop the parent is capped at native canvas size to avoid blurry
  // upscaling; mobile keeps its responsive full-height canvas.
  scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH,
    expandParent:false,width:W,height:H},
  scene:[Game],render:{antialias:true,antialiasGL:true,pixelArt:false},
  input:{activePointers:3}});
