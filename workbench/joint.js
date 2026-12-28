// SPDX-License-Identifier: GPL-3.0-only
/* Motor Master 0.3 — bound consistency on a single motor.
 * All constraints are reversible. Prior samples, model predictions and unconfirmed
 * candidates do not enter the domains. Each call owns its boxes and proof log. */
(function install(root) {
  'use strict';
  const phys=root.MMInterval || (typeof require==='function' && require('./interval.js'));
  const {fields,positive}=phys;
  const finite=Number.isFinite;
  const ids=s=>s.split(' ').filter(Boolean);
  const set=s=>new Set(ids(s));
  const count=set('POLES PP Q M IM_Q2 X_IM_BARS NWIRE NC BRANCH ST_ZR SR_NS SR_NR SY_BAR LAYERS DC_SEG AX_N ST_MICRO');
  const proportion=set('ETAN PFN ETA PF ETADRV ETASYS PROD_N PROD IM_S IM_SN_RATED ETAG SPLIT');
  const ignored=set('T_MAX POUT_MAX PN_MAX TN_MAX');
  const name=id=>fields[id]?.label||id;
  const number=x=>typeof x==='number'?{lo:x,hi:x}:x;
  const valid=x=>x&&finite(x.lo)&&finite(x.hi)&&x.lo<=x.hi;
  const copy=x=>valid(x)?{lo:x.lo,hi:x.hi}:null;
  const step=id=>id==='POLES'?2:count.has(id)?1:0;
  const initial=id=>({lo:step(id)||(id==='TEMP'?-273.15:0),hi:id==='AX_N'?2:proportion.has(id)?1:Infinity});
  const eps=(a,b)=>Math.max(1e-9,Math.abs(a),Math.abs(b))*2e-12;
  const close=(a,b)=>a===b||(finite(a)&&finite(b)&&Math.abs(a-b)<=eps(a,b));
  const diff=(a,b)=>!a||!b||!close(a.lo,b.lo)||!close(a.hi,b.hi);
  const endpoint=(x,k,up)=> {
    if(!k||!finite(x))return x;
    const t=x/k,n=Math.round(t);
    return (close(t,n)?n:up?Math.ceil(t):Math.floor(t))*k;
  };
  const times=(a,b)=>a===0||b===0?0:a*b;
  const product=(a,b)=>({lo:times(a.lo,b.lo),hi:times(a.hi,b.hi)});
  const inv=(a,b)=>({
    lo:b.hi>0?a.lo/b.hi:0,
    hi:b.lo>0?a.hi/b.lo:Infinity
  });
  const complement=x=>({lo:1-x.hi,hi:1-x.lo});
  const speed=2*Math.PI/60;
  const one={lo:1,hi:1};
  const show=x=>Number(x.toPrecision(7)).toString();
  const compact=x=>x.lo===x.hi?show(x.lo):'['+show(x.lo)+', '+show(x.hi)+']';

  // The old envelope is used ONLY as a before/after reference. Recomputing from
  // observations avoids stale conclusions after an input is removed.
  function baseline(known,core) {
    const before=Object.create(null);
    for(const [id,x] of Object.entries(known))before[id]=copy(x);
    function accept(p) {
      if(!valid(p)||p.source!=='公式'||ignored.has(p.id))return;
      const old=before[p.id];
      if(!old)before[p.id]=copy(p);
      else if(p.lo<=old.hi&&p.hi>=old.lo)before[p.id]={lo:Math.max(old.lo,p.lo),hi:Math.min(old.hi,p.hi)};
    }
    for(const r of Object.values(core?.byId||{}))for(const p of r.nodes||[])accept(p);
    for(const p of core?.paths||[])accept(p);
    return before;
  }
  // A box is immutable between branch splits: narrowing replaces an entire interval.
  function box(domains,trace) {
    return {x:Object.assign(Object.create(null),domains),trace,iteration:0,steps:[],conflict:null,
      rules:Object.create(null),dirty:false,limited:false,clipped:false,active:false};
  }
  function contract(b,id,range,r,note=''){
    if(b.conflict)return;
    const old=b.x[id]||initial(id);
    if(Number.isNaN(range.lo)||Number.isNaN(range.hi)||range.lo===Infinity){
      b.limited=true;return;
    }
    const k=step(id);
    let lo=Math.max(old.lo,range.lo),hi=Math.min(old.hi,range.hi);
    if(lo>hi&&close(lo,hi)){
      if(range.lo>old.hi)lo=old.hi;
      else hi=old.lo;
    }
    lo=endpoint(lo,k,true);hi=endpoint(hi,k,false);
    const open=(positive.has(id)&&hi<=0)||(id==='SPLIT'&&lo>=1)||(id==='TEMP'&&hi<=-273.15);
    if(lo>hi||open){
      const why=k?'范围内没有满足约束的'+(k===2?'正偶数':'正整数')+'。':
        open?'取值超出物理适用域。':'原区间与反算结果无交集。';
      b.conflict={id,rule:r.rule,formula:r.formula,inputs:r.ids.filter(x=>x!==id),before:copy(old),
        proposed:copy(range),note:name(id)+'无法同时满足 '+r.formula+'。'+why};
      return;
    }
    const next={lo,hi};
    if(!diff(old,next))return;
    b.x[id]=next;b.dirty=true;
    if(!b.trace)return;
    (b.rules[id]??=new Set()).add(r.rule);
    if(!valid(next))return;
    if(b.steps.length>=240){b.clipped=true;return;}
    b.steps.push({id,iteration:b.iteration,before:copy(old),after:copy(next),rule:r.rule,
      formula:r.formula,inputs:r.ids.filter(x=>x!==id),note:note||r.note});
  }
  // Nonnegative product z = k × x1 × ... × xn. An interval containing zero
  // supplies a possible finite lower bound, never a fabricated finite upper bound.
  function multiply(b,r){
    const [z,...vars]=r.ids, x=b.x, k=r.k;
    let a={lo:k,hi:k};
    for(const id of vars)a=product(a,r.flip===id?complement(x[id]):x[id]);
    contract(b,z,a,r);
    for(const id of vars) {
      let d={lo:k,hi:k};
      for(const j of vars)if(j!==id)d=product(d,r.flip===j?complement(x[j]):x[j]);
      const q=inv(x[z],d);
      contract(b,id,r.flip===id?complement(q):q,r);
    }
  }
  // z = a + k × b, or z = a + b + c if all coefficients are 1.
  function plus(b,r) {
    const x=b.x,[z,...vars]=r.ids;
    const sum=skip=>{
      let lo=0,hi=0;
      for(const id of vars)if(id!==skip){
        const c=id===vars[1]?r.k:1;
        lo+=x[id].lo*c;hi+=x[id].hi*c;
      }
      return {lo,hi};
    };
    contract(b,z,sum(null),r);
    for(const id of vars){
      const rem=sum(id),k=id===vars[1]?r.k:1;
      contract(b,id,{lo:(x[z].lo-rem.hi)/k,hi:(x[z].hi-rem.lo)/k},r);
    }
  }
  function square(b,r){
    const [z,a,y]=r.ids,x=b.x,ks={lo:r.k,hi:r.k};
    const aa=product(x[a],ks),yy=product(x[y],x[y]);
    contract(b,z,product(aa,yy),r);
    contract(b,a,inv(x[z],product(ks,yy)),r);
    const q=inv(x[z],aa);
    contract(b,y,{lo:Math.sqrt(q.lo),hi:Math.sqrt(q.hi)},r);
  }
  function lessEqual(b,r){
    const [a,c]=r.ids;
    contract(b,a,{lo:0,hi:b.x[c].hi},r);
    contract(b,c,{lo:b.x[a].lo,hi:Infinity},r);
  }
  function disk(b,r) {
    const {AX_RO:o,AX_RI:i}=b.x;
    const ring=phys.annulus(o,i);
    if(!ring){
      // A zero-width annulus is excluded, including the case where the
      // endpoints coincide. No division by an uncertain ring width.
      b.conflict={id:'AX_RO',inputs:['AX_RI'],rule:r.rule,formula:'AX_RO > AX_RI',
        before:copy(o),proposed:null,note:'轴向电机有效外半径必须大于有效内半径。'};
      return;
    }
    contract(b,'AX_RO',{lo:i.lo,hi:Infinity},r);
    contract(b,'AX_RI',{lo:0,hi:o.hi},r);
    contract(b,'AX_AREA',ring.area,r);
    contract(b,'AX_RM',ring.arm,r);
  }
  function diskTorque(b,r) {
    const x=b.x;
    const ring=phys.annulus(x.AX_RO,x.AX_RI);
    if(!ring)return;
    const moment=product(ring.moment,x.AX_N);
    contract(b,'TEM',product(moment,x.AX_SIG),r);
    contract(b,'AX_SIG',inv(x.TEM,moment),r);
  }
  function compile(obs,kind,geo,ratedBus){
    const rules=[];
    const has=id=>Object.hasOwn(obs,id);
    const any=s=>ids(s).some(has);
    const im=kind==='im3'||kind==='im1', sync=['syn','pmsm','bldc','axial'].includes(kind);
    const note='同一测量边界、正向稳态电动。';
    function add(fn,rule,formula,vars,k=1,why=note,flip=null){
      rules.push({fn,rule,formula,ids:ids(vars),k,flip,note:why});
    }
    const mul=(...args)=>add(multiply,...args);
    const same=(id,val,why)=>add((b,r)=>contract(b,id,{lo:val,hi:val},r),'TYPE.'+id,id+' = '+val,id,1,why);
    if(kind!=='dc'&&any('LPH TAUE RPH'))
      mul('PHASE.RL','LPH = TAUE × RPH','LPH TAUE RPH',1,'同一绕组、同一接线的单相线性 RL 模型。');
    if(kind==='linear'){
      const motion='同一工作点、正向直线运动，等效阻力包含外力和摩擦。';
      if(any('LN_POWER LN_FORCE LN_FA LN_ACC LN_MASS LN_LOAD LN_V LN_KF IKT ETASYS')){
        mul('LN.POWER','LN_POWER = LN_FORCE × LN_V','LN_POWER LN_FORCE LN_V',1,motion);
        mul('LN.ACC','LN_FA = LN_MASS × LN_ACC','LN_FA LN_MASS LN_ACC',1,motion);
        add(plus,'LN.LOAD','LN_FORCE = LN_FA + LN_LOAD','LN_FORCE LN_FA LN_LOAD',1,motion);
        mul('LN.KF','LN_FORCE = LN_KF × IKT','LN_FORCE LN_KF IKT',1,'电机电流按推力常数的定义取值，不能代入母线电流。');
        if(has('LN_PEAK'))add(lessEqual,'LN.MAX','LN_FORCE ≤ LN_PEAK','LN_FORCE LN_PEAK',1,'工作点推力受峰值能力约束。');
      }
      if(has('LN_CONT')&&has('LN_PEAK'))add(lessEqual,'LN.CONT','LN_CONT ≤ LN_PEAK','LN_CONT LN_PEAK',1,'连续推力不得高于峰值推力。');
      if(any('UDC IDC PDC ETASYS')){
        mul('BUS','PDC = UDC × IDC','PDC UDC IDC',1,'直流母线同一端口。');
        mul('LN.SYSTEM','LN_POWER = PDC × ETASYS','LN_POWER PDC ETASYS',1,'同一功率边界，忽略短时储能释放。');
      }
      return rules;
    }
    if((kind==='axial'||kind==='bldc')&&any('KT IKT TEM AX_SIG'))
      mul('PM.KT','TEM = KT × IKT','TEM KT IKT',1,'电磁转矩对应与 Kt 口径一致的电机电流，尚未扣除机械损耗。');
    // Non-PM profiles have already had these observations removed by admissible().
    if(any('SY_KELL EMF_LL EMF_N'))
      mul('PM.EMF','EMF_LL = SY_KELL × EMF_N / 1000','EMF_LL SY_KELL EMF_N',1/1000,
        '同一开路测试的线间基波有效值与机械转速。Ke 使用 V/(kr/min)，机械转速用 r/min。');
    if(kind==='bldc'){
      // Only the apparent ratio from this test is reversible. A manufacturer's
      // Kv times a supply voltage remains a conditional estimate in interval.js.
      if(any('U0 I0 P0DC N0 KV0')){
        mul('BLDC.NOLOAD','P0DC = U0 × I0','P0DC U0 I0',1,'同一次空载试验的稳态直流母线输入功率，含驱动器损耗。');
        mul('BLDC.TEST','N0 = KV0 × U0','N0 KV0 U0',1,'仅限同一空载试验的表观转速常数，与厂家标称 Kv 分开记录。');
      }
      if(has('BV_MAX'))for(const id of ['BV_RATED','UDC','U0']){
        // Check a voltage inferred later (e.g. P0DC/I0) too, but do not
        // manufacture a 0..maximum observation for an unused supply port.
        add((b,r)=>{
          if(b.x[id].lo>0||finite(b.x[id].hi))lessEqual(b,r);
        },'BLDC.MAX.'+id,id+' ≤ BV_MAX',id+' BV_MAX',1,'同一母线端口，检查允许的最高电压。');
      }
    }
    const ac0=phys.noLoadAC(kind,obs.M);
    if(ac0&&any('AC_S0 AC_U0 I0'))
      mul('AC.NOLOAD','AC_S0 = '+(ac0.term?'√3 × ':'')+'AC_U0 × I0','AC_S0 AC_U0 I0',ac0.factor,ac0.note);
    if(kind==='dc'&&any('DC_P0 DC_U0 I0'))
      mul('DC.NOLOAD','DC_P0 = DC_U0 × I0','DC_P0 DC_U0 I0',1,'同一空载工况的电枢端直流输入，未计独立励磁或驱动器损耗。');
    if(kind==='dc'&&any('DC_KT DC_IA TEM'))
      mul('DC.KT','TEM = DC_KT × DC_IA','TEM DC_KT DC_IA',1,'限同一励磁水平的电枢电流，电磁转矩未扣机械损耗。');
    if(kind==='axial'&&has('AX_RO')&&has('AX_RI')){
      add(disk,'AX.RING','Ro > Ri，A = π (Ro² − Ri²)，Rm = ⅔ (Ro³ − Ri³) / (Ro² − Ri²)',
        'AX_RO AX_RI AX_AREA AX_RM',1,'有效环带半径按 mm 输入，面积换算为 m²。');
      if(has('AX_N'))add(diskTorque,'AX.TEM','TEM = (2π/3) × AX_N × AX_SIG × (Ro³ − Ri³) × 10⁻⁹',
        'TEM AX_N AX_SIG AX_RO AX_RI',1,'以 mm 输入有效半径，假设每个工作面的切向应力均相同且均匀。');
    }
    const phases=im?(kind==='im3'?3:1):(['syn','pmsm','axial'].includes(kind)&&obs.M?.lo===3&&obs.M.hi===3?3:null);
    if(im&&Object.keys(obs).length)same('M',phases,'按所选异步电机类型限定供电相数。');
    const rated=any('PN NN TN UN INOM ETAN PFN PIN_N SAPP_N PROD_N FN NS_N IM_SN_RATED IM_F2_N LOADR');
    const running=any('N W T POUT PIN ETA PF UL IL SAPP PROD PLOSS F NS IM_S IM_F2 UDC IDC PDC DC_UA DC_IA DC_PA ETASYS ETADRV LOADR');
    for(const rate of [true,false]){
      if(rate?!rated:!running)continue;
      const [po,n,t,u,i,e,pf,pi,s,pr,f,ns,sl,f2]=rate?
        ids('PN NN TN UN INOM ETAN PFN PIN_N SAPP_N PROD_N FN NS_N IM_SN_RATED IM_F2_N'):
        ids('POUT N T UL IL ETA PF PIN SAPP PROD F NS IM_S IM_F2');
      const prefix=rate?'N.':'RUN.';
      const why=rate?'同一额定行、同一接法，使用电机轴端功率。':note;
      mul(prefix+'SHAFT',po+' = 2π × '+n+' × '+t+' / 60',[po,n,t].join(' '),speed,why);
      mul(prefix+'EFF',po+' = '+pi+' × '+e,[po,pi,e].join(' '),1,
        rate&&kind==='bldc'?'同一额定工作点的母线输入功率与轴功率，系统效率含驱动器损耗。':why);
      if(rate&&ratedBus)mul('BLDC.RATED','PIN_N = BV_RATED × INOM','PIN_N BV_RATED INOM',1,
        '仅用于已确认的额定直流母线电流和同一额定点的母线电压。');
      if(phases){
        const three=phases===3;
        mul(prefix+'AC',s+' = '+(three?'√3 × ':'')+u+' × '+i,[s,u,i].join(' '),three?Math.sqrt(3):1,
          three?'平衡三相，线电压及线电流有效值。':'单相电机端电压与电流有效值。');
        mul(prefix+'ACTIVE',pi+' = '+s+' × '+pf,[pi,s,pf].join(' '),1,'单一交流供电端，功率因数为总功率因数。');
        mul(prefix+'PROD',pr+' = '+pf+' × '+e,[pr,pf,e].join(' '),1,'效率与功率因数均不大于 1，只给出满足乘积的必要范围。');
        mul(prefix+'TOTAL',po+' = '+s+' × '+pr,[po,s,pr].join(' '),1,why);
      }else if(rate&&kind==='dc')mul('N.DC','PIN_N = UN × INOM','PIN_N UN INOM',1,'限稳态直流、单一供电端，独立励磁须另计。');
      if((im||sync)&&(!has(f)||obs[f].hi>0)){
        mul(prefix+'SYN',f+' = '+ns+' × PP / 60',[f,ns,'PP'].join(' '),1/60,'电机端基波频率与同步速，极对数取正整数。');
        if(im){
          mul(prefix+'SLIP',n+' = '+ns+' × (1 − '+sl+')',[n,ns,sl].join(' '),1,
            '正向电动模式，轴速不高于同步速。转差率在 0 与 1 之间。',sl);
          mul(prefix+'ROTOR',f2+' = '+f+' × '+sl,[f2,f,sl].join(' '),1,'仅指正向基波转子频率。');
        }else if(!has(n)||obs[n].hi>0||has(f)){
          mul(prefix+'LOCK',n+' = '+ns,[n,ns].join(' '),1,'限电机端电气基波与机械转子同步运行。');
        }
      }
    }
    if(kind!=='step'&&(rated||running||any('POLES PP POLEPITCH QSLOT')))
      mul('PAIR','POLES = 2 × PP','POLES PP',2,'磁极总数须为正偶数，极对数须为正整数。');
    if(has('LOADR')||(rated&&running))mul('LOAD','POUT = PN × LOADR','POUT PN LOADR',1,'仅连接同一台电机的运行与额定轴功率，不将实测速度作为额定速度。');
    if(running){
      mul('RUN.W','W = 2π × N / 60','W N',speed);
      add(plus,'RUN.BALANCE','PIN = POUT + PLOSS','PIN POUT PLOSS');
      mul('RUN.LOSS','PLOSS = PIN × (1 − ETA)','PLOSS PIN ETA',1,note,'ETA');
      if(any('PDC UDC IDC ETADRV ETASYS')){
        const dc='单一供能路径、稳态直流，系统效率包含驱动器。';
        mul('BUS','PDC = UDC × IDC','PDC UDC IDC',1,dc);
        mul('DRIVE','PIN = PDC × ETADRV','PIN PDC ETADRV',1,dc);
        mul('SYSTEM','POUT = PDC × ETASYS','POUT PDC ETASYS',1,dc);
        mul('CASCADE','ETASYS = ETADRV × ETA','ETASYS ETADRV ETA',1,dc);
      }
      if(kind==='dc'&&any('DC_UA DC_IA DC_PA')){
        mul('ARMATURE','DC_PA = DC_UA × DC_IA','DC_PA DC_UA DC_IA',1,'电枢功率不含独立励磁，不等同总输入。');
        add((b,r)=>{
          contract(b,'POUT',{lo:0,hi:b.x.DC_PA.hi},r);
          contract(b,'DC_PA',{lo:b.x.POUT.lo,hi:Infinity},r);
        },'ARMATURE.BOUND','POUT ≤ DC_PA','POUT DC_PA',1,'稳态直流电动，轴端功率不超过电枢供能。');
      }
    }
    if(geo&&any('DI DR DRI GAP DS DAVG SPLIT POLEPITCH SLOTPITCH')){
      const {large:x,small:y,pitch:d,note}=geo;
      add(plus,'GEOM.GAP',x+' = '+y+' + 2 × GAP',x+' '+y+' GAP',2,note);
      add(plus,'GEOM.MID','DAVG = '+y+' + GAP','DAVG '+y+' GAP',1,note);
      add(plus,'GEOM.BORE',x+' = DAVG + GAP',x+' DAVG GAP',1,note);
      if(!geo.outer)mul('GEOM.SPLIT','DI = DS × SPLIT','DI DS SPLIT',1,note);
      if(im||sync){
        mul('GEOM.SLOT',d+' = Q × SLOTPITCH / π',d+' Q SLOTPITCH',1/Math.PI,note);
        mul('GEOM.POLE',d+' = POLES × POLEPITCH / π',d+' POLES POLEPITCH',1/Math.PI,note);
      }
    }
    if((kind==='im3'||sync)&&any('Q QSLOT SLOTPITCH')){
      mul('WIND.SLOTS','Q = POLES × M × QSLOT','Q POLES M QSLOT',1,'仅限对称交流绕组，每极每相槽数可以是分数。');
    }
    if(any('RATIO ETAG NLOAD TLOAD JLOAD JREF')){
      mul('GEAR.SPEED','N = RATIO × NLOAD','N RATIO NLOAD');
      mul('GEAR.TORQUE','TLOAD = T × RATIO × ETAG','TLOAD T RATIO ETAG');
      add(square,'GEAR.J','JLOAD = JREF × RATIO²','JLOAD JREF RATIO');
    }
    if(any('JTOT J JTR JREF JLOAD TACC ACC MROT RGYR EK')){
      add(plus,'INERTIA.SUM','JTOT = J + JTR + JREF','JTOT J JTR JREF');
      add(square,'INERTIA.R','J = MROT × RGYR² × 10⁻⁶','J MROT RGYR',1e-6,'回转半径为毫米，转动惯量为 kg·m²。');
      mul('INERTIA.T','TACC = JTOT × ACC','TACC JTOT ACC',1,'仅净加速转矩，未含负载和摩擦转矩。');
      add(square,'INERTIA.E','EK = ½ × J × W²','EK J W',0.5);
    }
    if(any('NWIRE DWIRE ACOND IP_WIRE JCU')){
      add(square,'WIRE.A','ACOND = π × NWIRE × DWIRE² / 4','ACOND NWIRE DWIRE',Math.PI/4,'相同圆形裸导体并绕，直径为毫米。');
      mul('WIRE.I','IP_WIRE = ACOND × JCU','IP_WIRE ACOND JCU');
    }
    return rules;
  }
  function iterate(b,rules,limit){
    for(let i=1;i<=limit;i++){
      b.iteration=i;b.dirty=false;
      for(const r of rules){
        r.fn(b,r);
        if(b.conflict)return;
      }
      if(!b.dirty)return;
    }
    b.limited=true;
  }
  function optionsFor(id,d,limit=48){
    const k=step(id);
    if(!k||!valid(d)||!Number.isSafeInteger(d.hi))return null;
    const size=(d.hi-d.lo)/k+1;
    if(size>limit||size<1)return null;
    return Array.from({length:size},(_,i)=>d.lo+i*k);
  }
  // Branches are exhaustive on the selected axes. No partial list of successful
  // branches is ever substituted for a domain whose untested part may be feasible.
  function branch(b,rules,options,tips) {
    const report={boxes:1,survivors:1,excluded:[],choices:{},segments:{},axes:[],extraIterations:0};
    const candidates=[];
    for(const [id,d] of Object.entries(b.x)){
      if(!step(id)||id==='PP'||!valid(d)||d.lo===d.hi||!rules.some(r=>r.ids.includes(id)))continue;
      const choices=optionsFor(id,d,32);
      if(choices)candidates.push({id,choices});
      else tips.add(name(id)+'范围较宽，未逐一检验所有整数值。');
    }
    if(options.fast||b.conflict||b.limited){
      if(options.fast&&candidates.length)tips.add('快速模式仅传播区间，不逐项展开离散组合。');
      return report;
    }
    candidates.sort((a,c)=>a.choices.length-c.choices.length);
    let count=1;
    const axes=[];
    for(const item of candidates){
      if(count*item.choices.length>48){tips.add('未展开全部离散组合，保留未经排除的区间。');continue;}
      axes.push({id:item.id,segments:item.choices.map(x=>({lo:x,hi:x}))});
      count*=item.choices.length;
    }
    // Optional exhaustive real subdivisions; both endpoints are retained at each cut.
    const pieces=Number.isInteger(options.splits)?Math.max(1,Math.min(options.splits,8)):1;
    if(pieces>1&&count*pieces<=48){
      const id=['ETAN','PFN','ETA','PF','IM_S','IM_SN_RATED','RATIO','NN','DI'].find(id=>{
        const v=b.x[id];return valid(v)&&v.hi>v.lo&&(v.lo>0||v.hi!==1);
      });
      if(id){
        const v=b.x[id],cut=i=>i===pieces?v.hi:v.lo+(v.hi-v.lo)*(i/pieces);
        axes.push({id,segments:Array.from({length:pieces},(_,j)=>({lo:cut(j),hi:cut(j+1)}))});
        count*=pieces;
      }
    }
    if(!axes.length)return report;
    report.boxes=count;report.axes=axes.map(a=>a.id);
    const survivors=[];
    function expand(i,limits){
      if(i<axes.length){
        const {id,segments}=axes[i];
        for(const s of segments)expand(i+1,{...limits,[id]:s});
        return;
      }
      const trial=box({...b.x,...limits},false);
      iterate(trial,rules,40);
      report.extraIterations+=trial.iteration;
      if(trial.conflict){
        report.excluded.push({limits,...trial.conflict});
      }else{
        if(trial.limited)b.limited=true;
        survivors.push(trial.x);
      }
    }
    expand(0,{});
    report.survivors=survivors.length;
    // Keep the pairings. Separate projections lose which pole count belongs to each stator.
    if (survivors.length && survivors.every(s=>valid(s.Q)&&valid(s.POLES)&&s.Q.lo===s.Q.hi&&s.POLES.lo===s.POLES.hi)) {
      report.slotPairs=Array.from(new Map(survivors.map(s=>[s.Q.lo+'/'+s.POLES.lo,{Q:s.Q.lo,POLES:s.POLES.lo}])).values());
    }
    const formula='保留 '+survivors.length+' / '+count+' 个分支的包络';
    const r={rule:'DOMAIN.UNION',formula,ids:report.axes,note:'只排除已证明不相容的分支。连续区间取并集的外包络，离散量另列保留值。'};
    if(!survivors.length){
      b.conflict={id:report.axes[0],rule:r.rule,formula,inputs:report.axes,before:copy(b.x[report.axes[0]]),proposed:null,
        note:'所有 '+count+' 个分支均与至少一条约束矛盾。请检查离散参数及工况。'};
      return report;
    }
    b.iteration++;
    for(const id of Object.keys(b.x)){
      const parts=survivors.map(s=>s[id]);
      const union={lo:Math.min(...parts.map(d=>d.lo)),hi:Math.max(...parts.map(d=>d.hi))};
      contract(b,id,union,r);
      // Preserve gaps in continuous projections, such as distinct synchronous
      // speeds from two surviving pole counts. Never average those speeds.
      if(!step(id)&&valid(union)&&parts.length>1){
        const merged=[];
        for(const part of parts.sort((x,y)=>x.lo-y.lo)){
          const prev=merged.at(-1);
          if(!prev||part.lo>prev.hi&&!close(part.lo,prev.hi))merged.push(copy(part));
          else prev.hi=Math.max(prev.hi,part.hi);
        }
        if(merged.length>1){
          report.segments[id]=merged;
          (b.rules[id]??=new Set()).add(r.rule);
          if(b.trace)b.steps.push({id,iteration:b.iteration,rule:r.rule,formula,inputs:r.ids.filter(x=>x!==id),
            before:copy(union),after:copy(union),note:'保留互不相连的区间 '+merged.map(compact).join('、')+'。'});
        }
      }
      const original=optionsFor(id,union,256);
      if(!original)continue;
      const remaining=original.filter(x=>parts.some(d=>x>=d.lo&&x<=d.hi));
      report.choices[id]=remaining;
      if(remaining.length!==original.length){
        (b.rules[id]??=new Set()).add(r.rule);
        if(b.trace)b.steps.push({id,iteration:b.iteration,rule:r.rule,formula,inputs:r.ids.filter(x=>x!==id),
          before:copy(union),after:copy(union),note:'保留离散值 '+remaining.join('、')+'，中间缺失的整数不能使用。'});
      }
    }
    return report;
  }
  function solve(known={},kind='unknown',core=null,options={}) {
    options=options||{};
    const obs=Object.create(null),tips=new Set(),issues=[];
    const structure={rotor:options.rotor??core?.rotor};
    for(const [id,value]of Object.entries(phys.admissible(known,kind,false,structure)||{})){
      if(ignored.has(id)||(!Object.hasOwn(fields,id)&&!count.has(id))||typeof value==='string'||value==null)continue;
      const x=number(value);
      if(!valid(x)){issues.push(name(id)+'须提供有限、顺序正确的端点。');continue;}
      obs[id]=copy(x);
    }
    const ratedBus=kind==='bldc'&&known?.BIR_KIND==='bus';
    const before=baseline(obs,core),rules=compile(obs,kind,phys.radialGeometry(kind,structure),ratedBus);
    const b=box({},true);
    for(const r of rules)for(const id of r.ids)b.x[id]??=initial(id);
    for(const [id,d]of Object.entries(obs)){
      const r={rule:'INPUT.'+id,ids:[id],formula:id+' ∈ '+compact(d),note:'按输入端点、物理边界及整数条件初始化。'};
      b.x[id]=initial(id);
      contract(b,id,d,r);
      if(!diff(b.x[id],d)){
        if(b.steps.at(-1)?.rule===r.rule)b.steps.pop();
        delete b.rules[id];
      }
      if(b.conflict)break;
    }
    if(!b.conflict&&!issues.length)iterate(b,rules,options.fast?16:64);
    const result=branch(b,rules,options,tips);
    const conflicts=b.conflict?[b.conflict]:[];
    if(b.conflict)issues.push(b.conflict.note);
    if(b.clipped)tips.add('步骤较多，仅记录前 240 条区间收缩。');
    if(b.limited)tips.add('收缩达到迭代或数值限制。保留当前外包络，不代表已求得全部可行解。');
    const bad=!!b.conflict||issues.length>0;
    const ranges={},changes=[];
    if(!bad)for(const [id,x] of Object.entries(b.x)){
      if(!valid(x))continue;
      const old=before[id]||null;
      if(!old&&!obs[id]&&!diff(x,initial(id)))continue;
      const discrete=result.choices[id]||optionsFor(id,x);
      const holes=discrete&&discrete.length<(x.hi-x.lo)/step(id)+1;
      const changed=Boolean(!old||holes||result.segments[id]||(x.lo>old.lo&&!close(x.lo,old.lo))||(x.hi<old.hi&&!close(x.hi,old.hi)));
      const item={id,lo:x.lo,hi:x.hi,before:copy(old),changed,rules:[...(b.rules[id]||[])]};
      if(discrete)item.discrete=discrete;
      if(result.segments[id])item.segments=result.segments[id];
      if(positive.has(id)&&x.lo===0)tips.add('正值变量的零下限是趋近边界，不表示零本身可以代入。');
      if(id==='SPLIT'&&x.hi===1)tips.add('定子内外径比必须小于 1，端点 1 仅表示极限。');
      ranges[id]=item;
      if(changed)changes.push(item);
    }
    const useful=b.steps.some(s=>!s.rule.startsWith('TYPE.')&&!s.rule.startsWith('INPUT.'))||
      rules.some(r=>r.ids.length>1&&r.ids.every(id=>valid(b.x[id])&&obs[id]));
    const status=bad?'infeasible':b.limited?'limited':useful?'converged':'insufficient';
    if(status==='insufficient')tips.add('当前独立条件不足。'+({
      linear:'补充同一工作点的推力、直线速度或移动质量、加速度及等效阻力。',
      axial:'补充有效内外半径及平均切向应力，或同一工况的转速和轴转矩。',
      bldc:'Kv 估算的理想空载转速不参与联合约束。可补充同一端口的电压与电流，或相电阻和相电感。',
      dc:'补充电枢电压和电流，或转速和轴转矩。',
      step:'补充实际工作点的转速、轴转矩和电源信息。'
    }[kind]||'补充同一工况下的频率、轴速、输入功率或几何尺寸。'));
    if(!bad&&Object.keys(result.segments).length)tips.add('离散分支产生不连续区间，外包络中间存在不可取值，详见分支步骤。');
    if(!bad&&['im3','im1'].includes(kind)&&[ranges.IM_S,ranges.IM_SN_RATED].some(x=>x?.hi===0))tips.add('零转差是理想空载极限，带载时请核对轴速取整和频率。');
    if(!bad)tips.add('联合范围是必要条件的外包络。各字段不能任意组合，区间收敛不等于已证明存在唯一解。');
    if(bad)tips.add('按当前输入与工况假设未找到一致区间。请核对误差范围、接法及额定与实测边界。');
    return {status,converged:status==='converged',feasible:bad?false:null,iterations:b.iteration,
      boxes:result.boxes,survivors:bad?0:result.survivors,excluded:result.excluded,axes:result.axes,slotPairs:bad?[]:result.slotPairs||[],
      branchIterations:result.extraIterations,ranges,changes,steps:b.steps,issues,tips:[...tips],conflicts};
  }
  const api={solve};
  root.MMJoint=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
