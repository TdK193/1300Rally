export const wiperModes=['Auto','Fast','Off']

// An eccentric linkage slows the blades before reversing at either stop.
// Turns count full cycles, including when a camera isn’t watching the screen.
export class WiperDrive {
  constructor(rain=0){
    this.rain=rain
    this.mode=0
    this.turns=0
    this.wait=.52
    this.running=false
    this.strokes=0
    this.clock=0
    this.parkedAt=-30
    this.duration=1
    this.washes=0
    this.washAt=-30
    this.washTo=0
    this.edge=0
    this.ahead=0
    this.cleared=0
    this.stroke=0
  }
  // Soil loads on the unswept border and either side of the current
  // blade pass. All three live on the motor so replay and switching to
  // the outside camera cannot clean the windscreen.
  deposit(amount){
    if(!(amount>0))return
    const rate=Math.min(1,amount)
    this.edge+=rate*(1-this.edge)
    this.ahead+=rate*(1-this.ahead)
    this.cleared+=rate*(1-this.cleared)
  }
  rinse(dose){
    if(dose<=0||this.edge<=0)return
    const remaining=Math.exp(-dose)
    this.edge*=remaining;this.ahead*=remaining;this.cleared*=remaining
  }
  wash(){
    if(this.clock-this.washAt<.6)return false
    this.washes++
    this.washAt=this.clock
    this.washTo=Math.ceil(this.turns)+2
    if(!this.running)this.wait=.18
    return true
  }
  startPass(turn,wet){
    this.stroke=turn
    this.ahead=this.cleared
    // A dry blade smears dust. Soak it with the pump or rain to lift it.
    this.cleared*=turn<this.washTo?.27:.963-.48*wet
  }
  cycle(){
    this.mode=(this.mode+1)%wiperModes.length
    if(this.mode!==2)this.wait=0
    return wiperModes[this.mode]
  }
  step(dt,speed,cover=0){
    this.clock+=dt
    const rain=this.rain*(1-cover)
    const auto=this.mode===0&&rain>.02
    const wet=Math.min(1,rain*(1+Math.abs(speed)*.019))
    this.rinse(.047*wet*dt)
    while(dt>1e-8){
      const fast=this.mode===1||this.turns<this.washTo
      if(!this.running){
        if(!fast&&!auto){
          if(cover>.9)this.wait=Math.min(this.wait,.69)
          return
        }
        const elapsed=Math.min(dt,this.wait)
        this.wait-=elapsed;dt-=elapsed
        if(this.wait>1e-8||dt<1e-8)return
        this.running=true;this.strokes++
        this.startPass(this.turns,wet)
      }
      const duration=fast?.766:1.134-wet*.148
      this.duration=duration
      const end=Math.floor(this.turns)+1
      const elapsed=Math.min(dt,(end-this.turns)*duration)
      const before=this.turns
      this.turns+=elapsed/duration
      if(before<end-.5&&this.turns>=end-.5){
        this.strokes++
        this.startPass(end-.5,wet)
      }
      dt-=elapsed
      if(end-this.turns<1e-8){
        this.turns=end;this.running=false
        this.parkedAt=this.clock-dt
        this.ahead=this.cleared
        this.wait=this.mode===1||end<this.washTo?0:.10+4.9*(1-wet)**1.8
      }
    }
  }
}
