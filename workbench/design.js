// SPDX-License-Identifier: GPL-3.0-only
// B 级概念设计。界面以 mm、kPa、r/min 和百分数输入，内部功率为 W。
(function (root) {
  'use strict';
  const fields = [];
  function group(group, entries) {
    for (const [id,label,unit,hint,choices] of entries) fields.push({id,label,unit,group,hint,choices});
  }
  group('负载轴 · 连续工作点', [
    ['TN','连续转矩','N·m','负载轴所需转矩。转矩、转速、功率已知两项即可换算。'],
    ['NN','连续转速','r/min','静止保持填 0。未知请留空。'],
    ['PN','连续机械功率','W','取同一工作点的有效输出功率。']
  ]);
  group('负载轴 · 短时峰值', [
    ['TPEAK','峰值转矩','N·m','计入加速需求，另核电机与传动件自身惯量。'],
    ['NPK','峰值时转速','r/min','与峰值转矩同时发生的转速，不能代入独立的最高转速。'],
    ['TPK','单次峰值时长','s','复核驱动器过载及温升还需要重复周期。']
  ]);
  group('直流母线与驱动器', [
    ['UN','可用母线电压','V','取带载时的直流电压。'],
    ['ILIM','连续母线限流','A','只用于直流功率预算，不代表相电流。'],
    ['IPKLIM','短时母线限流','A','峰值时长内可维持的总限流，含可用储能供电。'],
    ['FMAX','基波频率上限','Hz','电机输出基波上限，区别于驱动器开关频率。']
  ]);
  group('电机本体边界', [
    ['NMAX','电机轴限速','r/min','减速路线应同时考虑减速器允许输入转速，取较低值。'],
    ['DRMAX','转子直径上限','mm','气隙工作面直径。机壳尺寸需先扣除定子与壳体。'],
    ['LFEMAX','有效叠长上限','mm','轴向空间应另留端部、轴承和减速器余量。']
  ]);
  group('传动方案与假设', [
    ['ROUTE','传动方式','','', [['both','比较两条路线'],['direct','只看直驱'],['gear','只看减速']]],
    ['RATIO','减速比','倍','电机转速 ÷ 负载转速，需大于 1。'],
    ['GMIN','传动效率下限','%','正向传动。效率固定时，上下限填写相同值。'],
    ['GMAX','传动效率上限','%','示例区间并非减速器厂商承诺。'],
    ['EDRIVE','电机及驱动器效率','%','可选。连续点从直流母线到电机轴，不含减速器。']
  ]);
  group('主尺寸假设', [
    ['SHEAR','连续平均切向应力','kPa','演示值 15 kPa，可按相近结构和冷却方式修改。'],
    ['SHEARPK','短时平均切向应力','kPa','给出与时长匹配的允许应力才会按峰值增大尺寸。'],
    ['DR1','候选转子直径 A','mm','未指定气隙侧转子外径时使用。留空按长径比约 1.3 试选。'],
    ['DR2','候选转子直径 B','mm','未指定气隙侧转子外径时使用。留空按长径比约 0.4 试选。']
  ]);
  // The legacy candidates and envelope refer to an inner rotor's OD.
  const outerFields=fields.filter(f=>!['DR1','DR2','DRMAX'].includes(f.id));
  const defaults = {ROUTE:'both',RATIO:10,GMIN:85,GMAX:95,SHEAR:15};
  const example = {...defaults,UN:48,TN:2,NN:300};
  const rpm = Math.PI / 30;
  const metric = (label,value,unit='',note='') => ({label,value,unit,note});
  const fmt = (v,d=2) => v && (Math.abs(v)<10**-d || Math.abs(v)>=1e7)
    ? v.toExponential(3) : String(+v.toFixed(d));
  const span = ([a,b],d=2) => fmt(a,d) === fmt(b,d) ? fmt(a,d) : fmt(a,d)+'–'+fmt(b,d);
  const above = (v,limit) => v>limit*(1+1e-10);
  const need = '待核实', fail = '违反', maybe = '有条件', ok = '通过';
  // V is D²L in mm³. A specified air-gap working diameter takes precedence
  // over the optional trial diameters. Preserve its tolerances in the length.
  function workingSize({outer,diameter},v,x,add,check) {
    const limit=x.LFEMAX;
    if (!diameter) {
      if (!outer) return false;
      if (limit) add('所需最小转子内径',v.map(w=>Math.sqrt(w/limit)),'mm','以有效叠长上限反算气隙侧直径下界。');
      check(need,'请填转子气隙侧内径，或由定子铁心外径和单边气隙反算内径，再核算有效叠长。');
      return true;
    }
    const [low,high]=diameter, max=x.DRMAX;
    if (max && above(low,max)) {
      check(fail,'气隙侧转子外径全部超过直径上限。');
      return true;
    }
    const top=Math.min(high,max||Infinity);
    if (max && above(high,max)) check(maybe,'部分转子外径超限，按直径上限收窄后计算叠长。');
    const name=outer?'转子气隙侧内径':'转子外径';
    const lower=v[0]/(top*top);
    if (!low) {
      add('所需有效叠长下界',[lower,lower],'mm','按最大可行'+name+'反算。');
      check(limit && above(lower,limit)?fail:need,'转子直径可趋近于零，无法确定有效叠长上界。');
      return true;
    }
    const len=[lower,v[1]/(low*low)];
    add('所需有效叠长',len,'mm',name+' '+span([low,top],5)+' mm，L ≈ 2T / (πτD²)。');
    if (!limit) check(need,'请核实叠长可用空间，另留端部、轴承和安装余量。');
    else if (above(len[0],limit)) check(fail,'所需有效叠长全部超过 '+fmt(limit)+' mm 上限。');
    else if (above(len[1],limit)) check(maybe,'部分组合所需叠长超过 '+fmt(limit)+' mm 上限。');
    else check(ok,'所需有效叠长在 '+fmt(limit)+' mm 上限内。');
    return true;
  }
  function sizingNote({outer,diameter}) {
    const geometry=outer?'外转子取转子气隙侧内径，磁体、背铁和转子壳的外廓尺寸另核。':
      '内转子取气隙侧转子外径，定子和机壳另占空间。';
    const trial=outer?'':diameter?'气隙侧直径优先于候选直径 A、B。':'自动直径按 L/D 约 1.3、0.4 试选，比例为设计假设。';
    return '按圆筒工作面及均匀切向应力假设，T ≈ τ × πDL × D/2。D 为工作面直径，L 为有效叠长，代入 m 和 Pa。'+geometry+trial+'未计机械损耗，需复核应力、散热和机械强度。参见 Soong《Sizing of Electrical Machines》式 3。';
  }
  function solve(input={},model={}) {
    const out = {issues:[],tips:[],metrics:[],plans:[],notes:[]};
    const {issues,tips,metrics,plans,notes}=out;
    const raw={...defaults,...input}, x={};
    const add=(...args)=>metrics.push(metric(...args));
    for (const {id,label,choices} of model.outer?outerFields:fields) {
      if (raw.ROUTE==='direct' && ['RATIO','GMIN','GMAX'].includes(id)) continue;
      const v=raw[id];
      if (v==null || (typeof v==='string' && !v.trim())) continue;
      if (choices) {
        if (!choices.some(c=>c[0]===v)) issues.push(label+'选项无效。');
        else x[id]=v;
        continue;
      }
      const num=typeof v==='number'||typeof v==='string'?Number(v):NaN;
      const zero=['TN','NN','PN','UN','ILIM','NPK','IPKLIM','TPEAK'].includes(id);
      if (!Number.isFinite(num) || num<0 || (!zero && num===0))
        issues.push(label+'应为'+(zero?'非负数':'正数')+'。');
      else if (num>1e15 || (num>0 && num<1e-15)) issues.push(label+'超出试算数值范围，请检查单位。');
      else if (['GMIN','GMAX','EDRIVE'].includes(id)&&num>100) issues.push(label+'不能超过 100%。');
      else x[id]=num;
    }
    if (x.GMIN>x.GMAX) issues.push('传动效率下限高于上限。');
    if (x.RATIO<=1) issues.push('减速比须大于 1，等速请选直驱。');
    if (x.IPKLIM<x.ILIM) issues.push('同一母线的短时限流小于连续限流，请核实口径。');
    if (issues.length) return out;
    let {TN:t,NN:n,PN:p,TPEAK:tk,NPK:nk,UN:u,ILIM:i}=x;
    if (t==null && n>0 && p!=null) t=p/(n*rpm);
    if (n==null && t>0 && p!=null) n=p/(t*rpm);
    if (p>0 && (t===0 || n===0)) issues.push('零转速或零转矩无法输出正机械功率，请核对连续工作点。');
    else if (t!=null && n!=null) {
      const calc=t*n*rpm;
      if (p!=null && Math.abs(calc-p)>0.005*Math.max(calc,p))
        issues.push('连续转矩和转速对应 '+fmt(calc)+' W，与填写的 '+fmt(p)+' W 不一致，已超出 0.5% 录入容差。');
      else {
        if (p!=null && Math.abs(calc-p)>1e-9*Math.max(calc,p))
          notes.push('三项连续指标差异在 0.5% 内，按转矩和转速统一计算功率。');
        p=calc;
      }
    } else if (t===0 || n===0) p=0;
    if (tk<t) issues.push('峰值转矩低于连续转矩，请核对是否来自同一负载轴。');
    if (issues.length) return out;
    if (p!=null) add('负载轴连续功率',fmt(p),'W','P = 2πnT / 60');
    if (t!=null) add('负载轴连续转矩',fmt(t,4),'N·m');
    if (n!=null) add('负载轴连续转速',fmt(n),'r/min');
    const pk=tk!=null && nk!=null ? tk*nk*rpm : null;
    if (pk!=null) add('峰值点机械功率',fmt(pk),'W','仅指指定峰值转矩和转速同时出现的工况');
    if (u!=null && i!=null) add('母线连续功率上限',fmt(u*i),'W','直流电压 × 连续电流上限');
    if (p>0 && u>0) add('理想连续电流下限',fmt(p/u,3),'A','忽略电机、驱动器和传动损耗');
    if (t==null && n==null && p==null && tk==null) {
      tips.push('先填负载轴转矩，或填写同一工作点的转速和机械功率。');
      return out;
    }
    if (t==null) tips.push('还缺连续转矩。给出负载轴转矩，或同时给出非零转速和机械功率，才能估算连续尺寸。');
    if (n==null) tips.push('补充连续转速可确定机械功率和电气频率。');
    if (t===0) tips.push('零转矩工作点不足以确定电机尺寸，请补充实际负载或峰值工况。');
    if (n===0 && t>0) tips.push('静止保持时轴功率为零，仍须校核保持电流和绕组温升。');
    if (tk>0 && nk==null) tips.push('补充峰值转矩发生时的轴速，才能核算对应功率。');
    if (tk==null && (nk!=null || x.TPK)) tips.push('请补充峰值转矩，尚未校核短时机械负荷。');
    if (tk>0 && !x.TPK) tips.push('请补充峰值持续时间，并核查重复周期和热积累。');
    if (u==null || i==null) tips.push('同时填写可用直流电压与连续母线限流，可筛查供电不足。');
    const route=x.ROUTE||'both';
    const shortage=(power,limit)=>power>0 && (u===0 || limit===0 || (u!=null && limit!=null && above(power,u*limit)));
    if (shortage(p,i)) issues.push('负载连续功率 '+fmt(p)+' W 已超过母线可供功率，改变减速比也无法弥补。');
    else if (t>0 && (u===0 || i===0)) issues.push('母线不能持续供能，请核实是否有独立保持机构。');
    if (shortage(pk,x.IPKLIM)) issues.push('指定峰值点机械功率超过母线短时供电能力。');
    if (route!=='gear') makePlan(false);
    if (route!=='direct') makePlan(true);
    notes.push('本轮针对三相径向磁通'+(model.outer?'外转子':'内转子')+'永磁同步电机的正向驱动。回馈、反拖与自锁需另建模型。');
    if (route!=='direct') notes.push('减速比 i = 电机轴速 / 负载轴速。电机轴转矩 = 负载转矩 / (i × 传动效率)。峰值沿用同一效率区间，转速未定时暂按正向运转。');
    notes.push(sizingNote(model));
    notes.push(model.selected?(model.selected.Q?'按绕组设置中的实际槽极组合核对电气频率。':'按已知总极数核对电气频率，槽数与绕组排布仍需确认。'):(model.outer?'槽极组合仅供比较电气频率，':'槽极参考样本 AJ001、AJ002 和 AS008，')+'按三相 q = 槽数 / (3 × 极数) 构想绕组。另行核对槽形、磁路及绕组参数。');
    return out;

    function makePlan(gear) {
      const r=gear?x.RATIO:1;
      const lo=gear?x.GMIN/100:1, hi=gear?x.GMAX/100:1;
      const valid=!!(lo && hi);
      const plan={title:gear?'永磁同步电机配减速器':'永磁同步电机直驱',
        subtitle:gear?('减速比 '+(r?fmt(r,3)+' ∶ 1':'待定')+' · 传动效率 '+(valid?span([x.GMIN,x.GMAX])+'%':'待定')):'电机与负载同轴 · 传动比 1 ∶ 1',
        status:need,metrics:[],checks:[],options:[]};
      plan.subtitle=(model.outer?'外转子':'内转子')+' · '+plan.subtitle;
      plans.push(plan);
      const m=(...args)=>plan.metrics.push(metric(...args));
      const check=(status,text)=>plan.checks.push({status,text});
      const shaftPower=p=>p==null?null:p===0?[0,0]:valid?[p/hi,p/lo]:null;
      const shaftTorque=(t,n)=>t==null || !valid || !r || (gear && n===0 && t>0)?null:[t/r/hi,t/r/lo];
      const ct=shaftTorque(t,n), pt=shaftTorque(tk,nk);
      const nm=r && n!=null?n*r:null, np=r && nk!=null?nk*r:null;
      if (gear && (!valid || !r)) check(need,'补齐减速比和传动效率上下限，才能给出电机侧转矩。');
      if (gear && (n===0 && t>0 || nk===0 && tk>0))
        check(need,'静止工况下的减速器转矩传递取决于静摩擦与自锁，未套用运转效率。');
      if (nm!=null) m('电机连续转速',fmt(nm),'r/min');
      if (ct) m('电机连续转矩',span(ct,3),'N·m');
      if (shaftPower(p)) m('电机连续轴功率',span(shaftPower(p),1),'W');
      if (gear && p>0 && valid) m('减速器连续损耗',span(shaftPower(p).map(power=>power-p),1),'W','依据传动效率区间');
      if (tk!=null) {
        if (pt) m('电机峰值转矩',span(pt,3),'N·m',x.TPK?'持续 '+fmt(x.TPK)+' s':'时长待补');
        if (np!=null) m('峰值时电机转速',fmt(np),'r/min');
        if (shaftPower(pk)) m('电机峰值点轴功率',span(shaftPower(pk),1),'W');
      }
      function budget(power,limit,label) {
        if (shortage(power,limit)) return check(fail,label+'机械功率超过母线供电上限。');
        const range=shaftPower(power);
        if (!range || !power || u==null || limit==null) return check(need,label+'母线功率校核缺少同工况数据或处于零功率点。');
        const max=u*limit;
        if (above(range[0],max)) return check(fail,label+'电机轴功率至少 '+fmt(range[0])+' W，超过母线 '+fmt(max)+' W。');
        const required=100*range[1]/max;
        if (above(range[1],max)) return check(maybe,label+'仅部分传动效率可行。即使电机和驱动无损，传动效率也需至少 '+fmt(power/max*100)+'%。');
        check(required>=100?maybe:ok,label+'功率预算要求电机与驱动器合计效率至少 '+fmt(required,2)+'%（按较高轴功率）。仍需校核损耗。');
      }
      if (t>0 && (u===0 || i===0) && !p && !(gear && n===0))
        check(fail,'电机输出正转矩需要定子电流，母线无持续供能能力。');
      else budget(p,i,'连续');
      if (tk>0) budget(pk,x.IPKLIM,'短时');
      if (p>0 && valid && x.EDRIVE && u>0) {
        const amps=shaftPower(p).map(v=>v*100/(x.EDRIVE*u));
        m('估计连续母线电流',span(amps,3),'A','电机及驱动器效率假设 '+fmt(x.EDRIVE)+'%');
        if (i!=null && above(amps[1],i)) check(above(amps[0],i)?fail:maybe,'在指定电驱效率下，'+(above(amps[0],i)?'全部':'部分')+'工况超出连续母线限流。');
      }
      model.checkCopper?.(plan,shaftPower(p),u!=null && i!=null?[u*i,u*i]:null);
      const speed=Math.max(nm||0,np||0);
      if (speed && x.NMAX) check(above(speed,x.NMAX)?fail:ok,'已知工作点最高电机轴速 '+fmt(speed)+' r/min，限值 '+fmt(x.NMAX)+' r/min。');
      else check(need,'电机轴机械限速仍需与工作转速核对。');
      size(ct,pt,m,check);
      const winding=model.selected?[[model.selected.Q,model.selected.POLES,'当前绕组']]:[[12,10,'分数槽集中绕组'],[36,4,'整数槽分布绕组']];
      if (!model.selected && speed && x.FMAX && above(speed*2/60,x.FMAX)) winding.push([24,2,'整数槽分布绕组']);
      let count=0;
      for (const [slots,poles,kind] of winding) {
        const f=speed*poles/120, reject=x.FMAX && above(f,x.FMAX);
        if (!reject) count++;
        const label=slots?slots+' 槽 '+poles+' 极 · '+kind+'，q = '+fmt(slots/(3*poles),2):poles+' 极 · 槽数或排布待确认';
        plan.options.push(label+
          (speed?'，已知最高基波 '+fmt(f)+' Hz':'，基波频率待定')+(reject?'，超频排除':''));
      }
      check(!speed || !x.FMAX?need:!count?fail:count===winding.length?ok:maybe,
        !speed || !x.FMAX?'需用工作转速与驱动器基波上限筛选槽极组合。':count+' / '+winding.length+' 组满足已知工作点的 '+fmt(x.FMAX)+' Hz 上限。');
      if (gear) check(need,'核对减速器连续和峰值输出转矩、回程间隙、润滑、效率曲线与安装空间。');
      check(need,'需按冷却与负载周期验证温升，按绕组、相电流、反电势和电感验证电压裕量及退磁风险。');
      plan.status=plan.checks.some(c=>c.status===fail)?fail:
        ct && t>0 && nm>0 && x.SHEAR && (!tk || pt && x.SHEARPK && x.TPK && np!=null)?maybe:need;
    }

    function size(ct,pt,m,check) {
      // D²L [mm³] = 2 T [N·m] × 10⁶ / (π τ [kPa]).
      const product=(range,stress)=>range && stress?2e6*range[1]/(Math.PI*stress):0;
      const a=product(ct,x.SHEAR), b=product(pt,x.SHEARPK), v=Math.max(a,b);
      if (!a) check(need,'连续转矩或连续切向应力不足，无法确定连续工况下的 D²L。');
      if (!v) return;
      const why=b>a?'峰值点控制尺寸':'连续点控制尺寸';
      m('所需 D²L',fmt(v/1000,2),'cm³',why+'，按电机转矩上端取值'+(!a?'，仅校核峰值':''));
      if (a) m('连续切向应力假设',fmt(x.SHEAR),'kPa');
      if (pt && pt[1]>0) {
        const peakStress=2e6*pt[1]/Math.PI/v;
        m('峰值所需切向应力',fmt(peakStress),'kPa',b?'短时假设上限 '+fmt(x.SHEARPK)+' kPa':'依连续尺寸反算');
        check(b && x.TPK?maybe:need,'峰值能力还取决于饱和、短时电流、脉冲时长和重复周期。');
      }
      if (workingSize(model,[v,v],x,(label,range,unit,note)=>m(label,span(range,4),unit,note),check)) return;
      const max=x.DRMAX, length=x.LFEMAX;
      const auto=ratio=>{
        const d=Math.cbrt(v/ratio),step=2*10**(Math.floor(Math.log10(d))-1);
        return +(Math.round(d/step)*step).toPrecision(10);
      };
      const ds=new Set([x.DR1 || auto(1.3),x.DR2 || auto(0.4)]);
      const fits=d=>(!max || !above(d,max)) && (!length || !above(v/d/d,length));
      if (![...ds].some(fits)) {
        const extra=max || Math.sqrt(v/length);
        if (fits(extra)) ds.add(extra);
      }
      let count=0;
      for (const d of ds) {
        const l=v/d/d, within=fits(d);
        if (within) count++;
        const reason=max && above(d,max)?'转子超过直径上限':'叠长超过允许值';
        m('转子 Ø'+fmt(d,3)+' mm · 有效叠长',fmt(l,2),'mm',within?'长径比 '+fmt(l/d,3):'排除，'+reason);
      }
      const constrained=!!(max || length);
      check(!count?fail:constrained?maybe:need,!count?
        '给定切向应力与转矩上端要求下，转子直径和叠长上限不能同时满足。':
        constrained?count+' 组主尺寸满足已填边界，仍需检查机壳与轴向总长。':'主尺寸尚未受转子直径或有效叠长上限约束。');
    }
  }
  root.MWDesign={fields,outerFields,defaults,example,solve,workingSize,sizingNote};
  if (typeof module!=='undefined' && module.exports) module.exports=root.MWDesign;
})(globalThis);
