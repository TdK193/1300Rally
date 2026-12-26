import {point,mix,smooth} from './core.js'
import {springRunoff} from '../surface.js'
import {roadGrid} from '../roadGrid.js'

const [outlet,centre,,,skew]=springRunoff
const basin=-7.52,lip=1.34
const flowAt=d=>outlet+(d-centre)*skew

// The unpaved route from the fold follows the contour in 24 m steps.
// Store its signed distance on the existing ground mesh. The ruts do not
// need a separate strip of triangles across the changing tile resolutions.
const pasture=[176,156,123,90,75,69,63,48,21,3,6,12,12,18,33,51,69,78,
  75,60,42,27,27,21,15,0,-24,-48,-69,-84,-87,-87]
function trail(z){
  const u=Math.max(0,Math.min(pasture.length-1.001,(-z-2266)/24))
  const i=Math.floor(u),f=u-i
  const p=pasture[i],q=pasture[i+1]
  const a=.5*(q-(pasture[i-1]??p)),b=.5*((pasture[i+2]??q)-p)
  return mix(p,q,f*f*(3-2*f))+f*(1-f)*(a*(1-f)-b*f)
}
function trailDistance(x,z){
  return (x-trail(z))/Math.hypot(1,.25*(trail(z-2)-trail(z+2)))
}

// Project the spillway onto both the terrain and the road apron. Lay
// the stones working back from the tarmac so the invert always falls.
export function springDrain(track,ground){
  const grid=roadGrid(track,[])
  const points=[],end=-track.width*.5-.021
  for(let i=0;i<10;i++){
    const d=mix(end,basin+lip+.21,i/9),s=flowAt(d)
    const row=grid.row(s),q=point(row.p,d)
    const road=grid.vertex(row,d,ground)
    const floor=Math.max(ground(q.x,q.z),road.y)
    q.y=Math.max(floor+.012+i*.004,i?points[i-1].y+.012:-Infinity)
    points.push(q)
  }
  return points.reverse()
}

// Bench the shoulders before meshing them. A small crown under each pad
// sends water away from the doors, leaving the road and verge untouched.
export function passSites(track,elevation){
  const sites=[
    [1128,-14.2,5.1,3.8,'shelter'],
    [2708,-13.6,6.7,4.7,'station'],
    [2731,-19.8,3.2,3.2,'radio'],
    [3129,-20.3,5.9,3.9,'fold'],
    [flowAt(basin+lip),basin,2.52,1.43,'spring'],
    [3544,8.94,3.23,2.16,'cross']
  ].map(([s,d,a,b,kind])=>{
    const p=track.sample(s),{x,z}=point(p,d)
    const ground=elevation(x,z)
    const y=kind==='cross'?mix(ground,p.y,.62):ground
    // Keep the fill behind the gutter, especially on the two small
    // platforms either side of the water crossing.
    const taper=Math.min(5,Math.abs(d)-b-track.width*.5-.85)
    return {s,d,a,b,x,z,kind,y,taper,heading:p.heading,u:Math.sin(p.heading),v:-Math.cos(p.heading)}
  })
  function distance(p,x,z,includeDrain=false){
    const dx=x-p.x,dz=z-p.z
    const along=p.u*dx+p.v*dz,across=p.u*dz-p.v*dx
    const pad=Math.max(Math.abs(along)-p.a,Math.abs(across)-p.b)
    if(!includeDrain||p.kind!=='spring'||across<lip||across>-basin-track.width*.5)return pad
    return Math.min(pad,Math.abs(along-(across-lip)*skew)*.636-.48)
  }
  return {
    sites,trailDistance,
    clear(x,z,margin=0){
      if(z<-2266&&z>-3010&&Math.abs(trailDistance(x,z))<1.46+margin)return true
      return sites.some(p=>distance(p,x,z,true)<margin)
    },
    level(x,z,h){
      for(const p of sites){
        if(Math.abs(x-p.x)>16||Math.abs(z-p.z)>16)continue
        const d=distance(p,x,z)
        if(d<p.taper)return mix(p.y-.018*d,h,smooth(0,p.taper,d))
      }
      return h
    }
  }
}
