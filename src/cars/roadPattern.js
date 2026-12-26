import * as T from 'three'
import {noise,random} from '../noise.js'

// One repeatable, mip-filtered data tile for the field, including the
// reflections. R is fine earth, G thrown clods, B runoff, A grit. All
// four channels are independent, including alpha. No canvas reads or
// paint texture uploads during a drive.
let tile
export function roadPattern(){
  if(tile)return tile
  const n=512,mask=n-1,bytes=new Uint8Array(4*n*n),r=random(43617)
  const at=(x,y)=>4*((x&mask)+n*(y&mask))
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let earth=0
    for(let i=4,w=.315;i<=256;i*=2,w*=.804)earth+=w*(noise(x*i/n,y*i/n,i-1)-.5)
    bytes[at(x,y)]=Math.max(0,Math.min(255,128+earth*334+(r()-.5)*68))
  }
  // Draw ragged, stretched drops with a heavier rim, then smaller
  // satellites around the landing point. Each edge wraps over the tile.
  function drop(x,y,a,b,channel,strength,tilt){
    const w=a+b*Math.abs(tilt)
    for(let j=Math.floor(y-b);j<=y+b;j++){
      const v=(j-y)/b
      for(let i=Math.floor(x-w);i<=x+w;i++){
        const k=at(i,j)
        const u=(i-x-(j-y)*tilt)/a
        const d=u*u+v*v+(bytes[k]-128)*.0033
        if(d>1)continue
        const level=strength*(.82+.18*d)*Math.min(1,(1-d)*5)
        bytes[k+channel]=Math.max(bytes[k+channel],level)
      }
    }
  }
  for(let i=0;i<690;i++){
    const x=r()*n,y=r()*n,b=1.1+9*r()**5
    const tilt=(r()-.5)*.8,a=b*(.68+.72*r())
    const strength=135+120*r()
    drop(x,y,a,b,1,strength,tilt)
    for(let j=0;j<13;j++){
      const t=r()*Math.PI*2,d=.51+3.1*r()**2
      const xx=x+d*a*Math.cos(t),yy=y+d*b*Math.sin(t)
      const size=.52+b*r()**4*.46
      drop(xx,yy,size,size*(1+.26*r()),1,strength,tilt)
    }
  }
  // Beaded drips with narrow winding trails and sediment at the tip.
  for(let i=0;i<255;i++){
    let x=r()*n
    const y=r()*n,run=5+76*r()**3,w=.53+1.6*r()**3,angle=(r()-.5)*.09
    const tone=93+158*r()
    for(let j=0;j<run;j++){
      x+=angle+(r()-.5)*.42
      drop(x,y-j,w*(.62+.6*r()),1.4,2,tone*(.4+.57*j/run),0)
    }
    drop(x,y-run,w*1.6,w*2.7,2,tone,0)
  }
  for(let i=0;i<9600;i++){
    const k=.58+1.94*r()**6
    drop(r()*n,r()*n,k,k*(1+r()*.62),3,131+124*r(),(r()-.5)*.8)
  }
  tile=new T.DataTexture(bytes,n,n)
  tile.name='Road deposits • earth / clumps / runs / grit'
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.generateMipmaps=true
  tile.minFilter=T.LinearMipmapLinearFilter
  tile.magFilter=T.LinearFilter
  tile.anisotropy=4
  tile.needsUpdate=true
  return tile
}
