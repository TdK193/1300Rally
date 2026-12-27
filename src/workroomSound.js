import {hash} from './variation.js'
import {spatialPoint} from './acoustics.js'

// Benches along the walls of the garage, metres from the middle of the car.
// The camera walks round the car, so a job stays at its own bench.
const benches=[[-4.6,1,-3.1],[4.9,.9,-2.2],[-4.1,.7,3.6],[4.4,1.1,3.9],[.8,1,-5.4]]

// One mechanic: a few sounds from one bench, a pause, then on to the next.
export class Workroom{
  constructor(sound,dest){
    this.point=spatialPoint(sound,dest)
    this.dest=dest
    this.count=0
  }
  update(sound,cam){
    const c=sound.ctx,t=c.currentTime
    const job=Math.floor(this.count/3),bench=benches[Math.floor(hash(job*7+2)*benches.length)]
    if(this.point){
      if(cam)this.point.world(cam,...bench,t)
      else this.point.aim(...bench,t)
    }
    this.next??=t+2.6
    if(t<this.next)return
    const n=this.count++,clip=sound.sampler?.pick('benchwork',n)
    // Let the last sound ring out before the direction changes.
    this.next=t+(n%3===2?7+8*hash(n+5):1.7+2.6*hash(n+3))
    if(!clip)return
    const node=c.createBufferSource(),gain=c.createGain()
    node.buffer=clip
    node.playbackRate.value=.95+.1*hash(n*3+1)
    gain.gain.value=.26+.17*hash(n+8)
    node.connect(gain).connect(this.point?.node??this.dest)
    node.onended=()=>{node.disconnect();gain.disconnect()}
    node.start(t)
  }
  end(){this.point?.node.disconnect()}
}
