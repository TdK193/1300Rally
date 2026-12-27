// Room relay server for 1300Rally online battles.
// Clients connect to ws://<host>:8765/<ROOM-CODE>. Seats are assigned in
// join order (0..5). Seat 0 is the host: it sends 'start' with the shared
// six-car grid, and the server relays the start and every pedal input.
import {WebSocketServer} from 'ws'

const PORT=process.env.PORT?Number(process.env.PORT):8765
const FIELD=6
const rooms=new Map()

function getRoom(code){
  if(!rooms.has(code))rooms.set(code,{code,seats:Array(FIELD).fill(null),clients:[],opts:null})
  return rooms.get(code)
}

function rosterFor(room){
  return room.seats.map(s=>s?{name:s.name,car:s.car}:null)
}

function send(ws,msg){
  if(ws.readyState===1)ws.send(JSON.stringify(msg))
}

function broadcastRoster(room){
  for(const c of room.clients)
    send(c.ws,{t:'roster',seats:rosterFor(room),localSeat:c.seat,opts:room.opts})
}

const wss=new WebSocketServer({port:PORT})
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
  ws.on('message',raw=>{
    let m
    try{m=JSON.parse(raw)}catch{return}
    if(m.t==='join'){
      room.seats[seat]={name:String(m.name||'Driver').slice(0,24),car:String(m.car||'battle-1300-17')}
      broadcastRoster(room)
    }
    if(m.t==='pick'&&room.seats[seat]){
      room.seats[seat].car=String(m.car)
      broadcastRoster(room)
    }
    if(m.t==='opts'&&seat===0){
      room.opts={track:String(m.track),difficulty:Number(m.difficulty)||1,dynamic:!!m.dynamic}
      broadcastRoster(room)
    }
    if(m.t==='start'&&seat===0){
      const humans=room.clients.filter(c=>room.seats[c.seat])
      if(humans.length<2||!room.opts)return
      const msg={t:'start',cars:(m.cars||[]).slice(0,FIELD),seed:Number(m.seed)|0,
        track:room.opts.track,difficulty:room.opts.difficulty,dynamic:room.opts.dynamic}
      for(const c of room.clients)send(c.ws,{...msg,localSeat:c.seat})
    }
    if(m.t==='in'){
      const relay={t:'in',seat,g:m.g,b:m.b,n:m.n,h:m.h,s:m.s}
      for(const c of room.clients)send(c.ws,relay)
    }
    if(m.t==='bye')leave()
  })
  function leave(){
    room.seats[seat]=null
    room.clients=room.clients.filter(c=>c!==client)
    broadcastRoster(room)
  }
  ws.on('close',leave)
  broadcastRoster(room)
})
