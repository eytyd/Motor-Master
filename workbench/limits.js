// SPDX-License-Identifier: GPL-3.0-only
// Manufacturer limits are independent constraints, never operating points.
// Keep this evaluator separate from the bidirectional measurement graph.
(function(root){
  'use strict'
  const torque=root.MMTorque||require('./torque.js')
  const group='厂家上限 · 可单独填写'
  const current=[['bus','直流母线电流'],['phase','相电流'],['motor','与 Kt 配套的电流']]
  const power=[['bus','直流输入功率'],['shaft','轴输出功率']]
  const designFields=[
    ['BV_MAX','最高电压','V','用 S 时核对最高串数和满电电压。'],
    ['BIMAX','最大电流','A','按厂家标注填写，区别于控制器限流。'],
    ['BPMAX','最大功率','W','保留原始数值，功率类型可暂不选。'],
    ['BI_KIND','电流类型','','按厂家测试端口选择。',current],
    ['BP_KIND','功率类型','','区分电源输入和轴端输出。',power],
    ['BI_SEC','电流持续时间','s','最大电流对应的时长。未注明可留空。'],
    ['BP_SEC','功率持续时间','s','最大功率对应的时长。未注明可留空。']
  ].map(([id,label,unit,hint,choices])=>({id,label,unit,hint,group,...(choices?{choices}:{})}))
  const ids=designFields.map(f=>f.id)
  const pairs={BIMAX:['BI_KIND','BI_SEC'],BPMAX:['BP_KIND','BP_SEC']}
  const name=(choices,id)=>choices.find(row=>row[0]===id)?.[1]||'类型未确认'
  function range(x,zero=false){
    const lo=typeof x==='number'?x:x?.lo,hi=typeof x==='number'?x:x?.hi
    if(Number.isFinite(lo)&&Number.isFinite(hi)&&lo<=hi&&(zero?lo>=0:lo>0))return {lo,hi}
  }
  const product=(a,b)=>a&&b&&range({lo:a.lo*b.lo,hi:a.hi*b.hi},true)
  const quotient=(p,v)=>p&&v&&v.lo>0&&range({lo:p.lo/v.hi,hi:p.hi/v.lo},true)
  const lower=(a,b)=>({lo:Math.min(a.lo,b.lo),hi:Math.min(a.hi,b.hi)})
  const number=x=>String(Number(x.toPrecision(6)))
  function show(x){
    if(x.lo===x.hi)return number(x.lo)
    return number(x.lo)===number(x.hi)?x.lo+'–'+x.hi:number(x.lo)+'–'+number(x.hi)
  }
  const duration=x=>x?show(x)+' s':'未注明时长'
  function evaluate(data={}){
    const metrics=[],checks=[],notes=[]
    const i=range(data.BIMAX),p=range(data.BPMAX),v=range(data.BV_MAX)
    const ti=range(data.BI_SEC),tp=range(data.BP_SEC)
    const active=!!(i||p||ti||tp||data.BI_KIND||data.BP_KIND||v&&!data.KV)
    const result={active,metrics,checks,notes}
    if(!active)return result
    const add=(label,x,unit,note)=>{if(x)metrics.push({label,value:show(x),unit,note})}
    const check=(status,text)=>checks.push({status,text})
    function compare(label,actual,cap,unit,time){
      if(!actual||!cap)return
      const above=actual.lo>cap.hi*(1+1e-10),overlap=actual.hi>cap.lo*(1+1e-10)
      const msg=above?'超过':overlap?'可能超过':'未超过'
      check(above?'违反':'有条件',label+' '+show(actual)+' '+unit+' '+msg+'厂家上限 '+show(cap)+' '+unit+'（'+duration(time)+'）。')
    }
    add('最高电压',v,'V','厂家标注的母线电压上限')
    if(i)add('最大电流',i,'A',name(current,data.BI_KIND)+' · '+duration(ti))
    else if(ti||data.BI_KIND)check('待核实','已记录电流条件，最大电流尚未填写。')
    if(p)add('最大功率',p,'W',name(power,data.BP_KIND)+' · '+duration(tp))
    else if(tp||data.BP_KIND)check('待核实','已记录功率条件，最大功率尚未填写。')
    const busI=data.BI_KIND==='bus'&&i,busP=data.BP_KIND==='bus'&&p
    const u=range(data.UDC,true),idc=range(data.IDC,true)
    const actualPower=range(data.PDC,true)||product(u,idc)
    if(busI)compare('母线电流',idc,i,'A',ti)
    else if(i&&data.BI_KIND==='motor'){
      compare('Kt 对应电流',range(data.IKT,true),i,'A',ti)
    }else if(i&&data.BI_KIND==='phase'){
      notes.push('相电流不能代入母线功率。若与 Kt 定义一致，可改选“与 Kt 配套的电流”。')
    }
    if(busP)compare('直流输入功率',actualPower,p,'W',tp)
    else if(p&&data.BP_KIND==='shaft')compare('轴输出功率',range(data.POUT,true),p,'W',tp)
    const missing=[]
    if(i&&!current.some(c=>c[0]===data.BI_KIND))missing.push('电流')
    if(p&&!power.some(c=>c[0]===data.BP_KIND))missing.push('功率')
    if(missing.length)check('待核实','请核对'+missing.join('和')+'类型。资料未说明时可留空，仅保留该项上限。')

    // Never infer Imax = Pmax / Vmax. Division is conditional on a specified
    // voltage. Combine both bounds only for a matching documented time.
    const common=busI&&busP&&ti&&tp&&ti.lo===ti.hi&&tp.lo===tp.hi&&ti.lo===tp.lo
    if(busI&&busP&&!common)notes.push('电流与功率的时长不同或未确认，分别核对两项限制。')
    const ref=u?.lo>0?u:v,where=ref===u?'当前母线电压':'最高电压'
    if(ref){
      const ui=product(ref,busI)
      if(ui&&common){
        add('直流输入功率上界',lower(ui,p),'W',where+' × 最大电流为 '+show(ui)+' W，与最大输入功率取较小值。需同一配置及 '+duration(ti)+' 条件。')
      }else if(ui){
        add('电压与电流给出的功率上界',ui,'W',where+' × 最大母线电流。仅按这两项约束估算。')
      }
      const ip=quotient(busP,ref)
      if(ip)add(where+'下的电流上界',common?lower(ip,i):ip,'A',
        '限 '+show(ref)+' V。最大输入功率 ÷ 电压'+(common?'，再与最大母线电流取较小值。':'，仅按功率约束估算。'))
    }
    result.torque=torque.evaluate(data,{range,product,quotient,lower,show,duration,i,p,ti,tp,busI,busP,ref,where})
    if(i||p)notes.unshift('各上限不一定在同一工况达到，不能据此确定连续额定值。请核对螺旋桨、冷却与测试时长。')
    return result
  }
  const api={group,ids,designFields,pairs,evaluate}
  root.MMLimits=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
