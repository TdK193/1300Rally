import {cues} from './soundBank.js'
import {parts} from './parts.js'

const ramp=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)))
const intake=new Set(['followers','valveTrain','ram','mechanical','twins'])

// The rear-engined 1100 loses its engine cover at the opposite end.
export function engineCover(v,profile,field,cam){
  const mask=profile.rearEngine?parts.boot:parts.bonnet
  if(!(v.condition?.missing&mask))return
  const exposed=cam===0?.34:cam===1&&profile.rearEngine?.13:1
  field.inlet*=1+.44*exposed
  field.tone*=1+.51*exposed
  field.vent*=1+.47*exposed
}

// Take up the clearance once as the differential swaps from reverse
// torque to drive or back. Ignore oscillations around zero shaft load.
export function drivelineSounds(s,v,inside){
  const at=v.elapsed,clips=s.voices.clips
  // At high refresh or in slow motion several renders can share a tick.
  if(at===s.gearTime)return
  const continuous=at>s.gearTime&&at-s.gearTime<.21
  const force=v.shaftForce/v.spec.mass
  const sign=force>.51?1:force<-.36?-1:0
  if(!continuous){
    s.torqueSide=sign
    s.lastLash=at
  }else if(!v.condition?.failure){
    if(v.drive?.coupled!==s.coupled&&v.spec.driven==='4x4'&&v.speed>2){
      s.hit(clips.catch,inside?.148:.082,v.drive.coupled?.77:1.04,.01,.09,s.engineBus,0)
      s.lastLash=at
    }
    if(v.gear!==s.lastGear||v.clutch>.01||v.limiting){
      s.torqueSide=0
      s.lastLash=at
    }else if(sign){
      if(s.torqueSide===-sign&&at-s.lastLash>.39&&v.speed>9){
        const gain=(inside?.091:.048)*(1+(v.condition?.gearbox||0))
        s.hit(clips.loose,gain,sign===1?.83:1.13,.004,-.11,s.engineBus,0)
        s.lastLash=at
      }
      s.torqueSide=sign
    }
  }
  s.gearTime=at
  s.coupled=v.drive?.coupled
}

// Match the differential input to the average tread speed on its two
// outputs. A locked front axle must go quiet even while the car slides.
function outputSpeed(v){
  const [lf,lr,rf,rr]=v.tyres
  const axle=v.spec.driven
  const speed=axle==='4x4'&&v.drive.coupled?(lf.speed+lr.speed+rf.speed+rr.speed)*.25:
    axle==='rear'||(axle==='4x4'&&!v.spec.centreDiff)?(lr.speed+rr.speed)*.5:(lf.speed+rf.speed)*.5
  return Math.abs(speed)*v.spec.finalDrive/(2*Math.PI*v.spec.wheelRadius)
}

// Each recording has been retimed in crank angle. All sources start on
// the same audio sample and follow one common firing rate (rpm / 30 Hz).
export function powertrain(sound,clips,start){
  const engine=[]
  for(const [name,[,,firings]] of Object.entries(cues)){
    if(!firings)continue
    const clip=clips[name],air=intake.has(name)
    const rpm=30*firings/clip.duration
    const voice=sound.loop(clip,air?sound.inlet:sound.pipe,start)
    voice.rate.value=875/rpm
    engine.push({...voice,rpm,name,air})
  }
  const weights={}
  const gears=sound.loop(clips.gears,sound.engineBus,start)
  function drive(set,v,crank,load,cam,shift,field,profile,startFade=1){
    const interior=cam===0,hood=cam===1
    const race=!!(profile.twinCarbs||profile.sixteenValve)
    const sport=profile.weber?1:profile.sixteenValve?.64:race?.75:profile.rearEngine?.17:0
    const pickup=v.spec.pickup
    const idle=ramp(crank,920,1450)
    const lower=ramp(crank,1200,2030)
    const mid=ramp(crank,1670,3250)
    const upper=ramp(crank,3290,5060)
    const high=ramp(crank,3950,6100)
    const onCam=ramp(crank,2390,4480)
    // Loud induction masks the quiet tappets on a throttle blip. Keep
    // them on the idle and cruise bands where the recorded timbre fits.
    const valve=(1-.70*load)*(1-.47*shift)*(profile.rearEngine?1.19:pickup?.78:1)
    const throttle=.39+.61*load
    const coast=(1-load)*ramp(crank,2100,3860)*(1-shift)
    // Let the exhaust keep its low orders as the intakes open up.
    // The extra inlet on the twin-carb cars comes in under load.
    weights.tickover=.76*(1-idle)**.63
    weights.advance=(.18+.47*idle)*(1-lower)**.65
    weights.road=(.29*idle+.5*lower)*(1-.91*mid)*(1-.98*upper)
    weights.hard=.79*mid*(1-upper)**.67*(1-.46*coast)
    weights.pull=.78*upper**.73*(1-.36*coast)*(1-.46*sport*high)
    weights.liftOff=.52*coast
    weights.followers=valve*.156*(1-ramp(crank,1070,1610))
    weights.valveTrain=valve*.104*idle*(1-ramp(crank,1940,3100))
    weights.ram=(.19+.32*load+.15*sport)*lower*(1-onCam)**.75
    weights.mechanical=(.29+.29*load+.16*sport)*mid*(1-.86*high)
    weights.twins=(.08+.77*sport)*throttle*(.21*upper+.79*high)
    const pipe=(hood?.58:interior?.79:1.04-.35*field.front)*field.pipe*(pickup?1.11:1)
      *(1+.72*(v.condition?.exhaust||0))
    const inlet=(hood?1.31:interior?.78:.47+.39*field.front)*field.inlet*(pickup&&!race?.72:1)
    // The intake and tailpipe sum coherently at full throttle. Leave
    // headroom there for the road while retaining the idle presence.
    const volume=startFade*(1-.31*shift)*(.51+.192*load+.091*mid)*(1-.105*high*sport)
    for(const voice of engine){
      set(voice.rate,field.source*crank/voice.rpm,.018)
      set(voice.gain,weights[voice.name]*volume*(voice.air?inlet:pipe),voice.name==='followers'||voice.name==='valveTrain'?.012:.028)
    }

    // Gear mesh follows shaft speed, even when the clutch is released.
    const shaft=outputSpeed(v)
    const reverse=v.gear<0
    set(gears.rate,field.source*Math.min(3.2,.21+shaft*(reverse?.096:.03)),.023)
    set(gears.gain,ramp(shaft,.55,9.3)*(reverse?.174:.027+.056*load+.021*sport)
      *(pickup?1.23:1)*(1+1.14*(v.condition?.gearbox||0))
      *(interior?1:hood?.69:.36)*(1-.7*shift),.038)
  }
  return {engine,drive}
}
