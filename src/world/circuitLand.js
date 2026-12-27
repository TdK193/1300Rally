import {clamp,mix,smooth} from './core.js'

// Each pad has a centre in plan, dimensions at the footing, eave height
// and bearing. The terrain, tree clearances and building meshes all refer
// to this list. These are fictional courses, not surveyed factory plans.
export const foundry=[
  ['hall',-31,35,34,73,9],['hall',-31,-40,34,62,7.6],
  ['office',-25,-88,16,19,24],['stack',-49,-93,9,9,49],
  ['hall',31,-24,31,96,7.8],['hall',39,65,41,46,11],
  ['hall',37,-93,31,21,9],['shed',77,-68,24,36,5.6],
  ['stack',65,-96,8,8,41],['stack',80,-102,8,8,33],
  ['hall',45,-166,107,30,11.4],['hall',169,-101,57,51,9.3,.15],
  ['cooler',119,-9,24,24,32],['cooler',149,-16,23,23,28],
  ['tank',134,13,13,13,8],['tank',115,17,11,11,7],
  ['hall',214,20,28,76,8.5],['hall',279,8,39,103,10],
  ['office',295,88,22,18,19],['stack',271,110,11,11,57],
  ['stack',284,110,10,10,46],['hall',221,172,78,32,12,.069],
  ['hall',139,101,70,37,8.3],['shed',86,79,21,24,6.2],
  ['shed',-39,131,39,23,5.8,-.25],['tank',95,163,14,14,7.6],
  ['tank',68,157,12,12,8.3]
]
export const oilfield=[
  ['pump',-19,-20,11,5,5,.36],['pump',23,-49,11,5,5,-.35],
  ['rig',28,-89,11,11,42],['tank',14,-107,13,13,7.5],
  ['tank',30,-112,11,11,6.5],['shed',-41,-76,22,13,4.7,-.34],
  ['pump',-44,-133,11,5,5,.14],['pump',-76,-123,11,5,5,.39],
  ['rig',-118,-104,10,10,31],['pump',-141,-46,11,5,5,.45],
  ['pump',-192,-67,11,5,5,-.31],['tank',-215,-65,11,11,6],
  ['pump',-196,-121,11,5,5,-.4],['rig',-264,-105,11,11,37],
  ['tank',-274,-78,14,14,9],['tank',-278,-60,14,14,7.8],
  ['pump',-259,-24,11,5,5,1.08],['pump',-221,-2,11,5,5,-.31],
  ['pump',-170,-34,11,5,5,-.83],['pump',-141,13,11,5,5,-.24],
  ['rig',-118,38,10,10,29],['pump',-63,36,11,5,5,-1.16],
  ['tank',-58,69,11,11,7.7],['shed',-138,105,23,14,5.7,.35],
  ['rig',-209,79,12,12,41],['tank',-210,115,14,14,8],
  ['tank',-213,136,15,15,9],['pump',-177,163,11,5,5,-.1],
  ['pump',-126,132,11,5,5,.17],['pump',-98,110,11,5,5,.53],
  ['rig',-43,152,11,11,38],['pump',-17,65,11,5,5,-1.1],
  // An open producing lease behind the grid. The horseheads swing
  // across the view from the front row, clear of the storage tanks.
  ['pump',25,47,11,5,5,-.56],['pump',17,63,11,5,5,-.62],
  ['rig',45,69,11,11,22],['tank',31,30,10,10,5.6],
  ['tank',46,26,10,10,6.8],['tank',49,6,13,13,8.7]
]

const gradingSpan=40
function margin(x,z,p,radial=false){
  const a=Math.abs((x-p.x)*p.u+(z-p.z)*p.v)-p.width*.5
  const b=Math.abs((z-p.z)*p.u-(x-p.x)*p.v)-p.depth*.5
  return radial?Math.hypot(Math.max(0,a),Math.max(0,b)):Math.max(a,b)
}

// A pad takes its datum from the whole approach. A wide factory can
// face two different grades, and a pump may sit beside a high bend.
// Bound the cut or fill from the nearest point of the actual footprint.
function foundation(track,p,natural){
  const verge=track.width*.5+1.6
  let low=-Infinity,high=Infinity
  for(let s=0;s<track.length;s+=2){
    const q=track.points[s]
    const side=Math.sign((q.x-p.x)*Math.cos(q.heading)+(q.z-p.z)*Math.sin(q.heading))
    const shoulder=q.y-.095-side*verge*q.bank
    const rise=.36*Math.max(0,margin(q.x,q.z,p,true)-verge)
    low=Math.max(low,shoulder-rise)
    high=Math.min(high,shoulder+rise)
  }
  return low>high?(low+high)*.5:clamp(natural,low,high)
}

export function circuitLand(w,model){
  const cells=new Map(),cell=(x,z)=>Math.floor(x/32)*1024+Math.floor(z/32)
  const sites=(w.gravel?oilfield:foundry).map(([kind,x,z,width,depth,h,bearing=0])=>{
    const u=Math.cos(bearing),v=Math.sin(bearing)
    const site={kind,x,z,width,depth,h,bearing,u,v}
    site.y=foundation(w.track,site,model.elevation(x,z))
    const reach=gradingSpan+.5+Math.hypot(width,depth)*.5
    for(let i=Math.floor((x-reach)/32);i<=Math.floor((x+reach)/32);i++)
      for(let j=Math.floor((z-reach)/32);j<=Math.floor((z+reach)/32);j++){
        const key=i*1024+j
        if(!cells.has(key))cells.set(key,[])
        cells.get(key).push(site)
      }
    return site
  })
  const half=w.track.width*.5
  function apron(x,z){
    let e=12
    for(const p of cells.get(cell(x,z))||[])e=Math.min(e,margin(x,z,p))
    const grid=(1-smooth(24,41,Math.abs(z)))*(1-smooth(half+3.1,half+8,Math.abs(x)))
    return Math.max(grid,1-smooth(w.gravel?1:3.3,w.gravel?5.4:9.1,e))
  }
  function level(x,z,h){
    const nearby=cells.get(cell(x,z))
    if(!nearby)return h
    const road=Math.max(0,model.nearest(x,z).d-half-1.9)
    if(!road)return h
    let target=0,total=0,strength=0
    for(const p of nearby){
      const d=Math.max(0,margin(x,z,p,true)-.5)
      // Spread the change over the available verge instead of forcing
      // the entire rise into a fixed narrow strip beside the pavement.
      const blend=1-smooth(0,gradingSpan,d)
      const weight=blend/(.01+d*d)
      target+=p.y*weight
      total+=weight
      strength=Math.max(strength,blend*road/(road+d))
    }
    if(!total)return h
    return mix(h,target/total,strength)
  }
  function clear(x,z,extra=0){
    if(Math.abs(x)<half+5+extra&&Math.abs(z)<31)return true
    if(w.gravel&&x>0&&x<43&&z>7&&z<71&&x<z+12)return true
    for(const p of cells.get(cell(x,z))||[])if(margin(x,z,p)<(w.gravel?2:4.7)+extra)return true
    return false
  }
  return {sites,clear,level,apron}
}
