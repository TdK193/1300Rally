import {batch,material,texture,seq,pi,tau} from './extSurface.js'
import {half,radius,kegSlots} from './kegLayout.js'

function finishes(entry){
  // The lathe marks change reflection roughness, not the colour of the sky.
  const polish=texture(256,512,(c,w,h)=>{
    for(let i=0;i<h;i++){
      const n=177+Math.floor(42*Math.sin(71*i)+19*Math.sin(2.12*i))
      c.fillStyle='rgb('+n+','+n+','+n+')';c.fillRect(0,i,w,1)
    }
    for(let i=0;i<470;i++){
      c.fillStyle=i%3?'#55554b44':'#f9f9e660'
      c.fillRect(i*43.1%w,i*79.7%h,2+i%31,1)
    }
  })
  const decal=horizontal=>texture(384,384,(c,w,h)=>{
    c.fillStyle=entry.colour;c.fillRect(0,0,w,h)
    for(const s of [-1,1]){
      c.fillStyle=entry.accent;c.fillRect(0,192+s*173,w,9)
      c.fillStyle='#ffefc0';c.fillRect(0,192+s*154,w,3)
    }
    const width=horizontal?258:129
    if(entry.otter)c.drawImage(entry.otter,192-width/2,44,width,184)
    c.fillStyle='#fff4d6';c.textAlign='center'
    c.font='400 65px "Archivo Black",sans-serif';c.fillText('DELTA BEER',192,287,350)
    c.fillStyle=entry.accent;c.font='700 31px "Barlow Condensed",sans-serif'
    c.fillText('B U C U R E Ș T I     •     3 0  L',192,329,301)
  })
  return {
    shell:material('Brushed stainless steel',0xd1d2cd,.46,.78,{roughnessMap:polish,envMapIntensity:1.32}),
    collar:material('Keg chimes',0xb7b9b8,.283,.8,{envMapIntensity:1.28}),
    cap:material('Keg seal',0xf59318,.49,.04),
    ink:[false,true].map(horizontal=>material('Delta Beer keg band',0xffffff,.36,.15,{map:decal(horizontal)})),
    strap:material('Ochre webbing',0xe38918,.76,.012,{bumpMap:polish,bumpScale:.00028})
  }
}

function keg(f,m,dir){
  const b=batch('Delta Beer keg',0,true)
  const circle=seq(40,0,tau)
  const round=(mat,path,arc=circle)=>b.grid(mat,arc,path,
    (a,[r,y])=>[r*Math.sin(a),y,r*Math.cos(a)],(a,[,y])=>[a/tau,.5+y/(2*half)])
  const rib=[[.169,0],[.169,.087],[.17,.094],[.179,.1],[radius,.105],[radius,.111],
    [.179,.116],[.171,.122],[.169,.129],[.169,.151],[.165,.159],[.157,.163],[.134,.167],[.044,.174],[.001,.174]]
  for(const s of [-1,1]){
    round(f.shell,rib.map(([r,y])=>[r,y*s]))
    round(f.collar,[[.165,.149],[.172,.153],[.174,.158],[.174,.168],[.17,.168],[.17,.156]]
      .map(([r,y])=>[r,y*s]))
    round(f.collar,[[.17,.211],[.174,.211],[.174,.22],[.178,.222],[.178,.226],
      [.175,half],[.169,half],[.166,.225],[.17,.22],[.17,.211]].map(([r,y])=>[r,y*s]))
    // Real openings under the top rolled rim. A solid return on the
    // inside of the chime is visible through each handhold.
    const wall=[[.174,.168*s],[.174,.211*s],[.17,.211*s],[.17,.168*s]]
    if(s<0)round(f.collar,wall)
    else for(const a of [0,pi]){
      round(f.collar,wall,seq(20,a+.34,a+pi-.34))
      for(const sign of [-1,1]){
        const edge=seq(8,-pi/2,pi/2).map(t=>[a+sign*(.225+.115*Math.cos(t)),.1895+.0215*Math.sin(t)])
        b.grid(f.collar,edge,[.17,.174],([t,y],r)=>[r*Math.sin(t),y,r*Math.cos(t)])
        b.grid(f.collar,edge,1,([t,y],v)=>[.174*Math.sin(t*(1-v)+(a+sign*.34)*v),y,.174*Math.cos(t*(1-v)+(a+sign*.34)*v)])
      }
    }
  }
  b.cyl(m.steel,[0,.178,0],.052,.012,'y',28)
  b.cyl(f.collar,[0,.19,0],.042,.018,'y',28)
  b.cyl(f.cap,[0,.202,0],.035,.012,'y',28)
  b.box(f.cap,[0,.204,.038],[.017,.006,.02],.002)
  for(let i=0;i<4;i++){
    const turn=i*pi/2,sign=i===2?-dir:dir
    b.grid(f.ink[dir?1:0],16,1,(u,v)=>{
      const a=turn+(u-.5)*pi*.5
      return [.1697*Math.sin(a),(v-.5)*.167,.1697*Math.cos(a)]
    },(u,v)=>dir?[.5+sign*(v-.5),.5-sign*(u-.5)]:[u,v])
  }
  return b.finish()
}

function lashings(f,m){
  const b=batch('Keg tie-downs',0,true)
  for(const s of [-1,1]){
    const x=s*.111
    const arc=seq(28,-pi*.45,pi*.45).map(a=>[.184*Math.cos(a),.184*Math.sin(a)])
    const path=[[-radius,-.214],...arc,[-radius,.214]]
    b.grid(f.strap,1,path,(u,[y,z])=>[x+(u-.5)*.04,y,z])
    for(const d of [-1,1]){
      b.grid(m.steel,1,path,(u,[y,z])=>[x+d*(.014+.002*u),y*1.004,z*1.004])
      b.cyl(m.steel,[x,-.179,d*.214],.01,.058,'x',9)
    }
    b.box(m.trim,[x,.187,0],[.052,.014,.072],.003)
    b.box(m.steel,[x,.195,.003],[.034,.009,.041],.003)
    b.cyl(m.chrome,[x,.201,.011],.006,.052,'x',10)
  }
  return b.finish()
}

export function deliveryLoad(shell,rack,m,entry){
  const f=finishes(entry),straps=lashings(f,m)
  const models=[-1,0,1].map(dir=>keg(f,m,dir))
  const mounts=kegSlots.map(({roof,side,x,y,z,q})=>{
    const parent=roof?rack:shell
    const barrel=models[roof?1+side:1].clone()
    const belt=roof?straps.clone():null
    if(belt){
      belt.position.set(x,y,z)
      parent.add(belt)
    }
    barrel.position.set(x,y,z)
    barrel.quaternion.copy(q)
    parent.add(barrel)
    return {parent,barrel,belt}
  })
  // Keep the original buffers in use after release. World-space pieces
  // remain visible even when the cockpit camera hides the donor mesh.
  return (load,loose)=>{
    for(const [i,{parent,barrel,belt}] of mounts.entries()){
      const slot=kegSlots[i],flight=load?.loose.find(b=>b.slot===i)
      if(belt)belt.visible=!flight
      if(flight){
        if(barrel.parent!==loose)loose.add(barrel)
        barrel.position.copy(flight.x)
        barrel.quaternion.copy(flight.q)
      }else{
        if(barrel.parent!==parent)parent.add(barrel)
        barrel.position.set(slot.x,slot.y,slot.z+(load?.slide[i]||0))
        barrel.quaternion.copy(slot.q)
      }
    }
  }
}
