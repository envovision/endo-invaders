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
  private active=false;private muted=false;private mixLevel=1;
  private droneOsc?:OscillatorNode;private droneHarm?:OscillatorNode;
  private droneGain?:GainNode;private droneFilter?:BiquadFilterNode;
  private fadeTime=0;
  get currentCue(){return this.cue;}
  unlock(sharedContext?:AudioContext,sharedMusicBus?:AudioNode){
    try{
      if(!this.ctx){
        const c=sharedContext??new AudioContext(), master=c.createGain(),music=c.createGain();
        master.gain.value=.78;music.gain.value=.65;music.connect(master);
        master.connect(sharedMusicBus??c.destination);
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
    if(this.ctx&&this.master)this.master.gain.setTargetAtTime(v?0:.78*this.mixLevel,this.ctx.currentTime,.15);
  }
  // Crossfade the retro score out as Soundscape takes over near red defense.
  setMixLevel(level:number){
    this.mixLevel=Math.max(0,Math.min(1,level));
    if(this.ctx&&this.master)this.master.gain.setTargetAtTime(
      this.muted?0:.78*this.mixLevel,this.ctx.currentTime,.8);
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
    // Defensive losses progressively reveal the bass drone.
    // The energy term rises continuously as molars disappear, not only
    // when the game changes to danger music.
    const threat=Math.max(0,Math.min(1,intensity));
    const baseline=mode==='danger'?.055:mode==='play'?.020:mode==='intro'?.012:mode==='menu'?.014:0;
    const target=baseline+threat*.24;
    if(this.droneGain&&this.droneOsc&&this.droneHarm&&this.droneFilter){
      // A sub layer with a quiet octave harmonic, audible on small speakers too.
      const moving=dark?49+(Math.sin(now*.7)*1.8):55+(Math.sin(now*.22)*.35);
      this.droneOsc.frequency.setTargetAtTime(moving,now,.45);
      this.droneHarm.frequency.setTargetAtTime(moving*2,now,.45);
      this.droneFilter.frequency.setTargetAtTime(dark?410+threat*90:250+threat*135,now,.35);
      this.droneGain.gain.setTargetAtTime(target,now,threat>.55?.32:1.15);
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

// One shared Web Audio graph for original score and in-world effects.
// A single listener sits at the center; all positions are relative to the game.
export class GameAudioEngine{
  readonly ctx:AudioContext;
  readonly musicBus:GainNode;
  private effectsBus:GainNode;
  private ambientBus:GainNode;
  private master:GainNode;
  private sampleBus:GainNode;
  private stems=new Map<'soundscape'|'shiny',{buffer:AudioBuffer;source:AudioBufferSourceNode;gain:GainNode;filter:BiquadFilterNode;pan:StereoPannerNode;mod:OscillatorNode}>();
  private adaptiveEnabled=true;
  private retroMode=false;
  private padLevel=.27;
  private defense=100;
  private musicActive=false;
  private musicLevel=.80;
  private effectsLevel=1.15;
  private ambientLevel=.20;
  private compressor:DynamicsCompressorNode;
  private atmosphereAnalyser:AnalyserNode;
  private atmosphereWave:Float32Array<ArrayBuffer>;
  private noiseBuffer:AudioBuffer;
  private paused=false;
  constructor(){
    const c=new AudioContext();this.ctx=c;
    const music=c.createGain(),fx=c.createGain(),ambient=c.createGain(),samples=c.createGain(),master=c.createGain();
    const limiter=c.createDynamicsCompressor();
    music.gain.value=.80;fx.gain.value=1.15;ambient.gain.value=.20;samples.gain.value=0;
    master.gain.value=.85;
    limiter.threshold.value=-13;limiter.knee.value=9;limiter.ratio.value=5;
    limiter.attack.value=.008;limiter.release.value=.24;
    music.connect(master);fx.connect(master);ambient.connect(master);samples.connect(master);
    master.connect(limiter);
    // Read-only analyser taps the final mix. It never feeds back into the
    // audio graph; visual reactions remain deliberately slow and subtle.
    const analyser=c.createAnalyser();
    analyser.fftSize=256;analyser.smoothingTimeConstant=.88;
    limiter.connect(analyser);analyser.connect(c.destination);
    this.atmosphereAnalyser=analyser;
    this.atmosphereWave=new Float32Array(analyser.fftSize);
    this.musicBus=music;this.effectsBus=fx;this.ambientBus=ambient;this.sampleBus=samples;
    this.master=master;this.compressor=limiter;
    const buffer=c.createBuffer(1,Math.floor(c.sampleRate*.55),c.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    this.noiseBuffer=buffer;
    // The listener faces forward; horizontal game position maps to left/right.
    const listener=c.listener;
    if(listener.positionX){
      listener.positionX.value=0;listener.positionY.value=0;listener.positionZ.value=0;
      listener.forwardX.value=0;listener.forwardY.value=0;listener.forwardZ.value=-1;
      listener.upX.value=0;listener.upY.value=1;listener.upZ.value=0;
    }
  }
  getAtmosphereEnergy(){
    if(this.ctx.state!=='running')return 0;
    this.atmosphereAnalyser.getFloatTimeDomainData(this.atmosphereWave);
    let sum=0;
    for(const v of this.atmosphereWave)sum+=v*v;
    return Math.min(1,Math.sqrt(sum/this.atmosphereWave.length)*3.1);
  }
  unlock(){if(this.ctx.state==='suspended')void this.ctx.resume();}
  setMuted(muted:boolean){
    this.master.gain.setTargetAtTime(muted?0:.85,this.ctx.currentTime,.065);
  }
  setPaused(paused:boolean){
    this.paused=paused;
    const t=this.ctx.currentTime;
    this.effectsBus.gain.setTargetAtTime(paused?0:this.effectsLevel,t,.08);
    this.ambientBus.gain.setTargetAtTime(paused?0:this.ambientLevel,t,.08);
    this.musicBus.gain.setTargetAtTime(this.musicLevel*(paused?.32:1),t,.13);
    this.sampleBus.gain.setTargetAtTime(1,t,.13);
    this.updateStemLevels();
  }
  setSoundLabVolumes(levels:{music:number;effects:number;ambient:number}){
    this.musicLevel=Math.max(0,Math.min(1,levels.music));
    this.effectsLevel=Math.max(0,Math.min(1.3,levels.effects));
    this.ambientLevel=Math.max(0,Math.min(1,levels.ambient));
    this.setPaused(this.paused);
  }
  setPadLevel(level:number){
    this.padLevel=Math.max(0,Math.min(.6,level));
    this.updateStemLevels();
  }
  setAdaptiveEnabled(enabled:boolean){
    this.adaptiveEnabled=enabled;
    this.updateStemLevels();
  }
  setRetroMode(enabled:boolean){
    this.retroMode=enabled;
    this.updateStemLevels();
  }
  setDefenseMix(integrity:number,active:boolean){
    const normalized=active?Math.max(0,Math.min(100,integrity)):100;
    if(this.defense===normalized&&this.musicActive===active)return;
    this.defense=normalized;this.musicActive=active;
    this.updateStemLevels();
  }
  // An Outbreak can finish with the Pad at full volume. Reset the mix
  // immediately at screen transitions; never inherit a previous red state
  // when entering a menu or beginning a fresh round.
  resetToSafeMix(){
    this.defense=100;
    this.musicActive=false;
    this.updateStemLevels(true);
  }
  private loopable(buffer:AudioBuffer):{audio:AudioBuffer;offset:number}{
    // The source WAVs have tails that fade to silence. Create a seamless
    // wrap crossfade locally; retain the raw user file in browser storage.
    const c=this.ctx;
    const length=buffer.length,rate=buffer.sampleRate;
    const fade=Math.min(Math.floor(rate*.55),Math.floor(length*.06));
    if(fade<16)return {audio:buffer,offset:0};
    const output=c.createBuffer(buffer.numberOfChannels,length,rate);
    for(let channel=0;channel<buffer.numberOfChannels;channel++){
      const src=buffer.getChannelData(channel),dst=output.getChannelData(channel);
      dst.set(src);
      for(let i=0;i<fade;i++){
        const w=(i+1)/fade;
        dst[length-fade+i]=src[length-fade+i]*(1-w)+src[i]*w;
      }
    }
    return {audio:output,offset:fade/rate};
  }
  setAdaptiveSamples(buffers:{soundscape?:AudioBuffer;shiny?:AudioBuffer}){
    const keys=['soundscape','shiny'] as const;
    for(const key of keys){
      const buffer=buffers[key],existing=this.stems.get(key);
      if(existing?.buffer===buffer)continue;
      if(existing){
        existing.gain.gain.setTargetAtTime(0,this.ctx.currentTime,.12);
        try{existing.source.stop(this.ctx.currentTime+.65)}catch{}
        this.stems.delete(key);
      }
      if(!buffer)continue;
      const {audio,offset}=this.loopable(buffer);
      const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
      const filter=this.ctx.createBiquadFilter();
      const splitter=this.ctx.createChannelSplitter(2);
      const merger=this.ctx.createChannelMerger(2);
      // Stereo width 135%: L' = 1.175L - 0.175R, R' = 1.175R - 0.175L.
      // Keep game effects on their own positional HRTF bus.
      const directL=this.ctx.createGain(),directR=this.ctx.createGain();
      const crossL=this.ctx.createGain(),crossR=this.ctx.createGain();
      directL.gain.value=1.175;directR.gain.value=1.175;
      crossL.gain.value=-.175;crossR.gain.value=-.175;
      const pan=this.ctx.createStereoPanner();
      const mod=this.ctx.createOscillator(),depth=this.ctx.createGain();
      mod.type='sine';mod.frequency.value=key==='shiny'?.029:.021;
      depth.gain.value=key==='shiny'?.20:-.16;
      mod.connect(depth);depth.connect(pan.pan);mod.start();
      source.buffer=audio;source.loop=true;source.loopStart=offset;source.loopEnd=audio.duration;
      filter.type='lowpass';filter.frequency.value=12000;
      gain.gain.value=0;
      source.connect(filter);filter.connect(splitter);
      splitter.connect(directL,0);splitter.connect(crossL,0);
      splitter.connect(directR,1);splitter.connect(crossR,1);
      directL.connect(merger,0,0);crossR.connect(merger,0,0);
      directR.connect(merger,0,1);crossL.connect(merger,0,1);
      merger.connect(pan);pan.connect(gain);gain.connect(this.sampleBus);
      source.onended=()=>{
        mod.stop();source.disconnect();filter.disconnect();splitter.disconnect();
        directL.disconnect();directR.disconnect();crossL.disconnect();crossR.disconnect();
        merger.disconnect();pan.disconnect();gain.disconnect();mod.disconnect();depth.disconnect();
      };
      source.start(this.ctx.currentTime+.02,offset);
      this.stems.set(key,{buffer,source,gain,filter,pan,mod});
    }
    this.updateStemLevels();
  }
  private updateStemLevels(reset=false){
    const now=this.ctx.currentTime;
    // Two actual WAV files only: a spacious Shiny layer for safe defense
    // and a Soundscape layer which gradually takes over as teeth are lost.
    // No synthetic drone, fake fallback or repeating melody.
    let green=Math.max(0,Math.min(1,(this.defense-38)/36));
    green=green*green*(3-2*green);
    const red=1-green,quiet=this.paused?.32:1;
    const mix=this.adaptiveEnabled?this.musicLevel*(this.padLevel/.27)*quiet:0;
    // RETROSOUND ON: original score in green, crossfade to Soundscape
    // towards red. RETROSOUND OFF: Shiny+Bass in green, Pad in red.
    const gains={
      shiny:this.retroMode?0:mix*(.46*green+.025*red),
      soundscape:mix*(this.retroMode?.62*red:(.03*green+.58*red))
    };
    for(const [key,stem] of this.stems){
      if(reset){
        // Cancel all old red-zone automation and crossfade quickly into
        // the appropriate green-zone soundtrack (Shiny when retro is OFF).
        stem.gain.gain.cancelScheduledValues(now);
        stem.gain.gain.setValueAtTime(stem.gain.gain.value,now);
        stem.gain.gain.linearRampToValueAtTime(gains[key],now+.38);
      }else{
        stem.gain.gain.setTargetAtTime(gains[key],now,.85);
      }
      if(key==='soundscape')
        stem.filter.frequency.setTargetAtTime(1900+red*6800,now,1.3);
    }
  }
  private spatial(x:number,y:number,ambient=false){
    // Strongly localized stereo SFX. The previous distant HRTF panner
    // attenuated every shot; equal-power stereo keeps impacts upfront
    // while making left/right motion obvious on headphones.
    const c=this.ctx,p=c.createStereoPanner();
    const nx=Math.max(-1,Math.min(1,(x/390-.5)*2));
    p.pan.value=nx*.93;
    p.connect(ambient?this.ambientBus:this.effectsBus);
    return p;
  }
  tone(freq:number,dur:number,volume=.05,type:OscillatorType='square',x?:number,y=340){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,o=c.createOscillator(),v=c.createGain(),now=c.currentTime;
    o.type=type;o.frequency.setValueAtTime(freq,now);
    o.frequency.exponentialRampToValueAtTime(Math.max(45,freq*.45),now+dur);
    v.gain.setValueAtTime(.0001,now);
    v.gain.exponentialRampToValueAtTime(Math.max(.003,volume),now+.008);
    v.gain.exponentialRampToValueAtTime(.0001,now+dur);
    if(x===undefined)v.connect(this.effectsBus);else{const p=this.spatial(x,y);v.connect(p);o.onended=()=>p.disconnect();}
    o.connect(v);o.start(now);o.stop(now+dur+.02);
  }
  noise(dur=.15,volume=.035,x?:number,y=340){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,source=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter();
    source.buffer=this.noiseBuffer;
    filter.type='lowpass';filter.frequency.value=1650;
    gain.gain.value=volume;
    source.connect(filter);filter.connect(gain);
    if(x===undefined)gain.connect(this.effectsBus);
    else{const p=this.spatial(x,y);gain.connect(p);source.onended=()=>p.disconnect();}
    source.start();source.stop(c.currentTime+Math.min(dur,.55));
  }
  // Audible biological collapse: reverse-like suction, short low thud and
  // filtered breakup. Designed to cut through pads without hard clipping.
  implosion(x:number,y:number,big=false){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime;
    const p=this.spatial(x,y);
    const low=c.createOscillator(),lowGain=c.createGain();
    low.type='sine';low.frequency.setValueAtTime(big?210:270,now);
    low.frequency.exponentialRampToValueAtTime(big?48:82,now+(big?.46:.24));
    lowGain.gain.setValueAtTime(.0001,now);
    lowGain.gain.exponentialRampToValueAtTime(big?.56:.35,now+.035);
    lowGain.gain.exponentialRampToValueAtTime(.0001,now+(big?.47:.25));
    low.connect(lowGain);lowGain.connect(p);
    low.start(now);low.stop(now+(big?.49:.27));
    const sucking=c.createOscillator(),suckGain=c.createGain(),filter=c.createBiquadFilter();
    sucking.type='triangle';sucking.frequency.setValueAtTime(big?560:760,now);
    sucking.frequency.exponentialRampToValueAtTime(big?150:230,now+(big?.27:.16));
    filter.type='lowpass';filter.frequency.value=1050;
    suckGain.gain.setValueAtTime(.0001,now);
    suckGain.gain.linearRampToValueAtTime(big?.13:.075,now+.022);
    suckGain.gain.exponentialRampToValueAtTime(.0001,now+(big?.28:.17));
    sucking.connect(filter);filter.connect(suckGain);suckGain.connect(p);
    sucking.start(now);sucking.stop(now+(big?.29:.18));
    const hiss=c.createBufferSource(),hissFilter=c.createBiquadFilter(),hissGain=c.createGain();
    hiss.buffer=this.noiseBuffer;hissFilter.type='bandpass';
    hissFilter.frequency.value=big?680:1120;hissFilter.Q.value=.85;
    hissGain.gain.setValueAtTime(.0001,now);
    hissGain.gain.linearRampToValueAtTime(big?.22:.12,now+.025);
    hissGain.gain.exponentialRampToValueAtTime(.0001,now+(big?.40:.22));
    hiss.connect(hissFilter);hissFilter.connect(hissGain);hissGain.connect(p);
    hiss.start(now);hiss.stop(now+(big?.41:.23));
    low.onended=()=>{p.disconnect()};
  }
  // A decisive low-end tooth explosion, louder than standard invader hits.
  // Three staggered elements make the impact substantial without clipping:
  // deep body, mid crack and gritty debris. The compressor stays downstream.
  toothExplosion(x:number,y:number,all=false){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime,p=this.spatial(x,y);
    const sub=c.createOscillator(),subGain=c.createGain();
    sub.type='sine';sub.frequency.setValueAtTime(all?145:190,now);
    sub.frequency.exponentialRampToValueAtTime(all?37:51,now+(all?.67:.43));
    subGain.gain.setValueAtTime(.0001,now);
    subGain.gain.exponentialRampToValueAtTime(all?.85:.62,now+.017);
    subGain.gain.exponentialRampToValueAtTime(.0001,now+(all?.7:.46));
    sub.connect(subGain);subGain.connect(p);
    sub.start(now);sub.stop(now+(all?.72:.48));
    const crack=c.createOscillator(),cg=c.createGain();
    crack.type='sawtooth';crack.frequency.setValueAtTime(all?250:340,now);
    crack.frequency.exponentialRampToValueAtTime(80,now+.17);
    cg.gain.setValueAtTime(.0001,now);
    cg.gain.linearRampToValueAtTime(all?.19:.14,now+.012);
    cg.gain.exponentialRampToValueAtTime(.0001,now+.2);
    crack.connect(cg);cg.connect(p);
    crack.start(now);crack.stop(now+.22);
    const noise=c.createBufferSource(),bp=c.createBiquadFilter(),ng=c.createGain();
    noise.buffer=this.noiseBuffer;bp.type='bandpass';bp.frequency.value=all?470:700;bp.Q.value=.55;
    ng.gain.setValueAtTime(.0001,now);
    ng.gain.linearRampToValueAtTime(all?.47:.31,now+.015);
    ng.gain.exponentialRampToValueAtTime(.0001,now+(all?.52:.32));
    noise.connect(bp);bp.connect(ng);ng.connect(p);
    noise.start(now);noise.stop(now+(all?.54:.34));
    sub.onended=()=>p.disconnect();
  }
  // Tooth Invader reaches the molars: a bright, rising orchestral/electronic cue.
  toothDefense(x:number,y:number){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime,p=this.spatial(x,y);
    const notes=[392,494,587,784];
    notes.forEach((hz,i)=>{
      const o=c.createOscillator(),v=c.createGain(),start=now+i*.09;
      o.type=i%2?'triangle':'sine';
      o.frequency.value=hz;
      v.gain.setValueAtTime(.0001,start);
      v.gain.linearRampToValueAtTime(.17,start+.025);
      v.gain.exponentialRampToValueAtTime(.0001,start+.72);
      o.connect(v);v.connect(p);o.start(start);o.stop(start+.75);
    });
    const low=c.createOscillator(),lg=c.createGain();
    low.type='sine';low.frequency.setValueAtTime(165,now);
    low.frequency.exponentialRampToValueAtTime(65,now+.68);
    lg.gain.setValueAtTime(.0001,now);
    lg.gain.linearRampToValueAtTime(.30,now+.08);
    lg.gain.exponentialRampToValueAtTime(.0001,now+.8);
    low.connect(lg);lg.connect(p);low.start(now);low.stop(now+.82);
    low.onended=()=>p.disconnect();
  }
  // Strong collective firing with a short midrange report and tight bass impact.
  toothVolley(x:number,y:number){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime,p=this.spatial(x,y);
    const o=c.createOscillator(),v=c.createGain();
    o.type='sawtooth';
    o.frequency.setValueAtTime(540,now);
    o.frequency.exponentialRampToValueAtTime(115,now+.15);
    v.gain.setValueAtTime(.0001,now);
    v.gain.linearRampToValueAtTime(.21,now+.012);
    v.gain.exponentialRampToValueAtTime(.0001,now+.19);
    o.connect(v);v.connect(p);o.start(now);o.stop(now+.20);
    const source=c.createBufferSource(),bp=c.createBiquadFilter(),gain=c.createGain();
    source.buffer=this.noiseBuffer;bp.type='bandpass';bp.frequency.value=980;
    gain.gain.setValueAtTime(.0001,now);
    gain.gain.linearRampToValueAtTime(.23,now+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.115);
    source.connect(bp);bp.connect(gain);gain.connect(p);
    source.start(now);source.stop(now+.13);
    o.onended=()=>p.disconnect();
  }
  // Restrained position-dependent shimmer for creature movement and boss retreats.
  movement(x:number,y:number,boss=false){
    if(this.paused||this.ctx.state!=='running')return;
    const c=this.ctx,now=c.currentTime;
    const o=c.createOscillator(),env=c.createGain(),filter=c.createBiquadFilter(),p=this.spatial(x,y,true);
    o.type='sine';o.frequency.setValueAtTime(boss?120:360,now);
    o.frequency.exponentialRampToValueAtTime(boss?75:235,now+(boss?.55:.25));
    filter.type='lowpass';filter.frequency.value=boss?390:850;
    env.gain.setValueAtTime(.0001,now);
    env.gain.exponentialRampToValueAtTime(boss?.11:.055,now+.05);
    env.gain.exponentialRampToValueAtTime(.0001,now+(boss?.55:.25));
    o.connect(filter);filter.connect(env);env.connect(p);
    o.onended=()=>p.disconnect();
    o.start(now);o.stop(now+(boss?.57:.27));
  }
}
