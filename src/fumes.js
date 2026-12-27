import * as T from 'three'
import {random} from './noise.js'
import {clamp} from './stages.js'

const V=T.Vector3
const sat=x=>clamp(x,0,1)
const smoke=0,flame=1,glow=2,spark=3,road=4

// Flame and glow add light, smoke covers what is behind it. Premultiplied
// colour lets one instanced draw hold them all, for every car on the grid.
const vertexShader=/*glsl*/`
  attribute vec4 place,look;
  attribute vec3 trail;
  uniform vec2 pixels;
  varying vec2 at;
  varying vec4 what;
  varying float depth,size;
  void main(){
    at=position.xy;
    what=look;
    size=place.w;
    vec4 p=viewMatrix*vec4(place.xyz,1.);
    if(look.x>3.5){
      vec3 e=normalize(cross(trail,vec3(0.,0.,1.))),f=cross(e,trail);
      p=viewMatrix*vec4(place.xyz+(e*at.x+f*at.y)*size,1.);
    }else if(look.x>2.5){
      vec4 tail=viewMatrix*vec4(place.xyz-trail,1.);
      vec2 path=p.xy/max(.05,-p.z)-tail.xy/max(.05,-tail.z);
      float len=length(path);
      vec2 along=len>1e-5?path/len:vec2(1.,0.);
      p=mix(tail,p,at.y*.5+.5);
      float wide=max(size,-p.z*1.05/(pixels.y*.5*projectionMatrix[1].y));
      p.xy+=(vec2(-along.y,along.x)*at.x+along*at.y)*wide;
    }else p.xy+=at*size;
    depth=-p.z;
    gl_Position=projectionMatrix*p;
  }
`
const fragmentShader=/*glsl*/`
  uniform sampler2D mask,resolved;
  uniform vec2 pixels;
  uniform bool manualDepth;
  uniform vec3 haze;
  varying vec2 at;
  varying vec4 what;
  varying float depth,size;
  void main(){
    float r=length(at);
    if(what.x>2.5&&what.x<3.5)r=abs(at.x);
    if(r>=1.)discard;
    float shown=1.;
    if(manualDepth){
      float gap=texture2D(resolved,gl_FragCoord.xy/pixels).a-depth;
      // The light lies on whatever surface is there, ruts and all.
      shown=what.x>3.5?1.-smoothstep(.07,.34,abs(gap)):
        what.x<.5?smoothstep(-.02,.06+.35*size,gap):smoothstep(-.05,-.005,gap);
    }
    float age=what.y,seed=what.z,power=what.w;
    vec3 c;float a,cover;
    if(what.x<.5){
      float n=texture2D(mask,at*.21+seed+vec2(0.,-age*.16)).r*.66+
        texture2D(mask,at*.55-seed*1.7+vec2(age*.21,0.)).r*.42;
      // Negative strength marks the darker smoke of a pop.
      a=(1.-smoothstep(.12,1.,r+.55*(n-.5)))*smoothstep(.12,.8,n)*abs(power);
      a*=smoothstep(.0,.09,age)*(1.-age)*(1.-age)*smoothstep(.35,1.6,depth);
      c=haze*(power<0.?.5:1.)*(.82+.4*n);
      cover=1.;
    }else if(what.x<1.5){
      float n=texture2D(mask,at*vec2(.33,.27)+vec2(seed*3.1,seed-age*.9)).r*.6+
        texture2D(mask,at*.8+vec2(seed+age*1.4,-seed)).r*.4;
      float body=1.-smoothstep(.0,.96,r+1.9*(n-.45));
      float heat=body*power;
      c=mix(vec3(.62,.085,.012),vec3(1.7,.5,.07),smoothstep(.1,.42,heat));
      c=mix(c,vec3(3.4,2.05,.82),smoothstep(.42,.95,heat));
      // Unburnt gas right at the lip burns blue for an instant.
      c=mix(c,vec3(.42,.72,2.3),.6*step(5.,seed)*(1.-smoothstep(.1,.5,heat)));
      a=clamp(heat*1.55,0.,.92);
      cover=.62;
    }else if(what.x<2.5||what.x>3.5){
      c=vec3(1.7,.58,.13)*power;
      a=exp(-4.6*r*r)*(1.-r*r);
      cover=0.;
    }else{
      c=mix(vec3(2.7,.98,.16),vec3(1.1,.19,.02),age)*(1.-.6*age);
      a=(1.-r*r)*(1.-smoothstep(.8,1.,abs(at.y)))*power;
      cover=.6;
    }
    a*=shown;
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor=vec4(gl_FragColor.rgb*a,a*cover);
  }
`

const capacity=640,clouds=190,embers=80
const point=new V(),back=new V(),up=new V(),side=new V(),drift=new V()
export class Fumes{
  constructor(scene,mask,climate){
    this.scene=scene;this.climate=climate
    this.layer=null
    const g=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
    g.setIndex([0,1,2,2,1,3])
    const buffer=(name,n)=>{
      const a=new T.InstancedBufferAttribute(new Float32Array(capacity*n),n).setUsage(T.DynamicDrawUsage)
      g.setAttribute(name,a)
      return a
    }
    this.place=buffer('place',4);this.look=buffer('look',4);this.trail=buffer('trail',3)
    this.uniforms={mask:{value:mask},resolved:{value:null},manualDepth:{value:false},
      pixels:{value:new T.Vector2(1,1)},haze:{value:new T.Color()}}
    this.mesh=new T.Mesh(g,new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:this.uniforms,
      transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor}))
    this.mesh.name='Exhaust flame and smoke'
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=7
    this.puffs=Array.from({length:clouds},()=>({p:new V(),v:new V(),age:1}))
    this.sparks=Array.from({length:embers},()=>({p:new V(),v:new V(),age:1}))
    this.clear()
  }
  clear(){
    this.rand=random(71093)
    this.nextPuff=this.nextSpark=0
    for(const p of this.puffs)p.age=1
    for(const p of this.sparks)p.age=1
    this.memory=new WeakMap()
    this.count=0
    this.mesh.visible=false
    this.mesh.geometry.instanceCount=0
  }
  write(kind,p,size,age,seed,strength,trail){
    if(this.count>=capacity)return
    const i=this.count++
    this.place.setXYZW(i,p.x,p.y,p.z,size)
    this.look.setXYZW(i,kind,age,seed,strength)
    this.trail.setXYZ(i,trail?.x||0,trail?.y||0,trail?.z||0)
  }
  puff(from,velocity,size,life,strength,grow=1){
    const c=this.puffs[this.nextPuff++%clouds]
    c.p.copy(from);c.v.copy(velocity)
    Object.assign(c,{age:0,size,life,strength,grow,seed:this.rand()})
  }
  // One tailpipe. The flame stays with the car, the smoke and the sparks
  // belong to the air and the road as soon as they are out.
  breathe({root,outlet,pipe,vehicle:v},dt,near){
    if(!outlet||pipe.clock==null)return
    const {mouth,radius}=outlet,r=this.rand
    mouth.updateWorldMatrix(true,false)
    point.setFromMatrixPosition(mouth.matrixWorld)
    back.setFromMatrixColumn(mouth.matrixWorld,2).normalize()
    up.set(0,1,0).applyQuaternion(root.quaternion)
    side.crossVectors(up,back).normalize()
    let old=this.memory.get(mouth)
    if(!old)this.memory.set(mouth,old={p:point.clone(),v:new V(),quota:0})
    if(dt>0){
      old.v.subVectors(point,old.p).divideScalar(dt)
      if(old.v.lengthSq()>4900)old.v.set(0,0,0)
      old.p.copy(point)
    }
    const speed=old.v.length(),live=pipe.running>.1
    // A flash that fills the road under trees barely shows in full sun.
    const dusk=.17/(1+.42*(v.climate?.sun??3))
    if(dt>0&&live&&near<48){
      // Condensation on a cold morning, a thin haze otherwise. At speed the
      // same gas is spread along the road and all but disappears.
      const cold=sat((17-(v.climate?.air??15))/12),load=pipe.load||0
      const worn=v.condition?.motor||0
      const dense=(.085+.2*cold+.1*load+.24*worn)/(1+speed/7)
      old.quota+=dt*(near<22?1:.45)*(13+9*load)
      while(old.quota>=1){
        old.quota--
        if(dense<.018)continue
        const jet=1.1+2.4*load+1.5*r()
        drift.copy(old.v).multiplyScalar(.8).addScaledVector(back,jet)
          .addScaledVector(side,.5*(r()-.5)).addScaledVector(up,.12+.25*r())
        this.puff(point,drift,radius*1.5,.75+.65*r()+.4*cold,(worn>.35?-1:1)*dense*(.7+.6*r()),1+.5*cold)
      }
    }
    for(const p of pipe.pops){
      if(p.born){
        p.born=false
        const n=Math.round((p.kind==='chuff'?2:1.4)+3.2*p.power)
        for(let i=0;i<n;i++){
          drift.copy(old.v).multiplyScalar(.86).addScaledVector(back,2.4+6.5*p.power*r())
            .addScaledVector(side,1.3*(r()-.5)).addScaledVector(up,.2+.7*r())
          this.puff(point,drift,radius*(1.6+1.4*r()),.42+.5*r(),-(.16+.3*p.power)*(.7+.5*r())/(1+speed/24),1.5)
        }
        if(p.flame>.24&&near<40)for(let i=Math.floor(p.flame*(p.kind==='spark'?9:6)*r()+1);i>0;i--){
          const s=this.sparks[this.nextSpark++%embers]
          s.p.copy(point)
          s.v.copy(old.v).multiplyScalar(.9).addScaledVector(back,3+9*r()*p.power)
            .addScaledVector(side,2.6*(r()-.5)).addScaledVector(up,1.9*r()-.5)
          Object.assign(s,{age:0,life:.1+.26*r(),strength:.6+.4*r(),floor:up.dot(root.position),up:up.clone()})
        }
      }
      if(!p.flame||p.age<0||p.age>=p.life)continue
      const u=p.age/p.life,fade=(1-u)**1.15,open=Math.min(1,.42+4.6*u)
      const heat=fade*(.5+.5*p.flame)
      const reach=(.035+(p.kind==='report'?.44:.27)*p.flame)*open*(1+Math.min(.35,speed*.011))
      const fat=radius*.85+.062*p.flame*open
      for(let i=0;i<7;i++){
        const f=i/6,wave=Math.sin(p.seed*50+i*2.4+u*5)
        drift.copy(point).addScaledVector(back,-.012+reach*f)
          .addScaledVector(side,wave*.055*f*p.flame).addScaledVector(up,(.05*f*f+.018*Math.cos(p.seed*31+i))*p.flame)
        const width=radius*.95+(fat-radius*.9)*Math.sin(Math.PI*Math.min(1,.12+f*.93))
        this.write(flame,drift,width*1.25,u,(i<2&&u<.45?5:0)+p.seed+i*.137,heat*(1-.5*f))
      }
      const flash=fade*p.flame
      this.write(glow,drift.copy(point).addScaledVector(back,.03+.3*reach),.1+.3*p.flame,u,p.seed,flash*.3)
      // The pipe hangs a hand's breadth over the road, which lights up.
      const height=up.dot(point)-up.dot(root.position)
      drift.copy(point).addScaledVector(up,-height+.012).addScaledVector(back,.02+.4*reach)
      if(height>.02&&!v.excursion)this.write(road,drift,.4+.7*p.flame,u,p.seed,flash*dusk,up)
    }
  }
  update(cars,camera,dt,width,height,layer,quality){
    const post=!!layer,home=layer??this.scene
    if(this.mesh.parent!==home){
      home.add(this.mesh)
      this.mesh.material.depthTest=!post
      this.uniforms.manualDepth.value=post
      if(!post)this.uniforms.resolved.value=null
    }
    this.uniforms.pixels.value.set(width,height)
    const {sky,bounce=1}=this.climate
    this.uniforms.haze.value.set(sky??0xc2d0e0).lerp(new T.Color(1,1,1),.4).multiplyScalar(.36*bounce)
    this.count=0
    const wind=this.climate.wind||0
    for(const c of this.puffs){
      if(c.age>=1)continue
      c.age=Math.min(1,c.age+dt/c.life)
      c.v.multiplyScalar(Math.exp(-3.1*dt))
      c.v.x+=dt*.55*wind;c.v.y+=dt*.62
      c.p.addScaledVector(c.v,dt)
    }
    for(const s of this.sparks){
      if(s.age>=1)continue
      s.age=Math.min(1,s.age+dt/s.life)
      s.v.multiplyScalar(Math.exp(-1.5*dt)).y-=9.81*dt
      s.p.addScaledVector(s.v,dt)
      const h=s.p.dot(s.up)-s.floor
      if(h<.012){
        s.p.addScaledVector(s.up,.012-h)
        const into=s.v.dot(s.up)
        if(into<0)s.v.addScaledVector(s.up,-1.4*into)
      }
    }
    for(const c of this.puffs)if(c.age<1)
      this.write(smoke,c.p,c.size+c.grow*(.09+.34*Math.sqrt(c.age)),c.age,c.seed,c.strength)
    for(const entry of cars){
      const near=entry.root.position.distanceTo(camera.position)
      if(near<130)this.breathe(entry,dt,quality==='low'?near+26:near)
    }
    for(const s of this.sparks)if(s.age<1)
      this.write(spark,s.p,.0032,s.age,0,s.strength,drift.copy(s.v).multiplyScalar(.0125))
    this.mesh.visible=this.count>0
    this.mesh.geometry.instanceCount=this.count
    if(this.count)for(const a of [this.place,this.look,this.trail]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*a.itemSize)
      a.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
