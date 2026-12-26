import {canvas,random} from './core.js'

// Half-metre lettering, roller doors and painted corrugations share one
// print sheet. Leave a gutter so mip filtering can't pick up the next sign.
export const tiles=['iron','freight','shutter','glass','danger','slats','roof','drum',
  'yard','cargo','works','restricted','first','second','last','cable']

export function yardPaint(gravel){
  if(!globalThis.document?.createElement)return null
  const r=random(37124)
  return canvas(2048,1024,c=>{
    for(const [i,tile] of tiles.entries()){
      c.save()
      c.translate(i%4*512,Math.floor(i/4)*256)
      c.beginPath();c.rect(0,0,512,256);c.clip()
      function box(x,y,w,h,tint){
        c.fillStyle=tint
        c.fillRect(x,y,w,h)
      }
      function print(word,x,y,w,h,tint){
        c.save()
        c.translate(x,y)
        c.font='400 120px "Archivo Black", Arial'
        const m=c.measureText(word)
        c.scale(w/m.width,h/(m.actualBoundingBoxAscent||86))
        c.fillStyle=tint
        c.fillText(word,0,0)
        c.restore()
      }
      const cream='#eee6d0',black='#24211e',red='#a62513',ochre='#f1ab21',navy='#163347'
      box(0,0,512,256,'#e1e0d9')
      if(tile==='freight'||tile==='roof'){
        const pitch=tile==='roof'?20:26
        for(let x=0;x<512;x+=pitch){
          box(x,0,4,256,'#929493')
          box(x+4,0,5,256,'#abaeac')
          box(x+9,0,3,256,'#fcfcf6')
          box(x+14,0,5,256,'#ededec')
          for(let j=0;j<4;j++)box(x+r()*12,r()*39,1+r()*2,r()**3*174,'#66432436')
        }
      }else if(tile==='shutter'||tile==='slats'){
        for(let y=0;y<256;y+=tile==='shutter'?14:32){
          box(0,y,512,4,'#646057')
          box(0,y+4,512,3,'#ccc6b9')
          box(0,y+7,512,1,'#fffae9')
          if(tile==='slats')for(let j=0;j<26;j++)box(r()*512,y+9+r()*18,r()*170,1,'#98623933')
        }
      }else if(tile==='glass'){
        box(0,0,512,256,'#272623')
        for(let x=0;x<512;x+=128)for(let y=0;y<256;y+=128){
          const sky=c.createLinearGradient(x,y,x+12,y+126)
          sky.addColorStop(0,r()>.4?'#5c797d':'#3e5b61')
          sky.addColorStop(.59,'#425257')
          sky.addColorStop(.67,'#212729')
          sky.addColorStop(1,'#353435')
          box(x+6,y+6,117,117,sky)
          box(x,y+120,128,3,'#cec6b6')
          for(let k=0;k<11;k++)box(x+8+r()*104,y+6,1+r()*5,r()*94,'#b3b0a42a')
        }
      }else if(tile==='danger'){
        box(0,0,512,256,ochre)
        c.save()
        c.transform(1,0,-.37,1,0,0)
        for(let x=-32;x<672;x+=128)box(x,0,67,256,black)
        c.restore()
      }else if(tile==='yard'||tile==='works'){
        box(0,0,512,256,tile==='yard'?red:navy)
        box(25,34,457,5,cream)
        print(tile==='yard'?gravel?'PETROL':'UZINA':gravel?'POMPARE':'RIDICARE',40,138,430,72,cream)
        print(tile==='yard'?gravel?'BUZĂU':'BRAȘOV':gravel?'SECTOR  4':'10  T',106,211,289,41,cream)
      }else if(tile==='restricted'){
        box(0,0,512,256,cream)
        box(17,21,478,96,red)
        print('ATENȚIE',84,91,340,51,cream)
        print(gravel?'FUMATUL INTERZIS':'ACCES INTERZIS',34,193,443,47,black)
      }else if(tile==='cargo'){
        box(0,0,512,256,navy)
        print('C F R',32,154,209,75,cream)
        box(269,40,4,171,cream)
        print('RO • 81',296,96,181,31,cream)
        print('31 64 089',296,176,181,29,cream)
      }else if(tile==='drum'){
        for(const y of [16,82,158,228]){
          box(0,y,512,9,'#74736d')
          box(0,y-3,512,4,'#fdfbf9')
        }
        box(48,103,112,42,'#eae2ca')
        print('U L E I',54,132,100,21,black)
        box(336,51,93,13,'#fff0c8')
      }else if(tile==='cable'){
        for(let x=0;x<512;x+=7)box(x,0,3,256,'#757269')
      }else if(tile!=='iron'){
        const n=tile==='first'?3:tile==='second'?2:1
        box(0,0,512,256,cream)
        box(33,22,445,9,red)
        print(String(n*25),n===1?101:76,207,n===1?310:360,136,black)
      }
      // Discoloured paint, rivet heads, oxide and long rust streaks.
      for(let j=0;j<1700;j++){
        c.globalAlpha=r()**2*.33
        box(r()*512,r()*256,.68+r()**4*8,.51+r()**5*6,r()>.32?'#483829':'#ffedd2')
      }
      for(let j=0;j<51;j++){
        c.globalAlpha=.05+r()*.21
        box(r()*512,10+r()*37,.8+r()*2,r()**3*179,'#864514')
      }
      c.globalAlpha=1
      if(i>=8&&tile!=='cable')for(const x of [22,490])for(const y of [22,234])box(x,y,5,6,'#635542')
      const film=c.createLinearGradient(0,0,0,256)
      film.addColorStop(0,'#1f1b1744')
      film.addColorStop(.19,'#1f1b1700')
      film.addColorStop(.63,'#30231600')
      film.addColorStop(1,'#21160f88')
      box(0,0,512,256,film)
      c.restore()
    }
  },false)
}
