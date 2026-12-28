// SPDX-License-Identifier: GPL-3.0-only
/* 目录经验只提供末端参考。输入使用引擎单位，绝不将统计结果回填到公式图。 */
(function install(root){
  'use strict'
  // 系列的适用条件来自经验库 notes 及各行 condition。变频器上游电压与电机端电压分开处理。
  const families={
    C01:{kind:'im3',models:['M3BP'],ie:'IE3',ic:'IC411',volts:400,supply:'400 V、50 Hz 常规型'},
    C02:{kind:'im3',models:['M3LP'],ie:'IE2',ic:'IC71W',volts:690,supply:'690 V、50 Hz 水冷型'},
    C03:{kind:'syn',models:['M3AL','M3BL'],ie:'IE5',ic:'IC411',supply:'同步磁阻，变频，电网侧 400 V'},
    C04:{kind:'pmsm',models:['M2BJX'],ie:'IE5',ic:'IC411',volts:365,supply:'变频，电机端 365 V'}
  }
  const units={INOM:'A',MASS:'kg',J:'kg·m²',COSPHI:'1',ETAN:'%',IM_S:'%',X_C_LOSSR:'%'}
  const finite=Number.isFinite
  const supplied=x=>x!==undefined&&x!==null&&x!==''
  const text=x=>String(x||'').toUpperCase().replace(/\s+/g,'')
  const span=x=>finite(x)?{lo:x,hi:x}:x
  const within=(x,lo,hi)=>finite(x?.lo)&&finite(x.hi)&&finite(lo)&&finite(hi)&&lo<=x.lo&&x.lo<=x.hi&&x.hi<=hi
  const is=(x,v)=>within(span(x),v-1e-8,v+1e-8)
  const compatible=(x,v)=>!supplied(x)||is(x,v)
  // 误差阈值与样本量是界面筛选规则，不赋予参考带覆盖概率。
  const errorLimit=30,moderateError=20,moderateCount=15

  function matchFamily(source,k,kind,opts){
    const f=families[source]
    if(f.kind!==kind||!compatible(k.M,3))return
    if(k.MAKER&&!/^ABB(?:\b|[\u4e00-\u9fff])/i.test(String(k.MAKER).trim()))return
    const codes=[opts.series,k.MODEL].filter(Boolean).map(text)
    if(codes.some(code=>!f.models.some(m=>code.replace(/^ABB/,'').startsWith(m))))return
    if((k.IECODE&&text(k.IECODE)!==f.ie)||(k.ICCODE&&text(k.ICCODE)!==f.ic))return
    if(source==='C03'&&!codes.length)return // “其他同步”不能直接视为同步磁阻。
    if(source==='C02'&&!codes.length&&!k.ICCODE&&!is(k.UN,f.volts))return
    const nearby=source==='C01'&&is(k.UN,380)
    if(f.volts&&!compatible(k.UN,f.volts)&&!nearby)return
    if(kind==='im3'&&!compatible(k.FN,50))return
    const missing=[]
    if(!codes.length)missing.push('系列')
    if(!supplied(k.POLES)&&!supplied(k.PP))missing.push('极数')
    if(!k.ICCODE)missing.push('冷却')
    if(!supplied(k.UN)||!f.volts)missing.push('供电电压')
    if(!supplied(k.FN)&&kind==='im3')missing.push('频率')
    const caveats=[]
    if(nearby)caveats.push('输入为 380 V，仅列 400 V 目录样本作对照')
    if(missing.length)caveats.push(missing.join('、')+'待核对')
    return {f,nearby,missing,caveats}
  }

  function inGroup(r,k,p,ctx){
    if(!r.id||!Number.isInteger(r.n)||r.n<2||r.coolingCode!==ctx.f.ic||
      !Object.hasOwn(units,r.key)||units[r.key]!==r.unit)return false
    if(text(r.topic)!==ctx.f.models.join('/')+ctx.f.ie)return false
    if(!within(p,1000*r.pMinKW,1000*r.pMaxKW)||!(r.pMinKW>0))return false
    if(!Number.isInteger(r.poles)||r.poles<=0||r.poles%2||!(r.nominalRPM>0))return false
    if(!compatible(k.POLES,r.poles)||!compatible(k.PP,r.poles/2)||!compatible(k.NS_N,r.nominalRPM))return false
    const poles=supplied(k.POLES)||supplied(k.PP)
    const speed=supplied(k.NN)||supplied(k.NS_N)
    if(ctx.f.kind==='im3'){
      if((!poles&&!speed)||r.nominalRPM*r.poles!==6000)return false
      if(supplied(k.NN)&&!within(span(k.NN),r.nMinRPM,r.nMaxRPM))return false
    }else{
      if(!speed&&!(poles&&supplied(k.FN)))return false
      if(!compatible(k.NN,r.nominalRPM)||!compatible(k.FN,r.nominalRPM*r.poles/120))return false
    }
    return true
  }

  // 拟合及分档统计共享同一批型号。每项只用一个来源，先尝试留出验证误差可接受的幂律。
  function regression(r,p,ctx){
    const rel=r.relation
    if(ctx.nearby||rel?.operator!=='power_law'||rel.input!=='PN'||rel.scaleInput!==0.001||
      !within(p,rel.inputMinW,rel.inputMaxW)||!Number.isInteger(r.levels)||r.levels<8||r.levels>r.n||
      ![r.a,r.b,r.ratio10,r.ratio90,r.p90Error].every(finite)||r.a<=0||
      r.ratio10<=0||r.ratio90<=r.ratio10||r.p90Error<0||r.p90Error>errorLimit)return
    const predict=w=>r.a*Math.pow(w*rel.scaleInput,r.b)
    const a=predict(p.lo),b=predict(p.hi)
    return {
      lo:Math.min(a,b)*r.ratio10,hi:Math.max(a,b)*r.ratio90,
      method:'目录幂律回归',
      formula:'P 为额定轴功率（kW），'+r.name+' ≈ '+r.a+' × P^('+r.b+') '+r.unit+
        '，乘留出倍率 P10～P90（'+r.ratio10+'～'+r.ratio90+'）',
      grade:ctx.missing.length||r.p90Error>moderateError||r.n<moderateCount?'较低':'中等',
      reason:r.n+' 个型号、'+r.levels+' 档功率，'+r.name+'整档留出相对误差 P90 为 '+r.p90Error+'%'
    }
  }

  function grouped(r,p,ctx){
    if(!Array.isArray(r.powerExtentW)||!within(p,...r.powerExtentW))return
    const quantiles=r.n>=5
    const lo=quantiles?r.p10:r.lo,hi=quantiles?r.p90:r.hi
    if(!within({lo,hi},r.lo,r.hi))return
    return {
      lo,hi,method:quantiles?'目录分位数':'目录样本端点',
      formula:r.name+'取组内'+(quantiles?' P10～P90':'最小值～最大值')+'（'+lo+'～'+hi+(r.unit==='1'?'':' '+r.unit)+'）',
      grade:ctx.nearby||!quantiles?'低':'较低',
      reason:r.n+' 个同组型号，'+(quantiles?'按整档功率统计，未针对单一功率拟合':'样本不足 5 个，仅列实有端点')
    }
  }

  function estimate(exp,known,kind,opts={}){
    const k=known||{},p=span(k.PN)
    if(!exp||opts.experience===false||opts.rotor==='outer'||!within(p,0,Number.MAX_VALUE)||p.lo<=0)return []
    const rows=new Map()
    const contexts=new Map(Object.keys(families).map(s=>[s,matchFamily(s,k,kind,opts)]))
    function append(r,fit){
      const ctx=contexts.get(r?.source)
      if(!ctx||!inGroup(r,k,p,ctx))return
      if(r.key==='INOM'&&(ctx.nearby||(!ctx.f.volts&&supplied(k.UN))))return
      const band=fit?regression(r,p,ctx):grouped(r,p,ctx)
      if(!band||!(band.hi>band.lo&&band.lo>0))return
      const {method,grade}=band
      const reason=[band.reason,...ctx.caveats].join('。')
      const speed=ctx.f.kind==='im3'?'同步':'额定'
      const note='按 ABB '+r.topic+' 对照，'+ctx.f.supply+'，'+r.coolingCode+'，'+r.poles+' 极，'+
        speed+' '+r.nominalRPM+' r/min，目录功率 '+r.pMinKW+'～'+r.pMaxKW+' kW'
      function emit(id,lo,hi,extra='',detail=''){
        if(rows.has(id)||supplied(k[id])||!finite(lo)||!finite(hi)||lo<=0||lo>=hi)return
        rows.set(id,{id,lo,hi,method,grade,reason,note:note+detail,formula:band.formula+extra,refs:[r.id],n:r.n})
      }
      const {lo,hi}=band
      if(r.key==='X_C_LOSSR'){
        emit('ETAN',1/(1+hi/100),1/(1+lo/100),'，ηₙ = 1/(1 + 损耗比百分数/100)')
      }else if(r.key==='IM_S'){
        if(ctx.f.kind!=='im3'||supplied(k.NN)||supplied(k.TN)||supplied(k.IM_SN_RATED)||supplied(k.IM_F2_N))return
        if(hi>=100)return
        const speedLo=r.nominalRPM*(1-hi/100),speedHi=r.nominalRPM*(1-lo/100)
        const convert='，nₙ = '+r.nominalRPM+' × (1 − 转差率百分数/100)'
        emit('IM_SN_RATED',lo/100,hi/100)
        emit('NN',speedLo,speedHi,convert)
        emit('TN',30*p.lo/(Math.PI*speedHi),30*p.hi/(Math.PI*speedLo),convert+
          '，Tₙ = 30 Pₙ(W)/(π nₙ)'+(p.lo!==p.hi?'，按区间端点取外包范围':''))
      }else{
        const factor=r.key==='ETAN'?0.01:1
        if((r.key==='ETAN'||r.key==='COSPHI')&&hi*factor>1)return
        const detail=r.key==='COSPHI'?'。仅指基波位移因数':r.key==='INOM'?'。按目录接法的电机端线电流':''
        emit(r.key,lo*factor,hi*factor,'',detail)
      }
    }
    for(const r of exp.fits||[])append(r,true)
    for(const r of exp.stats||[])append(r,false)
    return [...rows.values()]
  }
  root.MMCatalogRanges={estimate}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMCatalogRanges
})(globalThis)
