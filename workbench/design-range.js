// SPDX-License-Identifier: GPL-3.0-only
// B 级设计的非负区间计算。标量输入保留原有工作台的结果与录入容差。
(function (root) {
  'use strict';
  const base=root.MWDesign || (typeof require==='function' && require('./design.js'));
  const supported=new Set(['TN','NN','PN','UN','ILIM','RATIO','GMIN','GMAX','SHEAR']);
  const mayBeZero=new Set(['TN','NN','PN','UN','ILIM','TPEAK','NPK','IPKLIM']);
  const need='待核实',fail='违反',maybe='有条件',ok='通过';
  const C=Math.PI/30, wide=[0,Infinity], one=[1,1];
  const obj=v=>v!=null && typeof v==='object';
  const blank=v=>v==null || (typeof v==='string' && !v.trim());
  const number=v=>!blank(v) && ['string','number'].includes(typeof v) ? Number(v) : NaN;
  const point=v=>v==null?null:[v,v];
  const finite=a=>a && Number.isFinite(a[1]);
  const exceeds=(a,b)=>a>b*(1+1e-12);
  const scale=(a,k)=>a && [a[0]*k,a[1]*k];
  const product=(a,b)=>a && b && [a[0]*b[0],a[1]===0 || b[1]===0?0:a[1]*b[1]];
  const quotient=(a,b)=>a && b && b[0]>0?[a[0]/b[1],a[1]/b[0]]:null;
  const larger=(a,b)=>!b?a:!a?b:[Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  function intersect(a,b) {
    const lo=Math.max(a[0],b[0]),hi=Math.min(a[1],b[1]);
    return exceeds(lo,hi)?null:[Math.min(lo,hi),hi];
  }
  // 投影 P=kxy 的可行 x。y 可为零且 P 包含零时，零乘积不限制 x。
  function back(power,y) {
    if (!y[1]) return wide;
    return [power[0]/(C*y[1]),y[0]?power[1]/(C*y[0]):Infinity];
  }
  function project(t,n,p) {
    const w=intersect(p,scale(product(t,n),C));
    if (!w) return null;
    const torque=intersect(t,back(w,n)), speed=intersect(n,back(w,t));
    return torque && speed?{t:torque,n:speed,p:w}:null;
  }
  const format=v=>String(+v.toPrecision(6));
  function bound(v,round) {
    if (!v) return '0';
    const k=10**(4-Math.floor(Math.log10(v)));
    // 避免二进制尾差令 48 × 1.4 的下界显示为 67.199。
    return String(+(round(+(v*k).toPrecision(14))/k).toPrecision(6));
  }
  function show(a) {
    if (!finite(a)) return '上界待定';
    if (!exceeds(a[1],a[0])) return format(a[0]);
    return bound(a[0],Math.floor)+'–'+bound(a[1],Math.ceil);
  }
  const writer=list=>(label,a,unit,note='')=>{
    if (finite(a)) list.push({label,value:show(a),unit,note});
  };
  function compare(demand,limit) {
    if (!finite(demand) || !finite(limit)) return need;
    if (exceeds(demand[0],limit[1])) return fail;
    if (exceeds(demand[1],limit[0])) return maybe;
    return ok;
  }
  function solve(input={},model={}) {
    const fields=model.outer?base.outerFields:base.fields;
    const fixedDiameter=!model.diameter||model.diameter[0]===model.diameter[1];
    if (fixedDiameter && !fields.some(f=>obj(input?.[f.id]))) return base.solve(input,model);
    const out={issues:[],tips:[],metrics:[],plans:[],notes:[]};
    const {issues,tips,metrics,plans,notes}=out, add=writer(metrics);
    const raw={...base.defaults,...input}, x={};
    for (const {id,label,choices} of fields) {
      const v=raw[id];
      if (blank(v) || (raw.ROUTE==='direct' && ['RATIO','GMIN','GMAX'].includes(id))) continue;
      if (choices) {
        if (!choices.some(c=>c[0]===v)) issues.push(label+'选项无效。');
        else x[id]=v;
        continue;
      }
      if (obj(v) && !supported.has(id)) {
        issues.push(label+'暂只支持单值，请保留一个明确工况。');
        continue;
      }
      const a=obj(v)?[number(v.lo),number(v.hi)]:point(number(v));
      if (!a.every(Number.isFinite) || a[0]>a[1])
        issues.push(label+'需给出完整且有序的数值边界。');
      else if (a[0]<0 || (!a[0] && !mayBeZero.has(id)))
        issues.push(label+'必须全部为'+(mayBeZero.has(id)?'非负数':'正数')+'。');
      else if (a.some(v=>v>1e15 || (v>0 && v<1e-15)))
        issues.push(label+'超出试算数值范围，请检查单位。');
      else if (id==='RATIO' && a[0]<=1) issues.push('减速比的下界必须大于 1。');
      else if (['GMIN','GMAX','EDRIVE'].includes(id) && a[1]>100) issues.push(label+'不能大于 100%。');
      else x[id]=supported.has(id)?a:a[0];
    }
    if (issues.length) return out;
    const {GMIN:gl,GMAX:gh,TPEAK:tk,NPK:nk,UN:u}=x;
    if (gl && gh && gl[0]>gh[1]) issues.push('传动效率下限与上限不存在满足顺序的组合。');
    if (x.ILIM && x.IPKLIM!=null && x.IPKLIM<x.ILIM[0])
      issues.push('短时母线限流低于连续限流下界。');
    if (issues.length) return out;
    if (x.ILIM && x.IPKLIM<x.ILIM[1]) {
      x.ILIM=[x.ILIM[0],x.IPKLIM];
      tips.push('按连续限流不超过短时限流，连续限流已收窄到 '+show(x.ILIM)+' A。');
    }
    let t0=x.TN || wide, n0=x.NN || wide, p0=x.PN || wide;
    if ([t0,n0,p0].every(a=>a[0]===a[1])) {
      const calc=t0[0]*n0[0]*C;
      if (calc!==p0[0] && Math.abs(calc-p0[0])<=0.005*Math.max(calc,p0[0])) {
        p0=point(calc);
        notes.push('连续三项均为单值且差异在 0.5% 内，按转矩和转速统一功率。');
      }
    }
    let load=project(t0,n0,p0);
    if (!load) {
      issues.push('连续转矩与转速对应 '+show(scale(product(t0,n0),C))+' W，与给定机械功率 '+show(p0)+' W 无交集。');
      return out;
    }
    if (tk!=null && (finite(load.t) || load.p[0]>0) && exceeds(load.t[1],tk)) {
      const capped=intersect(load.t,[0,tk]);
      if (!capped) {
        issues.push('峰值转矩小于连续转矩下界，两个工况不相容。');
        return out;
      }
      load=project(capped,load.n,load.p);
      if (!load) { issues.push('峰值上限与连续负载点没有交集。'); return out; }
      tips.push('排除了超过峰值转矩的连续工况。若连续上端是硬指标，请调整峰值能力。');
    }
    const {t,n,p}=load;
    const bus=(volts,amps)=>volts?.[1]===0 || amps?.[1]===0 ? point(0):product(volts,amps);
    const cap=bus(u,x.ILIM), shortCap=bus(u,point(x.IPKLIM));
    const peakPower=tk!=null && nk!=null?point(C*tk*nk):null;
    const changed=(a,b)=>exceeds(b[0],a[0]) || exceeds(a[1],b[1]);
    function detail(original,bounds,formula) {
      if (!original) return '由同一连续点反算，'+formula;
      return changed(original,bounds)?'输入 '+show(original)+'，与 '+formula+' 取交集':'输入范围与连续点约束相容';
    }
    add('负载轴连续功率',p,'W',detail(x.PN,p,'P = πnT / 30'));
    add('负载轴连续转矩',t,'N·m',detail(x.TN,t,'T = 30P / (πn)'));
    add('负载轴连续转速',n,'r/min',detail(x.NN,n,'n = 30P / (πT)'));
    add('母线连续功率上限',cap,'W','带载电压 × 连续限流');
    add('理想连续电流下限',quotient(p,u),'A','负载功率 ÷ 母线电压，尚未计入传动与电驱损耗');
    add('峰值点机械功率',peakPower,'W','只使用同时给出的峰值转矩及转速');
    if (tk>0) add('母线短时功率上限',shortCap,'W','母线电压 × 短时限流');
    notes.push('区间按输入边界保守估算，未赋予概率或统计置信水平。各列的上下端可能来自不同工况，不能直接拼成一台电机。');
    notes.push('连续点按 P = πnT / 30 计算功率交集，再反向收窄转矩与转速。含零分母时不生成无依据的有限上界。显示约五位有效数字，校核用未舍入值。');
    if (!x.TN && !x.NN && !x.PN && tk==null) {
      tips.push('先填负载轴转矩，或同时填机械功率与转速。');
      return out;
    }
    if (!finite(t) || !finite(n)) tips.push('连续工作点尚不完整，请补充转矩或转速。功率反算需要严格大于零的除数下界。');
    if (finite(n) && n[0]===0) tips.push('转速包含零，保持转矩需单独校核电流、静摩擦和温升。');
    if (!u || !x.ILIM) tips.push('补齐带载电压、母线连续限流可核算供电范围。');
    if (u && !u[0]) tips.push('母线电压含零，未用电压反算有限电流范围。');
    if (tk>0 && nk==null) tips.push('峰值轴速未给，未将连续转速用于短时功率计算。');
    if (tk>0 && (!x.TPK || !x.SHEARPK)) tips.push('短时尺寸校核需要峰值时长和相应允许应力，另核重复周期。');
    if (tk==null && (nk!=null || x.TPK)) tips.push('请补充峰值转矩，短时工况尚不完整。');
    if (compare(p,cap)===fail)
      issues.push('负载连续功率下界已超过母线连续功率上界，改变减速比也无法补足。');
    if (compare(peakPower,shortCap)===fail) issues.push('峰值点功率超过母线短时功率上界。');
    if (x.ROUTE!=='gear') plan(false);
    if (x.ROUTE!=='direct') plan(true);
    notes.push('功率与转速按正向传动关系换算。通过仅限所列单项，有条件表示依赖假设或只覆盖部分组合。各单项分别有交集，仍需联合选定传动比、效率与工作点。');
    if (x.ROUTE!=='direct') notes.push('减速比 i = 电机轴速 / 负载轴速。传动效率 η 取所有满足下限 ≤ 上限的可行区间并集。电机轴功率 P/η，转矩 T/(iη)，转速 ni。短时沿用相同传动区间。');
    notes.push(base.sizingNote(model));
    return out;

    function plan(gear) {
      const ratio=gear?x.RATIO:one;
      const eta=gear?(gl && gh?[gl[0]/100,gh[1]/100]:null):one;
      const card={title:gear?'永磁同步电机配减速器':'永磁同步电机直驱',status:need,
        subtitle:gear?'减速比 '+(ratio?show(ratio):'待定')+' · 传动效率 '+(eta?show(scale(eta,100))+'%':'待定'):'负载轴与电机轴同速',
        metrics:[],checks:[],options:[]};
      card.subtitle=(model.outer?'外转子':'内转子')+' · '+card.subtitle;
      plans.push(card);
      const m=writer(card.metrics), check=(status,text)=>card.checks.push({status,text});
      if (gear && (!ratio || !eta)) check(need,'减速比或传动效率不完整，未计算依赖缺项的电机侧量。');
      if (gear && eta && gl[1]>gh[0]) check(maybe,'已去掉效率下限大于上限的组合，其余取并集。');
      const motorTorque=(torque,speed)=>gear && speed?.[1]===0 && torque?.[1]>0?null:quotient(torque,product(ratio,eta));
      const ct=motorTorque(t,n), pt=motorTorque(point(tk),point(nk));
      const cn=product(n,ratio), pn=product(point(nk),ratio);
      const pw=quotient(p,eta), pp=quotient(peakPower,eta);
      const running=gear && n[0]===0 && t[1]>0;
      m('电机连续转速',cn,'r/min',gear?'负载转速 × 减速比':'与负载轴一致');
      m('电机连续转矩',ct,'N·m',gear?'正向运转，按转矩与传动比、效率的相反端点相除':'与负载轴一致');
      m('电机连续轴功率',pw,'W',gear?'负载功率 ÷ 传动效率，减速比相消':'负载轴功率');
      if (gear && eta) m('减速器连续损耗',product(p,[1/eta[1]-1,1/eta[0]-1]),'W','P × (1/η − 1)');
      if (tk!=null) {
        m('电机峰值转矩',pt,'N·m',x.TPK?'单次 '+format(x.TPK)+' s':'时长待核实');
        m('峰值时电机转速',pn,'r/min');
        m('电机峰值点轴功率',pp,'W');
      }
      if (running || gear && nk===0 && tk>0) check(need,'减速器效率只能用于运动段，静止保持未折算电机转矩。');
      const required=x.EDRIVE?scale(pw,100/x.EDRIVE):pw;
      if (x.EDRIVE) m('估计连续母线电流',quotient(required,u),'A','按电驱合计效率 '+format(x.EDRIVE)+'%，不含静止保持');
      function budget(label,loadPower,power,capacity,drive) {
        if (compare(loadPower,capacity)===fail) return check(fail,label+'负载功率高于母线供电范围。');
        if (!finite(power) || !finite(capacity) || !power[1]) return check(need,label+'功率数据不完整或为零，不能据此核定供电。');
        const status=compare(power,capacity);
        const intro=label+(drive?'母线需求':'电机轴需求')+' '+show(power)+' W，母线上限 '+show(capacity)+' W。';
        check(status===ok && !drive && power[1]>=capacity[0]?maybe:status,intro+
          (status===fail?'所有组合供电不足。':status===maybe?'部分组合超限，尚不能覆盖全范围。':drive?'在给定效率下覆盖全范围。':'仅校核理想功率，仍需预留电驱损耗。'));
      }
      if (cap?.[1]===0 && t[0]>0 && !running && p[0]===0) check(fail,'正转矩需要定子电流，母线无法持续供能。');
      else budget('连续',p,required,cap,x.EDRIVE);
      model.checkCopper?.(card,pw,cap);
      if (tk>0) budget('短时',peakPower,pp,shortCap);
      const speed=larger(finite(cn)?cn:null,tk!=null?pn:null);
      const status=compare(speed,point(x.NMAX));
      check(status,status===need?'需核对电机和传动件机械限速。':'已知最高工作转速 '+show(speed)+' r/min，机械上限 '+format(x.NMAX)+' r/min。');
      const topologies=model.selected?[[model.selected.Q,model.selected.POLES,'当前']]:[[12,10,'分数槽集中'],[36,4,'整数槽分布'],[24,2,'整数槽分布']];
      for (const [slots,poles,type] of topologies) {
        const f=scale(speed,poles/120),state=compare(f,point(x.FMAX));
        const label=slots?slots+' 槽 '+poles+' 极 · '+type+'绕组，q = '+format(slots/(3*poles)):poles+' 极 · 槽数或排布待确认';
        card.options.push(label+
          (f?'，最高基波 '+show(f)+' Hz':'，基波待定')+
          (state===fail?'，超限排除':state===maybe?'，部分超限':state===ok?'，频率满足':''));
      }
      const minPoles=model.selected?.POLES||2;
      if (speed && x.FMAX) check(compare(scale(speed,minPoles/120),point(x.FMAX)),(model.selected?'采用 '+minPoles+' 极，':'最低极数候选为 2 极，')+'按 f = 极数 × n / 120 校核 '+format(x.FMAX)+' Hz 上限。');
      else check(need,'待核对驱动器基波频率上限。');
      const volume=(torque,stress)=>scale(quotient(torque,stress),2e6/Math.PI);
      const v=volume(ct,x.SHEAR), peakV=volume(pt,point(x.SHEARPK));
      if (finite(v)) m('连续所需 D²L',scale(v,0.001),'cm³','连续平均切向应力 '+show(x.SHEAR)+' kPa，转矩上端配应力下端');
      else check(need,'连续转矩或切向应力缺少有限边界，未给连续尺寸。');
      if (tk>0) {
        m('峰值所需 D²L',scale(peakV,0.001),'cm³','独立计算短时尺寸');
        check(peakV && x.TPK?maybe:need,'短时能力需另核过载电流、磁饱和与周期温升。');
      }
      const combined=larger(finite(v)?v:null,peakV);
      if (combined?.[1]>0) {
        if (finite(v) && peakV) m('两工况所需 D²L',scale(combined,0.001),'cm³','连续与短时需求按较大值包络');
        if (pt && tk>0 && !peakV) m('峰值所需切向应力',scale(pt,2e6/(Math.PI*combined[1])),'kPa','按连续尺寸上端反算，未据此放大尺寸');
        if (!base.workingSize(model,combined,x,m,check)) sizes(combined,x,m,check);
      }
      // 电机转矩和轴速共用传动比，分别落入两个区间仍可能违反其乘积上限。
      const rpmLimit=Math.min(x.NMAX || Infinity,x.FMAX?120*x.FMAX/minPoles:Infinity);
      const dmax=Math.min(model.diameter?.[1]??Infinity,x.DRMAX||Infinity);
      if (x.SHEAR && Number.isFinite(dmax) && x.LFEMAX) {
        const torqueLimit=scale(x.SHEAR,Math.PI*dmax**2*x.LFEMAX/2e6);
        m('尺寸允许连续转矩',torqueLimit,'N·m','在气隙侧工作直径与有效叠长均取上限时，按应力区间估计');
        if (finite(pw) && Number.isFinite(rpmLimit) && exceeds(pw[0],C*rpmLimit*torqueLimit[1]))
          check(fail,'即使按最高切向应力，尺寸与限速共同允许的轴功率也只有 '+format(C*rpmLimit*torqueLimit[1])+' W，低于连续需求下界。');
      }
      if (gear && ratio) {
        const minSpeed=Math.max(n[0],tk!=null && nk!=null?nk:0);
        const top=minSpeed?rpmLimit/minSpeed:Infinity;
        let bottom=0;
        if (Number.isFinite(dmax) && x.LFEMAX && eta) {
          const k=2e6/(Math.PI*dmax**2*x.LFEMAX*eta[1]);
          if (finite(v)) bottom=k*t[0]/x.SHEAR[1];
          if (peakV) bottom=Math.max(bottom,k*tk/x.SHEARPK);
        }
        const available=intersect(ratio,[bottom,top]);
        if (!available) check(fail,'减速比在最有利尺寸与限速条件下也没有共同取值。');
          else if (changed(ratio,available)) m('减速比必要交集',available,'倍','按有利端尺寸、机械限速和 '+minPoles+' 极基波限速排除不可能值，其他列仍展示原要求');
      }
      check(need,'待选定绕组、相电流、反电势及冷却方式，核实电压裕量与温升。'+(gear?'另核减速器转矩、回程间隙和静摩擦。':''));
      card.status=card.checks.some(c=>c.status===fail)?fail:
        finite(v) && v[1]>0 && finite(cn) && cn[0]>0 && (!tk || (peakV && x.TPK && pn))?maybe:need;
    }
  }

  function sizes(v,x,m,check) {
    const dmax=x.DRMAX,lmax=x.LFEMAX;
    const trial=ratio=>{
      const d=Math.cbrt(v[1]/ratio),step=2*10**(Math.floor(Math.log10(d))-1);
      return +(Math.round(d/step)*step).toPrecision(10);
    };
    const diameters=new Set([x.DR1 || trial(1.3),x.DR2 || trial(0.4)]);
    const fits=d=>!(dmax && exceeds(d,dmax)) && !(lmax && exceeds(v[1],lmax*d*d));
    if (![...diameters].some(fits)) diameters.add(dmax || Math.sqrt(v[1]/lmax));
    for (const d of diameters) {
      const len=scale(v,1/(d*d));
      const msg=dmax && exceeds(d,dmax)?'直径超限':lmax && exceeds(len[0],lmax)?'叠长全段超限':
        lmax && exceeds(len[1],lmax)?'仅部分叠长满足':'覆盖全段按上端预留';
      m('转子 Ø'+format(d)+' mm · 有效叠长',len,'mm',msg);
    }
    if (dmax && lmax) {
      const limit=point(dmax*dmax*lmax),status=compare(v,limit);
      check(status,'D²L 预算 '+show(scale(limit,0.001))+' cm³，'+
        (status===fail?'所有组合均超限。':status===maybe?'只能容纳部分组合。':'覆盖已核算工况，实际端部仍需复核。'));
    } else check(need,'同时给出转子直径与有效叠长上限，可检查可用 D²L。');
  }

  root.MMDesignRange={solve};
  if (typeof module!=='undefined' && module.exports) module.exports=root.MMDesignRange;
})(globalThis);
