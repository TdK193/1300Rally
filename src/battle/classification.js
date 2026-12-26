// Distances are signed, unwrapped metres. Grid boxes are behind zero, so
// crossing the stripe at the start can never complete a lap.
export const fieldSize=6
export const frontRow=-5
export const difficulties=['Rookie','Club','Expert']

export function initEntry(index,grid,extra={}){
  return {
    ...extra,index,grid,distance:frontRow-7*Math.floor(grid/2),place:grid+1,
    status:'racing',laps:0,crossings:[0],bestLap:Infinity,contacts:0,
    recoveryUntil:0,missedGate:false,topSpeed:0,reason:'',outAt:null,outLap:null
  }
}

function onRoad(a,b){
  // A spin back over the line cannot put a banked driver in the cut zone.
  return b.laps-a.laps||b.distance-a.distance||a.place-b.place||a.index-b.index
}

export class Knockout{
  constructor(entries,length){
    this.entries=entries
    this.length=length
    this.order=entries.slice().sort(onRoad)
    this.active=entries.length
    this.lap=1
    this.events=[]
    this.time=0
    this.winner=null
  }
  get over(){return this.active<=1}
  get lastLap(){return this.lap+Math.max(0,this.active-2)}
  get danger(){return this.over?null:this.order[this.active-1]}
  // Interpolate the instant each nose hits the stripe. A faster car may
  // be farther along by the end of this fixed tick and still have lost.
  move(entry,delta,dt){
    if(entry.status!=='racing'||this.over)return
    const before=entry.distance
    entry.distance+=delta
    const finish=(entry.laps+1)*this.length
    if(delta>0&&before<finish&&entry.distance>=finish){
      const cross=this.time+dt*(finish-before)/delta
      const lap=cross-entry.crossings[entry.laps]
      entry.bestLap=Math.min(entry.bestLap,lap)
      entry.crossings[++entry.laps]=cross
    }
  }
  remove(e,status,reason){
    e.status=status
    e.reason=reason
    e.outAt=this.time
    e.outLap=this.lap
    e.place=this.active--
    this.events.push({time:this.time,lap:this.lap,entry:e,status})
  }
  // All six cars are evaluated together, after collision impulses. A
  // retirement removes a car from contention independent of lap position.
  decide(dt){
    if(this.over)return
    this.time+=dt
    const order=this.order
    order.sort((a,b)=>a.status==='racing'&&b.status==='racing'?onRoad(a,b):a.place-b.place)
    for(let i=this.active-1;i>=0;i--){
      const e=order[i]
      if(e.retirement){
        this.remove(e,'retired',e.retirement)
        order.splice(i,1)
        order.splice(this.active,0,e)
      }
    }
    while(this.active>1){
      let last=null
      // As soon as all but one have banked the lap, the last car
      // cannot catch up. This also handles a stopped or lapped driver.
      for(let i=0;i<this.active;i++){
        const e=order[i]
        if(e.laps<this.lap){
          if(last&&last.laps<this.lap){last=null;break}
          last=e
        }else if(!last||last.laps>=this.lap&&e.crossings[this.lap]>=last.crossings[this.lap]){
          last=e
        }
      }
      if(!last)break
      this.remove(last,'eliminated','Last on lap '+this.lap)
      order.splice(order.indexOf(last),1)
      order.splice(this.active,0,last)
      if(!this.over)this.lap++
    }
    for(let i=0;i<this.active;i++)order[i].place=i+1
    if(this.active===1){
      const e=this.winner=order[0]
      e.status='winner'
      this.events.push({time:this.time,lap:this.lap,entry:e,status:'winner'})
    }
  }
}
