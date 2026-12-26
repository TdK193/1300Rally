import {foldAt} from './roofDamage.js'

// Apply identical press marks to the fine mesh and to the sparse support
// samples that determine the weight and swept shape of a torn panel.
const clamp=x=>Math.max(0,Math.min(x,1))

export function pressSamples(rest,strikes,compliance,frame){
  const p=rest.slice()
  const b={x:-Infinity,y:-Infinity,z:-Infinity,r:Infinity,t:Infinity,h:Infinity,i:0,end:p.length}
  const group=[{p,rest,blocks:[b]}]
  for(const k of strikes)stamp(group,k,compliance,frame)
  return p
}

export function changed(part){
  if(!part.position)return
  part.dirty=true
  part.position.needsUpdate=part.normal.needsUpdate=true
  if(part.scuff)part.scuff.needsUpdate=true
}
function press(part,k,compliance=1,fold){
  const {p,n,rest,scuff}=part
  const {x,y,z,nx,ny,nz,depth,width,scar}=k
  // The longitudinal span of a scrape grows with the speed along the wall.
  const drag=clamp(Math.abs(k.along)*.046)*Math.abs(nx)
  const rx=width*(1.025+.32*Math.abs(nx)),ry=width*(.83+.28*Math.abs(ny))
  const rz=width*(1.05+.47*Math.abs(nz))+drag*.478
  const X=1/(rx*rx),Y=1/(ry*ry),Z=1/(rz*rz)
  // A pair of localised kinks runs obliquely off the contact patch.
  // Vary their angle with the impact. Long regular corrugations would
  // otherwise continue right across the boot or through both doors.
  const skew=Math.sin(k.id*3.721+z*2.83+2*x)
  const hand=Math.sign(x||skew)||1
  const sx=hand*(.68-.45*Math.abs(nx)+.21*skew),sy=-.465+.29*skew
  const sz=.954-.79*Math.abs(nz),tx=-.51*hand,ty=.996,tz=.38+.21*skew
  const spanA=1/(.035+.053*width),spanB=1/(.02+.024*width)
  const bendA=depth*(.038+.043*k.stress),bendB=-depth*(.029+.034*k.stress)
  const v0=.122*width*(.72+.53*skew),v1=.136*width*(1+.44*skew)
  let hit=false
  for(const b of part.blocks){
    if(x+rx<b.x||x-rx>b.r||z+rz<b.z||z-rz>b.h||y+ry<b.y||y-ry>b.t)continue
    for(let j=b.i;j<b.end;j+=3){
      const dx=rest[j]-x,dy=rest[j+1]-y,dz=rest[j+2]-z
      const d=dx*dx*X+dy*dy*Y+dz*dz*Z
      if(d>=1)continue
      hit=true
      const a=1-d,f=a*a*a*(1+3*d),df=-24*d*a*a
      const u1=(dx*sx+dy*sy+dz*sz+v0+.41*dy*dz)*spanA
      const u2=(dx*tx+dy*ty+dz*tz-v1-.23*dx*dz)*spanB
      const h1=1/(1+u1*u1),h2=1/(1+u2*u2)
      const bulk=depth+bendA*h1+bendB*h2
      const shift=bulk*f*compliance
      const lift=.255*Math.abs(nz)*clamp((rest[j+1]-.59)*6.8)
      // The broad collapse below accounts for vertical roof travel. Keep
      // the local shear, knuckle marks and scratches of the contact here.
      const vertical=(ny+lift)*(1-(fold?.roof||0))
      let stretch=1
      if(vertical<0&&fold?.support){
        const room=Math.max(0,fold.support(rest[j],rest[j+1],rest[j+2])+p[j+1]-rest[j+1])
        stretch=room/(room-vertical*shift)
      }
      p[j]+=shift*nx;p[j+1]+=shift*vertical*stretch;p[j+2]+=shift*nz
      if(!n)continue
      // d(shift * room / (room - vertical * shift)) / d(shift)
      const ax=nx,ay=vertical*stretch*stretch,az=nz
      const foldA=-2*bendA*f*spanA*h1*h1*u1
      const foldB=-2*bendB*f*spanB*h2*h2*u2
      const gx=compliance*(bulk*df*dx*X+foldA*sx+foldB*(tx-.23*dz))
      const gy=compliance*(bulk*df*dy*Y+foldA*(sy+.41*dz)+foldB*ty)
      const gz=compliance*(bulk*df*dz*Z+foldA*(sz+.41*dy)+foldB*(tz-.23*dx))
      const q=(n[j]*ax+n[j+1]*ay+n[j+2]*az)/Math.max(.34,1+gx*ax+gy*ay+gz*az)
      let u=n[j]-gx*q,v=n[j+1]-gy*q,w=n[j+2]-gz*q
      const length=Math.sqrt(u*u+v*v+w*w)||1
      n[j]=u/length;n[j+1]=v/length;n[j+2]=w/length
      if(scuff){
        const rub=f*scar*(.56+.83*clamp(1-Math.abs(dy)*12.6))
        scuff.array[j/3]=Math.max(scuff.array[j/3],Math.min(1,rub+.61*f*k.stress))
      }
    }
  }
  if(hit)changed(part)
}

// Apply a second, wider displacement to the entire span of the pressing.
// Evaluate the fold on rest stations so adjoining panes, trim and paint
// still meet after another strike. Transform normals as a vertical shear,
// independent of the triangle density in the two versions of the car.
function bend(part,fold){
  const {p,n,rest}=part
  const {min,max,base,rise,sign,stroke}=fold
  const step=.001
  let hit=false
  for(const b of part.blocks){
    if(b.t<=base||b.h<=min||b.z>=max)continue
    for(let j=b.i;j<b.end;j+=3){
      const y=rest[j+1],z=rest[j+2]
      if(y<=base||z<=min||z>=max)continue
      const x=rest[j],t=Math.min(1,(y-base)/rise),w=sign*t*t*(3-2*t)
      const prior=(p[j+1]-y)/w
      const shift=stroke(x,z,prior)
      if(!shift)continue
      hit=true
      p[j+1]+=w*shift
      if(!n)continue
      const gx=w*(stroke(x+step,z,prior)-shift)/step
      const gz=w*(stroke(x,z+step,prior)-shift)/step
      const gy=sign*6*t*(1-t)*shift/rise
      const ny=n[j+1]/Math.max(.18,1+gy)
      const nx=n[j]-gx*ny,nz=n[j+2]-gz*ny
      const length=Math.sqrt(nx*nx+ny*ny+nz*nz)||1
      n[j]=nx/length;n[j+1]=ny/length;n[j+2]=nz/length
    }
  }
  if(hit)changed(part)
}

export function stamp(parts,k,compliance,frame){
  const fold=foldAt(frame,k)
  const local=compliance*(1-.89*(fold?.roof||0))
  for(const part of parts){
    press(part,k,local,fold)
    if(fold?.stroke)bend(part,fold)
  }
}
