import {defineConfig} from 'vite'
import {notices} from './scripts/notices.mjs'

export default defineConfig({
  base:'./',
  appType:'mpa',
  // Keep the car, cockpit and renderer with their caller across a deploy.
  // A tab opened before the switch must never request a retired JS chunk.
  build:{
    modulePreload:false,
    rollupOptions:{output:{inlineDynamicImports:true,entryFileNames:'rally.js'}}
  },
  plugins:[{
    name:'rally-notices',
    apply:'build',
    async generateBundle(){
      this.emitFile({type:'asset',fileName:'LICENSES.txt',source:await notices()})
    }
  }]
})
