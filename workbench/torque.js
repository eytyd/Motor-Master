// SPDX-License-Identifier: GPL-3.0-only
// Terminal estimates only. Nothing here supplies a measurement to the solver.
(function(root){
  'use strict'
  const rpmFactor=60/(2*Math.PI)
  function evaluate(data,context){
    const {range,product,quotient,lower,show,duration,i,p,ti,tp,busI,busP,ref,where}=context
    if(!i&&!p)return
    const speed=range(data.N),kt=range(data.KT),kv=range(data.KV)
    const eta=range(data.ETASYS,true)
    const sameTime=!!(ti&&tp&&ti.lo===ti.hi&&tp.lo===tp.hi&&ti.lo===tp.lo)
    const result={metrics:[],notes:[],checks:[],cases:[],speed:speed&&show(speed)}
    const {metrics,notes,checks}=result
    const metric=(key,label,value,note,time)=>{
      if(!value)return
      metrics.push({key,label,value:show(value),unit:'N·m',note,time:duration(time),lo:value.lo,hi:value.hi})
    }
    const motor=i&&data.BI_KIND==='motor'
    const k=motor&&(kt||quotient(range(rpmFactor),kv))
    const em=product(k,i)
    if(em){
      metric('em',kt?'最大电磁转矩':'最大电磁转矩（Kv 估算）',em,
        (kt?'Kt × 最大电流 = ':'Kt ≈ 60 ÷ (2π × '+show(kv)+')。按理想 Kt 估算，')+show(k)+' N·m/A × '+show(i)+' A。',ti)
      if(!kt)notes.push('按理想互易关系换算。请确认 Kv 的反电势定义、换相方式与电机电流定义相配，厂家 Kt 优先。')
    }else if(motor)notes.push('补充 Kt，或提供电压与电流定义匹配的 Kv，可估算最大电磁转矩。')
    else if(i&&busI)notes.push('最大母线电流仅限制输入功率，不能直接乘 Kt。')
    else if(i)notes.push('要用最大电流求电磁转矩，请先核对峰值、有效值及相线定义，确认后选“与 Kt 配套的电流”。')

    // Keep power caps with incompatible duties separate. Never divide by a
    // no-load speed, by zero or by a speed interval containing zero.
    const caps=[]
    const ui=ref?.lo>0&&product(busI,ref)
    function cap(watts,source,time,bus){
      if(!watts)return
      const useEta=bus&&eta&&eta.hi<=1
      const shaft=useEta?product(watts,eta):watts
      if(!shaft)return
      const path=bus?(useEta?'按合计效率 '+show(product(eta,range(100)))+'% 试算':'按无损传递估算'):''
      caps.push({shaft,time,bus,source,path,ideal:bus&&!useEta})
    }
    if(ui&&busP&&sameTime)cap(lower(ui,busP),'母线双重限制',ti,true)
    else{
      if(p&&data.BP_KIND==='shaft')cap(p,'最大轴功率',tp,false)
      if(busP)cap(busP,'最大输入功率',tp,true)
      if(ui)cap(ui,where+' × 最大母线电流',ti,true)
    }
    if(p&&!['bus','shaft'].includes(data.BP_KIND))notes.push('按功率估算时，请先确认最大功率是直流输入还是轴端输出。')
    if(busI&&!ui&&!busP)notes.push('补充工作母线电压或最高电压，可按最大母线电流核对供电限制。')
    if(caps.length){
      if(!speed)notes.push(data.N==null?
        '填入带载转速，可计算指定转速下的轴转矩上界。空载转速不参与此项换算。':
        '转速为零或区间含零时，不能用功率反算转矩。')
      if((em||caps.length>1)&&!sameTime)notes.push('电流与功率时限不同或未确认，转矩限制分开列出。')
      if(caps.some(c=>c.ideal))notes.push('缺少同工况合计效率，输入功率仅给出理想上界。实际轴端输出还受损耗影响。')
      if(caps.some(c=>c.bus&&!c.ideal))notes.push('合计效率仅适用于所选工况，峰值附近的效率需另行核对。')
    }
    const torqueAt=(watts,n)=>quotient(product(watts,range(rpmFactor)),n)
    const combine=sameTime&&(em||caps.length>1)
    const combined=values=>values.filter(Boolean).reduce((a,b)=>a?lower(a,b):b,undefined)
    const constraints=[]
    for(const c of caps){
      const value=torqueAt(c.shaft,speed)
      if(value){
        constraints.push(value)
        const label=c.ideal?'理想轴转矩上界':c.bus?'轴转矩上界（效率估算）':'轴转矩上界（功率限制）'
        metric('power',label,value,c.source+(c.path?'，'+c.path:'')+'。60 × '+show(c.shaft)+' W ÷ (2π × '+show(speed)+' r/min)。',c.time)
      }
    }
    if(combine&&constraints.length===caps.length&&constraints.length){
      metric('combined','综合轴转矩上界',combined([em,...constraints]),
        '在 '+show(speed)+' r/min 下，取同一配置、相同时限内各转矩限制的较小值。仅适用于稳态正向驱动。',ti)
    }
    if(metrics.some(m=>m.lo!==m.hi))notes.push('区间表示上界随输入的变化范围，下端不代表保证出力。')
    if(metrics.length)notes.push('未计磁饱和、温升及高速电压限制。不能据此保证堵转、连续或全速域转矩。')
    // The comparison concerns the specified load, not guaranteed capability.
    const load=range(data.T,true)
    if(load)for(const m of metrics.filter(x=>x.key!=='combined')){
      const over=load.lo>m.hi*(1+1e-10),possible=load.hi>m.lo*(1+1e-10)
      if(possible)checks.push({status:over&&!(m.key==='em'&&!kt)?'违反':'有条件',
        text:'轴转矩 '+show(load)+' N·m '+(over?'超过':'可能超过')+m.label+' '+m.value+' N·m（'+m.time+'）。'})
    }
    // Build a compact speed comparison for a single power specification.
    // Use only user-entered test speed for the headline. Rows are hypotheses.
    if(caps.length===1&&(!em||sameTime)&&(speed||data.N==null)){
      const c=caps[0]
      result.scenario={power:show(c.shaft),time:duration(c.time),path:c.path,source:c.source,
        current:em&&show(em),ideal:!!c.ideal}
      const base=speed&&speed.lo===speed.hi?speed.lo:null
      for(const n of base?[base/2,base,base*1.5]:[1000,3000,6000]){
        const t=torqueAt(c.shaft,range(n))
        if(t)result.cases.push({rpm:show(range(n)),value:show(em?lower(em,t):t),selected:n===base})
      }
    }
    return result
  }
  const api={evaluate}
  root.MMTorque=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
