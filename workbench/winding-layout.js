// SPDX-License-Identifier: GPL-3.0-only
// Three-phase star of slots. All slot indices at the boundary are one-based.
// Equal turns, uniformly spaced slots, identical span and no skew are assumed.
(function(root){
  'use strict'
  const phases=['A','B','C']
  const belts='AcBaCb'
  const gcd=(a,b)=>b?gcd(b,a%b):a
  const byPhase=fn=>Object.fromEntries(phases.map(p=>[p,fn(p)]))
  const reverse=c=>c===c.toUpperCase()?c.toLowerCase():c.toUpperCase()
  const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
  const oddOrders=[1,3,5,7,9,11,13]
  const bounded=x=>x<1e-12?0:Math.min(1,x)

  function automatic(Q,p,layers,span){
    // Step span visits gcd(Q,span) disjoint cycles. In a single layer the
    // coil starts alternate with returns on each cycle, which must be even.
    // Keep starts unchanged under a mechanical shift of ±120° electrical.
    // Removing powers of three leaves the alternating parity intact.
    let step=gcd(Q,span)
    if(layers===1){
      let shift=Q/3
      for(let n=p;n%3===0;n/=3)shift/=3
      step=gcd(step,shift/2)
    }
    let seq=''
    for(let i=0;i<Q;i++){
      if(layers===1 && Math.floor(i/step)%2){seq+='-';continue}
      // Use integer comparisons to assign belt boundaries consistently.
      const belt=Math.floor((12*(i*p%Q)+Q)/(2*Q))%6
      seq+=belts[belt]
    }
    return seq
  }

  function factor(coils,Q,p,order){
    let x=0,y=0
    // Series EMF is the signed difference between the two active sides.
    // Normalise by the sum of magnitudes of all sides, not the coil sums.
    for(const c of coils){
      const a=2*Math.PI*(((c.start-1)*p*order)%Q)/Q
      const b=2*Math.PI*(((c.end-1)*p*order)%Q)/Q
      x+=c.sign*(Math.cos(a)-Math.cos(b))
      y+=c.sign*(Math.sin(a)-Math.sin(b))
    }
    return bounded(Math.hypot(x,y)/(2*coils.length))
  }

  function groupCoils(coils,Q,p){
    // Angles are exact integers in units of 180/Q electrical degrees.
    // Reversing a coil adds 180 degrees for every odd harmonic.
    const map=new Map()
    for(const c of coils){
      const angle=(2*(c.start-1)*p+(c.sign<0?Q:0))%(2*Q)
      if(!map.has(angle))map.set(angle,[])
      map.get(angle).push(c)
    }
    return map
  }

  function symmetric(groups,Q,direction){
    // Require copies displaced by 120 degrees, not just equal coil counts.
    for(const [angle,list] of groups.A){
      const step=direction*2*Q/3
      if(groups.B.get((angle+step+2*Q)%(2*Q))?.length!==list.length ||
         groups.C.get((angle-step+2*Q)%(2*Q))?.length!==list.length)return false
    }
    return true
  }

  function split(groups,n){
    // Every branch receives the same multiplicity of each directed phasor.
    // This is sufficient, not a search for all possible physical connections.
    return byPhase(phase=>{
      const paths=Array.from({length:n},()=>[])
      for(const group of groups[phase].values()){
        const size=group.length/n
        group.forEach((coil,i)=>paths[Math.floor(i/size)].push(coil))
      }
      return paths.map(list=>list.sort((a,b)=>a.start-b.start))
    })
  }

  function solve(input={}){
    const {Q,POLES,M=3,LAYERS=2,BRANCH=1,sequence=''}=input||{}
    const result={ok:false,issues:[],notes:[],coils:[],slots:[],parallel:[],branches:{},
      phaseKw:{},harmonics:[],sequence:'',Q,POLES,M,LAYERS,BRANCH}
    const stop=reason=>{result.issues.push(reason);return result}
    if(M!==3)return stop('绕组排布目前仅支持三相。')
    if(!integer(Q,3,360)||Q%3)return stop('定子槽数需为 3 的整数倍，支持 3～360 槽。')
    if(!integer(POLES,2,720)||POLES%2)return stop('总极数需为 2～720 的偶数。')
    if(LAYERS!==1 && LAYERS!==2)return stop('每槽仅支持单层或双层。')
    if(LAYERS===1 && Q%6)return stop('对称三相单层绕组需要槽数为 6 的整数倍，可尝试双层。')
    const p=POLES/2,periods=gcd(Q,p)
    Object.assign(result,{periods,cogging:Q/gcd(Q,POLES)*POLES,angle:360*p/Q,q:Q/(M*POLES)})
    if(Q%(3*periods))return stop('每个电磁重复单元的槽数不能被三相均分，请调整槽数或极数。')
    let pitch=input.PITCH
    if(pitch==null){
      pitch=Math.max(1,Math.round(Q/POLES))
      if(LAYERS===1 && Q/gcd(Q,pitch)%2)pitch--
      result.notes.push('按接近整距的跨距 '+pitch+' 槽试算。')
    }
    if(!integer(pitch,1,Math.floor(Q/2)))return stop('线圈跨距需为 1 至 '+Math.floor(Q/2)+' 的整数，单位为槽距。')
    if(LAYERS===1 && Q/gcd(Q,pitch)%2)return stop('单层等跨距无法覆盖全部槽位，请更改跨距或改用双层。')
    if(p*pitch%Q===0)return stop('起始边和回边的基波相位重合，线圈电势抵消，请改变跨距。')
    result.PITCH=pitch
    if(typeof sequence!=='string')return stop('绕组序列应为文本。')
    const user=sequence.replace(/\s+/g,'')
    const seq=user||automatic(Q,p,LAYERS,pitch)
    if(seq.length!==Q || !/^[aAbBcC-]+$/.test(seq) || (LAYERS===2&&seq.includes('-')))
      return stop('请按槽号输入 '+Q+' 个字符，A、B、C 大写正向，小写反向。'+(LAYERS===1?'仅回边槽用 - 占位。':'双层每槽均须有起始边。'))
    const slots=Array.from({length:Q},(_,i)=>({slot:i+1,top:'-',bottom:'-'}))
    const coils=[]
    for(let i=0;i<Q;i++){
      const ch=seq[i]
      if(ch==='-')continue
      const j=(i+pitch)%Q
      if(LAYERS===1 && seq[j]!=='-')return stop('单层绕组在第 '+(j+1)+' 槽出现重叠的线圈边。')
      const phase=ch.toUpperCase()
      coils.push({start:i+1,end:j+1,phase,sign:ch===phase?1:-1})
      slots[i].top=ch
      slots[j][LAYERS===1?'top':'bottom']=reverse(ch)
    }
    if(coils.length!==Q*LAYERS/2)return stop('单层绕组须恰好覆盖所有槽，请检查起始边和回边。')
    const phaseCoils=byPhase(t=>coils.filter(c=>c.phase===t))
    if(phases.some(t=>phaseCoils[t].length!==coils.length/3))return stop('三相线圈数量不相等，请核对绕组序列。')
    const groups=byPhase(t=>groupCoils(phaseCoils[t],Q,p))
    const forward=symmetric(groups,Q,1)
    if(!forward&&!symmetric(groups,Q,-1))return stop('三相有向线圈电势分布未相差 120°，请核对相别与正反绕向。')
    if(!forward)result.notes.push('自定义排布的相序与默认排布相反。')
    const phaseKw=byPhase(t=>factor(phaseCoils[t],Q,p,1))
    if(phaseKw.A<1e-10)return stop('同相线圈的基波合成电势为零，请检查绕向。')
    const kp=Math.abs(Math.sin(Math.PI*p*pitch/Q))
    const repeats=[...groups.A.values()].map(group=>group.length).reduce(gcd)
    const parallel=[]
    for(let n=1;n<=repeats;n++)if(repeats%n===0)parallel.push(n)
    const harmonics=oddOrders.map(order=>({order,kw:factor(phaseCoils.A,Q,p,order)}))
    Object.assign(result,{coils,slots,sequence:seq,kw:phaseKw.A,phaseKw,kp,kd:bounded(phaseKw.A/kp),harmonics,parallel})
    if(!parallel.includes(BRANCH))return stop('每相 '+phaseCoils.A.length+' 个等匝线圈无法按所选支路数等电势分组。可选 '+parallel.join('、')+' 路。')
    result.branches=split(groups,BRANCH)
    result.ok=true
    return result
  }
  root.MMWindingLayout={solve}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMWindingLayout
})(globalThis)
