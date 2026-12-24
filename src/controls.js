import {WheelFeedback} from './feedback.js'
import {neutralInput} from './physics.js'
export class Controls {
  constructor(onAction){
    this.keys=new Set()
    this.onAction=onAction
    this.pending=0
    this.prevButtons=[]
    this.feedback=new WheelFeedback()
    this.device='keyboard'
    this.analogActive=false
    this.padIndex=null
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','Enter','Backspace'].includes(e.code))e.preventDefault()
      this.keys.add(e.code)
      if(!e.repeat){
        if(e.code.startsWith('Arrow'))this.device='arrows'
        else if(this.device==='pad'||/^Key[WASD]$/.test(e.code))this.device='keyboard'
        this.emit(e.code)
      }
    })
    window.addEventListener('keyup',e=>this.keys.delete(e.code))
    window.addEventListener('blur',()=>this.clear())
    window.addEventListener('gamepaddisconnected',e=>{
      if(this.padIndex===e.gamepad.index){
        this.padIndex=null
        this.prevButtons=[]
        this.analogActive=false
        if(this.device==='pad')this.device='keyboard'
        this.clear()
        this.emit('Blur')
      }
    })
  }
  emit(code){
    if(code==='KeyQ'||code==='KeyE')this.pending=code==='KeyQ'?-1:1
    this.onAction(code)
  }
  clear(){this.feedback.clear();this.keys.clear();this.pending=0;this.pad=null}
  get lookingBack(){
    return this.keys.has('KeyX')||(this.pad?.axes?.[3]||0)>.55
  }
  poll(){
    if(!navigator.getGamepads)return
    let gamepads
    try {gamepads=navigator.getGamepads()} catch{return}
    const pad=Array.from(gamepads).find(g=>g&&g.mapping==='standard')
    this.pad=pad
    if(!pad){
      this.analogActive=false
      if(this.device==='pad')this.device='keyboard'
      return
    }
    this.padIndex=pad.index
    // Only deliberate input changes the hints. An idle connected pad,
    // a held trigger or a little stick drift must not take them back.
    const active=Math.abs(pad.axes[0]||0)>.27||Math.abs(pad.axes[3]||0)>.55||
      pad.buttons[6]?.value>.14||pad.buttons[7]?.value>.14
    if(active&&!this.analogActive)this.device='pad'
    this.analogActive=active
    const codes=['Enter','Escape','KeyC','Backspace','KeyQ','KeyE',null,null,'KeyR','Escape','KeyV','KeyL','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
    pad.buttons.forEach((b,i)=>{
      if(b.pressed&&!this.prevButtons[i]&&codes[i]){
        this.device='pad'
        this.emit(codes[i])
      }
      this.prevButtons[i]=b.pressed
    })
  }
  read(){
    const a=neutralInput(),has=(...keys)=>+keys.some(k=>this.keys.has(k))
    const b=this.pad?.buttons||[]
    const stick=this.pad?.axes[0]||0
    a.gas=Math.max(has('KeyW','ArrowUp'),b[7]?.value||0)
    a.brake=Math.max(has('KeyS','ArrowDown'),b[6]?.value||0)
    a.turn=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft')
    if(!a.turn && Math.abs(stick)>.09){
      a.turn=Math.sign(stick)*(Math.abs(stick)-.09)/.91
      a.analog=true
    }
    a.shift=this.pending;this.pending=0
    a.hand=!!has('Space') || !!b[0]?.pressed
    return a
  }
}
