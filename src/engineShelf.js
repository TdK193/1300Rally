import {assetBytes} from './assetBytes.js'
import {engines,engineRate as rate,engineStep as step} from './engineCues.js'

// Unpack the rev sweeps for the audio thread: 16-bit samples, the crank speed
// at every step, and a thinned low-passed copy for lining up firing pulses.
const thin=8
export function buildShelf(samples){
  const voices={}
  let offset=0
  for(const [name,parts] of Object.entries(engines)){
    voices[name]={}
    for(const [part,takes] of Object.entries(parts))voices[name][part]=takes.map(([length,rpm])=>{
      const pcm=new Int16Array(length)
      for(let i=0;i<length;i++)pcm[i]=Math.round(samples[offset+i]*32767)
      offset+=length
      return {pcm,rpm:Float32Array.from(rpm),low:thinned(pcm)}
    })
  }
  if(offset!==samples.length)throw Error('Engine cue lengths do not match audio')
  return {rate,step,thin,voices}
}
const kernel=Float32Array.from({length:48},(_,i)=>Math.sin(Math.PI*(i+.5)/48)**2/24)
function thinned(pcm){
  const low=new Float32Array(Math.ceil(pcm.length/thin))
  for(let i=0;i<low.length;i++){
    let sum=0
    const start=i*thin-23
    for(let k=0;k<48;k++)sum+=(pcm[start+k]||0)*kernel[k]
    low[i]=sum/32768
  }
  return low
}

let shelf
export function fetchShelf(){
  return shelf??=unpack().catch(error=>{shelf=null;throw error})
}
async function unpack(){
  const bytes=await assetBytes('/audio/engines.flac','Engine sweeps unavailable')
  const pcm=await new OfflineAudioContext(1,1,rate).decodeAudioData(bytes)
  if(pcm.numberOfChannels!==1||pcm.sampleRate!==rate)throw Error('Incorrect engine audio format')
  return buildShelf(pcm.getChannelData(0))
}
