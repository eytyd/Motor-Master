// SPDX-License-Identifier: GPL-3.0-only
// Mean turn length in mm. The length correction always covers BOTH ends
// of one turn; the two active lengths are set by the stack alone.
(function(root){
  'use strict'
  const valid=n=>Number.isFinite(n)&&n>0
  function length(input){
    const {g,stack,pitch,mlt,extra=0}=input||{}
    const invalid={ok:false,mm:null,arc:null}
    if(!g||!['inner','outer'].includes(g.rotor)||
       ![g.bore,g.slotDepth,stack,mlt].every(valid)||!Number.isFinite(extra)||
       !Number.isSafeInteger(g.Q)||g.Q<3||!Number.isSafeInteger(pitch)||
       pitch<1||pitch>=g.Q)return invalid
    const s=g.rotor==='inner'?1:-1
    const circle=g.bore+s*g.slotDepth
    const angle=Math.PI*pitch/g.Q
    const span=circle*Math.sin(angle)
    const mm=mlt+extra
    // At the assumed winding centre, each end must at least bridge
    // the chord between slots. Bend clearance is not inferred here.
    if(!valid(span)||!valid(mm)||mm<=2*(stack+span))return invalid
    // Unwrap the pitch at mid-depth. Two semicircular returns together
    // make one circumference with the developed pitch as diameter.
    const arc=2*stack+Math.PI*circle*angle
    if(!valid(arc))return invalid
    return {ok:true,mm,arc}
  }
  const api={length}
  root.MMPMLossPath=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
