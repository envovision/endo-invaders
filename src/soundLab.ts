import type {GameAudioEngine} from './music';

type Stem='soundscape'|'shiny';
const TRACKS:{id:Stem;label:string;hint:string}[]=[
  {id:'soundscape',label:'Soundscape Pad',hint:'17.8s · B minor · red defense'},
  {id:'shiny',label:'Shiny + Bass Mix',hint:'31.8s · new premixed stereo WAV · green defense'}
];
const DB='endo-invaders-local-soundlab-v1';
const STORE='samples';
// Ship licensed audio with the public Vite assets. Prefer site-hosted tracks,
// retaining local audio only as an offline/backwards-compatible fallback.
const ASSETS:Record<Stem,string>={
  shiny:'/audio/shiny-bass-mix.mp3',
  soundscape:'/audio/soundscape-pad.mp3'
};
// Version the Shiny slot so the old cached Shiny WAV cannot silently play.
const storageKey=(id:Stem)=>id==='shiny'?'shiny-mix-v2':id;
const uiCss='font:13px system-ui,Arial,sans-serif;color:#d9f9f1;';
function openStore():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE)};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function stored(id:string):Promise<Blob|undefined>{
  const db=await openStore();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly');
    const req=tx.objectStore(STORE).get(storageKey(id as Stem));
    req.onsuccess=()=>resolve(req.result as Blob|undefined);
    req.onerror=()=>reject(req.error);
    tx.oncomplete=()=>db.close();
  });
}
async function save(id:string,file:Blob):Promise<void>{
  const db=await openStore();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite');
    tx.objectStore(STORE).put(file,storageKey(id as Stem));
    tx.oncomplete=()=>{db.close();resolve()};
    tx.onerror=()=>{db.close();reject(tx.error)};
  });
}
export class SoundLab{
  private loaded=new Map<Stem,AudioBuffer>();
  private restoring=true;
  private sources=new Map<Stem,'website'|'local'>();
  private engine?:GameAudioEngine;
  private adaptiveEnabled=true;
  private retroSoundOn=true;
  private status!:HTMLDivElement;
  private selector!:HTMLSelectElement;
  private musicSlider!:HTMLInputElement;
  private fxSlider!:HTMLInputElement;
  private ambientSlider!:HTMLInputElement;
  private padSlider!:HTMLInputElement;
  private readyLabels=new Map<Stem,HTMLElement>();
  private panel!:HTMLDetailsElement;
  private activationButton?:HTMLButtonElement;
  constructor(private unlockAudio:()=>void,private showPanel=false){
    try{this.adaptiveEnabled=localStorage.getItem('endo-soundlab-adaptive-v1')!=='off'}catch{}
    this.render();
    void this.restore();
  }
  onAudioReady(engine:GameAudioEngine){
    this.engine=engine;
    this.applyMix();
    this.syncBuffers();
  }
  private async restore(){
    await Promise.all(TRACKS.map(async entry=>{
      // First try the deployed licensed asset, which works on any device.
      // An absent asset or failed request must not suppress a local fallback.
      try{
        const response=await fetch(ASSETS[entry.id],{cache:'force-cache'});
        if(!response.ok)throw new Error('HTTP '+response.status);
        const blob=await response.blob();
        await this.decode(entry.id,blob);
        this.sources.set(entry.id,'website');
        this.markLoaded(entry.id);
        this.syncBuffers();
        return;
      }catch{}
      try{
        const blob=await stored(entry.id);
        if(blob){
          await this.decode(entry.id,blob);
          this.sources.set(entry.id,'local');
          this.markLoaded(entry.id);
          this.syncBuffers();
        }
      }catch{}
    }));
    this.restoring=false;
    const names=TRACKS.filter(t=>this.loaded.has(t.id)).map(t=>t.label);
    this.updateAvailability();
    this.setStatus(names.length===2
      ? 'Both licensed tracks ready: '+TRACKS.map(t=>t.label+' ('+this.sources.get(t.id)+')').join(', ')+'.'
      :names.length===1
      ? 'READY: '+names[0]+'. The other track is unavailable.'
      : 'Audio files are not on this deployment yet. Add the two MP3 files to public/audio/ in the repository.');
  }
  private setStatus(message:string){this.status.textContent=message;}
  private async decode(id:Stem,blob:Blob){
    const engine=this.engine;
    // Keep source files local; decodeAudioData operates on an in-memory copy.
    const ctx=engine?.ctx??new AudioContext();
    try{
      this.loaded.set(id,await ctx.decodeAudioData(await blob.arrayBuffer()));
    }finally{
      if(!engine)void ctx.close();
    }
  }
  private markLoaded(id:Stem){
    const status=this.readyLabels.get(id);
    if(status)status.textContent='READY · REPLACE';
    this.updateAvailability();
  }
  private syncBuffers(){
    if(!this.engine)return;
    this.engine.setAdaptiveSamples({
      soundscape:this.loaded.get('soundscape'),
      shiny:this.loaded.get('shiny')
    });
    this.engine.setAdaptiveEnabled(this.adaptiveEnabled);
    this.engine.setRetroMode(this.retroSoundOn);
  }
  private applyMix(){
    if(!this.engine)return;
    this.engine.setSoundLabVolumes({
      music:Number(this.musicSlider.value)/100,
      effects:Number(this.fxSlider.value)/100,
      ambient:Number(this.ambientSlider.value)/100
    });
    this.engine.setPadLevel(Number(this.padSlider.value)/100);
    this.engine.setAdaptiveEnabled(this.adaptiveEnabled);
    this.engine.setRetroMode(this.retroSoundOn);
  }
  setRetroMode(enabled:boolean){
    this.retroSoundOn=enabled;
    // Retro OFF must ALWAYS enable the ambient WAVs, even when an old
    // Sound Lab preference on the device previously disabled the pads.
    if(!enabled){
      this.adaptiveEnabled=true;
      this.selector.value='adaptive';
      try{localStorage.setItem('endo-soundlab-adaptive-v1','on')}catch{}
    }
    this.engine?.setAdaptiveEnabled(this.adaptiveEnabled);
    this.engine?.setRetroMode(enabled);
    this.updateAvailability();
  }
  hasShiny(){return this.loaded.has('shiny');}
  showMissingShiny(){
    if(this.hasShiny()||this.restoring)return;
    if(!this.panel.isConnected)document.body.append(this.panel);
    this.panel.open=true;
    this.panel.style.display='block';
    this.setStatus('Shiny + Bass Mix is not on this phone yet. Tap ADD WAV next to Shiny + Bass Mix and select audiomass-output.wav. The file stays on this device.');
    this.panel.scrollIntoView({block:'end',behavior:'smooth'});
  }
  private updateAvailability(){
    if(!this.panel)return;
    const missing=!this.restoring&&!this.retroSoundOn&&!this.loaded.has('shiny');
    if(!missing){
      this.activationButton?.remove();
      this.activationButton=undefined;
      return;
    }
    // A compact persistent mobile prompt also works when panel is closed.
    if(!this.activationButton){
      const button=document.createElement('button');
      button.type='button';
      button.textContent='♫ LOAD SHINY WAV';
      button.style.cssText='position:fixed;bottom:12px;right:12px;z-index:1100;'+
        'font:700 12px system-ui;padding:9px 13px;background:#1a5661;'+
        'border:1px solid #8af2d8;border-radius:20px;color:#e8fff8;'+
        'box-shadow:0 3px 14px #0008;touch-action:manipulation;';
      button.addEventListener('click',()=>this.showMissingShiny());
      this.activationButton=button;
      document.body.append(button);
    }
  }
  private render(){
    const outer=document.createElement('details');
    this.panel=outer;
    outer.id='endo-soundlab';
    outer.style.cssText=uiCss+'position:fixed;bottom:10px;left:50%;transform:translateX(-50%);'+
      'z-index:1000;width:min(342px,calc(100vw - 20px));max-height:85dvh;overflow-y:auto;'+
      'background:rgba(5,22,34,.97);border:1px solid #75d7c0;border-radius:12px;'+
      'box-shadow:0 6px 25px #000b;touch-action:manipulation;';
    const summary=document.createElement('summary');
    summary.textContent='♫  SOUND LAB · SHINY+BASS / SOUNDSCAPE';
    summary.style.cssText='padding:10px 14px;cursor:pointer;font-weight:700;letter-spacing:.03em;'+
      'color:#a7ffdf;touch-action:manipulation;';
    outer.append(summary);
    const body=document.createElement('div');
    body.style.cssText='padding:0 13px 15px;display:grid;gap:12px;touch-action:manipulation;';
    const info=document.createElement('div');
    info.textContent='The game automatically loads both licensed audio tracks on each device. RETROSOUND ON starts with the original arcade score and fades into the Pad as defense reaches red. OFF uses Shiny + Bass and fades into the Pad. Sound effects remain active.';
    info.style.cssText='color:#bad7df;line-height:1.45;';
    body.append(info);
    const choiceLabel=document.createElement('label');
    choiceLabel.textContent='Soundtrack mode';
    choiceLabel.style.cssText='display:grid;gap:5px;font-weight:650;';
    const selector=document.createElement('select');
    selector.style.cssText='width:100%;padding:9px;color:#edfff8;background:#163343;'+
      'border:1px solid #648f9f;border-radius:6px;touch-action:manipulation;';
    selector.add(new Option('New Shiny + Bass / Soundscape Pad','adaptive'));
    selector.add(new Option('Soundscape off (effects only)','original'));
    selector.value=this.adaptiveEnabled?'adaptive':'original';
    selector.addEventListener('change',()=>{
      this.unlockAudio();
      this.adaptiveEnabled=selector.value==='adaptive';
      try{localStorage.setItem('endo-soundlab-adaptive-v1',this.adaptiveEnabled?'on':'off')}catch{}
      this.applyMix();
      this.setStatus(this.adaptiveEnabled?'Ambient mix enabled.':'Ambient off — game effects only.');
    });
    this.selector=selector;choiceLabel.append(selector);body.append(choiceLabel);
    for(const track of TRACKS){
      const row=document.createElement('label');
      row.style.cssText='display:grid;grid-template-columns:1fr auto;align-items:center;'+
        'gap:6px;padding:8px;border:1px solid #31546b;border-radius:8px;cursor:pointer;';
      const desc=document.createElement('span');
      desc.innerHTML='<strong>'+track.label+'</strong><small style="display:block;color:#9ebcc8;">'+track.hint+'</small>';
      const status=document.createElement('span');
      status.textContent='ADD WAV';
      status.style.cssText='padding:7px;background:#1a5661;border-radius:5px;color:#b5ffe4;'+
        'font-size:11px;';
      this.readyLabels.set(track.id,status);
      const file=document.createElement('input');
      file.type='file';file.accept='audio/wav,audio/x-wav,audio/mpeg,audio/ogg,audio/mp4,.wav,.mp3,.ogg,.m4a';
      file.style.display='none';
      file.addEventListener('change',async()=>{
        const selected=file.files?.[0];if(!selected)return;
        this.unlockAudio();
        try{
          this.setStatus('Decoding '+track.label+'…');
          await this.decode(track.id,selected);
          this.markLoaded(track.id);
          this.syncBuffers();
          this.updateAvailability();
          try{await save(track.id,selected)}
          catch{this.setStatus('Loaded for this session; browser storage unavailable.');return}
          this.setStatus(track.label+' replaced and saved locally. Adaptive mix updated.');
        }catch{this.setStatus('Could not decode '+selected.name+' — try WAV or MP3.')}
      });
      row.append(desc,status,file);body.append(row);
    }
    const mkSlider=(title:string,value:number)=>{
      const label=document.createElement('label');
      label.style.cssText='display:grid;grid-template-columns:77px 1fr 36px;gap:8px;align-items:center;';
      const name=document.createElement('span');name.textContent=title;
      const slider=document.createElement('input');
      slider.type='range';slider.min='0';slider.max='100';slider.value=String(value);
      slider.style.cssText='width:100%;accent-color:#60dfbd;touch-action:pan-x;';
      const amount=document.createElement('span');amount.textContent=value+'%';
      slider.addEventListener('input',()=>{
        amount.textContent=slider.value+'%';this.applyMix();
      });
      label.append(name,slider,amount);body.append(label);
      return slider;
    };
    this.musicSlider=mkSlider('Mix',75);
    this.fxSlider=mkSlider('Effects',115);
    this.fxSlider.max='130';
    this.ambientSlider=mkSlider('Ambient',20);
    this.padSlider=mkSlider('Pads',27);
    const note=document.createElement('small');
    note.textContent='Audio loads automatically from the website. Import is only a fallback if a track is unavailable. Use headphones and tap the game to unlock sound.';
    note.style.cssText='color:#91b5bd;line-height:1.35;';
    body.append(note);
    this.status=document.createElement('div');
    this.status.textContent='Loading licensed Shiny + Bass and Soundscape Pad from the game…';
    this.status.style.cssText='min-height:34px;color:#b5ffe3;font-size:12px;';
    body.append(this.status);
    outer.append(body);
    if(this.showPanel)document.body.append(outer);
    outer.open=false;
  }
}
