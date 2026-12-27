// Room relay server for 1300Rally online battles.
// Clients connect to ws://<host>:8765/<ROOM-CODE>. Seats are assigned in
// join order (0..5). The lowest occupied seat is the host: it sends 'start'
// with the shared six-car grid, and the server relays the start and every
// pedal input. Empty rooms are purged, pedal inputs are clamped, and the
// start payload is validated before it reaches any client.
import {WebSocketServer} from 'ws'

const PORT=process.env.PORT?Number(process.env.PORT):8765
const FIELD=6
const MAX_MESSAGES_PER_SECOND=3000
const rooms=new Map()

function getRoom(code){
  if(!rooms.has(code))rooms.set(code,{code,seats:Array(FIELD).fill(null),clients:[],opts:null})
  return rooms.get(code)
}

function rosterFor(room){
  return room.seats.map(s=>s?{name:s.name,car:s.car}:null)
}

// The current host is the lowest occupied seat. Never trust seat 0 alone:
// it may have left, and a race must still be startable.
function hostSeat(room){
  return room.seats.findIndex(s=>s&&s.name!=='Connecting')
}

function send(ws,msg){
  if(ws.readyState===1)ws.send(JSON.stringify(msg))
}

function broadcastRoster(room){
  for(const c of room.clients)
    send(c.ws,{t:'roster',seats:rosterFor(room),localSeat:c.seat,host:hostSeat(room),opts:room.opts})
}

function clampInput(m){
  return {
    g:Math.min(1,Math.max(0,Number(m.g)||0)),
    b:Math.min(1,Math.max(0,Number(m.b)||0)),
    n:Math.min(1,Math.max(-1,Number(m.n)||0)),
    h:m.h?1:0,
    s:Math.min(3,Math.max(-1,Math.trunc(Number(m.s)||0)))
  }
}

const wss=new WebSocketServer({port:PORT,maxPayload:4*1024})
console.log(`1300Rally relay listening on ws://127.0.0.1:${PORT}`)

wss.on('connection',(ws,req)=>{
  const code=(decodeURIComponent(req.url.split('?')[0]).split('/').filter(Boolean)[0]||'RALLY').toUpperCase()
  const room=getRoom(code)
  const seat=room.seats.findIndex(s=>!s)
  if(seat<0){
    send(ws,{t:'full',code})
    ws.close()
    return
  }
  // Reserve the seat at connect so two join orders cannot collide.
  room.seats[seat]={name:'Connecting',car:'battle-1300-17'}
  const client={ws,seat}
  room.clients.push(client)
  let left=false
  let messagesThisSecond=0
  let messageLimitTimer=0

  ws.on('message',raw=>{
    const now=Date.now()
    if(now-messageLimitTimer>=1000){messagesThisSecond=0;messageLimitTimer=now}
    messagesThisSecond++
    if(messagesThisSecond>MAX_MESSAGES_PER_SECOND)return
    let m
    try{m=JSON.parse(raw)}catch{return}
    if(m.t==='join'){
      if(room.seats[seat]){
        room.seats[seat]={name:String(m.name||'Driver').slice(0,24),car:String(m.car||'battle-1300-17')}
        broadcastRoster(room)
      }
      return
    }
    if(m.t==='pick'&&room.seats[seat]){
      room.seats[seat].car=String(m.car||room.seats[seat].car)
      broadcastRoster(room)
      return
    }
    if(m.t==='opts'&&seat===hostSeat(room)){
      room.opts={track:String(m.track||room.opts?.track||''),difficulty:Number(m.difficulty)||1,dynamic:!!m.dynamic}
      broadcastRoster(room)
      return
    }
    if(m.t==='start'&&seat===hostSeat(room)){
      if(room.seats.some(s=>s&&s.name==='Connecting'))return
      const humans=room.seats.filter(s=>s)
      if(humans.length<2)return
      const cars=Array.isArray(m.cars)?m.cars.slice(0,FIELD).map(c=>String(c||'')):[]
      if(cars.length!==FIELD||cars.some(c=>!c))return
      const msg={t:'start',cars,seed:Number(m.seed)||0,
        track:room.opts?.track||'',difficulty:room.opts?.difficulty||1,dynamic:!!room.opts?.dynamic}
      for(const c of room.clients)send(c.ws,{...msg,localSeat:c.seat})
      return
    }
    if(m.t==='in'){
      const input=clampInput(m)
      const relay={t:'in',seat,g:input.g,b:input.b,n:input.n,h:input.h,s:input.s}
      for(const c of room.clients)send(c.ws,relay)
      return
    }
    if(m.t==='bye')leave()
  })
  function leave(){
    if(left)return
    left=true
    room.seats[seat]=null
    room.clients=room.clients.filter(c=>c!==client)
    if(!room.clients.length){rooms.delete(room.code);return}
    broadcastRoster(room)
  }
  ws.on('close',leave)
  ws.on('error',leave)
  broadcastRoster(room)
})
