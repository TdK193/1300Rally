// Repeatable physical and audio detail, independent of display frame rate.
export function hash(n){
  let x=Math.imul(n^(n>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296
}
