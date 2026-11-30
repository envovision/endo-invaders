import Phaser from 'phaser';
import './style.css';

const W=390, H=780;
const COLORS=[0x92f6e5,0xf3b568,0xd3a0ff];
const LEVELS=[
 {name:'THE CLASSICS',tag:'Rows of bacteria. Learn the ropes.',quota:12,spawn:1.75,speed:30,integrity:100},
 {name:'BREAK FORMATION',tag:'They refuse to stay in formation.',quota:18,spawn:1.32,speed:45,integrity:100},
 {name:'CLUSTER ATTACK',tag:'Spirochetes and viruses swarm.',quota:22,spawn:1.08,speed:51,integrity:100},
 {name:'MUTATIONS',tag:'A damaged invader may divide.',quota:24,spawn:.92,speed:62,integrity:100},
 {name:'THE OUTBREAK',tag:'A massive invader takes command.',quota:1,spawn:1.0,speed:42,integrity:100}
] as const;
const SAVE='endo-invaders-progress-v1';
type Enemy={node:Phaser.GameObjects.Container;hp:number;max:number;kind:number;vx:number;vy:number;phase:number;alive:boolean;boss:boolean;split:boolean};
type Shot={obj:Phaser.GameObjects.Arc;vy:number;vx:number;damage:number};
type Particle={obj:Phaser.GameObjects.Arc;vx:number;vy:number;ttl:number};
type Drip={obj:Phaser.GameObjects.Graphics;ttl:number;speed:number;max:number};
type Save={unlocked:number;bests:number[];total:number};
function loadSave():Save{try{const raw=localStorage.getItem(SAVE);if(raw){const v=JSON.parse(raw) as Save;return {unlocked:Math.min(5,Math.max(1,v.unlocked||1)),bests:Array.from({length:5},(_,i)=>Number(v.bests?.[i])||0),total:v.total||0};}}catch{}return {unlocked:1,bests:[0,0,0,0,0],total:0};}
class Game extends Phaser.Scene{
  private enemies:Enemy[]=[];private shots:Shot[]=[];private particles:Particle[]=[];private drips:Drip[]=[];
  private player!:Phaser.GameObjects.Container;private pen!:Phaser.GameObjects.Graphics;private scoreLabel!:Phaser.GameObjects.Text;
  private header!:Phaser.GameObjects.Text;private meter!:Phaser.GameObjects.Rectangle;private progressLabel!:Phaser.GameObjects.Text;
  private weaponLabel!:Phaser.GameObjects.Text;private soundLabel!:Phaser.GameObjects.Text;
  private buttons:Phaser.GameObjects.Rectangle[]=[];private overlay!:Phaser.GameObjects.Container;
  private keyboard?:{left:Phaser.Input.Keyboard.Key;right:Phaser.Input.Keyboard.Key;one:Phaser.Input.Keyboard.Key;two:Phaser.Input.Keyboard.Key;three:Phaser.Input.Keyboard.Key};
  private saveData:Save=loadSave();private level=1;private score=0;private integrity=100;
  private started=false;private ended=false;private weapon=1;private spawned=0;private cleared=0;private missed=0;private lastSpawn=0;private lastShot=0;
  private timeInLevel=0;private clock=0;private lastBeat=0;private targetX=W/2;
  private audio?:AudioContext;private muted=false;private musicTime=0;private musicStep=0;private musicMode='menu';private bassGain=.065;
  constructor(){super('Game');}
  private text(x:number,y:number,value:string,size=14,color='#e5f7ff'){
    const t=this.add.text(x,y,value,{fontFamily:'Arial, sans-serif',fontSize:size+'px',fontStyle:'bold',color});
    t.setResolution(3);return t;
  }
  create(){
    this.cameras.main.setBackgroundColor('#07101f');
    for(let i=0;i<75;i++)this.add.circle(Math.random()*W,Math.random()*H,Math.random()*1.5+.4,0x44658c,Math.random()*.45+.1);
    this.text(W/2,24,'ENDO INVADERS',25,'#9bffe6').setOrigin(.5);
    this.text(W/2,49,'BY ENVOVISION',11,'#aac8df').setOrigin(.5);
    this.scoreLabel=this.text(16,78,'SCORE 00000',14);
    this.header=this.text(W-16,78,'LEVEL 1/5',14).setOrigin(1,0);
    this.add.rectangle(W/2,107,354,12,0x21364f).setStrokeStyle(1,0x63849e);
    this.meter=this.add.rectangle(20,107,350,8,0x6aebb0).setOrigin(0,.5);
    this.text(20,121,'DEFENSE',11,'#a8c6df');
    this.soundLabel=this.text(W-17,120,'SOUND ON ♪',12,'#9bffe6').setOrigin(1,0).setInteractive({useHandCursor:true});
    this.soundLabel.on('pointerdown',()=>{this.muted=!this.muted;this.soundLabel.setText(this.muted?'SOUND OFF':'SOUND ON ♪');if(!this.muted){this.audioTest();this.musicTime=0;} });
    this.progressLabel=this.text(W/2,146,'0 / 12 NEUTRALIZED',12,'#c9dded').setOrigin(.5);
    this.add.rectangle(W/2,684,W-25,1,0x526680);
    this.pen=this.add.graphics();this.player=this.add.container(W/2,628,[this.pen]);
    [0,1,2].forEach((i)=>{
      const x=75+i*120;
      const bg=this.add.rectangle(x,722,112,65,0x182940).setStrokeStyle(2,0x527a95).setInteractive({useHandCursor:true});
      this.buttons.push(bg);bg.on('pointerdown',()=>this.switchWeapon(i));
      this.text(x,708,['1 · ENDO FILE','2 · AIR','3 · CARPULE'][i],12).setOrigin(.5);
      this.text(x,736,['CLOSE COMBAT','TWIN SPRAY','DOUBLE SHOT'][i],11,'#e1efff').setOrigin(.5);
    });
    this.weaponLabel=this.text(W/2,662,'AIR · TWIN SPRAY',13,'#9bffe6').setOrigin(.5);
    this.text(W/2,769,'DRAG TO MOVE · TAP A WEAPON BELOW',10,'#afc6db').setOrigin(.5);
    this.input.on('pointermove',(p:Phaser.Input.Pointer)=>{if(this.started&&!this.ended&&p.isDown&&p.y<683)this.targetX=Phaser.Math.Clamp(p.x,20,W-20);});
    this.input.on('pointerdown',(p:Phaser.Input.Pointer)=>{this.initAudio();if(this.started&&!this.ended&&p.y<683)this.targetX=Phaser.Math.Clamp(p.x,20,W-20);});
    if(this.input.keyboard)this.keyboard=this.input.keyboard.addKeys({left:'A',right:'D',one:'ONE',two:'TWO',three:'THREE'}) as typeof this.keyboard;
    this.overlay=this.add.container(0,0).setDepth(100);
    this.drawWeapon();this.menu('welcome');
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
  private initAudio(){try{if(!this.audio)this.audio=new AudioContext();if(this.audio.state==='suspended')void this.audio.resume();}catch{}}
  private tone(freq:number,dur:number,volume=.05,type:OscillatorType='square'){
    if(this.muted||!this.audio)return;
    const c=this.audio,o=c.createOscillator(),v=c.createGain(),now=c.currentTime;
    o.type=type;o.frequency.setValueAtTime(freq,now);
    o.frequency.exponentialRampToValueAtTime(Math.max(45,freq*.45),now+dur);
    v.gain.setValueAtTime(.0001,now);v.gain.exponentialRampToValueAtTime(Math.max(.003,volume),now+.008);
    v.gain.exponentialRampToValueAtTime(.0001,now+dur);
    o.connect(v);v.connect(c.destination);o.start(now);o.stop(now+dur+.02);
  }
  private noise(dur=.15,volume=.035){
    if(this.muted||!this.audio)return;
    const c=this.audio;const len=Math.ceil(c.sampleRate*dur),buffer=c.createBuffer(1,len,c.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*(1-i/len);
    const src=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1650;
    src.buffer=buffer;gain.gain.value=volume;src.connect(filter);filter.connect(gain);gain.connect(c.destination);src.start();
  }
  private audioTest(){
    this.initAudio();this.muted=false;this.soundLabel.setText('SOUND ON ♪');
    if(!this.audio)return;
    const t=this.audio.currentTime+.04;
    // The preview plays the game's actual opening phrase, rather than a diagnostic beep.
    [392,494,587,523,659,587,494,392].forEach((n,i)=>this.instrument(n,.19,t+i*.17,.095,'clarinet'));
    this.instrument(98,1.0,t,.10,'bass');
    this.instrument(146.83,.38,t+.68,.065,'piano');
  }
  // An original cartoon-arcade score: syncopated lead, jaunty bass, short piano
  // stabs, brushed percussion and occasional playful pitch bends.
  // This is an independently composed theme, not a reconstruction of other game music.
  private instrument(freq:number,dur:number,when:number,vol:number,voice:'clarinet'|'piano'|'bass'|'pluck'|'brass'='clarinet'){
    if(this.muted||!this.audio||this.audio.state!=='running')return;
    const ctx=this.audio;
    const osc=ctx.createOscillator(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
    const low=voice==='bass',perc=voice==='piano'||voice==='pluck';
    osc.type=voice==='clarinet'?'square':voice==='bass'?'sine':voice==='brass'?'sawtooth':'triangle';
    filter.type='lowpass';filter.frequency.value=low?500:voice==='clarinet'?1700:voice==='brass'?1100:2800;
    filter.Q.value=voice==='clarinet'?1.1:.4;
    osc.frequency.setValueAtTime(freq,when);
    if(voice==='brass'){osc.frequency.setValueAtTime(freq*.93,when);osc.frequency.exponentialRampToValueAtTime(freq,when+.055);}
    if(voice==='pluck')osc.frequency.exponentialRampToValueAtTime(freq*.985,when+dur);
    const attack=perc?.006:low?.012:.035;
    const peak=Math.max(.001,vol);
    gain.gain.setValueAtTime(.0001,when);
    gain.gain.exponentialRampToValueAtTime(peak,when+attack);
    if(perc)gain.gain.exponentialRampToValueAtTime(peak*.23,when+Math.min(.11,dur*.55));
    else gain.gain.setValueAtTime(peak*.65,when+Math.max(attack+.001,dur*.6));
    gain.gain.exponentialRampToValueAtTime(.0001,when+dur);
    osc.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
    osc.start(when);osc.stop(when+dur+.03);
  }
  private percussion(when:number,accent=false,dark=false){
    if(this.muted||!this.audio||this.audio.state!=='running')return;
    const ctx=this.audio,len=Math.floor(ctx.sampleRate*.095);
    const buffer=ctx.createBuffer(1,len,ctx.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.4);
    const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
    src.buffer=buffer;f.type=dark?'lowpass':'highpass';f.frequency.value=dark?580:accent?1400:3500;
    g.gain.value=dark?.035:accent?.024:.012;
    src.connect(f);f.connect(g);g.connect(ctx.destination);src.start(when);
  }
  private musicTick(){
    if(!this.audio||this.audio.state!=='running'||this.muted)return;
    const danger=this.started&&(this.integrity<44||this.level===5);
    const mode=danger?'danger':this.started?'play':'menu';
    if(this.musicMode!==mode){
      this.musicMode=mode;this.musicStep=0;this.musicTime=this.audio.currentTime+.05;
    }
    const now=this.audio.currentTime;
    if(this.musicTime<now-.2)this.musicTime=now+.04;
    // Bright 6/8 swing in menu and standard play; slower half-time motif in outbreak.
    const bpm=mode==='danger'?84:mode==='play'?132:116;
    const stepDuration=60/bpm/2;
    // 32-note theme with rests, leaps, and an answer phrase.
    const cheerful=[392,494,587,0,659,587,523,494,440,523,659,587,523,440,392,0,
       494,587,698,659,587,523,494,0,392,440,523,587,494,440,392,0];
    const ominous=[196,0,233,196,0,175,164,0,196,0,220,185,175,0,146,0,
       164,196,233,0,220,196,175,0,155,0,146,138,0,130,0,0];
    const bass=mode==='danger'?[65.41,58.27,55,49]:[98,110,87.31,98];
    const harmonies=mode==='danger'?
      [[196,233.08],[174.61,220],[164.81,196],[146.83,185]]:
      [[196,246.94,293.66],[220,261.63,329.63],[174.61,220,261.63],[196,246.94,293.66]];
    while(this.musicTime<now+.22){
      const step=this.musicStep%32,bar=Math.floor(step/8),time=this.musicTime;
      const note=(mode==='danger'?ominous:cheerful)[step];
      // A tiny rhythmic offset produces a human, cartoon-like bounce.
      const swung=step%2===1?stepDuration*.16:0;
      if(note)this.instrument(note,stepDuration*(mode==='danger'?1.35:1.04),time+swung,
        mode==='danger'?.06:.052,mode==='danger'?'brass':'clarinet');
      if(step%8===0){
        this.instrument(bass[bar],stepDuration*5.7,time,mode==='danger'?.15:.095,'bass');
        for(const [i,pitch] of harmonies[bar].entries())
          this.instrument(pitch,stepDuration*(mode==='danger'?4:2.1),time+i*.011,
            mode==='danger'?.019:.022,'piano');
      }
      if(step%8===4){
        this.instrument(bass[bar]*2,stepDuration*1.6,time,.065,'pluck');
      }
      if(mode!=='danger'&&(step%8===3||step%8===7)){
        this.instrument([783.99,880,698.46,783.99][bar],stepDuration*.6,time,.024,'pluck');
      }
      if(step%2===0)this.percussion(time,step%4===0,mode==='danger');
      this.musicStep++;
      this.musicTime+=stepDuration;
    }
  }
  private clearOverlay(){this.overlay.removeAll(true);this.overlay.setVisible(true);}
  private button(y:number,label:string,callback:()=>void,width=260){
    const bg=this.add.rectangle(W/2,y,width,49,0x35d7b4).setStrokeStyle(2,0xd1fff3).setInteractive({useHandCursor:true});
    const tx=this.text(W/2,y,label,16,'#061b27').setOrigin(.5);this.overlay.add([bg,tx]);bg.on('pointerdown',()=>{this.initAudio();this.tone(650,.13,.09);callback();});return bg;
  }
  private menu(mode:'welcome'|'win'|'lose'|'complete'){
    this.clearOverlay();
    const dim=this.add.rectangle(W/2,H/2,W,H,0x081322,.97);this.overlay.add(dim);
    const halo=this.add.circle(W/2,194,111,0x1d9e93,.10).setStrokeStyle(1,0x77f6d5,.33);
    const outer=this.add.circle(W/2,194,83,0x37b8bd,.06).setStrokeStyle(2,0x42d8c6,.35);
    this.overlay.add([halo,outer]);
    const title=this.text(W/2,145,mode==='win'?'LEVEL CLEARED':mode==='lose'?'OUTBREAK':mode==='complete'?'MISSION COMPLETE':'ENDO INVADERS',mode==='welcome'?30:25,'#a4ffe9').setOrigin(.5);
    const subtitle=this.text(W/2,193,mode==='welcome'?"THEY DON'T PLAY BY THE RULES":mode==='lose'?'THE COLONY BROKE THROUGH':mode==='win'?'THE COLONY RETREATS':'YOU DEFENDED THEM ALL',14,mode==='lose'?'#ff9da7':'#ffc889').setOrigin(.5);
    const levelInfo=this.text(W/2,231,mode==='welcome'?'5 WORLDS · 3 WEAPONS · ONE LAST DEFENSE':('LEVEL '+this.level+'  ·  SCORE '+this.score),12,'#e3f3ff').setOrigin(.5);
    this.overlay.add([title,subtitle,levelInfo]);
    // Microbe illustration makes the menus feel like a modern arcade world, rather than a plain form.
    const bugs=[{x:79,y:197,c:0x91f5de,r:11},{x:309,y:201,c:0xffbb79,r:15},{x:302,y:143,c:0xd9abff,r:7}];
    bugs.forEach(b=>{const ring=this.add.circle(b.x,b.y,b.r+6,b.c,.11).setStrokeStyle(2,b.c,.7);
      const core=this.add.circle(b.x,b.y,b.r,b.c,.95);const eye=this.add.circle(b.x-2,b.y-2,2,0x10243b);
      this.overlay.add([ring,core,eye]);
      this.tweens.add({targets:[ring,core,eye],y:'-=8',duration:850+b.r*23,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
    });
    this.overlay.add(this.text(W/2,277,'CHOOSE YOUR LEVEL',16,'#a4ffe9').setOrigin(.5));
    const descriptions=['Classic patterns','Fast divers','Swarming clusters','Unpredictable mutants','Boss encounter'];
    LEVELS.forEach((lvl,i)=>{
      const y=320+i*57,open=i<this.saveData.unlocked;
      const bg=this.add.rectangle(W/2,y,334,51,open?0x24465a:0x14283a).setStrokeStyle(1,open?0x65d8c3:0x3c566c);
      const name=this.text(44,y-9,String(i+1).padStart(2,'0')+'  '+lvl.name,15,open?'#f1ffff':'#8c9fb4');
      const detail=this.text(88,y+10,open?'BEST '+this.saveData.bests[i]+'  ·  '+descriptions[i]:'LOCKED · '+descriptions[i],11,open?'#b9d8e7':'#8497ab');
      this.overlay.add([bg,name,detail]);
      if(open){bg.setInteractive({useHandCursor:true});bg.on('pointerdown',()=>{this.initAudio();this.startLevel(i+1)});}
    });
    if(mode==='win'&&this.level<5)this.button(631,'NEXT LEVEL  →',()=>this.startLevel(this.level+1),295);
    else if(mode==='lose')this.button(631,'TRY AGAIN',()=>this.startLevel(this.level),295);
    else if(mode==='complete')this.button(631,'PLAY AGAIN',()=>this.startLevel(1),295);
    else this.button(631,'START LEVEL 1',()=>this.startLevel(1),295);
    const soundBg=this.add.rectangle(W/2,691,234,43,0x263e53).setStrokeStyle(1,0x89c7cf).setInteractive({useHandCursor:true});
    const soundTx=this.text(W/2,691,'♪  PLAY SOUND PREVIEW',13,'#e8ffff').setOrigin(.5);
    this.overlay.add([soundBg,soundTx]);soundBg.on('pointerdown',()=>this.audioTest());
    this.overlay.add(this.text(W/2,749,'PROGRESS SAVED ON THIS DEVICE',10,'#aec7d8').setOrigin(.5));
    this.tweens.add({targets:halo,scale:1.13,alpha:.4,duration:1800,yoyo:true,repeat:-1});
    this.musicMode='menu';this.musicStep=0;
  }
  private clearWorld(){
    this.enemies.forEach(e=>e.node.destroy());this.shots.forEach(s=>s.obj.destroy());this.particles.forEach(p=>p.obj.destroy());this.drips.forEach(d=>d.obj.destroy());
    this.enemies=[];this.shots=[];this.particles=[];this.drips=[];
  }
  private startLevel(n:number){
    this.clearWorld();this.level=n;this.score=0;this.integrity=LEVELS[n-1].integrity;this.spawned=0;this.cleared=0;this.missed=0;
    this.timeInLevel=0;this.clock=0;this.lastSpawn=0;this.lastShot=0;this.ended=false;this.started=true;this.targetX=W/2;this.player.x=W/2;
    this.overlay.setVisible(false);this.meter.width=350;this.meter.setFillStyle(0x6aebb0);
    this.header.setText('LEVEL '+n+'/5');this.scoreLabel.setText('SCORE 00000');this.progressLabel.setText('0 / '+LEVELS[n-1].quota+' NEUTRALIZED');
    this.switchWeapon(1);this.tone(730,.25,.085);this.musicMode='play';this.musicStep=0;
  }
  private switchWeapon(n:number){
    this.weapon=n;this.drawWeapon();
    this.weaponLabel.setText(['ENDO FILE · DIRECT HIT','AIR · TWIN SPRAY','CARPULE · DOUBLE SHOT'][n]);
    this.buttons.forEach((b,i)=>b.setStrokeStyle(i===n?3:2,i===n?0x9bffe6:0x527a95));
    this.tone(390+n*135,.10,.043,'triangle');
  }
  private spawnEnemy(x?:number,y=166,kind?:number,boss=false,split=false){
    const k=kind??Phaser.Math.Between(0,2),cfg=LEVELS[this.level-1];
    const px=x??Phaser.Math.Between(36,W-36),r=boss?42:k===1?17:14,color=COLORS[k];
    const parts:Phaser.GameObjects.GameObject[]=[this.add.circle(0,0,r,color).setStrokeStyle(boss?4:2,0xffffff,.65)];
    for(let i=0;i<(boss?10:6);i++){const a=i*Math.PI*2/(boss?10:6);parts.push(this.add.circle(Math.cos(a)*(r+5),Math.sin(a)*(r+5),boss?7:3,color));}
    parts.push(this.add.circle(-r*.34,-3,boss?7:3,0x17263b),this.add.circle(r*.34,-3,boss?7:3,0x17263b));
    const node=this.add.container(px,y,parts);const hp=boss?85:k===2?4:k===1?3:2;
    this.enemies.push({node,hp,max:hp,kind:k,vx:(Math.random()<.5?-1:1)*(cfg.speed+(this.level===1?4:k*5)),vy:boss?22:cfg.speed,phase:Math.random()*6.2,alive:true,boss,split});
  }
  private shoot(time:number){
    if(this.weapon===0){
      if(time-this.lastShot<200)return;this.lastShot=time;this.player.setScale(1,1.14);
      this.time.delayedCall(70,()=>{if(this.player.active)this.player.setScale(1)});
      this.tone(460,.05,.05,'triangle');
      for(const e of this.enemies)if(e.alive&&Phaser.Math.Distance.Between(e.node.x,e.node.y,this.player.x,this.player.y)<72)this.hit(e,12);
      return;
    }
    const interval=this.weapon===1?190:530;
    if(time-this.lastShot<interval)return;
    this.lastShot=time;
    const offsets=[-9,9];
    offsets.forEach((offset,i)=>{
      const obj=this.add.circle(this.player.x+offset,this.player.y-42,this.weapon===1?3.5:5,this.weapon===1?0x9effe1:0xffa4a4);
      this.shots.push({obj,vx:(i===0?-1:1)*(this.weapon===1?36:24),vy:this.weapon===1?-565:-785,damage:this.weapon===1?.65:2.5});
    });
    this.tone(this.weapon===1?540:170,this.weapon===1?.06:.17,this.weapon===1?.043:.12,this.weapon===1?'triangle':'sawtooth');
    if(this.weapon===2)this.noise(.045,.018);
  }
  private splash(x:number,y:number,color:number,big=false){
    this.tone(big?95:140,.24,big?.11:.075,'sawtooth');this.noise(big?.32:.13,big?.10:.042);
    const n=big?76:36;
    for(let i=0;i<n;i++){
      const p=this.add.circle(x,y,Phaser.Math.Between(3,big?13:8),color,Math.random()*.25+.58);
      const a=Math.random()*Math.PI*2,s=Math.random()*(big?270:170)+35;
      this.particles.push({obj:p,vx:Math.cos(a)*s,vy:Math.sin(a)*s,ttl:.55+Math.random()*.7});
    }
    // Translucent slime on the game glass, slowly dripping down the viewport.
    if(this.level>=1||big){
      const count=big?15:Math.min(10,3+this.level);
      for(let i=0;i<count;i++){
        const sx=Phaser.Math.Clamp(x+Phaser.Math.Between(-65,65),12,W-12);
        const yy=Phaser.Math.Clamp(y+Phaser.Math.Between(-22,30),163,620);
        const length=Phaser.Math.Between(55,big?205:140);
        const g=this.add.graphics().setDepth(65);
        const width=Phaser.Math.Between(24,big?65:46),tail=Phaser.Math.Between(7,15);
        g.fillStyle(color,big?.65:.47);g.fillEllipse(sx,yy,width,Phaser.Math.Between(18,30));
        g.fillRoundedRect(sx-tail/2,yy,tail,length,tail/2);g.fillCircle(sx,yy+length,tail/2+3);
        g.lineStyle(2,0xffffff,.34);g.strokeEllipse(sx,yy,width*.75,12);
        this.drips.push({obj:g,ttl:big?8:6.4,max:big?8:6.4,speed:big?34:24});
      }
    }
  }
  private hit(e:Enemy,damage:number){
    if(!e.alive)return;e.hp-=damage;
    if(e.hp>0){e.node.setAlpha(.38+e.hp/e.max*.62);e.node.setScale(1.13);
      this.time.delayedCall(75,()=>{if(e.alive)e.node.setScale(1)});return;}
    e.alive=false;const x=e.node.x,y=e.node.y;this.splash(x,y,COLORS[e.kind],e.boss);
    e.node.destroy();this.cleared++;this.score+=e.boss?1500:Math.round((e.kind+1)*25);
    this.scoreLabel.setText('SCORE '+String(this.score).padStart(5,'0'));
    if(this.level===4&&!e.split&&Math.random()<.22){this.spawnEnemy(x-20,y,0,false,true);this.spawnEnemy(x+20,y,0,false,true);}
  }
  private persist(){
    this.saveData.bests[this.level-1]=Math.max(this.saveData.bests[this.level-1],this.score);
    this.saveData.total=Math.max(this.saveData.total,this.score);
    try{localStorage.setItem(SAVE,JSON.stringify(this.saveData))}catch{}
  }
  private finish(success:boolean){
    if(this.ended)return;this.started=false;this.ended=true;
    if(success){this.saveData.unlocked=Math.max(this.saveData.unlocked,Math.min(5,this.level+1));
      [740,920,1120].forEach((v,i)=>this.time.delayedCall(i*145,()=>this.tone(v,.26,.10)));
    }else{this.tone(120,.6,.11,'sawtooth');this.noise(.45,.09);}
    this.persist();this.menu(success?(this.level===5?'complete':'win'):'lose');
  }
  update(_time:number,delta:number){
    this.musicTick();
    if(!this.started||this.ended)return;
    const dt=Math.min(.04,delta/1000);this.clock+=delta;this.timeInLevel+=dt;
    const key=this.keyboard;
    if(key){if(key.left.isDown)this.targetX-=280*dt;if(key.right.isDown)this.targetX+=280*dt;
      if(Phaser.Input.Keyboard.JustDown(key.one))this.switchWeapon(0);
      if(Phaser.Input.Keyboard.JustDown(key.two))this.switchWeapon(1);
      if(Phaser.Input.Keyboard.JustDown(key.three))this.switchWeapon(2);}
    this.targetX=Phaser.Math.Clamp(this.targetX,18,W-18);
    this.player.x=Phaser.Math.Linear(this.player.x,this.targetX,Math.min(1,dt*13));
    const cfg=LEVELS[this.level-1];
    if(this.cleared<cfg.quota && this.spawned<cfg.quota+this.missed && this.timeInLevel-this.lastSpawn>cfg.spawn){
      if(this.level===5){this.spawnEnemy(W/2,190,2,true);}
      else{const x=this.level===1?55+(this.spawned%5)*69:undefined;
        this.spawnEnemy(x,162,undefined,false);}
      this.spawned++;this.lastSpawn=this.timeInLevel;
    }
    this.shoot(this.clock);
    for(const e of this.enemies){
      if(!e.alive)continue;
      e.phase+=dt;
      const movement=this.level===1?0:Math.sin(e.phase*(this.level>=3?4.6:2.5))*((this.level>=3)?32:17)*dt;
      const group=this.level>=3?Math.sin(this.timeInLevel*1.6)*23*dt:0;
      e.node.x+=e.vx*dt+movement+group;e.node.y+=e.vy*dt;
      if(e.node.x<e.node.width/2+10||e.node.x>W-e.node.width/2-10)e.vx*=-1;
      if(this.level>=2&&!e.boss&&e.phase>5&&Math.random()<.004*this.level)e.vy+=Math.min(12,this.level*3);
      if(e.node.y>657){e.alive=false;e.node.destroy();this.missed++;
        this.integrity=Math.max(0,this.integrity-(e.boss?100:this.level===1?6:11));
        this.meter.width=this.integrity*3.5;this.meter.setFillStyle(this.integrity>40?0x6aebb0:0xff7489);
        this.cameras.main.shake(100,.007);this.tone(110,.25,.09,'sawtooth');
        if(this.integrity<=0){this.finish(false);return;}
      }
    }
    for(const s of this.shots){
      s.obj.y+=s.vy*dt;s.obj.x+=s.vx*dt;
      if(s.obj.y<152||s.obj.x<-8||s.obj.x>W+8){s.obj.destroy();continue;}
      for(const e of this.enemies){if(!e.alive)continue;
        if(Phaser.Math.Distance.Between(s.obj.x,s.obj.y,e.node.x,e.node.y)<(e.boss?42:19)){
          this.hit(e,s.damage);s.obj.destroy();break;
        }
      }
    }
    for(const p of this.particles){p.ttl-=dt;p.obj.x+=p.vx*dt;p.obj.y+=p.vy*dt;p.vy+=230*dt;p.obj.setAlpha(Math.max(0,p.ttl));if(p.ttl<=0)p.obj.destroy();}
    for(const d of this.drips){d.ttl-=dt;d.obj.y+=d.speed*dt;d.obj.setAlpha(Math.max(0,Math.min(1,d.ttl/2, d.max-d.ttl)));if(d.ttl<=0)d.obj.destroy();}
    this.enemies=this.enemies.filter(e=>e.alive);
    this.shots=this.shots.filter(s=>s.obj.active);
    this.particles=this.particles.filter(p=>p.ttl>0);
    this.drips=this.drips.filter(d=>d.ttl>0);
    const neutralized=this.cleared;
    this.progressLabel.setText(neutralized+' / '+cfg.quota+' INVADERS RESOLVED');
    if(this.cleared>=cfg.quota){this.finish(true);return;}
    if(this.level>=3&&this.timeInLevel-this.lastBeat>1.3){this.lastBeat=this.timeInLevel;this.tone(120+(this.level*20),.07,.025,'sine');}
  }
}
new Phaser.Game({type:Phaser.AUTO,parent:'game',backgroundColor:'#07101f',scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH,width:W,height:H},scene:[Game],render:{antialias:true,pixelArt:false},input:{activePointers:3}});
