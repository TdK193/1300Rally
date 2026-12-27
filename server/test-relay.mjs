// Relay smoke test: two clients join a fresh room; whichever gets seat 0
// acts as host (opts + start), the other sends one pedal input on start;
// the relayed input must reach client A.
import WebSocket from 'ws'

const room='T'+Date.now()
const wsA=new WebSocket(`ws://127.0.0.1:8765/${room}`)
const wsB=new WebSocket(`ws://127.0.0.1:8765/${room}`)
const log=(tag,m)=>console.log(tag,JSON.stringify(m))
let hostSent=false

wsA.on('open',()=>wsA.send(JSON.stringify({t:'join',name:'HostA',car:'battle-1300-17'})))
wsB.on('open',()=>wsB.send(JSON.stringify({t:'join',name:'GuestB',car:'battle-1300-18'})))
wsA.on('message',d=>handle('A',wsA,JSON.parse(d)))
wsB.on('message',d=>handle('B',wsB,JSON.parse(d)))

function handle(tag,ws,m){
  log(tag,m)
  if(m.t==='roster'&&m.seats[0]&&m.seats[1]&&!hostSent&&m.localSeat===0
      &&m.seats[0].name!=='Connecting'&&m.seats[1].name!=='Connecting'){
    hostSent=true
    ws.send(JSON.stringify({t:'opts',track:'ring',difficulty:1,dynamic:false}))
    ws.send(JSON.stringify({t:'start',cars:m.seats.map(p=>p?p.car:'battle-1300-17'),seed:1234}))
  }
  if(m.t==='start'&&m.localSeat===1)
    ws.send(JSON.stringify({t:'in',g:.5,b:0,n:.1,h:0,s:2}))
  if(tag==='A'&&m.t==='in'){
    console.log('RELAY-OK pedal input reached A:',JSON.stringify(m))
    process.exit(0)
  }
}
setTimeout(()=>{console.log('TIMEOUT');process.exit(1)},9000)
