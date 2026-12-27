import {battleTracks} from './tracks.js'
import {raceWeather} from '../forecast.js'
import {battleCars} from './cars.js'
import {BattleRace} from './race.js'
import {BattleTape} from './tape.js'
import {BattleHud} from './hud.js'
import {Pack} from './pack.js'
import {FieldAudio} from './sound.js'
import {GridLens} from './camera.js'
import {difficulties} from './classification.js'
import {battleKey,battleMenu,recordBattle,podium} from './menu.js'
import {Online} from '../net/online.js'
import {OnlineRace} from '../net/onlineRace.js'

export class BattleSession{
  constructor(view,store,get,donor,element){
    this.view=view
    this.store=store
    this.get=get
    const saved=get('battle.setup')
    const car=battleCars.find(c=>c.id===saved.car)??battleCars.find(c=>c.baseId===donor.id)??battleCars[0]
    const track=battleTracks.find(t=>t.id===saved.track)??battleTracks[0]
    const difficulty=Number.isInteger(saved.difficulty)&&difficulties[saved.difficulty]?saved.difficulty:1
    this.options={car,track,difficulty,dynamic:!!saved.dynamic,seed:Math.floor(Math.random()*4294967296)}
    this.hud=new BattleHud(element)
    this.pack=new Pack()
    this.sound=new FieldAudio()
    this.grid=new GridLens()
    this.result=new GridLens(true)
    this.net=null
    this.netRoom='RALLY'
    this.netName='Driver '+String(Math.floor(Math.random()*90)+10)
    this.startMsg=null
    this.onRefresh=null
    this.onStartRace=null
    this.netError=null
  }
  setup(){
    this.hud.clear()
    const {car,track,difficulty,dynamic}=this.options
    this.store('battle.setup',{car:car.id,track:track.id,difficulty,dynamic})
    return battleMenu(this.options,this.get(battleKey(this.options)),this.netPanel())
  }
  choose(type,arg){
    const value=Number(arg),{car,track,difficulty}=this.options
    const next={...this.options}
    if(type==='machine')next.car=battleCars[value]
    if(type==='choose')next.car=battleCars[(battleCars.indexOf(car)+value+battleCars.length)%battleCars.length]
    if(type==='circuit')next.track=battleTracks[value]
    if(type==='strength')next.difficulty=value
    if(type==='weather')next.dynamic=!next.dynamic
    if(next.car===car&&next.track===track&&next.difficulty===difficulty&&next.dynamic===this.options.dynamic)return false
    this.options=next
    if(this.net){
      if(next.car!==car)this.net.send({t:'pick',car:next.car.id})
      if(this.net.host===this.net.seat)this.net.send({t:'opts',track:next.track.id,difficulty:next.difficulty,dynamic:next.dynamic})
    }
    return true
  }
  // Serialize asset uploads. Rapid left/right selections only prepare the
  // final grid, and Start waits for that exact set of chassis and scenery.
  preview(){
    if(!this.loading){
      document.body.classList.add('gridBusy')
      this.loading=this.prepare().finally(()=>{
        document.body.classList.remove('gridBusy')
        this.loading=null
      })
    }
    return this.loading
  }
  async prepare(){
    const view=this.view
    const sig=this.net&&this.startMsg?this.startMsg.cars.join(',')+'|'+this.startMsg.track:'solo'
    do{
      const pick=this.options
      if(this.ready?.sig===sig&&this.ready.car===pick.car&&this.ready.track===pick.track&&this.ready.dynamic===pick.dynamic&&this.race?.preview&&this.pack.view===view)return
      this.pack.detach()
      await view.setCar(pick.car)
      if(this.options!==pick)continue
      await view.race(pick.track,raceWeather(pick.track,pick.dynamic))
      if(this.options!==pick)continue
      const race=this.create(pick,true)
      await this.pack.prepare(race)
      if(this.options!==pick)continue
      this.pack.bind(view,race)
      this.race=race
      this.ready=pick
      this.ready.sig=sig
      this.grid.age=0
      this.draw(0)
      return
    }while(true)
  }
  create(pick,preview=false){
    if(this.net&&this.startMsg){
      const m=this.startMsg
      const track=battleTracks.find(t=>t.id===m.track)??pick.track
      const cars=m.cars.map(id=>battleCars.find(c=>c.id===id)??battleCars[0])
      return new OnlineRace({cars,track,difficulty:m.difficulty,course:this.view.world.course,
        climate:raceWeather(track,m.dynamic),localSeat:this.net.seat??0,preview})
    }
    return new BattleRace({...pick,preview,course:this.view.world.course,climate:this.view.climate})
  }
  // Room UI, relay handshakes and the per-tick feed of relayed pedals.
  netPanel(){
    const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
    const online=!!this.net
    const seats=this.net?.roster??Array(6).fill(null)
    const seat=this.net?.seat
    const chips=seats.map((p,i)=>`<span class="netSeat${i===seat?' self':''}">${p?esc(p.name):'Open'}</span>`).join('')
    const isHost=this.net?.host!=null&&this.net.host===this.net.seat
    const note=online?`<p class="netNote">${isHost?'You are the host. Pick the circuit, press <kbd>Enter</kbd> and everyone races this grid.':seat==null?'Joined. Waiting for a free seat…':`Seat ${seat+1} ready. Waiting for the host to start.`}</p>`
      :'<p class="netNote">Join the same room code on two machines: the host picks circuit and cars, Enter starts the race for everyone.</p>'
    return `<div class="netPanel">
      <label class="netRoom">Room<input id="netRoom" value="${esc(this.netRoom)}" maxlength="12" spellcheck="false"></label>
      <button class="netJoin" data-act="netjoin">${online?'Leave room':'Join room'}</button>
      <div class="netRoster">${chips}</div>
      ${this.netError?`<p class="netError">${esc(this.netError)}</p>`:''}
      ${note}
    </div>`
  }
  netJoin(){
    if(this.net){
      this.net.leave()
      this.net=null
      this.startMsg=null
      this.netError=null
      this.onRefresh?.()
      return true
    }
    const room=(document.getElementById('netRoom')?.value||'RALLY').trim().toUpperCase()||'RALLY'
    this.netRoom=room
    this.netError=null
    this.net=new Online(this)
    this.net.connect(room)
    this.onRefresh?.()
    return true
  }
  netRoster(m){
    this.net.roster=m.seats
    this.net.seat=m.localSeat
    if(m.opts){
      const track=battleTracks.find(t=>t.id===m.opts.track)
      if(track)this.options={...this.options,track,difficulty:m.opts.difficulty,dynamic:!!m.opts.dynamic}
    }
    const cars=m.seats.map((p,i)=>p?(battleCars.find(c=>c.id===p.car)??battleCars[i]).id:battleCars[i].id)
    this.startMsg={cars,seed:this.startMsg?.seed??Math.floor(Math.random()*4294967296),
      track:this.options.track.id,difficulty:this.options.difficulty,dynamic:this.options.dynamic}
    this.onRefresh?.()
    this.preview().catch(()=>{})
  }
  netStart(m){
    this.startMsg={cars:m.cars,seed:m.seed,track:m.track,difficulty:m.difficulty,dynamic:!!m.dynamic}
    const track=battleTracks.find(t=>t.id===m.track)
    if(track)this.options={...this.options,track,difficulty:m.difficulty,dynamic:!!m.dynamic}
    this.onStartRace?.(true)
  }
  launchOnline(){
    if(!this.net?.ws)return
    if(this.net.host!==this.net.seat)return
    if(!this.net.rosterStable())return
    const seats=this.net.roster??[]
    if(seats.filter(p=>p).length<2)return
    const cars=seats.map((p,i)=>p?(battleCars.find(c=>c.id===p.car)??battleCars[i]).id:battleCars[i].id)
    if(!Array.isArray(cars)||cars.length!==6)return
    this.net.send({t:'start',cars,seed:Math.floor(Math.random()*4294967296)})
  }
  netRoomFull(code){
    this.net=null
    this.startMsg=null
    this.netError=`Room "${code}" is full. Pick another code or wait for a seat to open.`
    this.onRefresh?.()
  }
  advance(race,input,settings){
    if(this.net&&this.net.roster)
      for(const entry of race.entries)
        this.tape.controls[entry.index]=entry.index===this.net.seat?input:(this.net.inputs[entry.index]??null)
    this.tape.advance(race,input,settings)
    if(this.net?.ws)this.net.sendInput(input)
  }
  draw(dt,finished=false){
    const lens=finished?this.result:this.grid
    lens.advance(dt)
    const v=this.race.player.vehicle
    if(!finished){
      for(const entry of this.race.entries)entry.vehicle.wiper.step(dt,0)
    }
    this.view.draw(v,2,dt,0,lens)
  }
  start(){
    this.tape=new BattleTape()
    this.scorecard=null
    this.race=this.create(this.options)
    this.pack.bind(this.view,this.race)
    this.race.player.vehicle.countdown=3
    this.hud.start(this.race)
    return this.race.player.vehicle
  }
  score(){
    if(!this.scorecard){
      const key=battleKey(this.options)
      const result=recordBattle(this.race,this.get(key))
      this.store(key,result)
      this.scorecard=podium(this.race,result)
    }
    this.draw(0,true)
    return this.scorecard
  }
  dispose(){
    this.sound.dispose()
    this.pack.dispose()
    this.hud.clear()
  }
}
