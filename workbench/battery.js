// SPDX-License-Identifier: GPL-3.0-only
// Only active S inputs have entries in the cell-voltage map. The stored
// measurements themselves always use volts, including both interval ends.
(function(root){
  'use strict'
  const defaults={UDC:3.7,BV_RATED:3.7,BV_MAX:4.2,U0:3.7}
  const supported=id=>Object.hasOwn(defaults,id)
  const valid=v=>Number.isFinite(v)&&v>0
  function read(map){
    const cells={}
    for(const id of Object.keys(defaults))if(valid(map?.[id]))cells[id]=map[id]
    return cells
  }
  const mapValue=(x,fn)=>x==null?x:typeof x==='number'?fn(x):{lo:mapValue(x.lo,fn),hi:mapValue(x.hi,fn)}
  function count(volts,cell){
    const n=volts/cell,nearest=Math.round(n)
    return Math.abs(n-nearest)<1e-9?nearest:n
  }
  const series=(x,cell)=>mapValue(x,v=>count(v,cell))
  const voltage=(x,cell)=>mapValue(x,n=>Number((n*cell).toPrecision(15)))
  function errors(values,cells){
    const invalid={}
    for(const [id,cell] of Object.entries(cells)){
      const n=series(values[id],cell)
      if(n==null)continue
      const ends=typeof n==='number'?[n]:[n.lo,n.hi]
      if(ends.some(x=>x!=null&&(!Number.isSafeInteger(x)||x<1)))
        invalid[id]='请填写正整数串数，或切回 V 核对电压。'
    }
    return invalid
  }
  const api={defaults,supported,read,series,voltage,errors}
  root.MMBattery=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
