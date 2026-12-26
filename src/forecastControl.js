import {icon} from './icons.js'

export function forecastControl(dynamic=false){
  return `<button type="button" class="forecastChoice" data-act="weather" aria-pressed="${dynamic}" aria-keyshortcuts="W">
    ${icon('rain')}<span>Dynamic weather</span><strong>${dynamic?'On':'Off'}</strong><kbd>W</kbd>
  </button>`
}
