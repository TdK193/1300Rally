// Residue belongs to the vehicle. Tyre order is LF, LR, RF, RR.
// Integrate the supply against the still exposed area, and wash off only
// what's already there. A stationary car can dry or rinse, never throw.
const sat=x=>Math.max(0,Math.min(1,x))
const settle=(amount,supply,rinse)=>sat(amount+(1-amount)*supply-amount*rinse)
export class Deposits{
  constructor(){
    this.dust=[0,0,0,0]
    this.mud=[0,0,0,0]
    this.silt=[0,0,0,0]
    this.grit=[0,0,0,0]
    this.damp=[0,0,0,0]
    this.burst=[0,0,0,0]
    // Dry and wet spray on the left and right of the nose, respectively.
    this.nose=[0,0,0,0]
  }
  fork(){
    const copy=new Deposits()
    for(const key of Object.keys(copy))copy[key]=this[key].slice()
    return copy
  }
  snapshot(){
    // Detached panels keep a plain, immutable record across replay and service.
    const copy={}
    for(const key of Object.keys(this))copy[key]=Object.freeze(this[key].slice())
    return Object.freeze(copy)
  }
  wheel(i,t,thrown,water,spin,rain,dt){
    const dist=t.bare||t.normal<.1?0:dt*thrown
    const loose=Math.max(t.loose,.72*(t.coating||0))
    const slip=sat((spin+Math.abs(t.vy||0))*.13)
    const cut=t.shoulder
    const pool=sat((t.wash||0)*water)
    const wet=sat(t.wet*(1+.48*cut)+.58*water)
    const turn=dist*(1+.64*slip+.86*cut)
    const fines=turn*loose
    const spray=dist*(.0017*wet+.0036*water+.029*pool)
    const runoff=dt*rain+spray*1.35
    const moisture=sat(rain+spray*4/Math.max(.0001,dt))
    const damp=this.damp[i]
    this.damp[i]=sat(damp+(moisture-damp)*dt*(moisture>damp?1.72:.028+.013*thrown/22))
    // Fresh water binds a portion of the loose dust into heavier paste.
    const paste=this.dust[i]*sat(runoff*.061+spray*.65)
    const dry=(1-wet)*(1-wet)
    const dust=(.0032*fines+.00015*dist)*dry
    const clay=fines*(.0029*wet+.005*water+.018*pool)
    this.dust[i]=settle(this.dust[i]-paste,dust,.027*runoff+dist*.000092)
    this.mud[i]=settle(this.mud[i],clay+.64*paste,.0032*runoff+dist*.00014)
    this.silt[i]=settle(this.silt[i],spray,.013*runoff+.00054*dist)
    this.grit[i]=settle(this.grit[i],fines*(.00125+.003*slip),.008*runoff+.00031*dist)
    this.burst[i]*=Math.max(0,1-.015*dt*rain-.00032*dist)
    this.nose[i]*=Math.max(0,1-runoff*(i%2?.009:.029))
  }
  // Strong short bursts share their timing and side with the arch sounds.
  strike(i,kind,force){
    const layer=kind==='water'?this.silt:kind==='mud'?this.mud:this.grit
    layer[i]=settle(layer[i],force*(kind==='water'?.24:.049),0)
    // Occasional high fans reach the waist and backlight. Smaller dry
    // impacts stay near the road even when the arches are saturated.
    const lift=kind==='water'?.59:kind==='mud'?.17:.036
    this.burst[i]=settle(this.burst[i],force*force*lift,0)
  }
  plume(side,dry,wet,dt){
    for(let i=0;i<4;i+=2){
      const amount=dt*(1+(i?side:-side)*.87)
      this.nose[i]=settle(this.nose[i],amount*dry*1.27,0)
      this.nose[i+1]=settle(this.nose[i+1],amount*wet*1.68,0)
    }
  }
}
