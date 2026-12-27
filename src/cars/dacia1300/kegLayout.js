import {Quaternion,Vector3} from 'three'

// Cylinders are modelled along +Y. The rolling hoops sit on the ash
// runners, with the taps outboard. Both rear rows stand on the rubber mat.
export const radius=.181,half=.228
export const kegSlots=[]
for(const roof of [true,false])for(const rear of [true,false])for(const side of [-1,1]){
  const x=side*(roof?.253:.208)
  const y=roof?1.512+radius:.569+half
  const z=roof?(rear?1.016:.44):(rear?1.755:1.324)
  const q=new Quaternion()
  if(roof)q.setFromAxisAngle(new Vector3(0,0,1),-side*Math.PI/2)
  kegSlots.push({roof,rear,side,x,y,z,q})
}
