import {defineConfig} from 'vite'
import {notices} from './scripts/notices.mjs'

export default defineConfig({
  base:'./',
  plugins:[{
    name:'rally-notices',
    apply:'build',
    async generateBundle(){
      this.emitFile({type:'asset',fileName:'LICENSES.txt',source:await notices()})
    }
  }]
})
