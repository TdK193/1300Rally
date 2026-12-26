import * as T from 'three'
import {canvas,color,geometry,point,random,TAU} from './core.js'
import {current} from './cascade.js'
import {springDrain} from './passSites.js'
import {panes} from './farmhouse.js'
import {reflectionLayer} from './probe.js'
import {waterLayer} from './wetMirror.js'
import {receiveLamps} from './lamps.js'

const pine=0x65452e,oak=0x432d24,slate=0x595049,masonry=0x696256
const red=0x88342a,steel=0x625f58,cream=0xe6e1d3,rust=0x953c2d,iron=0x46443e
const V=T.Vector3

function refuge(w,m,{at,box},p,heading){
  const patrol=p.kind==='station',fold=p.kind==='fold'
  const a=patrol?4.7:fold?3.7:2.86,b=patrol?2.94:2.26
  const sill=patrol?.51:.32,h=patrol?4.02:3.16,lift=patrol?2.26:1.75
  const eave=patrol?1.54:.67,top=h+lift
  const beam=(v,u,r,t,c)=>m.beam(at(...v),at(...u),r,t,c)
  // Recessed windows with a projecting sill, sash bar and hinged shutters.
  function windowAt(x,width){
    const y=sill+1.6,s=width*.5
    box(x,y,b+.051,width,1.27,.1,oak)
    box(x,y,b+.104,width-.108,1.14,.043,panes)
    for(const k of [-1,1]){
      box(x+k*s,y,b+.112,.08,1.32,.132,cream)
      const u=x+k*(s+.251)
      box(u,y,b+.066,.376,1.25,.126,patrol?0x643329:0x456655)
      for(const d of [-.42,.42])box(u,y+d,b+.137,.35,.063,.029,iron)
    }
    box(x,y,b+.147,.061,1.16,.045,cream)
    box(x,y+.22,b+.147,width,.052,.044,cream)
    box(x,y-.652,b+.137,width+.3,.11,.29,0x645e54)
    box(x,y+.661,b+.137,width+.21,.096,.18,cream)
  }
  w.buildings.push({x:p.x,z:p.z,r:Math.hypot(a,b)})
  w.course.box(at(0,-.27,0),2*a,2*b,top+.27,heading,'stone')
  box(0,.5*sill-.23,0,a*2+.16,sill+.46,2*b+.16,masonry)
  box(0,(h+sill)*.5,0,a*2,h-sill,2*b,fold?0x5d5648:pine)
  box(0,sill,0,a*2+.11,.18,2*b+.12,oak)
  box(0,h-.13,0,2*a+.25,.26,2*b+.24,oak)
  // Two-pitch standing seam sheet roof. Each rolled seam is continuous
  // across a complete slope, with a folded cap and separate rain gutter.
  const metal=patrol?red:fold?steel:slate
  for(const k of [-1,1]){
    const e=k*(b+eave),lip=h-eave*lift/b
    m.face(at(-a-.54,top,0),at(a+.54,top,0),at(a+.54,lip,e),at(-a-.54,lip,e),metal)
    beam([-a-.53,lip,e],[a+.53,lip,e],.096,.125,iron)
    const ribs=2*Math.ceil((a+.5)/.64)
    for(let i=0;i<=ribs;i++){
      const x=(a+.49)*(i*2/ribs-1)
      if(!fold&&i%2===0)beam([x,top-.12,0],[x,lip-.12,e],.098,.177,oak)
      if(patrol||fold)beam([x,top,.0],[x,lip,e],.033,.043,patrol?0xb65343:0x746d62)
    }
    m.face(at(k*a,h,b),at(k*a,h,-b),at(k*a,top,0),null,pine)
    for(const f of [-1,1]){
      beam([k*(a+.51),top-.04,0],[k*(a+.51),lip-.04,f*(b+eave)],.158,.15,oak)
      box(k*a,.5*h,f*b,.19,h,.19,oak)
    }
    box(k*(a+.065),1.7,-.35,.17,1.32,1.21,cream)
    box(k*(a+.157),1.7,-.35,.064,1.18,1.07,panes)
    box(k*(a+.196),1.7,-.35,.049,1.21,.06,cream)
    box(k*(a+.19),1.08,-.35,.188,.09,1.24,oak)
  }
  box(0,top+.014,0,2*a+1.22,.14,.194,patrol?rust:iron)
  if(!fold){
    box(-a*.55,top-.07,-.77,.57,1.95,.49,masonry)
    box(-a*.55,top+.9,-.77,.69,.109,.62,iron)
    box(-a*.55,top+1.14,-.77,.22,.46,.22,0x353534)
    box(-a*.55,top+1.38,-.77,.36,.065,.36,iron)
  }
  const door=fold?1.45:0
  box(door,sill+1.06,b+.079,1.18,2.12,.148,oak)
  box(door,sill+1.023,b+.161,1.016,2.038,.047,fold?0x746d62:0x643329)
  box(door+.361,sill+.96,b+.206,.158,.044,.059,0xb7af8e)
  if(!fold)box(door,sill+1.48,b+.195,.66,.72,.034,panes)
  for(const x of (fold?[-1.28]:patrol?[-2.65,2.65]:[-1.7,1.7]))windowAt(x,patrol?1.44:.834)
  for(let i=0;i<3;i++)box(door,(i+1)*sill/6,b+.95-.28*i,1.57,(i+1)*sill/3,.319,0x746d62)
  if(!patrol)return
  // Eave supports, a timber porch and a mountain rescue mark.
  for(const k of [-1,1]){
    const x=k*(a-.31),z=b+1.14
    w.course.post(at(x,-.1,z),.115,3.147,'wood')
    box(x,1.54,z,.177,3.21,.177,0x816046)
    beam([x,2.26,z],[x-k*.92,3.04,z],.128,.128,oak)
    box(k*2.7,.34,b+.52,3.8,.21,1.03,oak)
    for(let i=0;i<6;i++)box(k*(.87+.66*i),.18,b+.86,.098,.48,.111,oak)
  }
  box(0,3.107,b+1.12,2*a+.62,.18,.146,oak)
  // Enamel trail badge above the side window.
  box(-a-.113,3.36,0,.127,1.39,1.39,cream)
  box(-a-.183,3.36,0,.035,1.26,1.26,0x163758)
  const badge=(z,y)=>at(-a-.22,3.36+y,z)
  m.face(badge(-.569,-.413),badge(.221,-.413),badge(-.117,.344),null,cream)
  m.face(badge(.154,-.413),badge(.565,-.413),badge(.316,-.023),null,cream)
  for(let i=0;i<12;i++){
    const disc=k=>badge(.3+.149*Math.cos(k*TAU/12),.261+.149*Math.sin(k*TAU/12))
    m.face(badge(.3,.261),disc(i),disc(i+1),null,0xe86031)
  }
  box(0,3.032,b+1.64,3.36,.63,.089,iron)
  if(globalThis.document?.createElement){
    const map=canvas(768,144,c=>{
      c.fillStyle='#952e24';c.fillRect(0,0,768,144)
      c.strokeStyle=c.fillStyle='#f7f0da';c.lineWidth=5;c.strokeRect(9,9,750,126)
      c.font='900 83px sans-serif';c.textAlign='center';c.textBaseline='middle'
      c.fillText('SALVAMONT',384,78,690)
    },false)
    const mat=new T.MeshLambertMaterial({map})
    mat.onBeforeCompile=shader=>receiveLamps(shader,w)
    const board=new T.Mesh(new T.PlaneGeometry(3.28,.6),mat)
    const base=at(0,3.032,b+1.691)
    board.geometry.rotateY(-heading).translate(base.x,base.y,base.z)
    board.geometry.computeBoundingSphere()
    board.receiveShadow=true
    w.put(board,360)
  }
}

function relay(w,m,{at,box},p,heading){
  // Galvanised angle sections, alternating high visibility paint,
  // triangulated diagonals, maintenance ladder, deck and antenna array.
  const leg=(k,level)=>{
    const a=TAU*k/3+.21,r=1.89-level*.116
    return at(Math.cos(a)*r,level*2.19,Math.sin(a)*r)
  }
  for(let j=0;j<3;j++){
    const heel=leg(j,0)
    m.box(heel,.741,.81,.741,heading,masonry)
    w.course.post(heel,.4,2.45,'steel')
    for(let n=0;n<11;n++){
      const a=leg(j,n),b=leg(j,n+1),c=leg(j+1,n),d=leg(j+1,n+1)
      const tint=n<3?0x696a66:n%4<2?0xc0beba:rust
      m.beam(a,b,.137,.138,tint)
      m.beam(b,d,.079,.082,tint)
      m.beam(a,d,.049,.048,tint)
      m.beam(b,c,.048,.045,tint)
    }
    const a=TAU*j/3+.7,x=Math.cos(a),z=Math.sin(a)
    for(const y of [19.9,23.78]){
      m.beam(at(0,y,0),at(x*1.17,y,z*1.17),.068,.064,iron)
      m.box(at(x*1.19,y,z*1.19),.169,1.68,.434,heading+a,0xb3b4ab)
    }
  }
  for(const y of [15.32,22.09]){
    box(0,y,0,2.75,.132,2.75,iron)
    for(const k of [-1,1]){
      for(const i of [-1,1])box(i*1.29,y+.5,k*1.29,.047,1,.047,iron)
      box(k*1.29,y+1,0,.047,.048,2.61,iron)
      box(0,y+1,k*1.29,2.61,.048,.047,iron)
    }
  }
  w.course.box(at(0,-.25,0),2.71,2.71,2.57,heading,'steel')
  box(0,.947,0,2.54,2.44,2.54,steel)
  for(let i=0;i<6;i++)box(0,1.35+.087*i,1.287,1.63,.036,.061,iron)
  for(const k of [-1,1])box(k*.24,12.12,0,.047,24.31,.051,iron)
  for(let y=2.4;y<24;y+=.38)box(0,y,0,.5,.04,.04,iron)
  box(0,25.9,0,.11,4.19,.11,0xd3cabb)
  box(0,27.98,0,.18,.251,.18,0xf94928)
  w.buildings.push({x:p.x,z:p.z,r:2.3})
}

// Roadside spring opposite the troiță. A dry stone headwall, inset
// copper spout, basin and an open, downhill drain leading to the apron.
// One continuous strip. The first few rows arc over the lip and
// accelerate into the narrow spillway, foaming where they land.
function overflow(w,at,gutter,side){
  const pos=[],uv=[],col=[],idx=[],spout=at(0,.728,1.451)
  const lateral=at(-1,0,0).sub(at(0,0,0))
  const landing=gutter[0]
  function strip(q,n,width,t,fall,froth,startStrip=false){
    const start=pos.length/3,cols=6
    for(let i=0;i<cols;i++){
      const k=i/(cols-1)*2-1
      const v=q.clone().addScaledVector(n,width*k)
      pos.push(v.x,v.y,v.z)
      uv.push(k*.39,t)
      col.push(fall,froth,1-.6*Math.abs(k)**3)
      if(i&&start&&!startStrip){
        const a=start+i-1,b=a-cols
        idx.push(a,b,b+1,a,b+1,a+1)
      }
    }
  }
  strip(at(0,1.17,.659),lateral,.045,-.54,1,.62)
  strip(at(0,.77,.715),lateral,.032,-.27,1,.74)
  strip(at(0,.716,.724),lateral,.06,-.21,.47,.86)
  strip(at(0,.729,1.20),lateral,.117,-.28,0,.08,true)
  for(let i=0;i<9;i++){
    const k=i/8
    const q=spout.clone().lerp(landing,k)
    q.y=spout.y+(landing.y-spout.y)*k*k
    const n=lateral.clone().lerp(side,k**5).normalize()
    strip(q,n,.121-.052*k+.049*k**7,.53*k,Math.min(1,3*k),.29+.58*k**3)
  }
  let t=.53
  for(let i=1;i<gutter.length;i++){
    const a=gutter[i-1],b=gutter[i]
    t+=b.distanceTo(a)*.59
    strip(b,side,.144,t,.19+.92*(a.y-b.y),.52/i)
  }
  const stream=new T.Mesh(geometry(pos,idx,col,uv),current(w))
  stream.name='Izvor • spillway'
  stream.receiveShadow=true
  w.put(stream,141)
}

function spring(w,m,{at,box},p,heading){
  const slant=(start,end,width,height,finish)=>m.beam(at(...start),at(...end),width,height,finish)
  w.course.box(at(0,-.17,0),3.49,1.49,2.53,heading,'stone')
  w.buildings.push({x:p.x,z:p.z,r:2.05})
  const rng=random(2763)
  box(0,.067,.25,4.71,.56,2.28,masonry)
  box(0,1.032,-.28,3.51,2.22,.74,masonry)
  box(0,2.387,-.21,.69,.748,.65,masonry)
  for(const k of [-1,1]){
    box(1.48*k,1.33,.14,.44,2.04,.39,masonry)
    box(1.48*k,2.31,.14,.48,.12,.43,0x939181)
    box(1.48*k,1.74,.363,.16,.22,.07,0x666352)
    for(let i=0;i<5;i++){
      const x=k*(1.412-i*.277),h=2.18+.107*i
      box(x,h-.16,-.21,.34,.45,.65,masonry)
    }
    // Slate coping and the timber braces supporting the eaves.
    slant([0,2.89,-.14],[2.12*k,2.125,-.14],1.62,.16,slate)
    slant([0,2.78,.63],[2.12*k,2.021,.63],.105,.195,oak)
    slant([0,2.97,.696],[2.12*k,2.214,.696],.06,.085,0x7d7160)
    slant([1.51*k,1.73,.41],[1.51*k,2.253,.61],.104,.126,pine)
    box(k*1.1,.582,.82,.142,.54,1.19,masonry)
    box(k*1.1,.862,.82,.162,.083,1.19,0xa69e88)
  }
  box(0,2.968,-.135,.19,.107,1.75,0x787561)
  box(0,.5,1.334,2.14,.418,.175,masonry)
  for(const k of [-1,1]){
    box(k*.622,.769,1.334,.896,.204,.175,masonry)
    box(k*.622,.864,1.334,.908,.079,.186,0xa69e88)
  }
  box(0,.718,.68,2.121,.015,1.09,0x354948)
  for(let i=0;i<9;i++){
    const x=(rng()-.5)*1.44
    box(x,.723+rng()*.006,.41+rng()*.65,.042+rng()*.18,.003,.009,color(0xb7c4c0,.34+rng()*.49))
  }
  box(0,1.15,.127,.6,.81,.125,0x44463a)
  box(0,1.27,.241,.182,.195,.143,0x69543e)
  box(0,1.27,.475,.078,.082,.39,0x6a8a73)
  box(0,1.22,.653,.105,.161,.102,0x615847)
  box(0,1.931,.172,1.654,.481,.106,oak)
  if(globalThis.document?.createElement){
    const map=canvas(512,144,c=>{
      c.fillStyle='#194555';c.fillRect(0,0,512,144)
      c.strokeStyle=c.fillStyle='#e7e6cc';c.lineWidth=5;c.strokeRect(7,7,498,130)
      c.textBaseline='middle';c.textAlign='center';c.font='bold 92px sans-serif'
      c.fillText('IZVOR',256,78,458)
    },false)
    const mat=new T.MeshLambertMaterial({map})
    mat.onBeforeCompile=shader=>receiveLamps(shader,w)
    const board=new T.Mesh(new T.PlaneGeometry(1.54,.428),mat)
    const origin=at(0,1.944,.233)
    board.geometry.rotateY(-heading).translate(origin.x,origin.y,origin.z)
    board.geometry.computeBoundingSphere()
    board.receiveShadow=true
    w.put(board,180)
  }
  const gutter=springDrain(w.track,w.ground)
  // Narrow cascade from the notch in the front of the drinking trough.
  const run=gutter.at(-1).clone().sub(gutter[0])
  const side=new V(-run.z,0,run.x).normalize()
  overflow(w,at,gutter,side)
  const up=new V(0,1,0)
  const edge=(q,x,y)=>q.clone().addScaledVector(side,x).addScaledVector(up,y)
  for(let i=1;i<gutter.length;i++){
    const a=gutter[i-1],b=gutter[i],rim=.056*(1-(i/9)**3)
    m.face(edge(a,-.148,-.02),edge(a,.148,-.02),edge(b,.148,-.02),edge(b,-.148,-.02),0x35403b)
    for(const k of [-1,1]){
      const x=k*.182,y=rim-.071
      m.beam(edge(a,x,y),edge(b,x,y),.105,.161,color(0x817c6c,.72+.45*rng()))
    }
  }
}

// A shingled timber troiță and its low stone plinth on the last bend.
function wayside(w,m,{at,box,roof},p,heading){
  w.course.box(at(0,-.21,0),2.51,1.36,3.46,heading,'stone')
  box(0,.15,0,2.51,.74,1.36,masonry)
  box(0,.52,0,2.63,.109,1.48,0x9d9482)
  for(const k of [-1,1]){
    box(k*1.02,1.62,0,.143,2.34,.16,pine)
    m.beam(at(k*1.02,2.03,0),at(k*.417,2.69,0),.126,.114,oak)
  }
  box(0,2.78,0,2.8,.197,.16,oak)
  box(0,1.618,0,.186,2.23,.126,oak)
  box(0,2.141,0,1.18,.167,.112,oak)
  box(0,1.276,0,.51,.38,.16,0xa88b5f)
  roof(2.84,3.09,1.76,.97,slate)
  w.buildings.push({x:p.x,z:p.z,r:1.65})
}

// Fit each span to its own two posts. Leave the planks and their
// fastenings in the static batch until a car actually takes one out.
function fence(w,from,to,offset,drift,slats=2){
  const m=w.details,r=random(from+712),n=Math.round((to-from)/2.58)
  let prev
  for(let i=0;i<=n;i++){
    const s=from+(to-from)*i/n,d=offset+drift*Math.sin(i/n*Math.PI)+.17*r()
    const p=w.track.sample(s),a=point(p,d)
    a.y=w.ground(a.x,a.z)-.127
    const h=slats>2?1.46:1.04
    const b=a.clone().add(new V(.157*r()-.078,h+.16*r(),.166*r()-.083))
    if(w.nearest(a.x,a.z).d<6.68||w.control.clear(a.x,a.z,.4)){prev=null;continue}
    const wood=color(0x776551,.72+.41*r())
    m.active=w.course.post(a,.085,h+.1,'wood',17,515)
    m.beam(a,b,.137,.116,wood)
    m.active=null
    if(prev){
      const o=w.course.panel(prev.a,a,h-.087,slats>2?38:22,slats>2?896:511)
      m.active=o
      const start=.33+.036*r(),end=.84+.026*r()
      for(let j=0;j<slats;j++){
        const f=start+(end-start)*j/(slats-1)
        const left=prev.a.clone().lerp(prev.b,f),right=a.clone().lerp(b,f+.041*r()-.02)
        const side=point(p,d<0?.08:-.08).sub(new V(p.x,p.y,p.z))
        m.beam(left.add(side),right.add(side),.056,.127,color(0x82725f,.54+.5*r()))
      }
      if(slats>2&&i%3===0)m.beam(prev.a.clone().lerp(prev.b,.27),a.clone().lerp(b,.91),.067,.106,oak)
      m.active=null
    }
    prev={a,b}
  }
}

function vane(w,s,offset){
  const a=point(w.track.sample(s),offset),mast=6.9
  a.y=w.ground(a.x,a.z)
  const origin=a.clone().add(new V(0,mast,0))
  w.course.post(a,.124,mast,'steel')
  w.details.beam(a,origin,.102,.107,0x64666a)
  w.details.box(a,.51,.51,.53,0,masonry)
  const mouth=origin.clone().add(new V(.52,0,.15))
  for(const k of [-1,1])w.details.beam(origin,mouth.clone().add(new V(0,k*.32,0)),.019,.021,iron)
  const g=new T.BufferGeometry(),sides=12,rings=20
  const attr=new T.BufferAttribute(new Float32Array((rings+1)*sides*3),3)
  const idx=[],rgb=[]
  for(let j=0;j<=rings;j++)for(let i=0;i<sides;i++){
    const k=j*sides+i,next=j*sides+(i+1)%sides
    if(j<rings)idx.push(k,next,k+sides,next,next+sides,k+sides)
    const c=color(Math.floor(j/4)%2?0xe9e1d7:0xdd4426,i%4===0?.89:1)
    rgb.push(c.r,c.g,c.b)
  }
  g.setIndex(idx)
  g.setAttribute('position',attr.setUsage(T.DynamicDrawUsage))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.boundingSphere=new T.Sphere(mouth,3.77)
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  const sock=new T.Mesh(g,mat)
  sock.name='Rânca • windsock'
  sock.castShadow=sock.receiveShadow=true
  sock.layers.enable(reflectionLayer)
  sock.layers.enable(waterLayer)
  w.put(sock,745)
  w.windSock=(clock=0)=>{
    if(!sock.visible)return
    const wind=.28+.113*Math.sin(clock*.94)
    const sag=1.09+.39*Math.sin(clock*1.41)
    for(let j=0;j<=rings;j++){
      const u=j/rings,arc=u*(3.28-.37*sag*u)
      const phase=u*8.81-clock*5.06
      const angle=.28+(wind-.28)*u+.055*u*Math.cos(phase)
      const dx=Math.cos(angle),dz=Math.sin(angle)
      const y=mouth.y-sag*u*u+.093*u*Math.sin(phase)
      for(let i=0;i<sides;i++){
        const theta=TAU*i/sides
        const r=(.32-.171*u)*(1.+.069*u*Math.cos(phase+theta*3))
        const v=r*Math.sin(theta)
        attr.setXYZ(j*sides+i,mouth.x+dx*arc-dz*v,y+r*Math.cos(theta),mouth.z+dz*arc+dx*v)
      }
    }
    attr.needsUpdate=true
    g.computeVertexNormals()
  }
  w.windSock()
}

export function passStation(w,details,frame){
  for(const site of w.plots.sites){
    const heading=site.heading+Math.sign(site.d)*Math.PI*.5
    const base={...site,y:w.ground(site.x,site.z)}
    const local=frame({details},base,heading)
    const build=site.kind==='radio'?relay:site.kind==='cross'?wayside:site.kind==='spring'?spring:refuge
    build(w,details,local,base,heading)
  }
  vane(w,2746,-9.6)
  fence(w,1095,1118,-10.9,.8)
  fence(w,2221,2272,11.3,-1.7,4)
  fence(w,2596,2631,-9.5,-1.36,4)
  fence(w,2677,2695,-9.4,.48)
  fence(w,2721,2740,-9.4,.48)
  fence(w,3107,3152,-13.1,2.1)
  fence(w,3158,3202,-12.1,-3.04)
  fence(w,3462,3498,-9.6,-1.67,4)
  fence(w,3552,3572,12.5,-1.86)
  fence(w,3755,3786,-9.7,.26,4)
}
