import {LatheGeometry,Vector2} from 'three'
import {tyreWords} from '../dacia1300/extPaint.js'

// Lay a half-width strip of rubber in the space below the number plate.
// It runs from the middle tread groove to the bead, with the mould split
// between words. The return is rotated so its lettering also reads upright.
export function rubberStrip(c,w,h,entry){
  c.save()
  c.scale(w/544,h/96)
  c.fillStyle='#33312f'
  c.fillRect(0,0,544,96)
  for(const y of [0,12,25,36,39,43,69,72,76,82,86]){
    c.fillStyle=y<33?'#100f11':'#1c1c1c'
    c.fillRect(0,y-1,544,y<33?2.45:1.55)
    c.fillStyle='#53504b'
    c.fillRect(0,y+1,544,1)
  }
  const pitch=544/(entry.raid?36:48)
  for(let i=-1;i<=544/pitch;i++){
    const x=i*pitch
    for(const [u,v,t,s] of [[x,1,x+4,11],[x+5,13,x,24],[x+4,25,x+6,35]]){
      c.beginPath()
      c.moveTo(u,v)
      c.lineTo(t,s)
      c.strokeStyle='#141416'
      c.lineWidth=entry.raid?3.5:2.5
      c.stroke()
      c.strokeStyle='#514c47'
      c.lineWidth=.85
      c.stroke()
    }
  }
  c.textAlign='center'
  c.textBaseline='middle'
  for(const [i,word] of tyreWords(entry).entries()){
    const x=68+136*i
    c.font='900 '+(i%2?14:18)+'px Arial, sans-serif'
    c.fillStyle='#111114'
    c.fillText(word,x+1,58,98)
    c.fillStyle=entry.raid&&i%2===0?'#918875':'#54504c'
    c.fillText(word,x,56,98)
    c.fillStyle='#58534d'
    c.fillRect(x+63,55,7,2)
  }
  c.restore()
}

export function rivalTyre(b,m){
  const profile=[[0,.29,0],[.055,.287,25],[.072,.263,37],[.078,.225,56],
    [.077,.183,82],[.067,.157,96]]
  const half=new LatheGeometry(profile.map(([x,r])=>new Vector2(r,x)),24)
    .rotateZ(-Math.PI/2).rotateX(-Math.PI/4)
  const {uv}=half.attributes
  for(let i=0;i<uv.count;i++)uv.setXY(i,1-uv.getX(i),1-profile[i%profile.length][2]/96)
  b.add(m.carcass,half)
  b.add(m.carcass,half.clone().rotateY(Math.PI))
}
