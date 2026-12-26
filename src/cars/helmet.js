import {mix} from './dacia1300/extSurface.js'

// Both cars use the same physical shell. The reduced model samples
// fewer angles but retains the full stations at the chin and brow.
// Measured in the head frame. Rear crown, brow, cheek and chin all have
// a different profile. The front opening follows the visor seal.
export const stations=[
  [-.124,.074,.037,-.128],[-.118,.096,.071,-.145],[-.082,.112,.116,-.151],
  [-.04,.119,.131,-.139],[.032,.121,.136,-.134],[.073,.108,.122,-.126],
  [.105,.079,.095,-.096],[.12,.053,.069,-.066],[.13,.002,.003,-.002]
]
export function surface(a,k,d=0){
  const [y,r,back,front]=stations[k]
  const x=(r+d)*Math.sin(a),z=Math.cos(a)
  return [x,y,z*((z>0?back:-front)+d)]
}

// Narrow racing stripes turn over the crown and taper down the nape.
export const pin=(x,k,front)=>{
  const [y,r,back,nose]=stations[k]
  const breathing=Math.sqrt(Math.max(0,1-(x/r)**2))
  return [x,y,(front?nose-.002:back+.002)*breathing]
}

export const visor=(a,v,d=0)=>{
  const y=mix(-.052,.051,v)+.009*Math.cos(a)-.009*Math.abs(Math.sin(a))
  const curve=1-.054*((v-.49)*2)**2
  return [(.125+d)*Math.sin(a)*curve,y,-(.155+d)*Math.cos(a)*curve-.012]
}
