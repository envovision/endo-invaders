import type {GameAudioEngine} from './music';

type TrackId='original'|'soundscape'|'shiny';
const TRACKS:{id:Exclude<TrackId,'original'>;label:string;hint:string}[]=[
  {id:'soundscape',label:'Soundscape Pad',hint:'135 BPM · 17.8s · B minor'},
  {id:'shiny',label:'Shiny Ambience',hint:'70 BPM · 43.8s · C minor'}
];
const DB='endo-invaders-local-soundlab-v1';
const STORE='samples';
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
    const req=tx.objectStore(STORE).get(id);
    req.onsuccess=()=>resolve(req.result as Blob|undefined);
    req.onerror=()=>reject(req.error);
    tx.oncomplete=()=>db.close();
  });
}
async function save(id:string,file:Blob):Promise<void>{
  const db=await openStore();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite');
    tx.objectStore(STORE).put(file,id);
    tx.oncomplete=()=>{db.close();resolve()};
    tx.onerror=()=>{db.close();reject(tx.error)};
  });
}
export class SoundLab{
  private loaded=new Map<TrackId,AudioBuffer>();
  private engine?:GameAudioEngine;
  private choice:TrackId='original';
  private status!:HTMLDivElement;
  private selector!:HTMLSelectElement;
  private musicSlider!:HTMLInputElement;
  private fxSlider!:HTMLInputElement;
  private ambientSlider!:HTMLInputElement;
  private padSlider!:HTMLInputElement;
  constructor(private unlockAudio:()=>void,private showPanel=false){
    this.render();
    void this.restore();
  }
  onAudioReady(engine:GameAudioEngine){
    this.engine=engine;
    this.applyMix();
    if(this.choice!=='original'&&this.loaded.has(this.choice))void this.play(this.choice);
  }
  private async restore(){
    for(const entry of TRACKS){
      try{
        const blob=await stored(entry.id);
        if(blob){await this.decode(entry.id,blob);this.markLoaded(entry.id);}
      }catch{this.setStatus('Private storage unavailable; samples can still be auditioned.')}
    }
    // New mixed-soundtrack experiment: default to the Soundscape Pad when
    // previously imported. The old single-track preference is not reused.
    let last:TrackId|null=null;
    try{last=localStorage.getItem('endo-soundlab-mix-v1') as TrackId|null}catch{}
    if(last && (last==='original'||this.loaded.has(last)))this.choice=last;
    else if(this.loaded.has('soundscape'))this.choice='soundscape';
    this.selector.value=this.choice;
    if(this.choice!=='original'&&this.engine)void this.play(this.choice);
    if(this.loaded.size)this.setStatus(this.loaded.size+' local samples ready — use headphones.');
  }
  private setStatus(message:string){this.status.textContent=message;}
  private async decode(id:TrackId,blob:Blob){
    const engine=this.engine;
    // decodeAudioData needs an AudioContext, but never start playback until a tap.
    const ctx=engine?.ctx??new AudioContext();
    try{
      const data=await blob.arrayBuffer();
      this.loaded.set(id,await ctx.decodeAudioData(data));
    }finally{
      if(!engine)void ctx.close();
    }
  }
  private markLoaded(id:TrackId){
    const option=this.selector.querySelector('option[value="'+id+'"]') as HTMLOptionElement|null;
    if(option)option.disabled=false;
    const label=document.querySelector('[data-soundlab-status="'+id+'"]');
    if(label)label.textContent='READY';
  }
  private applyMix(){
    if(!this.engine)return;
    this.engine.setSoundLabVolumes({
      music:Number(this.musicSlider.value)/100,
      effects:Number(this.fxSlider.value)/100,
      ambient:Number(this.ambientSlider.value)/100
    });
    this.engine.setPadLevel(Number(this.padSlider.value)/100);
  }
  private async play(id:TrackId){
    const buffer=id==='original'?undefined:this.loaded.get(id);
    if(id!=='original'&&!buffer){this.setStatus('Choose the WAV file first.');return;}
    this.unlockAudio();
    if(!this.engine)return;
    this.choice=id;
    this.selector.value=id;
    try{localStorage.setItem('endo-soundlab-mix-v1',id)}catch{}
    this.engine.playSoundLab(buffer);
    const label=id==='original'?'Original score only':'Original score + '+TRACKS.find(t=>t.id===id)?.label;
    this.setStatus('Listening: '+label+' · continuously looped, locally loaded');
  }
  private render(){
    const outer=document.createElement('details');
    outer.id='endo-soundlab';
    outer.style.cssText=uiCss+'position:fixed;bottom:10px;left:50%;transform:translateX(-50%);'+
      'z-index:1000;width:min(342px,calc(100vw - 20px));max-height:85dvh;overflow-y:auto;'+
      'background:rgba(5,22,34,.97);border:1px solid #75d7c0;border-radius:12px;'+
      'box-shadow:0 6px 25px #000b;touch-action:manipulation;';
    const summary=document.createElement('summary');
    summary.textContent='♫  SOUND LAB · PRIVATE TEST';
    summary.style.cssText='padding:10px 14px;cursor:pointer;font-weight:700;letter-spacing:.03em;'+
      'color:#a7ffdf;touch-action:manipulation;';
    outer.append(summary);
    const body=document.createElement('div');
    body.style.cssText='padding:0 13px 15px;display:grid;gap:12px;touch-action:manipulation;';
    const info=document.createElement('div');
    info.textContent='The original soundtrack plays in front, with Soundscape Pad looping softly underneath — including the intro. Shiny is an alternative. Tap the game once to activate audio.';
    info.style.cssText='color:#bad7df;line-height:1.45;';
    body.append(info);
    const choiceLabel=document.createElement('label');
    choiceLabel.textContent='Soundtrack';
    choiceLabel.style.cssText='display:grid;gap:5px;font-weight:650;';
    const selector=document.createElement('select');
    selector.style.cssText='width:100%;padding:9px;color:#edfff8;background:#163343;'+
      'border:1px solid #648f9f;border-radius:6px;touch-action:manipulation;';
    selector.add(new Option('Original only (no pad)','original'));
    TRACKS.forEach(t=>{
      const option=new Option('Original + '+t.label,t.id);
      option.disabled=true;selector.add(option);
    });
    selector.addEventListener('change',()=>{void this.play(selector.value as TrackId)});
    this.selector=selector;choiceLabel.append(selector);body.append(choiceLabel);
    for(const track of TRACKS){
      const row=document.createElement('label');
      row.style.cssText='display:grid;grid-template-columns:1fr auto;align-items:center;'+
        'gap:6px;padding:8px;border:1px solid #31546b;border-radius:8px;';
      const desc=document.createElement('span');
      desc.innerHTML='<strong>'+track.label+'</strong><small style="display:block;color:#9ebcc8;">'+track.hint+'</small>';
      const status=document.createElement('span');
      status.dataset.soundlabStatus=track.id;
      status.textContent='ADD WAV';
      status.style.cssText='padding:7px;background:#1a5661;border-radius:5px;color:#b5ffe4;'+
        'font-size:11px;cursor:pointer;';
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
          try{await save(track.id,selected)}catch{
            this.setStatus('Playing locally; browser storage unavailable.');
          }
          await this.play(track.id);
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
    this.musicSlider=mkSlider('Music',75);
    this.fxSlider=mkSlider('Effects',88);
    this.ambientSlider=mkSlider('Ambient',20);
    this.padSlider=mkSlider('Pad',27);
    const note=document.createElement('small');
    note.textContent='No files are sent to our server. Test with headphones; samples are stored locally in your browser.';
    note.style.cssText='color:#91b5bd;line-height:1.35;';
    body.append(note);
    this.status=document.createElement('div');
    this.status.textContent='Load Soundscape Pad once to enable the mixed soundtrack.';
    this.status.style.cssText='min-height:34px;color:#b5ffe3;font-size:12px;';
    body.append(this.status);
    outer.append(body);
    // The local loop stays available on regular game pages after import.
    // The Sound Lab controls remain opt-in and are never shown by default.
    if(this.showPanel)document.body.append(outer);
    outer.open=false;
  }
}
