// Body-space detachable assemblies. The same masks control the detailed
// player's car, the atlas-based rival, and both cockpit projections.
export const parts={
  front:1,back:2,left:4,right:8,bonnet:16,boot:32,wing:64,
  wheels:[128,256,512,1024]
}

// A retirement ends scoring immediately. The shell still has momentum
// and occupies the road until its last visible frame.
export const exitHold=.12,exitFade=.98,exitTime=exitHold+exitFade

export function onCourse(entry){
  return entry.status==='racing'||entry.outAt!=null&&entry.vehicle.elapsed-entry.outAt<exitTime
}

// A finish shot freezes visibility at the decision, even as time
// continues to advance for the wrecks and their loose parts.
export function visibleAtCut(entry,time){
  return entry.outAt===null||!entry.index||time-entry.outAt<exitTime
}

export function contactsParts(entry,own,decisionTime){
  const car=entry.vehicle
  if(entry.recoveryUntil>car.elapsed)return false
  if(decisionTime!=null)return visibleAtCut(entry,decisionTime)
  return onCourse(entry)||own&&!entry.index
}
