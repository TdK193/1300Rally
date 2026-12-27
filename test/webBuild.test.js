import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'

const root=new URL('../',import.meta.url)
test('a deployed game can load every car without fetching versioned JS chunks',async()=>{
  const {output}=await build({
    root:fileURLToPath(root),logLevel:'silent',
    build:{write:false,copyPublicDir:false,minify:false}
  })
  const chunks=output.filter(item=>item.type==='chunk')
  assert.deepEqual(chunks.map(item=>item.fileName),['rally.js'])
  const [game]=chunks
  assert.equal(game.isEntry,true)
  assert.deepEqual(game.imports,[])
  assert.deepEqual(game.dynamicImports,[])
  for(const name of ['render','cars/dacia1300/exterior','cars/dacia1300/cockpit']){
    assert.ok(game.moduleIds.some(id=>id.endsWith('/src/'+name+'.js')),name)
  }
  const html=output.find(item=>item.fileName==='index.html').source
  assert.match(html,/<script [^>]*src="\.\/rally\.js\?v=[0-9a-f]{12}"/)
})

test('Pages revalidates the game and has a real missing-file response',async()=>{
  const headers=await readFile(new URL('public/_headers',root),'utf8')
  for(const path of ['/','/rally.js','/assets/*']){
    assert.ok(headers.includes(path+'\n  Cache-Control: no-cache, must-revalidate'),path)
  }
  assert.doesNotMatch(headers,/immutable/)
  // Pages serves index.html with HTTP 200 on unknown paths without a 404.
  const error=await readFile(new URL('public/404.html',root),'utf8')
  assert.doesNotMatch(error,/<script\b/i)
})
