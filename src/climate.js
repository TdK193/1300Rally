// The race director chooses one of these skies. Quantities in the wetness
// and rain channels control the road condition and the current shower separately.
export const weatherProfiles={
  transalpina:{
    name:'Dawn fog',air:5,wetness:.83,rain:0,wind:1.28,
    sun:4.83,sunColor:0xffd19a,sky:0xbad4f5,ground:0xa78c75,bounce:1.18,environment:.35,
    fog:0xa4b6c8,density:.000327,shaft:.056,leaf:1.04,lamps:1.18
  },
  brasov:{
    name:'Passing shower',air:14,wetness:.82,rain:.087,wind:2.6,
    sun:3.18,sunColor:0xffe6c6,sky:0xbad1e5,ground:0x95836d,bounce:1.08,environment:.41,
    fog:0x99aebe,density:.00162,shaft:.22,leaf:1.04,lamps:.86
  },
  berca:{
    name:'Golden hour',air:25,wetness:0,rain:0,wind:3.72,loess:true,
    sun:4.76,sunColor:0xffd294,sky:0xc2d8fa,ground:0xb48960,bounce:1.21,environment:.36,
    fog:0xcebc9c,density:.0011,shaft:.29,leaf:1.19,lamps:.22
  },
  balea:{
    name:'Mountain drizzle',air:8,wetness:.92,rain:.45,wind:2.9,
    sun:1.87,sunColor:0xfff0d7,sky:0xc2d7e8,ground:0x9b8a73,bounce:1.18,environment:.49,
    fog:0x9daeb7,density:.00079,shaft:.073,leaf:1.01,lamps:.86
  },
  santa:{
    name:'Forest rain',air:13,wetness:1,rain:.86,wind:1.44,
    sun:1.42,sunColor:0xfff5e6,sky:0xe2e9f2,ground:0x9b865e,bounce:1.15,environment:.285,
    fog:0x939998,density:.008,shaft:.077,leaf:.91,lamps:.86
  },
  bicaz:{
    name:'Clearing skies',air:15,wetness:.33,rain:0,wind:1.04,
    sun:3.98,sunColor:0xffeed4,sky:0xb8d1f6,ground:0x9b947a,bounce:1.04,environment:.33,
    fog:0x98b4ca,density:.0019,shaft:.37,leaf:1.07,lamps:.63
  },
  dobrogea:{
    name:'Dry crosswind',air:27,wetness:0,rain:0,wind:4.7,loess:true,
    sun:4.67,sunColor:0xffe6c6,sky:0xc2dcff,ground:0xc29d67,bounce:1.26,environment:.41,
    fog:0xc0cfdd,density:.00041,shaft:.19,leaf:1.14,lamps:.11
  },
  apuseni:{
    name:'Late sunshine',air:21,wetness:0,rain:0,wind:1.85,
    sun:4.26,sunColor:0xffdeaa,sky:0xc7d7f0,ground:0xb89c75,bounce:1.18,environment:.36,
    fog:0xafb6bf,density:.00136,shaft:.35,leaf:1.13,lamps:.17
  }
}
export function localWeather(track){
  return weatherProfiles[track.id]||weatherProfiles.apuseni
}

// Keep the shadow camera and all static light bakes on the same bearing.
export function sunVector(track){
  if(track.layby)return [-11,49,26]
  if(track.id==='transalpina')return [98,35,-115]
  if(track.id==='brasov')return [-94,83,-119]
  if(track.id==='berca')return [117,43,-74]
  if(track.id==='balea')return [-77,94,-90]
  if(track.id==='santa')return [16.5,31,-153]
  if(track.id==='bicaz')return [-59,87,98]
  if(track.id==='dobrogea')return [117,75,-74]
  return [-119,49,-65]
}
