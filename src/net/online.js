// Room relay client. The latest pedal state per seat is kept ready for the
// 120 Hz race step; own inputs are sent once per tick, so remote cars are
// driven by real inputs, not scripted pace. A relay server must be running:
// node server/multiplayer-server.mjs. Add ?net=host to reach a remote relay.
const r3=x=>Math.round(x*1e3)/1e3
const clampNum=(x,min,max)=>Math.min(max,Math.max(min,Number(x)||0))
const clampDrive=inp=>({
  gas:clampNum(inp.gas,0,1),
  brake:clampNum(inp.brake,0,1),
  turn:clampNum(inp.turn,-1,1),
  hand:inp.hand?1:0,
  shift:Math.max(-1,Math.min(3,Math.trunc(Number(inp.shift)||0)))
})

export class Online{
  constructor(session){
    this.session=session
    this.ws=null
    this.room='RALLY'
    this.seat=null
    this.roster=null
    this.host=null
    this.inputs=[]
    this.rosterChangedAt=0
  }
  connect(room){
    const host=new URLSearchParams(location.search).get('net')||location.hostname||'127.0.0.1'
    const ws=new WebSocket(`ws://${host}:8765/${room}`)
    this.ws=ws
    this.room=room
    ws.onmessage=e=>{try{this.receive(JSON.parse(e.data))}catch{}}
    ws.onopen=()=>ws.send(JSON.stringify({t:'join',name:this.session.netName,car:this.session.options.car.id}))
    ws.onclose=()=>{
      this.ws=null
      this.roster=null
      this.inputs=[]
      this.seat=null
      this.host=null
      this.session.startMsg=null
      this.session.net=null
      this.session.onRefresh?.()
    }
  }
  leave(){
    if(this.ws){
      try{this.ws.send(JSON.stringify({t:'bye'}))}catch{}
      this.ws.close()
    }
    this.ws=null
    this.roster=null
    this.inputs=[]
    this.seat=null
    this.host=null
  }
  send(obj){
    if(this.ws?.readyState===1)this.ws.send(JSON.stringify(obj))
  }
  sendInput(inp){
    if(!inp)return
    this.send({t:'in',g:r3(inp.gas),b:r3(inp.brake),n:r3(inp.turn),h:inp.hand?1:0,s:inp.shift|0})
  }
  // Is the roster ready to start a race? No open seats still joining, and
  // no roster change in the last few hundred ms.
  rosterStable(){
    if(!this.roster||this.host==null)return false
    if(this.roster.some(s=>s&&s.name==='Connecting'))return false
    if(this.roster.filter(s=>s).length<2)return false
    return Date.now()-this.rosterChangedAt>=300
  }
  receive(m){
    if(m.t==='roster'){
      this.roster=m.seats??[]
      this.host=Number.isInteger(m.host)?m.host:null
      this.seat=m.localSeat
      // Drop relayed inputs for seats that just freed up; they must not
      // keep driving a disconnected peer's car.
      for(let i=0;i<this.inputs.length;i++){
        if(!this.roster[i])this.inputs[i]=null
      }
      this.rosterChangedAt=Date.now()
      this.session.netRoster(m)
    }else if(m.t==='start'){
      this.session.netStart(m)
    }else if(m.t==='in'){
      const input=clampDrive({gas:m.g,brake:m.b,turn:m.n,hand:m.h,shift:m.s})
      this.inputs[m.seat]={gas:input.gas,brake:input.brake,turn:input.turn,hand:!!input.hand,shift:input.shift}
    }else if(m.t==='full'){
      this.leave()
      this.session.netRoomFull?.(m.code)
    }
  }
}
