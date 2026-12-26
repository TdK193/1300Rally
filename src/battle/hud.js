import {stagePoint} from '../stages.js'
import {feedback,setText} from '../hud.js'
import {time} from '../timing.js'
import {colour,routePlot} from './menu.js'
import {circuitDelta} from './contact.js'
import {parts} from './breakage.js'

function tower(race){
  const {box,path}=routePlot(race.track)
  return `<div class="tower">
      <div class="runningOrder"><span>Pos <b></b> <i></i></span><span>Lap <b></b> <i></i></span></div>
      <ol>${race.entries.map(e=>`<li style="${colour(e.car)}" class="${e.index?'':'me'}"><span></span><i></i>
        <em>${e.car.number}</em><b>${e.index?e.car.battleName:'You'}</b><small></small></li>`).join('')}</ol>
      <div class="cut" role="status"></div>
    </div>
    <div class="circuitMap">
      <svg viewBox="${box}" aria-label="Circuit map">
        <path d="${path}" stroke="#030a12ae" stroke-width="23" fill="none"/>
        <path d="${path}" stroke="#fff9e9d8" stroke-linejoin="round" stroke-width="10" fill="none"/>
        <path d="M-21 0h42" stroke="#f8a311" stroke-width="12"/>
        ${race.entries.slice().reverse().map(e=>`<circle data-seat="${e.index}" r="${e.index?10:14}" stroke="#10171c" stroke-width="4" fill="${e.index?e.car.livery.colour:'#ffcc24'}"/>`).join('')}
      </svg><div>${race.track.name} <time></time></div>
    </div>
    <div class="alongside left" hidden></div><div class="alongside right" hidden></div>`
}

export class BattleHud{
  constructor(el){
    this.el=el
  }
  clear(){
    this.el.parentElement.classList.remove('inBattle')
    this.el.hidden=true
    this.el.replaceChildren()
  }
  start(race){
    const el=this.el
    el.parentElement.classList.add('inBattle')
    el.innerHTML=tower(race)
    el.hidden=false
    this.bars=el.querySelectorAll('.runningOrder b,.runningOrder i')
    this.message=el.querySelector('.cut')
    this.time=el.querySelector('time')
    this.rows=el.querySelectorAll('li')
    this.warnings=el.querySelectorAll('.alongside')
    this.dots=race.entries.map(e=>el.querySelector(`[data-seat="${e.index}"]`))
    this.seen=0
    this.missing=0
    this.laps=0
    this.update(race)
  }
  update(race){
    const {player:me,lap,active,danger,events}=race,v=me.vehicle
    const lapNow=Math.min(me.laps+1,race.lastLap)
    const numerals=[me.place,'/ '+active,lapNow,'/ '+race.lastLap]
    this.bars.forEach((b,i)=>setText(b,numerals[i]))
    setText(this.time,time(race.time))
    let left=false,right=false,banked=0
    for(const e of race.order){
      const row=this.rows[e.index],dot=this.dots[e.index]
      const out=e.status!=='racing'&&e.status!=='winner'
      const distance=e.distance-me.distance
      const gap=(distance<0?'−':'+')+Math.round(Math.abs(distance))+' m'
      const label=out?e.status==='retired'?'DNF':'OUT':e===me?v.draft>.15?'Draft':'':Math.abs(distance)<.5?'Level':gap
      setText(row.lastElementChild,label)
      setText(row.firstElementChild,e.place)
      row.style.order=e.place
      row.classList.toggle('out',out)
      row.classList.toggle('tail',e===danger)
      dot.style.display=out?'none':''
      if(out)continue
      const other=e.vehicle
      const p=stagePoint(race.track,other.s,other.offset)
      dot.setAttribute('cx',p.x)
      dot.setAttribute('cy',p.z)
      if(e.laps>=lap)banked++
      if(e!==me&&!other.excursion&&!v.excursion){
        const ahead=circuitDelta(race.track,v.s,other.s)
        const side=other.offset-v.offset
        if(ahead<1.6&&ahead> -5.2&&Math.abs(side)<4.4){
          if(side<-.6)left=true
          if(side>.6)right=true
        }
      }
    }
    this.warnings[0].hidden=!left
    this.warnings[1].hidden=!right
    let urgent=false,message
    if(me.missedGate)message='Missed gate · Waiting for a gap'
    else if(me.waitForGap>race.time)message='Waiting for a gap'
    else if(me.waitForGap&&me.waitForGap>race.time-1.6)message='Blocked · Retry reset'
    else if(me.recoveryUntil>v.elapsed)message='Recovery  '+(me.recoveryUntil-v.elapsed).toFixed(1)+' s'
    else if(Math.abs(v.yaw)>2.05&&v.u>3||v.u< -2&&Math.abs(v.yaw)<1.12)message='Wrong way'
    else if(me.laps>=lap)message='Safe on lap '+lap
    else if(danger===me){
      urgent=true
      message='Pass #'+race.order[active-2].car.number+' to survive'
    }else if(active===2)message='Final duel'
    else if(banked===active-2)message='One spot left'
    else message='#'+danger?.car.number+' at risk'
    this.message.classList.toggle('urgent',urgent)
    setText(this.message,message)
    const broken=v.condition.missing&~this.missing
    this.missing|=broken
    if(events.length>this.seen){
      const news=events.slice(this.seen).filter(e=>e.status!=='winner')
      const last=news.at(-1)
      if(last){
        const newsLine=news.map(e=>'#'+e.entry.car.number+' '+e.status).join(' · ')
        feedback(newsLine+'  ·  '+active+' left',2.2)
      }
      this.seen=events.length
    }else if(me.laps>this.laps)feedback('Lap '+me.laps+'  ·  '+time(me.crossings.at(-1)-me.crossings.at(-2)),1.9)
    else if(broken){
      const rear=v.spec.pickup||v.spec.estate?'Tailgate':v.spec.rearEngine?'Engine cover':'Boot lid'
      const what=parts.wheels.some(bit=>broken&bit)?'Wheel':broken&parts.bonnet?'Bonnet':broken&parts.boot?rear:broken&parts.wing?'Rear wing':
        broken&parts.front?'Front bumper':broken&parts.back?'Rear bumper':broken&parts.left?'Left guard':'Right guard'
      feedback(what+' lost',1.5)
    }
    this.laps=me.laps
  }
}
