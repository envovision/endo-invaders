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
type Drip={obj:Phaser.GameObjects.Graphics;ttl:number;speed:number};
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
  private audio?:AudioContext;private muted=false;
  constructor(){super('Game');}
  private text(x:number,y:number,value:string,size=14,color='#e5f7ff'){
    const t=this.add.text(x,y,value,{fontFamily:'monospace',fontSize:size+'px',fontStyle:'bold',color});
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
    this.soundLabel.on('pointerdown',()=>{this.muted=!this.muted;this.soundLabel.setText(this.muted?'SOUND OFF':'SOUND ON ♪');if(!this.muted)this.audioTest();});
    this.progressLabel=this.text(W/2,146,'0 / 12 NEUTRALIZED',12,'#c9dded').setOrigin(.5);
    this.add.rectangle(W/2,684,W-25,1,0x526680);
    this.pen=this.add.graphics();this.player=this.add.container(W/2,628,[this.pen]);
    [0,1,2].forEach((i)=>{
      const x=75+i*120;
      const bg=this.add.rectangle(x,722,112,65,0x182940).setStrokeStyle(2,0x527a95).setInteractive({useHandCursor:true});
      this.buttons.push(bg);bg.on('pointerdown',()=>this.switchWeapon(i));
      this.text(x,708,['1 · ENDO FILE','2 · AIR','3 · CARPULE'][i],12).setOrigin(.5);
      this.text(x,736,['CONTACT ONLY','MULTI-SPRAY','TRIPLE SHOT'][i],10,'#b7d6ef').setOrigin(.5);
    });
    this.weaponLabel=this.text(W/2,662,'AIR · MULTI-SPRAY',12,'#9bffe6').setOrigin(.5);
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
  private audioTest(){this.initAudio();this.muted=false;this.soundLabel.setText('SOUND ON ♪');[440,550,660,880].forEach((n,i)=>this.time.delayedCall(i*100,()=>this.tone(n,.17,.095,'square')));}
  private clearOverlay(){this.overlay.removeAll(true);this.overlay.setVisible(true);}
  private button(y:number,label:string,callback:()=>void,width=260){
    const bg=this.add.rectangle(W/2,y,width,46,0x43d9b2).setStrokeStyle(2,0xd1fff3).setInteractive({useHandCursor:true});
    const tx=this.text(W/2,y,label,15,'#061b27').setOrigin(.5);this.overlay.add([bg,tx]);bg.on('pointerdown',()=>{this.initAudio();this.tone(650,.13,.09);callback();});return bg;
  }
  private menu(mode:'welcome'|'win'|'lose'|'complete'){
    this.clearOverlay();
    const dim=this.add.rectangle(W/2,H/2,W,H,0x071120,.96);this.overlay.add(dim);
    const frame=this.add.rectangle(W/2,398,355,665,0x11223b,.96).setStrokeStyle(2,0x47d7b1);this.overlay.add(frame);
    const title=this.text(W/2,148,mode==='win'?'LEVEL CLEARED!':mode==='lose'?'OUTBREAK!':mode==='complete'?'ALL LEVELS CLEARED!':'ENDO INVADERS',mode==='welcome'?27:22,'#95ffe0').setOrigin(.5);this.overlay.add(title);
    const subtitle=this.text(W/2,186,mode==='welcome'?"THEY DON'T PLAY BY THE RULES":mode==='lose'?'TRY ANOTHER APPROACH':mode==='win'?'THE COLONY RETREATS':'YOU DEFENDED THEM ALL',12,'#f3c58a').setOrigin(.5);this.overlay.add(subtitle);
    const best=this.text(W/2,220,'TOTAL SCORE '+this.saveData.total+'  ·  UNLOCKED '+this.saveData.unlocked+'/5',11,'#b9d1e8').setOrigin(.5);this.overlay.add(best);
    if(mode!=='welcome'){const sc=this.text(W/2,253,'LEVEL '+this.level+' · SCORE '+this.score+' · BEST '+this.saveData.bests[this.level-1],12,'#e1f9ff').setOrigin(.5);this.overlay.add(sc);}
    const info=this.text(W/2,290,'SELECT LEVEL',14,'#9bffe6');info.setOrigin(.5);this.overlay.add(info);
    const names=['THE CLASSICS','BREAK FORMATION','CLUSTER ATTACK','MUTATIONS','THE OUTBREAK'];
    names.forEach((name,i)=>{
      const y=332+i*48,open=i<this.saveData.unlocked;
      const bg=this.add.rectangle(W/2,y,309,42,open?0x25445d:0x19283b).setStrokeStyle(1,open?0x6bbcae:0x526174);
      const tx=this.text(W/2,y,(i+1)+'. '+(open?name:'LOCKED · '+name),12,open?'#e7fbff':'#8fa2b8').setOrigin(.5);
      this.overlay.add([bg,tx]);if(open){bg.setInteractive({useHandCursor:true});bg.on('pointerdown',()=>{this.initAudio();this.startLevel(i+1)});}
    });
    if(mode==='win'&&this.level<5)this.button(615,'NEXT LEVEL →',()=>this.startLevel(this.level+1));
    else if(mode==='lose')this.button(615,'RETRY LEVEL',()=>this.startLevel(this.level));
    else if(mode==='complete')this.button(615,'PLAY AGAIN',()=>this.startLevel(1));
    else this.button(615,'START LEVEL 1',()=>this.startLevel(1));
    const soundBg=this.add.rectangle(W/2,681,190,34,0x243b52).setStrokeStyle(1,0x7ca7b6).setInteractive({useHandCursor:true});
    const soundTx=this.text(W/2,681,'♪ TEST SOUND',13,'#e6ffff').setOrigin(.5);this.overlay.add([soundBg,soundTx]);
    soundBg.on('pointerdown',()=>this.audioTest());
    const tip=this.text(W/2,726,'Progress saved on this browser',10,'#a8c5d8').setOrigin(.5);this.overlay.add(tip);
    this.tweens.add({targets:title,alpha:{from:.65,to:1},duration:800,yoyo:true,repeat:-1});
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
    this.switchWeapon(1);this.tone(730,.25,.085);
  }
  private switchWeapon(n:number){
    this.weapon=n;this.drawWeapon();
    this.weaponLabel.setText(['ENDO FILE · DIRECT HIT','AIR · MULTI-SPRAY','CARPULE · TRIPLE SHOT'][n]);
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
    const interval=this.weapon===1?125:430;
    if(time-this.lastShot<interval)return;
    this.lastShot=time;
    const offsets=this.weapon===1?[-14,0,14]:[-11,0,11];
    offsets.forEach((offset,i)=>{
      const obj=this.add.circle(this.player.x+offset,this.player.y-42,this.weapon===1?3.5:5,this.weapon===1?0x9effe1:0xffa4a4);
      this.shots.push({obj,vx:(i-1)*(this.weapon===1?65:85),vy:this.weapon===1?-575:-870,damage:this.weapon===1?1.5:5});
    });
    this.tone(this.weapon===1?540:170,this.weapon===1?.06:.17,this.weapon===1?.035:.10,this.weapon===1?'triangle':'sawtooth');
    if(this.weapon===2)this.noise(.045,.018);
  }
  private splash(x:number,y:number,color:number,big=false){
    this.tone(big?95:140,.24,big?.11:.075,'sawtooth');this.noise(big?.32:.13,big?.10:.042);
    const n=big?45:20;
    for(let i=0;i<n;i++){
      const p=this.add.circle(x,y,Phaser.Math.Between(3,big?13:8),color,Math.random()*.25+.58);
      const a=Math.random()*Math.PI*2,s=Math.random()*(big?270:170)+35;
      this.particles.push({obj:p,vx:Math.cos(a)*s,vy:Math.sin(a)*s,ttl:.55+Math.random()*.7});
    }
    // Translucent slime on the game glass, slowly dripping down the viewport.
    if(this.level>=2||big){
      const count=big?8:Math.min(5,Math.floor(this.level/2)+1);
      for(let i=0;i<count;i++){
        const sx=Phaser.Math.Clamp(x+Phaser.Math.Between(-65,65),12,W-12);
        const yy=Phaser.Math.Clamp(y+Phaser.Math.Between(-22,30),163,620);
        const length=Phaser.Math.Between(30,big?165:95);
        const g=this.add.graphics().setDepth(65);
        g.fillStyle(color,big?.35:.22);g.fillEllipse(sx,yy,Phaser.Math.Between(20,39),Phaser.Math.Between(12,21));
        g.fillRoundedRect(sx-4,yy,8,length,4);g.fillCircle(sx,yy+length,Phaser.Math.Between(4,8));
        this.drips.push({obj:g,ttl:3.2,speed:big?13:7});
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
    for(const d of this.drips){d.ttl-=dt;d.obj.y+=d.speed*dt;d.obj.setAlpha(Math.max(0,Math.min(1,d.ttl/1.5)));if(d.ttl<=0)d.obj.destroy();}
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
