import test from 'node:test'
import assert from 'node:assert/strict'
import {FrameRate,outputSize,resolutions} from '../src/graphics.js'
import {settingsRows,settingsScreen,settingValue} from '../src/menus.js'

test('Auto preserves existing output budgets and the device scale limit',()=>{
  for(const [quality,pixels] of [['low',840000],['medium',1550000],['high',2650000],['auto',2650000]]){
    const scale=Math.sqrt(pixels/(1920*1080))
    const expected={width:Math.floor(1920*scale),height:Math.floor(1080*scale)}
    for(const choice of ['auto',undefined,'bad choice']){
      assert.deepEqual(outputSize(1920,1080,2,quality,choice),expected)
    }
  }
  assert.deepEqual(outputSize(1000,600,2,'auto','auto'),{width:1600,height:960})
  assert.deepEqual(outputSize(1000,600,2,'low','native'),{width:2000,height:1200})
})

test('fixed output is independent of graphics quality and scales with the viewport aspect',()=>{
  for(const quality of ['low','medium','auto','high']){
    for(const h of [540,720,900,1080,1440,2160]){
      assert.ok(resolutions.includes(h+'p'))
      assert.deepEqual(outputSize(1280,720,2,quality,h+'p'),{width:h*16/9,height:h})
      assert.deepEqual(outputSize(1080,1920,1,quality,h+'p'),{width:h,height:h*16/9})
    }
  }
  assert.deepEqual(outputSize(1280,800,2,'auto','1080p'),{width:1728,height:1080})
  assert.deepEqual(outputSize(2560,1080,1,'low','540p'),{width:1280,height:540})
})

test('large, narrow and minimised windows respect buffer bounds',()=>{
  assert.deepEqual(outputSize(3840,2160,2,'high','native'),{width:3840,height:2160})
  assert.deepEqual(outputSize(4096,1024,2,'high','2160p',2048),{width:2048,height:512})
  for(const choice of resolutions){
    const {width,height}=outputSize(7000,0,2,'auto',choice,4096)
    assert.ok(width<=4096&&height>=1)
  }
})

test('FPS counts frame intervals, including missed frames, and forgets hidden time',()=>{
  const meter=new FrameRate()
  const read=(start,hz)=>{
    let rate
    for(let i=0;i<=hz;i++)rate=meter.sample(start+i*1000/hz)??rate
    return rate
  }
  for(const hz of [24,30,60,90,120,144]){
    meter.reset()
    assert.equal(read(8000,hz),hz)
  }
  meter.reset()
  assert.equal(meter.sample(30000),null)
  assert.equal(meter.sample(30100),null)
  assert.equal(meter.sample(31000),2)
  meter.reset()
  assert.equal(read(120000,60),60)
})

test('display choices are reachable in the same order as keyboard and controller selection',()=>{
  const settings=Object.fromEntries(settingsRows.map(([name,,choices])=>[name,choices[0]]))
  const html=settingsScreen(settings)
  assert.deepEqual(Array.from(html.matchAll(/data-setting="(\w+)"/g),m=>m[1]),settingsRows.map(([name])=>name))
  assert.match(html,/data-act="dec:resolution"/)
  assert.match(html,/data-act="inc:fps"/)
  assert.equal(settingValue(settings.fps),'Off')
  assert.equal(settingValue(true),'On')
  assert.equal(settingValue(.35),'35%')
  assert.equal(settingValue('1080p'),'1080p')
})
