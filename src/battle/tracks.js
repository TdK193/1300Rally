import {clamp,mix} from '../stages.js'

// Original circuits. The design coordinates are east and north in plan,
// tensioned into a closed cubic spline before resampling by driven metres.
// Four collinear knots around the stripe keep the whole grid straight.
const foundry={
  id:'brasov',name:'Brașov',sign:'Brașov',region:'Truck works • Țara Bârsei',
  surface:'asphalt',width:11.4,length:1120,startAltitude:589,
  knots:[
    [0,0],[0,55],[0,115],[25,149],[83,158],[129,129],[147,78],[127,42],
    [89,10],[82,-27],[112,-54],[160,-54],[197,-21],[209,20],[218,60],
    [245,79],[277,68],[286,26],[286,-28],[286,-82],[263,-138],[196,-177],
    [122,-176],[81,-145],[44,-153],[3,-128],[0,-98],[0,-55]
  ],
  // The banked bowl goes right for over 200 degrees. Brake before the
  // reversing left at the cooling towers. The back straight opens wide.
  sections:[[51,312],[315,516],[519,643],[686,915],[926,958],[963,1042]],
  waves:[[5,1,-1.23],[1.8,2,.75],[.69,5,-2.1],[.22,8,.35]],
  crests:[[684,23,.68],[101,26,.42]],
  scars:[[82,3.8],[231,-3.3],[275,1.3],[408,-.8],[454,-3.4],[594,2.1],
    [652,-1.9],[726,3.2],[773,.16],[883,4.2],[972,2.8],[1024,-3.4]],
  rails:[[112,218,-1],[340,428,1],[535,611,-1],[750,828,-1]],
  kerbs:[[92,147,1],[246,295,1],[335,417,-1],[547,620,1],[934,954,-1],[980,1038,1]],
  splits:[312,686]
}
const oilfield={
  id:'berca',name:'Buzău',sign:'Buzău',region:'Oil fields • Dealurile Buzăului',
  surface:'gravel',width:10.4,length:1040,startAltitude:245,
  knots:[
    [0,0],[0,62],[0,103],[-46,131],[-92,119],[-132,81],[-172,77],
    [-228,114],[-272,111],[-298,78],[-275,23],[-217,16],[-160,9],
    [-118,4],[-87,-32],[-119,-89],[-180,-80],[-225,-109],[-214,-170],
    [-155,-191],[-91,-166],[-52,-140],[0,-128],[0,-67],[0,-62]
  ],
  // A crest hides part of the plateau. Unwind the wheel over the jump
  // before the long right, then cut back through the returning left.
  sections:[[51,182],[189,267],[274,448],[505,643],[652,868],[876,904],[909,971]],
  waves:[[8.9,1,-1.47],[2.5,2,.4],[.88,4,-.78],[.42,7,2.2]],
  crests:[[254,21,.66],[474,16.9,.98],[822,22,1.03],[993,12,.42]],
  scars:[[72,1.4],[113,-3.3],[178,2.1],[279,3.4],[351,-3.62],[417,.77],
    [455,-2.8],[517,1.9],[548,-1.4],[596,-3.2],[697,3.3],[732,-.79],
    [817,-1.1],[879,3.4],[956,-3.1],[997,2.65]],
  rails:[[92,158,1],[309,403,1],[544,606,-1],[695,763,1]],
  splits:[274,652]
}

const tau=Math.PI*2

function spline(knots,length){
  const dense=[]
  let distance=0,last
  for(let i=0;i<knots.length;i++){
    const [a,b,c,d]=[-1,0,1,2].map(n=>knots[(i+n+knots.length)%knots.length])
    for(let j=0;j<128;j++){
      const t=j/128,u=1-t
      const value=k=>(a[k]*u**3+b[k]*(4-6*t*t+3*t**3)+c[k]*(4-6*u*u+3*u**3)+d[k]*t**3)/6
      const x=value(0),z=-value(1)
      if(last)distance+=Math.hypot(x-last.x,z-last.z)
      dense.push(last={x,z,distance})
    }
  }
  distance+=Math.hypot(dense[0].x-last.x,dense[0].z-last.z)
  dense.push({...dense[0],distance})
  const scale=length/distance
  let j=0
  return Array.from({length},(_,s)=>{
    const at=s/scale
    while(dense[j+1].distance<at)j++
    const a=dense[j],b=dense[j+1],f=(at-a.distance)/(b.distance-a.distance)
    return {s,x:(mix(a.x,b.x,f)-dense[0].x)*scale,z:(mix(a.z,b.z,f)-dense[0].z)*scale}
  })
}

const normal=a=>Math.atan2(Math.sin(a),Math.cos(a))
function compile(def,index){
  const {knots,waves,crests,sections,scars,length,...meta}=def
  const gravel=def.surface==='gravel'
  const points=spline(knots,length)
  const height=s=>{
    let y=0
    for(const [h,n,a] of waves)y+=h*(Math.sin(s*tau*n/length+a)-Math.sin(a))
    for(const [at,w,h] of crests){
      if(Math.abs(s-at)<w)y+=h*Math.cos((s-at)/w*Math.PI/2)**4
    }
    return y
  }
  let heading=0
  for(let i=0;i<length;i++){
    const a=points[(i+length-1)%length],b=points[(i+1)%length],p=points[i]
    const bearing=Math.atan2(b.x-a.x,a.z-b.z)
    heading+=normal(bearing-heading)
    p.heading=heading
    p.y=height(i)
    p.slope=height(i+.5)-height(i-.5)
  }
  const winding=tau*Math.round(heading/tau)
  for(let i=0;i<length;i++){
    const p=points[i]
    const turn=k=>normal(points[(i+k)%length].heading-points[(i+length-k)%length].heading)/(2*k)
    p.curvature=turn(1)
    // Banking rolls in over several car lengths to avoid a lateral
    // suspension kick on the outside lane at the turn-in point.
    p.bank=clamp(-turn(14)*(gravel?1.18:1.84),-.072,.072)
  }
  points.push({...points[0],s:length,heading:points[0].heading+winding})
  // Tyre patches, steering lookahead and collision checks all sample this
  // at 120 Hz. Keep field access direct and return a fresh, writable frame
  // for cameras and callers that project a lateral offset onto it.
  function sample(s){
    const lap=Math.floor(s/length),u=s-lap*length
    const i=Math.min(length-1,Math.floor(u)),a=points[i],b=points[i+1],t=u-i
    return {s,x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),
      slope:mix(a.slope,b.slope,t),bank:mix(a.bank,b.bank,t),
      heading:mix(a.heading,b.heading,t)+winding*lap,curvature:mix(a.curvature,b.curvature,t)}
  }
  const notes=sections.map(([s,end])=>{
    const start=points[s].heading,delta=points[end].heading-start
    const radius=1/Math.max(...points.slice(s,end+1).map(p=>Math.abs(p.curvature)))
    return {s,len:end-s,start,delta,apex:0,modifier:'',radius,
      dir:delta>0?'right':'left',hairpin:Math.abs(delta)>125*Math.PI/180,
      severity:radius<27?1:radius<33?2:radius<44?3:radius<54?4:radius<75?5:6}
  })
  const potholes=scars.map(([s,d],i)=>({s,d,a:.26+i%4*.048,b:.35+i%3*.13,
    depth:(gravel?.041:.031)+i%5*.006}))
  return {...meta,number:index+1,recordsId:def.id+'-battle-1',length,circuit:true,
    entryLimit:-length,bearing:0,grade:0,elevation:0,points,notes,potholes,sample}
}

export const battleTracks=[foundry,oilfield].map(compile)
