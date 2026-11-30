// Original Endo Invaders score. No third-party recordings or borrowed melodies.
export type Cue='menu'|'intro'|'play'|'danger'|'win'|'lose'|'complete';
type Voice='woodwind'|'piano'|'strings'|'bass'|'mallet';
const hz=(m:number)=>440*Math.pow(2,(m-69)/12);
const R=-1;
const menu=[67,71,74,R,76,74,71,R,69,72,76,74,72,R,69,R,67,71,74,79,77,74,72,R,69,72,76,74,72,71,67,R];
const play=[72,74,76,79,76,74,72,R,71,74,76,81,79,76,74,R,69,72,76,79,77,76,72,R,71,74,79,76,74,72,71,R];
const danger=[57,R,60,R,59,57,R,55,53,R,57,R,55,53,R,52,50,R,53,R,52,50,R,48,47,R,50,R,48,47,R,45];
const roots={menu:[48,53,55,48],play:[53,50,48,55],danger:[38,36,33,35]};
const chords={menu:[[60,64,67],[65,69,72],[67,71,74],[60,64,67]],
 play:[[65,69,72],[62,65,69],[60,64,67],[67,71,74]],
 danger:[[50,53,57],[48,52,55],[45,48,52],[47,50,53]]};
export class MusicDirector{
  private ctx?:AudioContext;private master?:GainNode;private music?:GainNode;
  private cue:Cue='menu';private next=0;private step=0;
  private active=false;private muted=false;
  private droneOsc?:OscillatorNode;private droneHarm?:OscillatorNode;
  private droneGain?:GainNode;private droneFilter?:BiquadFilterNode;
  private fadeTime=0;
  get currentCue(){return this.cue;}
  unlock(){
    try{
      if(!this.ctx){
        const c=new AudioContext(), master=c.createGain(),music=c.createGain();
        master.gain.value=.78;music.gain.value=.65;music.connect(master);master.connect(c.destination);
        this.ctx=c;this.master=master;this.music=music;
        const low=c.createOscillator(),harm=c.createOscillator(),sum=c.createGain(),filter=c.createBiquadFilter();
        const blend1=c.createGain(),blend2=c.createGain();
        low.type='sine';harm.type='triangle';low.frequency.value=55;harm.frequency.value=110;
        blend1.gain.value=.8;blend2.gain.value=.17;filter.type='lowpass';filter.frequency.value=320;
        sum.gain.value=0;low.connect(blend1);harm.connect(blend2);blend1.connect(filter);blend2.connect(filter);
        filter.connect(sum);sum.connect(music);low.start();harm.start();
        this.droneOsc=low;this.droneHarm=harm;this.droneGain=sum;this.droneFilter=filter;
      }
      void this.ctx.resume();this.active=true;
      this.next=this.ctx.currentTime+.07;
    }catch{this.active=false}
  }
  setMuted(v:boolean){
    this.muted=v;
    if(this.ctx&&this.master)this.master.gain.setTargetAtTime(v?0:.78,this.ctx.currentTime,.08);
  }
  setCue(cue:Cue){
    if(this.cue===cue)return;
    this.cue=cue;this.step=0;this.next=this.ctx?this.ctx.currentTime+.12:0;
    this.fadeTime=this.ctx?.currentTime||0;
    if(cue==='win'||cue==='lose'||cue==='complete')this.stinger(cue);
  }
  tick(intensity=0){
    if(!this.ctx||!this.active||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime,mode=this.cue;
    const dark=mode==='danger'||mode==='lose';
    const target=mode==='danger'?.15:mode==='play'?.025:mode==='intro'?.018:mode==='menu'?.014:0;
    if(this.droneGain&&this.droneOsc&&this.droneHarm&&this.droneFilter){
      // A sub layer with a quiet octave harmonic, audible on small speakers too.
      const moving=dark?49+(Math.sin(now*.7)*1.8):55+(Math.sin(now*.22)*.35);
      this.droneOsc.frequency.setTargetAtTime(moving,now,.45);
      this.droneHarm.frequency.setTargetAtTime(moving*2,now,.45);
      this.droneFilter.frequency.setTargetAtTime(dark?410:250,now,.35);
      this.droneGain.gain.setTargetAtTime(target*(1+Math.min(.2,intensity*.2)),now,dark?.42:1.2);
    }
    if(mode==='win'||mode==='lose'||mode==='complete')return;
    if(this.next<now-.2)this.next=now+.06;
    const intro=mode==='intro', ominous=mode==='danger';
    const scene=ominous?'danger':mode==='menu'?'menu':'play';
    const bpm=ominous?75:mode==='menu'?96:intro?94:116;
    const duration=60/bpm/2,melody=scene==='menu'?menu:ominous?danger:play;
    const rhythm=roots[scene],harmony=chords[scene],energy=intro?.29:mode==='menu'?.58:ominous?.82:.74;
    while(this.next<now+.17){
      const step=this.step%32,bar=Math.floor(step/8),t=this.next;
      const n=melody[step],swing=!ominous&&step%2===1?duration*.10:0;
      if(n!==R)this.voice(ominous?'strings':'woodwind',hz(n),duration*(ominous?1.48:1.65),t+swing,.13*energy);
      if(step%8===0){
        this.voice('bass',hz(rhythm[bar]),duration*6.2,t,.20*energy);
        harmony[bar].forEach((pitch,j)=>this.voice(ominous?'strings':'piano',hz(pitch),duration*(ominous?5.8:4.7),t+j*.013,.042*energy));
      }
      if(step%8===4)this.voice('bass',hz(rhythm[bar]+7),duration*2.7,t,.11*energy);
      if(!ominous&&step%8===6)this.voice('mallet',hz(harmony[bar][2]+12),duration*1.1,t+.04,.025*energy);
      this.step++;this.next+=duration;
      if(intro&&this.step===8){this.cue='play';this.step=0;this.next+=.09;break;}
    }
  }
  private voice(kind:Voice,pitch:number,dur:number,when:number,volume:number){
    const c=this.ctx,bus=this.music;if(!c||!bus)return;
    const envelope=c.createGain(),filter=c.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=kind==='bass'?420:kind==='woodwind'?1800:kind==='strings'?1200:2600;
    filter.Q.value=.3;filter.connect(envelope);envelope.connect(bus);
    const attack=kind==='strings'?.14:kind==='woodwind'?.09:kind==='bass'?.04:.01;
    envelope.gain.setValueAtTime(.0001,when);
    envelope.gain.linearRampToValueAtTime(volume,when+Math.min(attack,dur*.32));
    if(kind==='piano'||kind==='mallet')envelope.gain.exponentialRampToValueAtTime(Math.max(.0005,volume*.19),when+Math.max(attack+.04,dur*.55));
    else envelope.gain.setValueAtTime(volume*.65,when+dur*.72);
    envelope.gain.exponentialRampToValueAtTime(.0001,when+dur);
    const harmonics=kind==='bass'?[1,.27,.12]:kind==='woodwind'?[1,.37,.14,.07]:kind==='strings'?[1,.39,.2,.11]:kind==='piano'?[1,.35,.15]:[1,.16,.08];
    const total=harmonics.reduce((a,b)=>a+b,0);
    harmonics.forEach((v,i)=>{
      const osc=c.createOscillator(),gain=c.createGain();osc.type='sine';osc.frequency.value=pitch*(i+1);
      gain.gain.value=v/total;osc.connect(gain);gain.connect(filter);
      osc.start(when);osc.stop(when+dur+.025);
    });
  }
  private stinger(cue:'win'|'lose'|'complete'){
    const c=this.ctx;if(!c||c.state!=='running')return;
    const t=c.currentTime+.06;
    const notes=cue==='lose'?[53,50,46,41]:cue==='complete'?[60,64,67,72,76,79]:[60,64,67,72];
    notes.forEach((n,i)=>this.voice(cue==='lose'?'strings':'woodwind',hz(n),cue==='lose'?.55:.32,t+i*.23,.09));
    this.voice('bass',hz(cue==='lose'?29:36),1.6,t,cue==='lose'?.18:.10);
  }
  preview(){
    this.unlock();if(!this.ctx)return;
    this.setCue('menu');this.next=this.ctx.currentTime+.07;this.step=0;
    this.voice('bass',hz(36),1.5,this.ctx.currentTime+.09,.14);
  }
}
