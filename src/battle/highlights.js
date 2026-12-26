import {parts} from './breakage.js'
import {ticksPerSecond as hz} from '../replay.js'

const wheels=parts.wheels.reduce((mask,bit)=>mask|bit,0)
function loss(bits){
  if(bits&wheels)return 'Wheel torn off'
  if(bits&parts.bonnet)return 'Bonnet torn off'
  if(bits&parts.boot)return 'Rear lid torn off'
  if(bits&parts.wing)return 'Wing torn off'
  if(bits&(parts.front|parts.back))return 'Bumper torn off'
  return 'Side guard torn off'
}

// Index the actual solver step. A contact can span many steps and two
// receivers. Only keep the peak, preferring the player's side on a tie.
export class BattleHighlights{
  constructor(){
    this.peaks=[]
    this.history=[]
    this.events=0
  }
  prime(race){
    this.events=race.events.length
    this.history=race.entries.map(e=>({
      number:e.car.number,place:e.place,pending:null,contacts:e.contacts,laps:e.laps,
      missing:e.vehicle.condition.missing,serial:e.vehicle.condition.serial,
      last:{},upsideDown:false,flight:0
    }))
  }
  trim(start){
    this.peaks=this.peaks.filter(p=>p.tick>=start)
    for(const h of this.history)for(const kind in h.last)if(h.last[kind].tick<start)delete h.last[kind]
  }
  pin(seat,tick,kind,title,score,force=0){
    const h=this.history[seat],p=h.last[kind]
    if(p&&tick-p.start<2*hz){
      if(score+force<=p.score+p.force)return
      p.label='#'+h.number+' · '+title
      p.score=score;p.force=force;p.tick=tick
      return
    }
    const peak={seat,kind,tick,start:tick,score,force,label:'#'+h.number+' · '+title}
    this.peaks.push(peak)
    h.last[kind]=peak
  }
  observe(race){
    const tick=race.tick
    while(this.events<race.events.length){
      const {entry:e,status,lap}=race.events[this.events++]
      const title=status==='winner'?'Winner':status==='retired'?'Retired':'Out on lap '+lap
      this.pin(e.index,tick,status,title,status==='winner'?19:status==='retired'?17:13)
    }
    for(const e of race.entries){
      const i=e.index,h=this.history[i],v=e.vehicle,c=v.condition
      if(e.outAt!=null&&race.time-e.outAt>.01)continue
      const shed=c.missing&~h.missing
      if(shed)this.pin(i,tick,'loss',loss(shed),shed&wheels?18:shed&(parts.bonnet|parts.boot)?15:12.5)
      h.missing=c.missing
      if(c.serial!==h.serial){
        for(const hit of c.events){
          if(hit.id<=h.serial||hit.delta<2.8)continue
          this.pin(i,tick,'impact',hit.breakaway?'Breakthrough':'Impact',8,Math.min(4,hit.delta/3))
        }
        h.serial=c.serial
      }
      if(e.hitBy&&e.contacts!==h.contacts){
        this.pin(i,tick,'contact','Contact with #'+e.hitBy.car.number,7,Math.min(4,e.hitSpeed*.4))
        h.contacts=e.contacts
      }
      const rotation=v.excursion?.rotation
      const inverted=!!rotation&&rotation.x**2+rotation.z**2>.57
      if(inverted&&!h.upsideDown)this.pin(i,tick,'roll','Rollover',14)
      h.upsideDown=inverted
      if(e.status!=='racing')continue
      if(e.laps!==h.laps){
        this.pin(i,tick,'lap','Lap '+e.laps+' complete',5)
        h.laps=e.laps
      }
      // Ignore the starting stagger, eliminations and side-by-side noses
      // that swap their order twice before the exit of a bend.
      if(e.place!==h.place){
        if(tick>hz*3&&e.place<h.place&&race.order[e.place]?.status==='racing'){
          h.pending={tick,place:e.place,other:race.order[e.place].car.number}
        }else h.pending=null
        h.place=e.place
      }
      if(h.pending&&tick-h.pending.tick>=hz*.52){
        const {place,other,tick:at}=h.pending
        this.pin(i,at,'pass',place===1?'Takes the lead':'Passes #'+other+' for P'+place,place===1?10:6)
        h.pending=null
      }
      // The film also needs the same best jump, slide and splash as a
      // timed stage. Keep the driver's peaks separate from pack incidents.
      if(i===0){
        if(v.excursion||v.u<5||e.recoveryUntil>v.elapsed)h.flight=0
        else if(v.tyres.every(t=>t.normal<=.02))h.flight++
        else{
          if(h.flight>hz*.14){
            const air=h.flight/hz
            this.pin(i,tick-Math.ceil(h.flight*.5),'air',air.toFixed(2)+' s airborne',6,air)
          }
          h.flight=0
          if(v.film.splash>.082)this.pin(i,tick,'spray','Splash',5,v.film.splash)
          if(v.speed>20)this.pin(i,tick,'speed',Math.round(v.speed)+' km/h',1,v.speed/200)
        }
      }
      if(v.u>7&&Math.abs(v.v)>v.u*(i?.45:.165)&&!v.field&&!v.excursion&&tick%4===0){
        const angle=Math.round(Math.atan2(Math.abs(v.v),v.u)*180/Math.PI)
        this.pin(i,tick,'slide',angle+'° slide',4,angle/50)
      }
    }
  }
  select(start,end){
    const pins=[]
    const space=Math.max(hz*.65,(end-start)*.042)
    const value=p=>p.score+p.force+(p.seat===0?2.5:0)
    const candidates=this.peaks.filter(p=>p.tick>=start&&p.tick<=end)
    candidates.sort((a,b)=>value(b)-value(a)||a.tick-b.tick)
    for(const p of candidates){
      if(pins.some(q=>Math.abs(p.tick-q.tick)<space))continue
      pins.push(p)
      if(pins.length>=14)break
    }
    return pins.sort((a,b)=>a.tick-b.tick)
  }
}
