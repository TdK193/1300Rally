// Artwork in millimetres. Print positive-reading type on either side of
// the car, even when the underlying stripe follows a mirrored wing.
export const ivory='#fff6df',porcelain='#f8f6ec',ink='#101419',red='#dd301d'
export function box(c,paint,x,y,w,h){
  c.fillStyle=paint
  c.fillRect(x,y,w,h)
}

export function sheet(c,paint,...vertices){
  c.beginPath()
  c.moveTo(vertices[0],vertices[1])
  for(let i=2;i<vertices.length;i+=2)c.lineTo(vertices[i],vertices[i+1])
  c.closePath()
  c.fillStyle=paint
  c.fill()
}

export function disc(c,paint,x,y,r){
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  c.fillStyle=paint
  c.fill()
}

export function place(c,x,y,sx,sy,draw){
  c.save()
  c.translate(x,y)
  c.scale(sx,sy)
  draw()
  c.restore()
}

export function type(c,word,x,y,w,h,paint,tilt=0,face='900 100px Arial, sans-serif'){
  c.save()
  c.font=face
  c.textAlign='center'
  c.textBaseline='alphabetic'
  const metrics=c.measureText('H')
  const cap=metrics.actualBoundingBoxAscent||72
  c.translate(x,y)
  c.transform(1,0,tilt,1,0,0)
  c.scale(w/Math.max(1,c.measureText(word).width),h/cap)
  c.fillStyle=paint
  c.fillText(word,0,cap/2)
  c.restore()
}

export function colours(c,x,y,w){
  for(const [i,t] of ['#133f95','#ffca14','#d82a18'].entries())box(c,t,x+w*i/3,y,w/3,w*.596)
}

// A small signwriter's alphabet. In particular 1 has a broad flag, 4
// has an open counter and 0 is oval. Lettering stays the same on cold
// load, after fonts arrive, in the portable file and in rival mipmaps.
const widths=[65,40,61,62,68,60,64,59,64,64]
function figure(c,n,dye){
  const poly=(...pt)=>sheet(c,dye,...pt)
  const cut=(...points)=>{
    c.beginPath()
    for(const a of points){
      if(a.length===1)c.closePath()
      else if(a.length===2)c.moveTo(...a)
      else if(a.length===4)c.quadraticCurveTo(...a)
      else c.bezierCurveTo(...a)
    }
    c.fillStyle=dye
    c.fill('evenodd')
  }
  const bowl=(x,y,w,h)=>{
    c.moveTo(x,y-h)
    c.bezierCurveTo(x+w*.68,y-h,x+w,y-h*.62,x+w,y)
    c.bezierCurveTo(x+w,y+h*.63,x+w*.68,y+h,x,y+h)
    c.bezierCurveTo(x-w*.68,y+h,x-w,y+h*.63,x-w,y)
    c.bezierCurveTo(x-w,y-h*.62,x-w*.68,y-h,x,y-h)
    c.closePath()
  }
  switch(n){
    case 0:
      cut([32,0],[61,0,65,21,65,50],[65,79,61,100,32,100],[4,100,0,79,0,50],[0,21,4,0,32,0],[0],
        [32,17],[23,17,22,25,22,50],[22,76,23,83,32,83],[42,83,43,76,43,50],[43,25,42,17,32,17])
      break
    case 1:poly(0,17,20,1,39,1,39,99,16,99,16,26,0,36);break
    case 2:
      cut([1,32],[1,11,11,0,32,0],[52,0,61,10,61,27],[61,44,55,50,42,62],
        [27,75,27,80],[61,80,61,80],[61,99,61,99],[0,99,0,99],[0,76,6,70,26,51],
        [36,41,39,36,39,27],[39,20,37,17,31,17],[24,17,23,22,23,32]);break
    case 3:
      cut([1,29],[2,9,13,0,32,0],[53,0,61,11,61,26],[61,39,56,45,48,48],
        [58,51,62,57,62,71],[62,90,51,100,31,100],[10,100,0,91,0,69],
        [22,69,22,69],[22,80,25,83,31,83],[38,83,40,78,40,69],
        [40,60,37,57,28,57],[21,57,21,57],[21,40,21,40],[28,40,28,40],
        [36,40,39,37,39,28],[39,20,37,17,31,17],[25,17,23,20,23,29]);break
    case 4:
      poly(0,61,30,1,52,1,22,61,37,61,37,43,58,43,58,61,68,61,68,79,58,79,58,99,37,99,37,79,0,79);break
    case 7:poly(0,1,59,1,59,18,29,99,5,99,37,20,0,20);break
    case 8:
      c.beginPath()
      c.moveTo(32,0);c.bezierCurveTo(61,0,71,31,51,47)
      c.bezierCurveTo(74,61,67,100,32,100);c.bezierCurveTo(-3,100,-10,61,13,47)
      c.bezierCurveTo(-7,31,3,0,32,0);c.closePath()
      bowl(32,28,9.5,12);bowl(32,70,10.5,13)
      c.fillStyle=dye;c.fill('evenodd')
      break
    case 9:
      cut([1,75],[23,75,23,75],[24,83,28,84,32,84],[42,84,42,73,42,58],
        [38,62,34,65,24,65],[6,65,0,54,0,34],[0,11,11,0,32,0],
        [58,0,64,14,64,47],[64,84,60,100,31,100],[12,100,2,91,1,75],[0],
        [32,17],[24,17,22,23,22,33],[22,43,24,48,32,48],[40,48,42,43,42,33],[42,23,40,17,32,17])
      break
    default:type(c,''+n,30,50,60,100,dye)
  }
}

export function digits(c,e,x,y,h,dye,lean=0,stretch=1){
  const [a,b]=Array.from(e.number,Number)
  const span=widths[a]+widths[b]+9
  place(c,x,y,h*stretch/100,h/100,()=>{
    c.transform(1,0,-lean,1,0,0)
    c.translate(-span/2,-50)
    figure(c,a,dye)
    c.translate(widths[a]+9,0)
    figure(c,b,dye)
  })
}

export function roundel(c,e,x,y,r,field=ivory,dye=ink,line=e.colour){
  disc(c,field,x,y,r)
  disc(c,line,x,y,r*.944)
  disc(c,field,x,y,r*.92)
  digits(c,e,x-2,y,r*1.12,dye,.036)
}

// Local club scrutineering sticker and two suppliers, drawn once into the
// wing. Never put the name plate across the fuel cap or a door cutline.
export function inspection(c,x,y,reverse,shade=ivory){
  place(c,x,y,reverse,1,()=>{
    box(c,shade,-148,-35,137,70)
    disc(c,'#165081',-113,0,26);disc(c,shade,-113,0,18)
    for(let i=0;i<3;i++)box(c,'#165081',-115-i*5,-11+i*8,27,5)
    type(c,'RUL',-54,0,65,34,ink,-.16)
    box(c,'#c4281b',-5,-35,151,70)
    type(c,'OIL',46,0,75,36,ivory,-.17)
    box(c,ivory,91,-26,45,52)
    type(c,'40',113,1,37,28,ink)
  })
}
export function racePlate(c,e,x,y,scale,head=ink,text=ivory,lean=0){
  place(c,x,y,scale,scale,()=>{
    box(c,porcelain,-213,-194,426,388)
    box(c,head,-207,-188,414,64)
    colours(c,-187,-173,57)
    type(c,'CUPA CARPAȚI',35,-156,268,31,text,-.086)
    digits(c,e,-4,30,274,ink,lean)
  })
}
