// SPDX-License-Identifier: GPL-3.0-only
// Fundamental stator loss and shaft drag for radial PM machines.
// At synchronous speed the fundamental is stationary in the rotor frame. Slotting,
// PWM, space harmonics and magnet eddy currents are outside this model. A measured
// sheet-loss map already includes all loss mechanisms in the supplied measurements.
// Total excludes lumped otherLoss, copper and converter losses.
(function(root){
  'use strict'
  const section=root.MMSection||require('./pm-section.js')
  const stacking=.95,throat=.8,referenceHz=50,referenceRpm=3000
  // Synthetic normalized coefficients. Replace these with test fits before use.
  const example=Object.freeze({
    source:'Synthetic example · no commercial grade',
    density:7650,kh:.8,ke:.2,alpha:1.6,frictionTorque:.003,windageRef:.6
  })
  const fields=Object.freeze([
    ['density','钢材密度','Steel density','kg/m³',1,30000],
    ['kh','磁滞比损耗 · 50 Hz / 1 T','Hysteresis at 50 Hz, 1 T','W/kg',0,10000],
    ['ke','涡流比损耗 · 50 Hz / 1 T','Eddy loss at 50 Hz, 1 T','W/kg',0,10000],
    ['alpha','磁滞指数','Hysteresis exponent','',.5,4],
    ['frictionTorque','恒定摩擦转矩','Friction torque','N·m',0,1e6],
    ['windageRef','风阻损耗 · 3000 r/min','Windage at 3000 rpm','W',0,1e9]
  ].map(row=>Object.freeze(row)))
  const positive=x=>Number.isFinite(x)&&x>0
  const nonnegative=x=>Number.isFinite(x)&&x>=0
  const maxRows=4096,maxText=262144
  const tableExample=Object.freeze({
    source:'Synthetic loss map · no commercial grade',density:7650,frictionTorque:.003,windageRef:.6,
    lossTable:Object.freeze([25,50,100,200,400,800,1200].flatMap(hz=>
      [0,.25,.5,.75,1,1.25,1.5,1.75,2].map(b=>{
        const f=hz/referenceHz
        return Object.freeze([hz,b,+(.8*f*b**1.6+.2*f*f*b*b).toPrecision(7)])
      })))
  })
  const coefficient=k=>k==='kh'||k==='ke'||k==='alpha'
  function number(raw){
    if(typeof raw==='number')return Number.isFinite(raw)?raw:NaN
    if(typeof raw!=='string'||raw.length>64)return NaN
    const s=raw.trim()
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))return NaN
    const n=Number(s)
    return Number.isFinite(n)&&!(n===0&&/[1-9]/.test(s.split(/e/i)[0]))?n:NaN
  }
  // Only canonical, deeply frozen copies are indexed. A user's editable
  // arrays can never return stale results after a point is modified.
  const indexed=new WeakMap()
  function copyTable(rows){
    if(indexed.has(rows))return rows
    if(!Array.isArray(rows))return [null]
    if(rows.length>maxRows)return Array(maxRows+1).fill(null)
    return Array.from(rows,r=>Array.isArray(r)&&r.length===3?Array.from(r,v=>{
      const n=number(v)
      return Number.isFinite(n)?n:''
    }):null)
  }
  const bad=(code,line)=>({ok:false,lossTable:null,errors:[code],...(line?{line}:{})})
  // Local power laws. Interpolate log(specific loss) against log(B), then
  // log(f). Only a supplied zero knot permits a linear first segment.
  function between(x,a,b,pa,pb){
    if(x===a||pa===pb)return pa
    if(x===b)return pb
    if(a===0)return (x/b)*pb
    const logRatio=v=>v/a<2?Math.log1p((v-a)/a):Math.log(v)-Math.log(a)
    const t=logRatio(x)/logRatio(b)
    return Math.exp((1-t)*Math.log(pa)+t*Math.log(pb))
  }
  function lowerBound(list,x,key){
    let lo=0,hi=list.length
    while(lo<hi){
      const mid=(lo+hi)>>>1
      if(list[mid][key]<x)lo=mid+1
      else hi=mid
    }
    return lo
  }
  function atFlux(curve,b){
    const rows=curve.rows,j=lowerBound(rows,b,1),right=rows[j]
    if(right[1]===b)return right[2]
    const left=rows[j-1]
    return between(b,left[1],right[1],left[2],right[2])
  }
  function compile(rows,lines){
    if(indexed.has(rows))return {ok:true,errors:[],lossTable:rows}
    if(!Array.isArray(rows))return bad('tableFormat')
    if(rows.length>maxRows)return bad('tableSize')
    const points=[]
    for(let i=0;i<rows.length;i++){
      const row=rows[i],line=lines?.[i]??i+1
      if(!Array.isArray(row)||row.length!==3)return bad('tableFormat',line)
      const [hz,b,p]=row.map(number)
      if(!positive(hz)||!nonnegative(b)||!nonnegative(p)||(b===0)!==(p===0))return bad('tableValue',line)
      points.push([hz,b,p,line])
    }
    points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
    const curves=[],lastAtB=new Map()
    for(const point of points){
      const [hz,b,p,line]=point
      let c=curves[curves.length-1]
      if(!c||hz!==c.hz){
        c={hz,min:b,max:b,rows:[]}
        curves.push(c)
      }
      if(c.rows.length&&b===c.max)return bad('tableDuplicate',line)
      if(p<c.rows[c.rows.length-1]?.[2]||p<lastAtB.get(b))return bad('tableOrder',line)
      c.rows.push(point)
      c.max=b
      lastAtB.set(b,p)
    }
    if(curves.length<2)return bad('tablePoints')
    for(const [idx,c] of curves.entries()){
      if(c.rows.length-(c.min===0?1:0)<2)return bad('tablePoints',c.rows[0][3])
      if(!idx)continue
      const prev=curves[idx-1],lo=Math.max(c.min,prev.min),hi=Math.min(c.max,prev.max)
      if(lo>hi)return bad('tablePoints',c.rows[0][3])
      // Different frequency traces need not share a B grid. At the union
      // of their knots, test for crossings over the entire shared domain.
      for(const curve of [prev,c])for(const [,b,,line] of curve.rows){
        if(b>=lo&&b<=hi&&atFlux(prev,b)>atFlux(c,b)*(1+1e-12))return bad('tableOrder',line)
      }
    }
    const lossTable=Object.freeze(points.map(([hz,b,p])=>Object.freeze([hz,b,p])))
    indexed.set(lossTable,curves)
    return {ok:true,errors:[],lossTable}
  }
  function parseLossCSV(text){
    if(typeof text!=='string')return bad('tableFormat')
    if(text.length>maxText)return bad('tableSize')
    const rows=[],lines=[]
    let separator
    for(const [i,line] of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).entries()){
      if(!line.trim())continue
      // One delimiter for the whole file. For example, a decimal comma
      // in a semicolon-separated file must not create a spurious column.
      const row=line.replace(/，/g,','),first=!separator
      if(first)separator=row.includes(';')?';':row.includes('\t')?'\t':','
      const cells=row.split(separator,4).map(v=>v.trim().replace(/^"([^"]*)"$/,'$1').trim())
      if(cells.length!==3)return bad('tableFormat',i+1)
      if(first){
        const [f,b,p]=cells.map(s=>s.toLowerCase().replace(/[\s()[\]（）_]/g,''))
        if(/^(?:f|frequency|频率)?hz$/.test(f)&&/^(?:b|bpeak|peakb|磁密|峰值磁密)?t$/.test(b)&&
           /^(?:p|loss|specificloss|比损耗|比铁损)?w\/kg$/.test(p))continue
      }
      if(rows.length===maxRows)return bad('tableSize',i+1)
      rows.push(cells)
      lines.push(i+1)
    }
    return compile(rows,lines)
  }
  function lossCSV(rows){
    const result=compile(rows)
    if(!result.ok)return ''
    return 'Hz,T,W/kg\n'+result.lossTable.map(row=>row.join(',')).join('\n')
  }
  function lookup(rows,hz,toothB,by,path=null,depth=0){
    if(hz===0&&!path)return {ok:true,tooth:0,yoke:0}
    const curves=indexed.get(rows)
    const minHz=curves[0].hz,maxHz=curves[curves.length-1].hz
    if(hz>0&&(hz<minHz||hz>maxHz))return {ok:false,errors:['tableFrequency'],hz,value:hz,min:minHz,max:maxHz}
    const i=lowerBound(curves,hz,'hz'),right=curves[i],left=i===0||right.hz===hz?right:curves[i-1]
    const min=Math.max(left.min,right.min),max=Math.min(left.max,right.max)
    for(const [value,key] of [[toothB,'tableTooth'],[by,'tableYoke']]){
      if(hz>0&&value!==0&&(value<min||value>max))return {ok:false,errors:[key],hz,value,min,max}
    }
    const value=b=>b===0||hz===0?0:between(hz,left.hz,right.hz,atFlux(left,b),atFlux(right,b))
    const peak=value(toothB),yoke=value(by)
    if(!path)return {ok:true,tooth:peak,yoke}
    // Same quadrature as the magnetic path. Ratio = narrowest width /
    // local width. Normalise mass shares to the exact tooth steel area.
    let minToothB=toothB,length=0,weight=0,sum=0
    for(const slice of path){
      if(!Array.isArray(slice)||slice.length!==2)return fail('geometry')
      const [dl,ratio]=slice
      if(!positive(dl)||!positive(ratio)||ratio>1)return fail('geometry')
      const b=toothB*ratio,w=dl/ratio
      if(!positive(w)||(toothB>0&&b===0))return fail('range')
      if(hz>0&&b>0&&b<min)return {ok:false,errors:['tableTooth'],hz,value:b,min,max}
      minToothB=Math.min(minToothB,b)
      length+=dl
      weight+=w
      sum+=w*value(b)
    }
    if(Math.abs(length-depth)>1e-10*depth)return fail('geometry')
    if(!positive(weight)||!nonnegative(sum))return fail('range')
    return {ok:true,tooth:sum/weight,yoke,peak,minToothB}
  }
  // Preserve empty or incomplete edits. Missing loss data must never turn into 0.
  function clean(input){
    const source=typeof input?.source==='string'?input.source.trim():''
    const value={source:source.length<=500&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(source)?source:''}
    if(input?.lossTable!=null)value.lossTable=copyTable(input.lossTable)
    for(const [k] of fields){
      if(value.lossTable&&coefficient(k))continue
      const v=input?.[k],s=typeof v==='string'?v.trim():Number.isFinite(v)?String(v):''
      value[k]=s.length<=64?s:''
    }
    return value
  }
  function validate(input){
    const raw=clean(input),errors=[],settings={source:raw.source}
    if(!raw.source)errors.push('source')
    const map=raw.lossTable?compile(raw.lossTable):null
    if(map?.ok)settings.lossTable=map.lossTable
    else if(map)errors.push(...map.errors)
    for(const [key,,,,min,max] of fields){
      if(map&&coefficient(key))continue
      const v=number(raw[key])
      if(!Number.isFinite(v)||v<min||v>max)errors.push(key)
      else settings[key]=v
    }
    return {ok:!errors.length,errors,settings:errors.length?null:settings,...(map?.line?{line:map.line}:{})}
  }
  // Cross section in mm², using the open slots drawn by pm-section.js. The curved
  // bore adds area to an inner-facing throat and removes it from an outer-facing
  // throat. Wedges and liners occupy the slot void. The yoke is the uncut annulus.
  function areas(g){
    if(!['spm','flat','vee'].includes(g?.structure)||
       (g.structure!=='spm'&&(!positive(g.bridge)||section.checkIPM(g)))||!positive(g.stack)||!positive(g.back)||
       !Number.isSafeInteger(g.poles)||g.poles<2||g.poles%2||!Number.isInteger(g.Q)||g.Q%3)return null
    const {error,usefulY}=section.slotLimits(g)
    if(error||!positive(usefulY))return null
    const outer=g.rotor==='outer',R=g.bore/2
    const boundary=outer?R-g.slotDepth-usefulY:g.od/2
    const yokeArea=Math.PI*usefulY*(2*boundary+(outer?usefulY:-usefulY))
    const annulus=Math.PI*Math.abs(boundary-R)*(boundary+R)
    const h=g.slotDepth-throat,w=g.slotWidth,r=w/2
    const body=g.slotShape==='u'?w*(h-r)+Math.PI*r*r/2:
      g.slotShape==='trap'?h*(w+g.slotBottom)/2:w*h
    const u=g.opening/(2*R)
    // Integral of R - sqrt(R²-x²) over the opening with a stable narrow-mouth limit.
    const sag=R*R*(u<.001?u**3*(1/3+u*u/20):2*u-u*Math.sqrt(1-u*u)-Math.asin(u))
    const slotArea=body+throat*g.opening+(outer?-sag:sag)
    const toothArea=annulus-yokeArea-g.Q*slotArea
    if(![toothArea,yokeArea,slotArea].every(positive))return null
    return {toothArea,yokeArea,usefulY}
  }
  const fail=code=>({ok:false,errors:[code]})
  function solve(input){
    const {settings,g,toothB,yokeB,statorB,hz,rpm}=input||{}
    const parsed=validate(settings)
    if(!parsed.ok)return {ok:false,errors:parsed.errors}
    const geom=areas(g)
    if(!geom||(g.structure!=='spm'&&statorB==null))return fail('geometry')
    if(!nonnegative(hz)||!nonnegative(rpm)||(hz===0)!==(rpm===0)||
       Math.abs(hz-rpm*g.poles/120)>1e-9*Math.max(1,hz))return fail('speed')
    // The quick model reports the larger of stator and rotor yoke flux densities.
    // Recover the stator value from the two flux path widths in that case.
    if(!nonnegative(toothB)||(statorB==null?!nonnegative(yokeB):!nonnegative(statorB)))return fail('flux')
    const by=statorB??yokeB*(Math.min(geom.usefulY,g.back)/geom.usefulY)
    const {source,density,kh,ke,alpha,frictionTorque,windageRef,lossTable}=parsed.settings
    const fill=input.stackingFactor??stacking
    if(!positive(fill)||fill>1)return fail('geometry')
    const kgPerArea=g.stack*1e-9*fill*density
    const toothMass=geom.toothArea*kgPerArea,yokeMass=geom.yokeArea*kgPerArea
    const mode=lossTable?'table':'coefficients'
    const distributed=input.lossModel==='distributed'
    if(distributed&&(!lossTable||!Array.isArray(input.toothPath)||
       !input.toothPath.length||input.toothPath.length>4096))return fail('geometry')
    let hysteresis=null,eddy=null,toothIron,yokeIron,details
    if(lossTable){
      const result=lookup(lossTable,hz,toothB,by,distributed?input.toothPath:null,g.slotDepth*1e-3)
      if(!result.ok)return result
      toothIron=toothMass*result.tooth
      yokeIron=yokeMass*result.yoke
      if(distributed){
        const peakToothIron=toothMass*result.peak
        if(!nonnegative(peakToothIron))return fail('range')
        details={distribution:'distributed',peakToothIron,minToothB:result.minToothB}
      }
      if(hz>0&&((toothB>0&&!positive(toothIron))||(by>0&&!positive(yokeIron))))return fail('range')
    }else{
      const f=hz/referenceHz
      const hTooth=kh*f*toothMass*toothB**alpha,hYoke=kh*f*yokeMass*by**alpha
      const eTooth=ke*f*f*toothMass*toothB**2,eYoke=ke*f*f*yokeMass*by**2
      hysteresis=hTooth+hYoke
      eddy=eTooth+eYoke
      toothIron=hTooth+eTooth
      yokeIron=hYoke+eYoke
    }
    const iron=toothIron+yokeIron
    const friction=frictionTorque*(Math.PI*rpm/30)
    const windage=windageRef*(rpm/referenceRpm)**3
    const mechanical=friction+windage,total=iron+mechanical
    if(!positive(toothMass)||!positive(yokeMass)||!nonnegative(total))return fail('range')
    return {ok:true,errors:[],source,mode,statorB:by,toothMass,yokeMass,toothIron,yokeIron,hysteresis,eddy,iron,friction,windage,mechanical,total,...details}
  }
  // Share the design solver's domain checks and interpolation with the material viewer.
  function specificLoss(rows,hz,b){
    if(!positive(hz)||!positive(b))return {ok:false,errors:['tableValue']}
    const checked=compile(rows)
    if(!checked.ok)return checked
    const val=lookup(checked.lossTable,hz,b,b)
    return val.ok?{ok:true,wattsPerKg:val.tooth}:val
  }
  const api={specificLoss,example,tableExample,fields,clean,validate,parseLossCSV,lossCSV,solve}
  root.MMPMLosses=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
