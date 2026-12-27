// Renders the game's own mixer offline, driving the real vehicle physics.
//   node tools/soundRig.mjs out.wav '{"stage":"apuseni","from":200,"seconds":12,"mode":0}'
// Several "file json" pairs render side by side in separate pages.
import {createServer} from 'vite'
import {spawn} from 'node:child_process'
import {mkdtemp,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir,homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
async function chrome(){
  if(process.env.CHROME)return process.env.CHROME
  const cache=join(homedir(),'Library/Caches/ms-playwright')
  const shells=(await readdir(cache)).filter(n=>n.startsWith('chromium_headless_shell')).sort()
  return join(cache,shells.at(-1),'chrome-headless-shell-mac-arm64/chrome-headless-shell')
}
function connect(url){
  const ws=new WebSocket(url),pending=new Map(),sessions=new Map()
  let id=0
  ws.onmessage=({data})=>{
    const m=JSON.parse(data)
    if(m.id){
      const {ok,no}=pending.get(m.id)
      pending.delete(m.id)
      return m.error?no(Error(m.error.message)):ok(m.result)
    }
    sessions.get(m.sessionId)?.(m)
  }
  const send=(method,params={},sessionId)=>new Promise((ok,no)=>{
    pending.set(++id,{ok,no})
    ws.send(JSON.stringify({id,method,params,sessionId}))
  })
  return new Promise(ok=>{ws.onopen=()=>ok({send,sessions,close:()=>ws.close()})})
}

const jobs=[]
for(let i=2;i<process.argv.length;i+=2)jobs.push([process.argv[i],JSON.parse(process.argv[i+1]||'{}')])
const server=await createServer({root,configFile:false,logLevel:'error',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
  plugins:[{name:'rig',configureServer(s){
    s.middlewares.use('/rig.html',(q,r)=>{r.setHeader('content-type','text/html');r.end('<!doctype html><title>rig</title>')})
  }}]})
await server.listen()
const origin='http://127.0.0.1:'+server.httpServer.address().port
const profile=await mkdtemp(join(tmpdir(),'rally-rig-'))
const shell=spawn(await chrome(),['--remote-debugging-port=0','--user-data-dir='+profile,'--mute-audio','about:blank'])
let failed=0
try{
  const address=await new Promise((ok,no)=>{
    let text=''
    shell.stderr.on('data',d=>{const m=(text+=d).match(/ws:\/\/\S+/);if(m)ok(m[0])})
    shell.on('exit',()=>no(Error('Browser closed\n'+text)))
  })
  const {send,sessions,close}=await connect(address)
  await Promise.all(jobs.map(async([file,scene])=>{
    try{
      const {targetId}=await send('Target.createTarget',{url:'about:blank'})
      const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
      const page=(m,p)=>send(m,p,sessionId)
      const loaded=new Promise(ok=>sessions.set(sessionId,m=>{
        if(m.method==='Page.loadEventFired')ok()
        if(m.method==='Runtime.consoleAPICalled')
          console.log(' ',...m.params.args.map(a=>a.value??a.description))
      }))
      await page('Page.enable');await page('Runtime.enable')
      await page('Page.navigate',{url:origin+'/rig.html'})
      await loaded
      let late
      const limit=new Promise((_,no)=>{late=setTimeout(()=>no(Error('Render stalled')),45000)})
      const {result,exceptionDetails:e}=await Promise.race([limit,page('Runtime.evaluate',{awaitPromise:true,returnByValue:true,
        expression:`import('/tools/soundScene.js').then(m=>m.render(${JSON.stringify(scene)}))`})]).finally(()=>clearTimeout(late))
      if(e)throw Error(e.exception?.description||e.text)
      await writeFile(file,Buffer.from(result.value.wav,'base64'))
      console.log(file,result.value.note)
    }catch(error){failed++;console.error(file,error.message)}
  }))
  close()
}finally{
  const closed=new Promise(ok=>shell.once('exit',ok))
  shell.kill();await closed
  await rm(profile,{recursive:true,force:true,maxRetries:4})
  await server.close()
}
process.exitCode=failed?1:0
