import {wheelPositions} from './failures.js'

const sat=x=>Math.min(1,Math.max(0,x))
// Crank speeds at which the three loops of knocks were laid out.
const clocks=[1200,2400,4800]

// The worse of a dry bearing and a boiling block, before either one fails.
export function knocking(c){
  if(!c||c.failure)return 0
  return sat((Math.max(c.bearings||0,.72*(c.boiling||0))-.05)/.8)
}

export function failedWheel(c){
  const at=wheelPositions.findIndex(name=>c.failure.includes(name))
  if(at>=0)return at
  if(!c.failure.startsWith('Driveshaft'))return
  return c.corners.reduce((worst,w,i)=>w.joint>c.corners[worst].joint?i:worst,0)
}

// An engine short of oil starts to knock once a turn, harder under load,
// until it seizes. A broken shaft or arm lets go at its own wheel.
export class FailureSound{
  constructor(sound){this.sound=sound;this.loops=null;this.reset()}
  reset(){this.failure=null}
  update(set,v,rpm,inside){
    const s=this.sound,c=v.condition,takes=s.takes
    if(!c||!takes?.knock)return
    const wear=rpm>200?knocking(c):0
    if(wear&&!this.loops)this.loops=takes.knock.map((take,i)=>
      s.loop(take.buffer,s.space?.block??s.engineBus,s.renderTime??s.ctx?.currentTime??0,i*.11))
    this.loops?.forEach((voice,i)=>{
      const span=Math.log2(Math.max(200,rpm)/clocks[i])
      const near=i===0&&span<0||i===2&&span>0?1:Math.max(0,1-Math.abs(span))
      const level=wear?.95*wear**1.2*(.42+.58*sat(v.gas||0))*Math.sqrt(near)*(inside?.8:1):0
      set(voice.gain,level,.03)
      if(level)set(voice.rate,Math.max(.25,rpm/clocks[i])*(s.field?.source??1),.02)
    })
    const failure=c.failure||''
    if(this.failure===''&&failure)this.letGo(v,inside)
    this.failure=failure
  }
  letGo(v,inside){
    const s=this.sound,c=v.condition,seed=Math.round(v.elapsed*120)
    const wheel=failedWheel(c)
    s.duck?.(.5,0)
    if(wheel!=null)s.hit(s.sampler.pick('snap',seed),inside?1.1:1.3,.94,0,0,s.roadBus,.04,wheel)
    else if(/seized|block|Transmission/.test(c.failure))
      s.hit(s.sampler.pick('seize',seed),inside?1.2:1.35,1,0,0,s.frameBus??s.roadBus,.03)
  }
}

// A bonnet with a torn latch and a bumper on one bracket already swing in
// the simulation. Sound the bottom of each swing by how fast it came down.
const swings=[['lid','lidRate',0,1],['frontHang','frontRate',0,.8],['backHang','backRate',1,.8]]
export class LoosePanels{
  constructor(){this.reset()}
  reset(){this.falls=[0,0,0];this.count=0;this.at=-Infinity}
  update(s,v,inside){
    const c=v.condition,step=v.elapsed-this.at
    this.at=v.elapsed
    if(!c||!s.takes?.slap)return
    if(!(step>0&&step<.2)){this.falls.fill(0);return}
    swings.forEach(([angle,rate,row,scale],i)=>{
      const fall=Math.max(0,-(c[rate]||0)),before=this.falls[i]
      this.falls[i]=fall?Math.max(before,fall):0
      if(fall||before<.04||!(c[angle]>.004||before>.2))return
      const clip=s.sampler.pick('slap',i*61+ ++this.count)
      const level=scale*(inside?.8:1)*Math.min(.7,.1+1.1*(before-.04))
      // The panel spans the car, so share it between the two corners.
      for(const side of [row,row+2])s.hit(clip,level*.7,1.06-.16*Math.min(1,before),0,0,s.roadBus,.06,side)
    })
  }
}
