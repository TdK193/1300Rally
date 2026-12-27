import {assetBytes} from './assetBytes.js'
import {underbody} from './floorCues.js'
import {hash} from './variation.js'
import {motors,stage,weather,rate,firings} from './rallyCues.js'
import {power,pulses} from './powerCues.js'
import {traction} from './tractionCues.js'
import {cabin} from './cabinCues.js'
import {impacts} from './impactsCues.js'
import {impulses,continuous} from './eventCues.js'
import {sites} from './siteCues.js'
import {places} from './placeCues.js'
export {hash}
const cycles={...firings,...pulses}

// Decoding into the recording's native clock keeps the cue boundaries and
// integral engine cycles sample accurate even on a 44.1 kHz output device.
// Immutable buffers can also serve the exporter's second audio context.
let library
export function fetchTakes(){
  return library??=decode().catch(error=>{
    library=null
    console.warn('Using the base sound bank',error)
    return null
  })
}
async function decode(){
  const ctx=new OfflineAudioContext(1,1,rate)
  // Fetch in parallel. Unpack one at a time to limit temporary PCM memory.
  const files=await Promise.all([
    assetBytes('/audio/motors.flac','Engine audio unavailable'),
    assetBytes('/audio/stage.flac','Stage audio unavailable'),
    assetBytes('/audio/weather.flac','Ambience unavailable'),
    assetBytes('/audio/underbody.flac','Underbody audio unavailable'),
    assetBytes('/audio/power.flac','Powertrain audio unavailable'),
    assetBytes('/audio/traction.flac','Tyre and road audio unavailable'),
    assetBytes('/audio/impacts.flac','Impact audio unavailable'),
    assetBytes('/audio/cabin.flac','Cabin audio unavailable'),
    assetBytes('/audio/impulses.flac','Event audio unavailable'),
    assetBytes('/audio/continuous.flac','Road and wind audio unavailable'),
    assetBytes('/audio/sites.flac','Landmark audio unavailable'),
    assetBytes('/audio/places.flac','Landscape audio unavailable')
  ])
  const takes={}
  for(const cues of [motors,stage,weather,underbody,power,traction,impacts,cabin,impulses,continuous,sites]){
    const pcm=await ctx.decodeAudioData(files.shift())
    if(pcm.numberOfChannels!==1||pcm.sampleRate!==rate)throw Error('Incorrect stage audio format')
    Object.assign(takes,splitTakes(ctx,pcm.getChannelData(0),cues))
  }
  // The landscapes are true stereo. Each ear gets its own mono buffer, so
  // the mixer can stand them left and right of the car.
  const pcm=await ctx.decodeAudioData(files.shift())
  if(pcm.numberOfChannels!==2||pcm.sampleRate!==rate)throw Error('Incorrect landscape audio format')
  const [left,right]=[0,1].map(i=>splitTakes(ctx,pcm.getChannelData(i),places))
  takes.places=Object.fromEntries(Object.keys(places).map(name=>
    [name,left[name].map((take,i)=>[take.buffer,right[name][i].buffer])]))
  return takes
}

export function splitTakes(ctx,samples,groups){
  let offset=0
  const takes={}
  for(const [name,lengths] of Object.entries(groups)){
    takes[name]=lengths.map((n,i)=>{
      const buffer=ctx.createBuffer(1,n,rate)
      buffer.getChannelData(0).set(samples.subarray(offset,offset+n))
      offset+=n
      return {buffer,rpm:(cycles[name]?.[i]||0)*30*rate/n}
    })
  }
  if(offset!==samples.length)throw Error('Stage cue lengths do not match audio')
  return takes
}

export function drift(x,seed){
  const k=Math.floor(x),u=x-k
  const a=hash(k+seed),b=hash(k+1+seed)
  return a+(b-a)*u*u*(3-2*u)
}

const family={
  shift:'change',lever:'changeDown',overrun:'lift',tyre:'thump',clunk:'strut',drop:'beam',
  loose:'lash',floorTick:'peck',sillTap:'sill',panKnock:'peck',archRing:'stones',
  pepper:'blast',ricochet:'grit',leaves:'leaf',brush:'leaf',limb:'branch',
  mudSlap:'mud',mudClout:'mud',spatter:'splatter',sheet:'splash',bowWave:'pool',
  crack:'glasshit',dent:'bang',bodyIn:'scrunch',earth:'soil',snap:'wood',split:'wood',
  ring:'steel',bolt:'shear',glassTail:'shards',sheetFlex:'guard',beamRock:'bracket',
  cheers:'crowd',shutter:'click',catch:'couple',strike:'striker',start:'starter',fire:'starter'
}
// Draw a full bag without replacement for each sound. At the boundary
// keep the most recent half of the old bag out of the next few draws.
export function sampler(takes,clips){
  const recent=new Map(),names=new Map()
  let order=0
  for(const [name,clip] of Object.entries(clips)){
    const group=family[name]||name
    if(takes[group]&&!cycles[group])names.set(clip,group)
  }
  function pick(name,seed){
    const choices=takes[name]
    if(!choices?.length)return
    const count=choices.length
    let bag=recent.get(name)
    if(!bag){bag={pool:[],last:[]};recent.set(name,bag)}
    if(!bag.pool.length)for(let i=0;i<count;i++)bag.pool.push(i)
    let slot=Math.floor(hash(seed+count*71+order)*bag.pool.length)
    while(bag.last.includes(bag.pool[slot]))slot=(slot+1)%bag.pool.length
    const [index]=bag.pool.splice(slot,1)
    bag.last.push(index)
    if(bag.last.length>(count>>1))bag.last.shift()
    return choices[index].buffer
  }
  return {pick,clear(value=0){order=value;recent.clear()},replace(clip,seed){
    const name=names.get(clip)
    return name?pick(name,seed):clip
  }}
}
