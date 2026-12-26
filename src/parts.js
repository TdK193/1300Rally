// Body-space detachable assemblies. The same masks control the detailed
// player's car, the atlas-based rival, and both cockpit projections.
export const parts={
  front:1,back:2,left:4,right:8,bonnet:16,boot:32,wing:64,
  wheels:[128,256,512,1024]
}

// Keep the cars in a finish shot solid for the same interval they remain
// visible in the field. During a live lap a reset is still non-solid.
export function visibleAtCut(entry,time){
  return entry.outAt===null||!entry.index||time-entry.outAt<1.1
}

export function contactsParts(entry,own,decisionTime){
  const car=entry.vehicle
  if(entry.recoveryUntil>car.elapsed)return false
  if(decisionTime!=null)return visibleAtCut(entry,decisionTime)
  return entry.status==='racing'||own&&(!entry.index||car.elapsed-entry.outAt<1.1)
}
