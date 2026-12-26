import * as T from 'three'
import {Details,geometry,point,color,TAU} from './core.js'
import {bindParts} from './propMotion.js'
import {receiveLamps} from './lamps.js'
import {reflectionLayer} from './probe.js'
import {compactPasses} from '../compactPasses.js'
import {tiles,yardPaint} from './yardPaint.js'
import {industrialRanges} from './industrialRanges.js'

const V=T.Vector3,up=new V(0,1,0)
const steel=0x5c6366,iron=0x343938,oxide=0x9b5932,ochre=0xe6a423,red=0xb23b22
const zinc=0xbfc4c1,sand=0xc9be9e,pine=0xaf8663,dark=0x292a29,white=0xf5f2e7

// End faces of thin steel bars, bolt heads and crimp seams cover less
// than one percent of these yards. Drop them only in low-resolution
// passes. Keep full normals, textures and moving vertex ranges.
export function compactHardware(mesh,minimumArea=.015){
  const g=mesh.geometry,idx=g.index.array,p=g.attributes.position
  const a=new V(),b=new V(),c=new V(),low=[]
  const threshold=(2*minimumArea)**2
  for(let i=0;i<idx.length;i+=3){
    a.fromBufferAttribute(p,idx[i])
    b.fromBufferAttribute(p,idx[i+1])
    c.fromBufferAttribute(p,idx[i+2])
    if(b.sub(a).cross(c.sub(a)).lengthSq()>=threshold)low.push(idx[i],idx[i+1],idx[i+2])
  }
  if(!low.length||low.length===idx.length)return
  g.setIndex([...idx,...low])
  Object.assign(g.userData,{near:idx.length,distant:low.length})
  g.setDrawRange(0,idx.length)
  compactPasses(mesh)
}

// Put cell boundaries between the freight rows and across the gaps in
// the gathering lines. Keep each breakaway object in a single cell.
class Yard extends Details{
  constructor(w){
    super(w)
    this.origin=w.gravel?{x:16,z:-24}:{x:-48,z:48}
    this.local={x:0,z:0}
  }
  bucket(p){
    const q=this.active||p
    this.local.x=q.x-this.origin.x
    this.local.z=q.z-this.origin.z
    const b=super.bucket(this.local)
    b.uv??=[]
    return this.b=b
  }
  face(a,b,c,d,tint){this.print('iron',tint,a,b,c,d)}
  print(tile,tint,a,b,c,d,start=0,end=1){
    const n=tiles.indexOf(tile),u=(n%4+.026)*.25,v=(3.05-Math.floor(n/4))*.25
    const l=u+.237*start,r=u+.237*end
    super.face(a,b,c,d,tint)
    this.b.uv.push(l,v,r,v,r,v+.225)
    if(d)this.b.uv.push(l,v+.225)
  }
  // Open ends are useful for pipe stacks. The inner wall disappears
  // into shadow a short distance from each mouth.
  tube(a,b,r,tint,sides=8,caps=true,tile='iron'){
    const ax=b.clone().sub(a).normalize()
    const x=new V().crossVectors(ax,up)
    if(x.lengthSq()<.001)x.set(1,0,0)
    x.normalize().multiplyScalar(r)
    const z=new V().crossVectors(ax,x)
    const rim=(p,i)=>p.clone().addScaledVector(x,Math.cos(i*TAU/sides)).addScaledVector(z,Math.sin(i*TAU/sides))
    for(let i=0;i<sides;i++){
      const a0=rim(a,i),a1=rim(a,i+1),b0=rim(b,i),b1=rim(b,i+1)
      this.print(tile,tint,a0,a1,b1,b0,i/sides,(i+1)/sides)
      if(!caps)continue
      this.face(a,a1,a0,null,tint)
      this.face(b,b0,b1,null,tint)
    }
  }
  finish(){
    const {w}=this
    const mat=new T.MeshLambertMaterial({
      map:yardPaint(w.gravel),vertexColors:true,side:T.DoubleSide
    })
    mat.onBeforeCompile=shader=>receiveLamps(shader,w,.71)
    for(const b of this.buckets.values()){
      const mesh=new T.Mesh(geometry(b.pos,b.idx,b.col,b.uv),mat)
      mesh.name=w.gravel?'Oil lease • gathering lines':'Assembly yard • freight'
      mesh.layers.enable(reflectionLayer)
      mesh.castShadow=mesh.receiveShadow=true
      bindParts(mesh,b)
      compactHardware(mesh)
      industrialRanges(mesh,b.parts)
      w.put(mesh,1250,true)
    }
    this.buckets.clear()
  }
}

function frame(x,y,z,a=0){
  const u=Math.cos(a),v=Math.sin(a)
  return (l,h=0,d=0)=>new V(x+l*u-d*v,y+h,z+l*v+d*u)
}

function margin(o,x,z){
  const dx=x-o.x,dz=z-o.z
  return o.radius?Math.hypot(dx,dz)-o.radius:
    Math.max(Math.abs(o.co*dx+o.si*dz)-o.a,Math.abs(o.co*dz-o.si*dx)-o.b)
}

// Probe both sides along each footprint. The inside of a bend can be
// much closer to a second road than to the one that placed the stock.
function available(w,p,gap,shoulder=1.81){
  const nearest=w.nearest(p.x,p.z)
  if(nearest.d<w.track.width*.5+shoulder+gap)return false
  for(const o of w.course.near(p.x,p.z)||[])if(margin(o,p.x,p.z)<gap)return false
  return true
}

function floorAt(w,p){
  p.y=w.ground(p.x,p.z)
  return p
}

function footing(m,x,z,width,depth,a,height,type){
  const {w}=m,at=frame(x,0,z,a)
  const nx=Math.ceil(width),nz=Math.ceil(depth)
  let low=Infinity,high=-Infinity
  for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
    const p=floorAt(w,at(width*(i/nx-.5),0,depth*(j/nz-.5)))
    if(!available(w,p,.48))return
    low=Math.min(low,p.y)
    high=Math.max(high,p.y)
  }
  if(high-low>1.3)return
  const top=high+.09,bottom=low-.19
  const base=w.course.box(at(0,bottom),width,depth,top-bottom+height,a,'steel')
  base.yard=type
  const n=Math.ceil(width/depth)
  for(let i=0;i<n;i++){
    const q=at(((i+.5)/n-.5)*width)
    w.buildings.push({x:q.x,z:q.z,r:Math.min(width,depth)*.54})
  }
  m.box(at(0,(top+bottom)/2),width,top-bottom,depth,a,0x787970)
  return frame(x,top,z,a)
}

// Corrugated ISO boxes in short and double stacks. Alternate the doors
// and the load numbers. Only one solid footprint per stack is needed.
function freight(m,x,z,a,levels,k){
  const W=6.06,D=2.44,H=2.59
  const at=footing(m,x,z,W+.16,D+.14,a,H*levels,'freight')
  if(!at)return
  const tones=[0x3e7880,0xb64c2e,0x4a6179,0xc3b795,0x8e3831,0x1f6465]
  for(let j=0;j<levels;j++){
    const i=k+3*j,y=H*j+.014,top=H*(j+1)-.012
    const tint=tones[i%tones.length],rail=color(tint,.67)
    for(const side of [-1,1]){
      const p=(u,v,d=0)=>at(side*u,y+v,side*(D*.5+d))
      m.print('freight',tint,p(-3,0),p(3,0),p(3,H-.026),p(-3,H-.026))
      for(const h of [.063,H-.092])m.box(p(0,h),W-.034,.133,.107,a,rail)
      for(const sign of [-1,1])m.box(p(2.965*sign,H*.5-.014),.152,H,.13,a,tint)
      const row=i%2?'cargo':'yard',b=.49+i%3*.45
      m.print(row,white,p(-2.51,b,.03),p(-.87,b,.03),p(-.87,b+.85,.03),p(-2.51,b+.85,.03))
      m.print('danger',white,p(2.2,2,.028),p(2.76,2,.028),p(2.76,2.24,.028),p(2.2,2.24,.028))
      const end=(u,v)=>at(side*W*.5,y+v,-side*u)
      m.print('shutter',tint,end(-1.22,0),end(1.22,0),end(1.22,H-.026),end(-1.22,H-.026))
      for(const d of [-.88,0,.88])m.box(at(side*(W*.5+.039),y+1.285,d),.059,2.47,.062,a,d?zinc:iron)
    }
    m.print('roof',tint,at(-3,top,1.22),at(3,top,1.22),at(3,top,-1.22),at(-3,top,-1.22))
  }
}

function storePipes(m,x,z,a,k){
  const gravel=m.w.gravel,r=gravel?.302:.487,count=gravel?4:3
  const length=gravel?6.84:4.71
  const at=footing(m,x,z,2*r*count+.32,length+.15,a,r*3.74+.08,'stock')
  if(!at)return
  const concrete=0xa79d89,tint=gravel?(k%3?steel:oxide):concrete
  for(const s of [-1,1])m.box(at(0,.053,s*length*.33),2*r*count+.11,.108,.26,a,pine)
  for(let row=0;row<2;row++)for(let i=0;i<count-row;i++){
    const u=(2*i+1-count+row)*r,h=.107+r*(1+row*Math.sqrt(3))
    const d=length*.5-.14*((k+i+row)%3)
    m.tube(at(u,h,-d),at(u,h,d),r,tint,10,false)
    for(const sign of [-1,1]){
      const rim=(n,R)=>at(u+r*R*Math.cos(n*TAU/10),h+r*R*Math.sin(n*TAU/10),d*sign)
      const bore=gravel?.91:.81
      const darkEnd=at(u,h,sign*(d-.45))
      for(let j=0;j<10;j++){
        m.face(rim(j,1),rim(j+1,1),rim(j+1,bore),rim(j,bore),gravel?zinc:sand)
        m.face(rim(j,bore),rim(j+1,bore),darkEnd,null,dark)
      }
    }
  }
}

// Portable steel control cabins, with a small eave and a shaded hatch.
function cabin(m,x,z,a,k){
  const at=footing(m,x,z,5.63,2.7,a,3.04,'cabin')
  if(!at)return
  const shade=k%2?0x4e7977:0x465f75
  for(const side of [-1,1]){
    const p=(x,y,d=0)=>at(x*side,y,(1.25+d)*side)
    m.print('freight',sand,p(-2.71,0),p(2.71,0),p(2.71,2.87),p(-2.71,2.87))
    m.box(p(0,.38),5.45,.683,.08,a,shade)
    m.box(p(-1.87,1.17,.029),1.04,2.22,.086,a,shade)
    m.box(p(-1.55,1.23,.104),.14,.055,.076,a,iron)
    m.box(p(.32,1.66,.018),2.37,1.23,.065,a,iron)
    m.print('glass',white,p(-.82,1.084,.07),p(1.46,1.084,.07),p(1.46,2.23,.07),p(-.82,2.23,.07))
    m.box(p(.32,2.36,.18),2.47,.091,.53,a,shade)
    m.print('restricted',white,p(1.71,1.63,.03),p(2.49,1.63,.03),p(2.49,2.02,.03),p(1.71,2.02,.03))
    const q=(z,y)=>at(side*2.71,y,-side*z)
    m.print('shutter',shade,q(-1.25,0),q(1.25,0),q(1.25,2.87),q(-1.25,2.87))
    m.print('yard',white,at(side*2.74,1.19,side*.92),at(side*2.74,1.19,-side*.92),
      at(side*2.74,2.13,-side*.92),at(side*2.74,2.13,side*.92))
  }
  m.box(at(0,2.944),5.69,.184,2.83,a,0x6a6b63)
  m.beam(at(2.33,2.9,-.85),at(2.33,4.96,-.85),.043,.044,steel)
  m.box(at(2.33,4.79,-.85),.884,.042,.044,a,iron)
}

// Travelling gantry cranes span the loading courts. Independent concrete
// shoes take up the grade while the bridge and hook stay plumb.
function crane(m,x,z,a,span,H,trolley){
  const {w}=m,at=frame(x,w.ground(x,z),z,a)
  const run=span*.5
  for(let i=-run-2;i<=run+2;i++)for(const d of [-2,0,2]){
    if(!available(w,at(i,0,d),1.14))return
  }
  for(const s of [-1,1]){
    const u=s*run
    for(const d of [-1,1]){
      const base=floorAt(w,at(u,0,d*2))
      const head=at(u,H,d*.97)
      const leg=w.course.box(base,1.05,1.42,head.y-base.y,a,'steel')
      leg.yard='crane'
      m.box(base.clone().addScaledVector(up,.17),1.13,.97,1.46,a,0x948b79)
      m.beam(base,head,.66,.55,ochre)
      m.beam(base.clone().addScaledVector(up,1.7),at(u-s*3.1,H,d*.97),.27,.28,ochre)
      m.beam(base.clone().addScaledVector(up,2.38),at(u-s*1.52,H*.57,d*1.37),.19,.21,oxide)
      const strip=(h,dx)=>base.clone().lerp(head,h/(head.y-base.y)).add(at(dx,0,d*.296).sub(at(0)))
      m.print('danger',white,strip(1,-.28),strip(1,.28),strip(2.17,.28),strip(2.17,-.28))
    }
    m.box(at(u,H-.39),.74,.684,2.97,a,ochre)
    m.box(at(u,H*.62),.44,.32,3.21,a,ochre)
    m.box(at(0,H+.77,s),span+5.4,1.63,.43,a,ochre)
    for(const h of [H,H+1.57])m.box(at(0,h,s),span+5.52,.144,.664,a,0xcd8316)
    for(let i=-run-2;i<run+2;i+=1.91){
      m.box(at(i,H+.82,s*1.25),.112,1.51,.154,a,0xc28325)
      m.beam(at(i,H+1.57,s),at(i,H+2.55,s),.052,.052,iron)
    }
    for(const h of [H+2.13,H+2.54])m.box(at(0,h,s),span+4,.047,.052,a,steel)
    const banner=(x,y)=>at(x*s,H+y,1.386*s)
    m.print('works',white,banner(-1.65,.14),banner(1.65,.14),banner(1.65,1.46),banner(-1.65,1.46))
    m.box(at(trolley,H-1.11,s*.566),.82,.81,.62,a,steel)
    m.beam(at(trolley,H-1,s*.56),at(trolley,H-3.3,s*.15),.053,.052,iron)
    const corner=run-1.61
    const pane=(x,y)=>at(x*s+corner,y,s*2.244)
    m.print('glass',white,pane(-1.03,H-1.44),pane(1.03,H-1.44),pane(1.03,H-.21),pane(-1.03,H-.21))
  }
  m.box(at(run-1.61,H-1.03),2.25,2.15,4.4,a,0xbb521a)
  m.box(at(run-1.61,H-.082),2.43,.17,4.68,a,oxide)
  m.box(at(trolley,H-.39),2.09,.791,3.32,a,iron)
  m.box(at(trolley,H-3.44),.62,.467,.45,a,red)
  const hook=(n)=>at(trolley+.202*Math.cos(n),H-3.941+.29*Math.sin(n))
  for(let i=0;i<6;i++)m.beam(hook(1.57+i*.85),hook(1.57+(i+1)*.85),.109,.117,dark)
}

// A pair of gathering lines follows each slope on short concrete saddles.
// The larger line carries oil, the smaller returns flushing water.
function pipeline(m,route){
  const {w}=m
  let step=0,previous
  function descend(ends){
    if(!ends)return
    for(const {p,r} of ends)m.tube(p,p.clone().addScaledVector(up,-1.64),r+.028,oxide)
  }
  for(let i=1;i<route.length;i++){
    const [x0,z0]=route[i-1],[x1,z1]=route[i]
    const length=Math.hypot(x1-x0,z1-z0),n=Math.ceil(length/5.9)
    const angle=Math.atan2(z1-z0,x1-x0),plan=frame(x0,0,z0,angle)
    const saddle=i=>floorAt(w,plan(length*i/n))
    for(let j=0;j<n;j++){
      const a=saddle(j),b=saddle(j+1),mid=a.clone().lerp(b,.5)
      const clear=[0,.25,.5,.75,1].every(t=>{
        const q=a.clone().lerp(b,t)
        const slope=q.y-w.ground(q.x,q.z)
        if(slope<-.47||slope>1.3||w.nearest(q.x,q.z).d<w.track.width*.5+4.4)return false
        for(const o of w.course.near(q.x,q.z)||[])if(o.yard!=='line'&&margin(o,q.x,q.z)<1.07)return false
        return true
      })
      if(!clear){
        descend(previous)
        previous=null
        continue
      }
      const support=p=>{
        m.box(p.clone().addScaledVector(up,.231),.42,1.04,1.32,angle,0x908679)
        m.box(p.clone().addScaledVector(up,.781),.47,.137,1.35,angle,iron)
      }
      if(!previous)support(a)
      support(b)
      const pier=mid.clone()
      pier.y=Math.min(a.y,b.y)-.14
      w.course.box(pier,length/n,1.14,Math.abs(a.y-b.y)+1.4,angle,'steel').yard='line'
      const place=frame(mid.x,mid.y,mid.z,angle),ends=[]
      for(const side of [-1,1]){
        const y=side>0?1.044:.979,r=side>0?.208:.139
        const p=frame(a.x,a.y,a.z,angle)(.141,y,.31*side)
        const q=frame(b.x,b.y,b.z,angle)(-.141,y,.31*side)
        // Pair the ends inside a bolted coupling at every elbow.
        m.tube(p,q,r,side>0?0xc0ad89:0x836248,8,false)
        if(previous)m.tube(previous[ends.length].p,p,r+.044,step%4?oxide:red)
        else descend([{p,r}])
        ends.push({p:q,r})
      }
      if(step%5===1){
        const pos=(u,h,d=0)=>place(u,h,d+.302)
        m.box(pos(0,1.211),.49,.47,.514,angle,0x57736a)
        m.tube(pos(0,1.39),pos(0,1.812),.091,steel,6)
        const ring=n=>pos(.312*Math.sin(n*TAU/10),1.81,.312*Math.cos(n*TAU/10))
        for(let l=0;l<10;l++)m.beam(ring(l),ring(l+1),.061,.056,red)
        m.beam(ring(0),ring(5),.041,.051,red)
      }
      previous=ends
      step++
    }
  }
  descend(previous)
}

function drums(m,s,side,count){
  const {w}=m,t=w.track
  for(let i=0;i<count;i++){
    const p=t.sample(s+Math.floor(i/2)*.82)
    const q=floorAt(w,point(p,side*(t.width/2+2.81+i%2*.844),0,(i%2)*.19))
    if(!available(w,q,.43,1.71))continue
    const base=frame(q.x,q.y-.056,q.z,0)
    const tint=i%3===0?red:i%2?0x305773:0xa07d36
    const o=m.active=w.course.post(base(0),.318,.944,'steel',18,198)
    o.yard='drum'
    m.tube(base(0),base(0,.944),.296,tint,10,true,'drum')
    for(const y of [.302,.634,.882])m.tube(base(0,y),base(0,y+.031),.313,tint,10,false)
    m.tube(base(.17,.938),base(.17,.972),.063,steel,6)
    m.active=null
  }
}

// Each fence bay has its own posts and a measured collision height.
// The rail line is interrupted at access lanes and near the marshals.
function perimeter(m,start,end,side,inset){
  const {w}=m,{track}=w,wood=w.gravel
  const offset=side*(track.width*.5+inset)
  const n=Math.ceil((end-start)/3.83)
  const peg=s=>floorAt(w,point(track.sample(s),offset))
  for(let j=0;j<n;j++){
    const s=start+(end-start)*j/n
    const a=peg(s),b=peg(s+(end-start)*.982/n)
    const mid=a.clone().lerp(b,.5)
    if(Math.abs(mid.y-w.ground(mid.x,mid.z))>.24||Math.abs(a.y-b.y)>.84)continue
    if(![a,mid,b].every(p=>{
      if(w.nearest(p.x,p.z).d<track.width*.5+2.98)return false
      for(const o of w.course.near(p.x,p.z)||[])if(o.yard!=='fence'&&margin(o,p.x,p.z)<.44)return false
      return true
    }))continue
    const h=wood?1.06:1.55
    const o=m.active=w.course.panel(a,b,h,wood?31:44,wood?649:1040,wood?'wood':'steel')
    o.yard='fence'
    const at=(t,y,d=0)=>a.clone().lerp(b,t).addScaledVector(up,y)
      .add(new V(-d*o.si,0,d*o.co))
    const tone=wood?(j%3?pine:0xb8a084):j%3?0x707e7d:0x68777c
    for(const t of [.032,.968])m.beam(at(t,-.173),at(t,h+.069),.119,.12,tone)
    for(const y of [h*.32,h*.89])m.beam(at(0,y,.048),at(1,y,.048),.068,.121,tone)
    if(wood){
      if(j%3!==1)m.beam(at(.053,.21,-.073),at(.94,h,-.073),.071,.128,0x77644f)
    }else{
      // Welded sash panels, with a bright galvanized upper rail.
      for(let f=1;f<7;f++)m.beam(at(f/7,.182,-.034),at(f/7,h,-.034),.043,.044,steel)
      m.beam(at(.03,h),at(.97,h),.085,.087,zinc)
    }
    if(j%6===1){
      const q=(x,y,d=.154)=>at(.5-side*x,h*.6+y,-side*d)
      m.beam(q(-.145,0,.071),q(.145,0,.071),.14,.451,iron)
      m.print('restricted',white,q(-.15,-.239),q(.15,-.239),q(.15,.239),q(-.15,.239))
    }
    m.active=null
  }
}

function braking(m,apex,side){
  const {w}=m,t=w.track
  for(let i=0;i<3;i++){
    const p=t.sample(apex-75+i*25)
    // At a run of sponsorship boards set the sign back and lift it
    // above their top rail. Preserve each 75 / 50 / 25 metre sequence.
    const q=[1.89,2.95].map(d=>point(p,side*(t.width/2+d))).find(p=>available(w,p,.52,.79))
    if(!q)continue
    floorAt(w,q)
    const lift=w.nearest(q.x,q.z).d>t.width/2+2.35?.56:0
    const o=m.active=w.course.post(q,.064,1.61+lift,'sign',9.4,184)
    o.faceWidth=.914
    o.heading=p.heading
    o.yard='braking'
    const at=frame(q.x,q.y+lift,q.z,p.heading)
    m.box(at(0,.727-lift*.5),.074,1.74+lift,.083,p.heading,zinc)
    m.box(at(0,1.307,.073),.914,.624,.086,p.heading,iron)
    m.print(['first','second','last'][i],white,at(-.435,1.016,.134),at(.435,1.016,.134),
      at(.435,1.597,.134),at(-.435,1.597,.134))
    m.active=null
    w.sightLines.push({x:q.x,z:q.z,heading:p.heading,width:.914})
  }
}

// Longer spans on the ridge use the same subpixel wire renderer as the
// roadside services. Limit the sag of a span where it crosses higher land.
function transmission(m,line){
  const {w}=m
  let prev
  for(let i=0;i<line.length;i++){
    const [x,z]=line[i],[x0,z0]=line[i-1]||line[i],[x1,z1]=line[i+1]||line[i]
    const angle=Math.atan2(z1-z0,x1-x0)+Math.PI/2
    const at=frame(x,w.ground(x,z),z,angle)
    const wire=[]
    const foot=[]
    for(let j=0;j<4;j++){
      const u=j<2?-1:1,v=j%3?1:-1
      const p=floorAt(w,at(3.21*u,0,3.21*v))
      foot.push(p)
      w.course.post(p,.62,3.76,'concrete').yard='pylon'
      m.box(p,1.14,1.85,1.14,angle,0x939184)
    }
    // Alternate the lattice directions at the load transfer points.
    let low=foot
    for(const [k,h] of [5,10,15,20,24.5,29,32].entries()){
      const r=h<20?3.21-.108*h:1.05-.049*(h-20)
      const high=foot.map((_,j)=>at(j<2?-r:r,h,j%3?r:-r))
      for(let j=0;j<4;j++){
        const n=(j+1)%4
        m.beam(low[j],high[j],.166,.152,steel)
        m.beam(high[j],high[n],.087,.105,steel)
        const a=k%2?low[n]:low[j],b=k%2?high[j]:high[n]
        m.beam(a,b,.096,.104,steel)
      }
      low=high
    }
    for(const h of [20,24.5,29])for(const s of [-1,1]){
      const u=s*(h===24.5?6.6:5.25)
      m.beam(at(0,h),at(u,h),.394,.238,steel)
      for(const d of [-1,1])m.beam(at(0,h+1.86,d*.55),at(u,h),.126,.132,steel)
      m.beam(at(u,h),at(u,h-1.42),.208,.208,0x495757)
      wire.push(at(u,h-1.42))
    }
    wire.push(at(0,32))
    m.box(wire.at(-1),1.04,.214,1.04,angle,iron)
    if(prev)wire.forEach((p,j)=>{
      const strand=[]
      let sag=4.46
      for(let k=0;k<=24;k++){
        const q=prev[j].clone().lerp(p,k/24)
        sag=Math.min(sag,q.y-w.ground(q.x,q.z)-8.9)
        strand.push(q)
      }
      strand.forEach((q,k)=>{
        const t=k/24
        q.y-=4*t*(1-t)*Math.max(.35,sag)
      })
      w.cables.run(strand,j===6?.027:.042)
    })
    prev=wire
  }
}

// Separate process columns, laid out on the hill behind the gathering
// lease. Join the service risers at a common height above the slope.
function separators(m,bank){
  const {w}=m
  const feedY=Math.max(...bank.map(([x,z])=>w.ground(x,z)))+6.84
  let last
  for(const [x,z,height,r] of bank){
    const y=w.ground(x,z),at=frame(x,y,z),shell=height>25?0xb7b6ac:0xc9be9e
    w.course.post(at(0),r+.54,height,'steel').yard='separator'
    w.buildings.push({x,z,r:r+.91})
    m.tube(at(0,-2.16),at(0,1.34),r+.52,0x858477,12)
    m.tube(at(0,1.33),at(0,height),r,shell,12)
    for(const h of [2.4,height*.47,height-1.6]){
      m.tube(at(0,h),at(0,h+.264),r+.27,steel,12)
      m.tube(at(0,h+.32),at(0,h+.87),r+.035,h>height-2?red:oxide,12)
    }
    m.tube(at(0,height-.15),at(0,height+.71),r*.63,shell,10)
    m.tube(at(0,height+.43),at(0,height+2.06),r*.23,iron,8)
    for(const d of [-1,1]){
      const u=d*(r+.448)
      m.tube(at(u,1.2),at(u,height-.68),.221,d>0?oxide:steel,8)
      m.tube(at(u,height-.905),at(d*r*.91,height-.905),.204,d>0?oxide:steel,8)
    }
    const feed=new V(x,feedY,z)
    m.tube(at(0,feedY-y-.27),at(0,feedY-y+.19),r+.158,iron,12)
    if(last)m.tube(last,feed,.247,oxide,8,false)
    last=feed
  }
}

const foundry={
  power:[[-170,-257],[-37,-256],[96,-255],[229,-254],[362,-253],[388,-178],[391,-49],[394,80],[397,209]],
  cranes:[[-18,-132,-.13,29,13,-4],[235,-100,1.36,31,15,-9],[188,92,1.57,36,13,6],
    [61,-24,1.57,29,12,4],[-28,98,0,27,11,-5],[116,-209,.06,47,19,7],
    [279,-134,-.68,49,21,-14],[335,59,.08,43,17,-8]],
  freight:[
    [-17,-110,0,2],[-24,-110,0,2],[-27,-114,0,1],[32,-118,.03,1],[19,-132,0,2],[9,-134,0,1],
    [92,-147,0,2],[99,-147,0,1],[109,-129,.5,2],[112,-132,.5,2],[124,-107,1.27,1],
    [94,-43,1.57,2],[94,-36,1.57,1],[110,-53,1.57,1],[132,-63,0,1],[139,-63,0,2],
    [56,-29,1.57,1],[56,-21,1.57,2],[53,-15,1.57,1],[46,38,0,1],
    [157,64,0,2],[164,64,0,2],[171,64,0,1],[184,86,1.57,1],[187,98,1.57,2],
    [186,105,1.57,1],[197,-46,1.57,2],[200,-52,1.57,1],[235,-78,.04,2],[242,-78,.04,1],
    [270,67,.12,1],[282,59,.12,2],[276,64,.12,2],[242,113,-.6,1],[237,117,-.6,2],
    [124,174,0,2],[131,174,0,1],[81,101,0,1],[56,102,0,2],[63,102,0,2],[-37,102,0,1]
  ],
  pipes:[[-20,-123,.05],[56,-118,.24],[69,-117,.39],[99,-64,0],[103,-64,0],[120,-44,.09],
    [56,15,0],[105,28,1.15],[184,18,0],[181,43,0],[223,-83,0],[263,-52,1.74],
    [236,96,0],[178,115,1.36],[151,164,1.57],[55,139,1.57],[-19,79,1.57]],
  cabins:[[-15,100,-.4],[-14,-124,.1],[96,-116,.66],[135,-44,1.56],[102,23,1.47],
    [132,64,0],[221,-48,1.57],[267,-57,.18],[263,91,1.57],[164,136,0],[44,114,.11]],
  fences:[[42,75,-1,5.6],[91,145,-1,6.6],[170,204,1,6.2],[207,266,-1,6.7],
    [283,327,1,5],[340,392,1,6.57],[414,451,-1,5.38],[467,496,1,6.84],
    [509,542,-1,5.5],[561,618,1,5.8],[631,672,-1,5.2],[689,737,1,5.45],
    [756,821,-1,7.11],[833,878,1,5.12],[909,960,-1,6.65],[997,1048,1,5.83],[1052,1084,-1,5.44]],
  drums:[[33,1,3],[56,-1,3],[105,1,4],[178,-1,4],[210,1,3],[276,1,3],[324,-1,3],[400,1,4],
    [463,-1,4],[506,-1,3],[611,1,3],[655,-1,4],[726,-1,3],[834,1,4],[906,-1,4],[986,1,4],[1063,1,3]],
  marks:[[119,-1],[273,-1],[364,1],[584,-1],[792,-1],[1015,-1]]
}

const oil={
  power:[[-288,212],[-149,218],[-10,224],[129,230],[104,168],[107,45],[110,-78],[113,-201]],
  separators:[
    [[74,-33,21,2.52],[81,-40,32,1.71],[79,-48,19,2.83],[67,-55,25,1.62]],
    [[-294,43,22,2.27],[-301,39,26,2.1],[-295,31,16,2.31],[-302,26,38,1.8]],
    [[-152,-178,31,1.42],[-144,-178,24,2.5],[-152,-190,20,2.71]]
  ],
  lines:[
    [[-21,-39],[-22,-60],[-27,-74]],[[-39,-132],[-37,-140],[-83,-140],[-96,-115],[-118,-111]],
    [[-124,-99],[-127,-85],[-147,-84],[-174,-101],[-190,-113]],
    [[-234,-125],[-250,-107],[-250,-92],[-266,-86]],
    [[-272,-53],[-266,-37],[-258,-30]],[[-219,-58],[-190,-55],[-164,-45],[-148,-45]],
    [[-215,1],[-201,8],[-172,6],[-146,12]],
    [[-140,18],[-135,39],[-147,53],[-171,57],[-201,69]],
    [[-114,43],[-102,48],[-98,33],[-98,2]],
    [[-205,87],[-208,100],[-225,107],[-225,145],[-187,158]],
    [[-90,118],[-104,98],[-125,99]],
    [[-54,70],[-30,68],[-22,73]],[[-15,59],[-15,24],[-20,8]],
    [[21,61],[32,55],[39,53],[42,37]],
    [[30,-46],[39,-69],[40,-87],[39,-104]],
  ],
  freight:[[-15,-47,-1.62,1],[-63,-72,.26,1],[-107,-97,1.54,1],[-193,-49,.2,1],[-257,-44,1.54,1],
    [-178,15,.07,1],[-123,55,1.22,1],[-93,34,1.59,1],[-224,93,.73,1],[-153,106,1.44,1],
    [-39,143,.16,1],[22,-26,-.1,1]],
  pipes:[[-31,-57,.31],[-49,-62,0],[-45,-121,0],[-60,-129,.22],[-115,-89,1.42],
    [-168,-86,.13],[-184,-96,.15],[-191,-104,.61],[-212,-46,1.63],[-254,-39,0],[-171,11,-.36],
    [-135,20,1.53],[-130,26,1.53],[-108,55,.52],[-114,58,.52],[-153,45,0],[-193,91,0],
    [-141,136,0],[-45,88,0],[-15,46,0],[19,-70,0]],
  cabins:[[-22,-82,.28],[-59,-124,.1],[-127,-95,.46],[-188,-60,.5],[-241,-92,1.52],
    [-250,-32,1.51],[-175,20,-.26],[-100,21,1.51],[-162,54,-.21],[-187,100,1.57],
    [-103,119,-.42],[-21,134,.03],[18,82,-1.2],[25,-67,-1.42]],
  fences:[[39,93,1,6.49],[109,162,-1,5.97],[172,217,1,6.93],[238,293,-1,6.81],
    [306,351,1,6.74],[363,413,-1,5.26],[423,484,1,5.83],[498,528,-1,5.16],
    [541,597,-1,6.74],[603,646,1,5.18],[659,718,1,6.53],[729,771,-1,5.63],
    [789,854,1,6.76],[863,911,-1,5.18],[924,954,1,5.78],[963,1002,-1,5.74]],
  drums:[[31,-1,4],[74,1,3],[113,-1,3],[182,1,4],[229,-1,4],[306,-1,3],[353,1,4],
    [411,1,3],[452,-1,4],[500,1,3],[584,-1,3],[644,-1,4],[758,1,3],[854,-1,3],[973,1,3]],
  marks:[[114,1],[327,1],[572,-1],[705,1],[947,1]]
}

export function dressYard(w){
  const m=new Yard(w),plan=w.gravel?oil:foundry
  transmission(m,plan.power)
  for(const bank of plan.separators||[])separators(m,bank)
  for(const p of plan.cranes||[])crane(m,...p)
  for(const route of plan.lines||[])pipeline(m,route)
  plan.freight.forEach((p,i)=>freight(m,...p,i))
  plan.pipes.forEach((p,i)=>storePipes(m,...p,i))
  plan.cabins.forEach((p,i)=>cabin(m,...p,i))
  for(const p of plan.marks)braking(m,...p)
  for(const p of plan.drums)drums(m,...p)
  for(const p of plan.fences)perimeter(m,...p)
  m.finish()
  // The collision grid already contains every yard footprint. Reuse its
  // binning to keep trunks, bushes and long grass clear of the stock.
  const clear=w.plots.clear
  w.plots.clear=(x,z,extra=0)=>{
    if(clear(x,z,extra))return true
    for(const o of w.course.near(x,z)||[])if(o.yard&&margin(o,x,z)<.31+extra)return true
    return false
  }
}
