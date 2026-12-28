// SPDX-License-Identifier: GPL-3.0-only
/* MMInterval — 闭区间正反算。每次调用从当前输入重新建图，候选和界限仅作末端证据。 */
(function install(root) {
  'use strict';
  const base = root.MWPhysics || (typeof require === 'function' && require('./physics.js'));
  if (!base) throw new Error('请先载入 physics.js');
  const limits = root.MMLimits || (typeof require === 'function' && require('./limits.js'));
  const profiles = root.MMProfiles || (typeof require === 'function' && require('./profiles.js'));
  const fields={...base.fields,...profiles.fields}, {calculators,radialGeometry}=base;
  fields.ETASYS={...fields.ETASYS,label:'直流至机械效率'};
  const list=s=>s.split(' ').filter(Boolean);
  const set=s=>new Set(list(s));
  const label=id=>fields[id].label;
  const ratio=set('ETA ETAN PF PFN ETADRV ETASYS ETAG IM_S IM_SN_RATED PROD PROD_N');
  const integral=set('POLES PP M Q IM_Q2 NWIRE AX_N ST_MICRO');
  const positive=set('PN NN TN UN INOM FN ETAN PFN PIN_N SAPP_N PROD_N NS NS_N DI DR DRI DS GAP DAVG SPLIT DOUT LBODY DSHAFT HAX LSTACK LFE MASS ACOND DWIRE ALPHA20 R20 RPH LPH TAUE RATIO RTH CTH TAUTH RGYR MROT ETAG SLOTPITCH POLEPITCH QSLOT KV KT KV0 N0 U0 AC_U0 DC_U0 BV_RATED BV_MAX DC_KN DC_KT AX_RO AX_G AX_AREA AX_RM LN_KF LN_MASS LN_GAP LN_STROKE LN_TAU ST_ANGLE');
  // Manufacturer limits and their test durations describe separate conditions.
  // Keep them for validation and display, never as operating-point observations.
  // BV_MAX keeps its existing voltage checks and ideal no-load estimate.
  const limitKeys=new Set(limits.ids.filter(id=>id!=='BV_MAX'));
  for(const id of limitKeys)if(!fields[id].choices)positive.add(id);
  const backEMF=set('SY_KELL EMF_LL EMF_N');
  for(const id of backEMF)positive.add(id);
  // Reject stale shaft/radial fields in imported projects before inference, sample
  // matching or joint propagation. Auxiliary outputs can also be checked directly.
  const active={
    axial:new Set([...profiles.allowed('axial',base.fields),'AX_N','AX_AREA','AX_RM']),
    linear:new Set([...profiles.allowed('linear',base.fields),'LN_FA'])
  };
  function admissible(values,kind,includeLimits=true,options={}) {
    const allowed=Object.hasOwn(active,kind)?active[kind]:null;
    const exclude=radialGeometry(kind,options)?.exclude||[];
    const keepLimits=kind==='bldc'&&includeLimits,keepEMF=profiles.emfKinds.includes(kind);
    const keep=id=>(!allowed||allowed.has(id))&&!exclude.includes(id)&&(keepLimits||!limitKeys.has(id))&&
      (keepEMF||!backEMF.has(id))&&(kind==='bldc'||id!=='BIR_KIND');
    if(!allowed&&Object.keys(values||{}).every(keep))return values;
    return Object.fromEntries(Object.entries(values||{}).filter(([id])=>keep(id)));
  }
  const caps=set('POUT_MAX PN_MAX T_MAX TN_MAX');
  const symbols={
    PN:'Pₙ',NN:'nₙ',TN:'Tₙ',UN:'Uₙ',INOM:'Iₙ',FN:'fₙ',PIN_N:'Pin,N',SAPP_N:'Sₙ',PFN:'PFₙ',ETAN:'ηₙ',PROD_N:'(ηₙ·PFₙ)',NS_N:'ns,N',
    IM_SN_RATED:'sₙ',IM_F2_N:'f₂,N',N:'n',W:'ω',T:'T',F:'f',POUT:'Pout',PIN:'Pin',PLOSS:'P损',SAPP:'S',PROD:'(η·PF)',ETA:'η',
    UL:'U',IL:'I',UP:'U相',IP:'I相',ETADRV:'ηd',ETASYS:'ηsys',UDC:'Udc',IDC:'Idc',PDC:'Pdc',DC_UA:'Uₐ',DC_IA:'Iₐ',DC_PA:'Pₐ',
    LOADR:'kL',IM_S:'s',IM_F2:'f₂',NS:'ns',PP:'p',POLES:'Zp',M:'m',DI:'Dsi',DR:'Dr',DRI:'Dri',DS:'Dso',GAP:'δ',DAVG:'Dm',SPLIT:'λ',
    Q:'Qs',SLOTPITCH:'τs',POLEPITCH:'τp',QSLOT:'q',NLOAD:'nL',TLOAD:'TL',RATIO:'i',ETAG:'ηg',INS_FREQ:'fr',JLOAD:'JL',JREF:'Jref',
    JTOT:'JΣ',JTR:'Jg',RGYR:'rk',MROT:'mr',TACC:'Tacc',ACC:'α',EK:'Ek',NWIRE:'a',DWIRE:'d',ACOND:'Ac',IP_WIRE:'Ic',JCU:'j',
    TEMP:'θ',R20:'R₂₀',RPH:'R相',ALPHA20:'α₂₀',PCU:'Pcu',RTH:'Rθ',CTH:'Cθ',RISE:'Δθ',TAUTH:'τθ',
    KV:'Kv',KT:'Kt',TEM:'Tem',IKT:'I电机',DC_KT:'Kt,a',N0:'n₀',ST_NCMD:'n指令',
    SY_KELL:'Ke',EMF_LL:'E线间',EMF_N:'n开路',
    LPH:'L相',TAUE:'τₑ',BV_RATED:'U额定',BV_MAX:'U最高',U0:'U₀',I0:'I₀',P0DC:'P₀dc',KV0:'Kv₀',
    AC_S0:'S₀',AC_U0:'U₀',DC_P0:'Pₐ₀',DC_U0:'Uₐ₀',
    AX_AREA:'A',AX_RM:'Rm',AX_SIG:'τ',LN_FORCE:'F',LN_V:'v',LN_POWER:'P机械',LN_ACC:'a',LN_MASS:'m',
    LN_LOAD:'F阻',LN_FA:'F惯性',LN_KF:'Kf'
  };
  const sym=id=>symbols[id]||id;
  const fmt=x=>Number(x.toPrecision(7)).toString();
  const range=(lo,hi=lo)=>({lo,hi});
  const one=range(1);
  const add=(x,y)=>range(x.lo+y.lo,x.hi+y.hi);
  const sub=(x,y)=>range(x.lo-y.hi,x.hi-y.lo);
  function mul(x,y) {
    const r=[x.lo*y.lo,x.lo*y.hi,x.hi*y.lo,x.hi*y.hi];
    return range(Math.min(...r),Math.max(...r));
  }
  const scale=(x,k)=>mul(x,range(k));
  const zero=x=>x.lo<=0 && x.hi>=0;
  const exactZero=x=>x.lo===0 && x.hi===0;
  const ZERO_DIV=Symbol('zero denominator');
  function div(x,y) {
    if(zero(y)) return ZERO_DIV;
    const r=[x.lo/y.lo,x.lo/y.hi,x.hi/y.lo,x.hi/y.hi];
    return range(Math.min(...r),Math.max(...r));
  }
  const sq=x=>range(zero(x)?0:Math.min(x.lo*x.lo,x.hi*x.hi),Math.max(x.lo*x.lo,x.hi*x.hi));
  const rootOf=x=>x===ZERO_DIV?x:range(Math.sqrt(x.lo),Math.sqrt(x.hi));
  const separate=(x,y)=> Math.max(x.lo,y.lo)-Math.min(x.hi,y.hi)>
    1e-10*Math.max(1e-10,Math.abs(x.lo),Math.abs(x.hi),Math.abs(y.lo),Math.abs(y.hi));
  const SCALE_SPEED=2*Math.PI/60;
  const pairInfo='Zp 为磁极总数，p 为极对数。';
  const motorInfo='同一稳态电动工况，以电机端为功率边界。';
  // 每个字段保留多组独立输入。用叶节点集合消除代数换序造成的重复路径。
  const PATH_LIMIT=8, DEPTH_LIMIT=10, COMBO_LIMIT=40, TOTAL_LIMIT=360;
  function graph(values,allowed) {
    const paths=[], issues=new Set(),tips=new Set(), invalid=new Set();
    const groups=new Map(),meta=new WeakMap(),consumers=new Map(),pending=[];
    const issue=s=>{if(issues.size<15)issues.add(s);else if(!issues.has(s))tips.add('其余冲突未逐一列出，请先复核已输入的数据。');};
    const tip=s=>tips.add(s);
    const pathsOf=id=>groups.get(id)||[];
    const first=id=>pathsOf(id)[0];
    const known=id=>!!first(id);
    const trim=()=>tip('推断路径较多，已限制重复组合、证据数量和推导层数。可分开输入不同工况再次校核。');
    function normalize(id,x,isInput,extra) {
      let {lo,hi}=x;
      if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi){
        issue(label(id)+'的区间无效，请检查端点、单位或计算量级。');return;
      }
      if(id==='AX_N'&&(lo!==hi||![1,2].includes(lo))){
        issue('请选择对应结构，工作气隙面数为 1 或 2。');return;
      }
      if(isInput&&positive.has(id)&&lo<=0){issue(label(id)+'须大于 0。');return;}
      if(integral.has(id)){
        const step=id==='POLES'?2:1;
        const eps=isInput?0:1e-9;
        const a=Math.max(step,Math.ceil((lo-eps)/step)*step);
        const b=Math.floor((hi+eps)/step)*step;
        if(a>b||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)){
          issue(label(id)+'没有可用的'+(step===2?'正偶数':'正整数')+'，请核对'+(step===2?'磁极总数与极对数':'单位或数量')+'。'); return;
        }
        if(a!==lo||b!==hi||a!==b)extra.push(step===2?'只取范围内的正偶数。':'只取范围内的正整数。');
        return range(a,b);
      }
      const floor=id==='TEMP'?-273.15:0;
      const ceiling=ratio.has(id)||id==='SPLIT'?1:Infinity;
      const strict=positive.has(id)||id==='TEMP';
      const e=isInput?0:1e-12;
      if(hi<floor-e || lo>ceiling+e || (strict&&hi<=floor) || (id==='SPLIT'&&lo>=1)){
        issue(label(id)+(ratio.has(id)?'超出 0 到 1，比例应输入小数。':strict?'需要在正值或物理有效范围内。':'与正向电动工况不符。'));return;
      }
      if(lo<floor-e||hi>ceiling+e){
        if(isInput){issue(label(id)+'输入越界，'+(ratio.has(id)?'请按 0 到 1 输入小数。':'请检查区间端点。'));return;}
        extra.push('部分端点组合不满足物理约束，仅保留可行范围。');
        tip(label(id)+'的部分端点组合不可行，已按物理范围截取。');
      }
      if((strict && lo<=floor && hi>floor)||(id==='SPLIT'&&hi>=1)) extra.push('开边界以闭包表示，极限端点不可直接代入。');
      return range(Math.min(ceiling,Math.max(floor,lo)),Math.max(floor,Math.min(hi,ceiling)));
    }
    function save(node,info) {
      if(!groups.has(node.id)) groups.set(node.id,[]);
      groups.get(node.id).push(node); paths.push(node);meta.set(node,info);
      if(node.source==='输入'||node.source==='公式') pending.push(node);
    }
    for(const [id,raw] of Object.entries(values||{})) {
      if(!Object.hasOwn(fields,id)||caps.has(id)||(allowed&&!allowed.includes(id)))continue;
      if(raw==null||typeof raw==='string'||typeof raw==='boolean')continue;
      const x=typeof raw==='number'?range(raw):raw;
      if(typeof x!=='object')continue;
      const extra=[],v=normalize(id,x,true,extra);
      if(!v){invalid.add(id);continue;}
      save({id,...v,source:'输入',formula:label(id)+' = '+(x.lo===x.hi?fmt(x.lo):'['+fmt(x.lo)+', '+fmt(x.hi)+']'),
        note:[fields[id].hint,...extra].filter(Boolean).join(' '),deps:[],rule:'IN.'+id},
        {anc:new Set([id]),leaves:[id],key:id,depth:0});
    }
    function rule(code,id,parents,expr,fn,note=motorInfo) {
      if(invalid.has(id))return;
      const deps=typeof parents==='string'?list(parents):parents;
      const r={code,id,deps,expr,fn,note,count:0,seen:new Set()};
      for(const d of deps){
        if(!consumers.has(d))consumers.set(d,[]);
        consumers.get(d).push(r);
      }
    }
    function runRule(r,trigger){
      const choices=r.deps.map(d=>d===trigger.id?[trigger]:pathsOf(d));
      if(choices.some(z=>!z.length))return;
      const deps=[];
      function visit(i) {
        if(i<choices.length) {
          for(const n of choices[i]){
            if(r.count>=COMBO_LIMIT){trim();return;}
            if(meta.get(n).anc.has(r.id))continue;
            deps[i]=n;visit(i+1);
          }
          return;
        }
        const m=deps.map(n=>meta.get(n));
        const leaves=m.flatMap(a=>a.leaves);
        // 同一原始量经不同支路又相乘或相除，不能算成新增的独立证据。
        // 这类关系若有物理意义，另用消元后的直接公式（例如按效率求损耗）。
        if(new Set(leaves).size!==leaves.length)return;
        const key=leaves.sort().join('|');
        const bucket=pathsOf(r.id);
        if(r.seen.has(key)||bucket.some(p=>meta.get(p).key===key))return;
        const depth=1+Math.max(...m.map(a=>a.depth));
        if(depth>DEPTH_LIMIT||bucket.length>=PATH_LIMIT||paths.length>=TOTAL_LIMIT){trim();return;}
        r.seen.add(key);r.count++;
        const v=r.fn(...deps);
        if(v===ZERO_DIV){tip(label(r.id)+'反算的分母区间含 0，未作除法。请给出不含 0 的范围。');return;}
        if(!v)return;
        const details=[];
        const x=normalize(r.id,v,false,details);
        if(!x)return;
        const conflict=bucket.find(a=>separate(a,x));
        if(conflict)issue(label(r.id)+'存在不相交的输入或公式区间，请核对单位、测量误差与工况。');
        const anc=new Set([r.id]);for(const p of m) for(const a of p.anc)anc.add(a);
        save({id:r.id,...x,source:'公式',formula:sym(r.id)+' = '+r.expr,
          note:[r.note,...details].filter(Boolean).join(' '),deps:deps.slice(),rule:r.code},
          {anc,leaves,key,depth});
      }
      visit(0);
    }
    function execute(){
      for(let i=0;i<pending.length;i++){
        const node=pending[i];
        for(const rule of consumers.get(node.id)||[]) runRule(rule,node);
      }
    }
    function terminal(id,x,source,formula,note,deps,rule){
      if(!invalid.has(id)&&x!==ZERO_DIV&&x.lo<=x.hi&&Number.isFinite(x.lo)&&Number.isFinite(x.hi)){
        const node={id,...range(x.lo,x.hi),source,formula,note,deps,rule};
        paths.push(node);return node;
      }
    }
    const finish=()=>({paths,issues:[...issues],tips:[...tips]});
    return {rule,execute,known,first,pathsOf,invalid,tip,issue,terminal,finish};
  }
  function equations(g) {
    const {rule,issue,tip}=g;
    const product=(code,out,str,k=1,ks='',note=motorInfo,guard=[])=>{
      const terms=list(str),ids=terms.map(t=>t.replace('²',''));
      const isSq=i=>terms[i].endsWith('²');
      const names=ids.map((id,i)=>sym(id)+(isSq(i)?'²':''));
      const expr=idx=>[ks,...names.filter((_,i)=>i!==idx)].filter(Boolean).join(' × ');
      function multiply(args,skip){
        let r=range(k),j=0;
        for(let i=0;i<ids.length;i++){
          if(i===skip)continue;
          const v=args[j++];
          r=mul(r,isSq(i)?sq(v):v);
        }
        return r;
      }
      rule(code+'.'+out,out,[...ids,...guard],expr(-1),(...a)=>multiply(a,-1),note);
      ids.forEach((id,i)=>{
        const denominator=expr(i);
        let f=denominator?sym(out)+' / ('+denominator+')':sym(out);
        if(isSq(i))f='√('+f+')';
        rule(code+'.'+id,id,[out,...ids.filter((_,j)=>i!==j),...guard],f,(v,...args)=>{
          const d=multiply(args,i);
          if(exactZero(d)&&v.lo>0)issue(label(out)+'为正，与零乘数冲突。');
          const x=div(v,d);return isSq(i)?rootOf(x):x;
        },note);
      });
    };
    function sum(code,out,str,note){
      const ids=list(str);
      rule(code+'.'+out,out,ids,ids.map(sym).join(' + '),(...a)=>a.reduce(add),note);
      ids.forEach(id=>{
        const rest=[out,...ids.filter(j=>j!==id)];
        rule(code+'.'+id,id,rest,rest.map(sym).join(' − '),(...a)=>a.reduce(sub),note);
      });
    }
    function shaft(rated=false){
      const [p,n,t]=rated?['PN','NN','TN']:['POUT','N','T'];
      product('MECH',p,n+' '+t,SCALE_SPEED,'(2π/60)','同一电机轴端、同一工况，功率用 W，转速用 r/min。');
      if(!rated)for(const id of [n,t]){
        rule('ZERO.'+id,p,[id],'0',x=>exactZero(x)?range(0):null,'静止或轴转矩为零时，机械功率为零，仍可能消耗电功率。');
      }
    }
    function omega(){
      product('OMEGA','W','N',SCALE_SPEED,'(2π/60)','机械角速度与轴转速的换算。');
    }
    function efficiency(rated=false,note){
      if(rated)product('EFF.N','PN','PIN_N ETAN',1,'',note);
      else {
        product('EFF','POUT','PIN ETA');
        sum('BAL','PIN','POUT PLOSS',motorInfo);
        rule('LOSS.ETA','PLOSS','PIN ETA','Pin × (1 − η)',(p,e)=>mul(p,sub(one,e)));
        rule('LOSS.IN','PIN','PLOSS ETA','P损 / (1 − η)',(p,e)=>div(p,sub(one,e)));
        rule('LOSS.OUT','POUT','PLOSS ETA','P损 × η / (1 − η)',(p,e)=>div(mul(p,e),sub(one,e)));
        rule('LOSS.REV','PLOSS','POUT ETA','Pout × (1/η − 1)',(p,e)=>zero(e)?ZERO_DIV:mul(p,sub(div(one,e),one)));
      }
    }
    function ac(m,rated,guard=[]){
      const [s,u,i,p,pf,po,eff,pr]=rated?
        ['SAPP_N','UN','INOM','PIN_N','PFN','PN','ETAN','PROD_N']:['SAPP','UL','IL','PIN','PF','POUT','ETA','PROD'];
      const n=(m===3?'平衡三相，电机端线电压与线电流有效值。':'单相端电压与电流有效值。')+'同一供电端，无独立辅助输入。';
      product('AC'+m,s,u+' '+i,m===3?Math.sqrt(3):1,m===3?'√3':'',n,guard);
      product('REAL',p,s+' '+pf,1,'',n);
      product('PFETA',pr,eff+' '+pf,1,'','功率因数与效率按小数输入。');
      product('SOUT',po,s+' '+pr,1,'',n+'单凭乘积不能分别确定效率和功率因数。');
    }
    function poles(){product('PAIR','POLES','PP',2,'2',pairInfo);}
    function synchronous(f,ns){
      const note=pairInfo+'采用电机端基波频率。';
      rule('SYNC.'+ns,ns,[f,'PP'],'60 × '+sym(f)+' / p',(hz,p)=>exactZero(hz)?null:div(scale(hz,60),p),note);
      rule('SYNC.'+f,f,[ns,'PP'],sym(ns)+' × p / 60',(n,p)=>scale(mul(n,p),1/60),note);
      rule('SYNC.'+f+'.PP','PP',[f,ns],'60 × '+sym(f)+' / '+sym(ns),(hz,n)=>{
        if(exactZero(hz))return null;
        const q=div(scale(hz,60),n);
        if(q!==ZERO_DIV&&q.lo===q.hi && Math.round(q.lo)>0 && Math.abs(q.lo-Math.round(q.lo))<=0.005*q.lo){
          if(Math.abs(q.lo-Math.round(q.lo))>1e-9)tip('同步极对数按 0.5% 读数容差取整，请核对频率和轴速。');
          return range(Math.round(q.lo));
        }
        return q;
      },note+'单点按 0.5% 读数容差取整，范围只取整数极对数。');
    }
    function slip(ns,n,s,f,f2) {
      const note='按正向电动区计算转差率，堵转时为 1。仅取正向旋转基波。';
      rule('SLIP.'+s,s,[n,ns],'1 − '+sym(n)+' / '+sym(ns),(x,y)=>{
        if(x.lo>y.hi){issue(label(n)+'高于同步转速，请核对电机端频率、极数或发电工况。');return null;}
        if(x.lo===y.hi)tip('零转差时请确认轴速是否取整或误填为同步速。');
        const a=div(x,y);return a===ZERO_DIV?a:sub(one,a);
      },note);
      rule('SLIP.'+ns,ns,[n,s],sym(n)+' / (1 − '+sym(s)+')',(x,y)=>{
        if(y.lo===1&&x.lo>0)issue('转差率为 1 与正向旋转的轴速不相容。');
        return div(x,sub(one,y));
      },note);
      rule('SLIP.'+n,n,[ns,s],sym(ns)+' × (1 − '+sym(s)+')',(x,y)=>mul(x,sub(one,y)),note);
      product('ROTOR',f2,f+' '+s,1,'',note);
      // s 和 f 同源时先消去 s，避免一份频率读数重复参与区间运算。
      rule('ROTOR.FLUX.'+f2,f2,[f,'PP',n],sym(f)+' − p × '+sym(n)+' / 60',
        (hz,p,x)=>exactZero(hz)?null:sub(hz,scale(mul(p,x),1/60)),note);
    }
    function geometry({large:x,small:y,note,error,outer}){
      const l=sym(x),s=sym(y);
      rule('GAP.δ','GAP',[x,y],'('+l+' − '+s+') / 2',(a,b)=>{
        if(a.hi<=b.lo){issue(error);return null;}
        return scale(sub(a,b),0.5);
      },note);
      rule('GAP.'+x,x,[y,'GAP'],s+' + 2δ',(a,b)=>add(a,scale(b,2)),note);
      rule('GAP.'+y,y,[x,'GAP'],l+' − 2δ',(a,b)=>sub(a,scale(b,2)),note);
      // Only ordered endpoints are possible (x > y > 0, Dm > δ > 0).
      rule('GAP.DAVG','DAVG',[x,y],'('+l+' + '+s+') / 2',(a,b)=>a.hi>b.lo?
        range((Math.max(a.lo,b.lo)+b.lo)/2,(a.hi+Math.min(b.hi,a.hi))/2):null,note);
      rule('GAP.MID.'+x,'DAVG',[x,'GAP'],l+' − δ',(a,b)=>a.hi>2*b.lo?
        range(Math.max(a.lo-b.hi,a.lo/2,b.lo),a.hi-b.lo):null,note);
      rule('GAP.MID.'+y,'DAVG',[y,'GAP'],s+' + δ',add,note);
      if(!outer)return;
      // Derived nodes may not share leaves. Use direct inverses when Dm was measured.
      rule('GAP.OUTER.X',x,'DAVG GAP','Dm + δ',(d,g)=>d.hi>g.lo?
        range(Math.max(d.lo,g.lo)+g.lo,d.hi+Math.min(g.hi,d.hi)):null,note);
      rule('GAP.OUTER.Y',y,'DAVG GAP','Dm − δ',sub,note);
      rule('GAP.OUTER.GY','GAP',['DAVG',y],'Dm − '+s,sub,note);
      rule('GAP.OUTER.R',x,['DAVG',y],'2Dm − '+s,(d,b)=>d.hi>b.lo?
        range(Math.max(2*d.lo-b.hi,d.lo,b.lo),2*d.hi-b.lo):null,note);
      rule('GAP.OUTER.GX','GAP',[x,'DAVG'],l+' − Dm',(a,d)=>a.lo<2*d.hi?
        range(a.lo-d.hi,Math.min(a.hi-d.lo,a.hi/2,d.hi)):null,note);
      rule('GAP.OUTER.S',y,['DAVG',x],'2Dm − '+l,(d,a)=>a.hi>d.lo?
        range(2*d.lo-a.hi,Math.min(2*d.hi-a.lo,a.hi,d.hi)):null,note);
    }
    function slots(geo){
      if(geo){
        const note=geo.outer?'限外转子定子齿顶外圆均匀节距，长度单位 mm。':'限内转子定子孔圆均匀节距，长度单位 mm。';
        product('SLOT',geo.pitch,'Q SLOTPITCH',1/Math.PI,'(1/π)',note);
        product('PITCH',geo.pitch,'POLES POLEPITCH',1/Math.PI,'(1/π)',note);
      }
      product('PHASE','Q','QSLOT POLES M',1,'','均匀对称多相绕组，槽数和相数取整数。'+(!geo?'槽数按单个定子盘计，极数按单个转子盘计。':''));
    }
    function wire(){
      const note='每匝并绕相同裸圆线，截面为各股之和。电流取一条支路的有效值。';
      product('WIRE.AREA','ACOND','NWIRE DWIRE²',Math.PI/4,'(π/4)',note);
      product('WIRE.J','IP_WIRE','ACOND JCU',1,'',note);
    }
    function temperature(){
      const note='同一绕组、同一接线，限材料电阻温度系数的线性适用区间。';
      const twenty=range(20);
      function factor(a,t){
        const v=add(one,mul(a,sub(t,twenty)));
        if(v.hi<=0){issue('电阻温度模型超出线性适用区间。');return null;}
        return v;
      }
      rule('TEMP.RPH','RPH','R20 ALPHA20 TEMP','R₂₀ × [1 + α₂₀ (θ − 20)]',(r,a,t)=>{const v=factor(a,t);return v&&mul(r,v);},note);
      rule('TEMP.R20','R20','RPH ALPHA20 TEMP','R相 / [1 + α₂₀ (θ − 20)]',(r,a,t)=>{const v=factor(a,t);return v&&div(r,v);},note);
      function inverse(r,r20,d,shift){
        const ratio=div(r,r20);
        if(ratio===ZERO_DIV||zero(d))return ZERO_DIV;
        return add(div(sub(ratio,one),d),range(shift));
      }
      rule('TEMP.T','TEMP','RPH R20 ALPHA20','20 + (R相 / R₂₀ − 1) / α₂₀',(r,r20,a)=>inverse(r,r20,a,20),note);
      rule('TEMP.A','ALPHA20','RPH R20 TEMP','(R相 / R₂₀ − 1) / (θ − 20)',(r,r20,t)=>inverse(r,r20,sub(t,twenty),0),note);
    }
    return {product,sum,shaft,omega,efficiency,ac,poles,synchronous,slip,geometry,slots,wire,temperature};
  }
  const ports=[['FN','NS_N','NN','IM_SN_RATED','IM_F2_N'],['F','NS','N','IM_S','IM_F2']];
  function candidates(g) {
    const {first,known,invalid,terminal,issue,tip}=g;
    if(known('PP')||known('POLES')||invalid.has('POLES')||invalid.has('PP'))return;
    const obs=[];
    for(const [f,ns,n,s] of ports) {
      const hz=first(f),rpm=first(n);
      if(!hz||!rpm||known(ns)||known(s)||exactZero(hz))continue;
      if(!rpm.lo){tip('轴速范围含零，无法据此枚举有限的磁极候选。');continue;}
      const q=div(scale(hz,60),rpm);
      if(q.hi<1){issue('转速高于此频率下的两极同步速，请核对电机侧频率与轴速。');continue;}
      if(q.lo===q.hi&&Number.isInteger(q.lo)){
        tip(label(n)+'恰落在同步速上，请排除取整或误填的同步速。');continue;
      }
      obs.push({f,ns,n,s,hz,rpm,q});
    }
    if(!obs.length)return;
    // 对每个观测点选同步速高于当前轴速的最近极数，多个工况取共同可行的上限。
    const min=Math.max(1,Math.min(...obs.map(o=>Math.ceil(o.q.lo)-1)));
    const max=Math.min(...obs.map(o=>Math.ceil(o.q.hi)-1));
    if(min>max||!Number.isSafeInteger(2*max)){tip('请补充铭牌极数或缩小频率和轴速范围。');return;}
    const note='正向电动，优先考虑最小正转差。更少极数仍可能成立，需铭牌或绕组证实。';
    const deps=obs.flatMap(o=>[o.hz,o.rpm]);
    const emit=(lo,hi)=>{
      const p=terminal('POLES',range(2*lo,2*hi),'候选','Zp = 2 × (⌈60f/n⌉ − 1)，多工况取共同上限',note,deps,'IM.POLE');
      for(const {f,ns,n,s,hz,rpm} of obs){
        const speed=div(scale(hz,120),p);
        if(speed.hi<=rpm.lo)continue;
        const val=terminal(ns,range(Math.max(speed.lo,rpm.lo),speed.hi),'候选',sym(ns)+' = 120 × '+sym(f)+' / Zp',note,[hz,p],'IM.CAND.'+ns);
        if(!val||zero(val))continue;
        const slip=sub(one,div(rpm,val));
        terminal(s,range(Math.max(0,slip.lo),Math.min(1,slip.hi)),'候选',sym(s)+' = 1 − '+sym(n)+' / '+sym(ns),note,[rpm,val],'IM.CAND.'+s);
      }
    };
    if(max-min<6)for(let p=max;p>=min;p--)emit(p,p);
    else {emit(min,max);tip('极数候选较多，仅展示正偶数包络，不含奇数。');}
    tip('候选极数未作为已知值继续反算，确认后可重新输入总极数。');
  }
  function bounds(g,kind) {
    const {first,terminal,tip,issue}=g;
    for(const rated of [true,false]){
      const [p,t,n,pm,tm]=rated?['PN','TN','NN','PN_MAX','TN_MAX']:['POUT','T','N','POUT_MAX','T_MAX'];
      const ids=rated?['PIN_N','SAPP_N']:['PIN','PDC','SAPP',...(kind==='dc'?['DC_PA']:[])];
      const limits=ids.map(first).filter(Boolean);
      if(!limits.length)continue;
      const cap=range(Math.min(...limits.map(x=>x.lo)),Math.min(...limits.map(x=>x.hi)));
      const note='限稳态、单一供能路径、无外力拖动。范围表示理想功率或转矩上界本身，实际输出可更低。';
      const speed=first(n);
      if(first(p)){
        if(first(p).lo>cap.hi*(1+1e-9))issue(label(p)+'高于可用输入功率上限，请核对功率边界。');
        continue;
      }
      const expr=limits.length===1?sym(limits[0].id):'min('+limits.map(x=>sym(x.id)).join(', ')+')';
      const upper=terminal(pm,cap,'界限',sym(p)+' ≤ '+expr,note,limits,'BOUND.'+p);
      if(!speed||first(t))continue;
      if(zero(speed)){tip('零速无法用功率限制转矩，请补充电机电流或转矩试验。');continue;}
      terminal(tm,div(cap,scale(speed,SCALE_SPEED)),'界限',sym(t)+' ≤ 60 × '+expr+' / (2π × '+sym(n)+')',note,[upper,speed],'BOUND.'+t);
    }
  }
  // Integrate dT = 2π τ r² dr on each annular face. Use a factored difference
  // for narrow rings and combine the two measured radii only once in each path.
  function annulus(outer,inner) {
    if(outer.hi<=inner.lo)return null;
    const ring=(o,i)=>(o-i)*(o*o+o*i+i*i);
    const radius=(o,i)=>2/3*(o+i*i/(o+i));
    return {
      area:scale(range(Math.max(0,(outer.lo-inner.hi)*(outer.lo+inner.hi)),
        (outer.hi-inner.lo)*(outer.hi+inner.lo)),Math.PI*1e-6),
      arm:range(radius(Math.max(outer.lo,inner.lo),inner.lo),radius(outer.hi,Math.min(inner.hi,outer.hi))),
      moment:scale(range(Math.max(0,ring(outer.lo,inner.hi)),ring(outer.hi,inner.lo)),2*Math.PI/3*1e-9)
    };
  }
  function axial(g) {
    const o=g.first('AX_RO'),i=g.first('AX_RI');
    if(!o||!i)return;
    const ring=annulus(o,i);
    if(!ring){g.issue('轴向电机有效外半径必须大于有效内半径。');return;}
    if(o.lo<=i.hi)g.tip('内外半径区间有重叠。仅考虑外半径大于内半径的组合，零面积仅为极限，不能据此反算应力。');
    const common='各工作面有效环带相同，Ro、Ri 用 mm，气隙按单面记录。';
    const note=common+'假设各面切向应力 τ 均匀且相同，按 dT = 2π τ r² dr 积分。所得为电磁转矩，未扣机械损耗。';
    g.rule('AX.AREA','AX_AREA','AX_RO AX_RI','π (Ro² − Ri²) × 10⁻⁶',()=>ring.area,common);
    g.rule('AX.ARM','AX_RM','AX_RO AX_RI','(2/3) (Ro³ − Ri³) / (Ro² − Ri²)',()=>ring.arm,note);
    const kernel='(2π/3) × AX_N × (Ro³ − Ri³) × 10⁻⁹';
    g.rule('AX.TEM','TEM','AX_RO AX_RI AX_N AX_SIG',kernel+' × τ',
      (o,i,n,t)=>mul(mul(ring.moment,n),t),note);
    g.rule('AX.SIG','AX_SIG','AX_RO AX_RI AX_N TEM','Tem / ('+kernel+')',
      (o,i,n,t)=>div(t,mul(ring.moment,n)),note);
  }
  function linear(g,e) {
    const {first,rule,tip,issue}=g;
    const note='同一时刻沿运动方向计算。仅限正向加速或匀速，移动质量含动子和随动负载，等效阻力含负载、摩擦及沿轴重力分量。';
    e.product('LN.ACC','LN_FA','LN_MASS LN_ACC',1,'',note);
    e.sum('LN.LOAD','LN_FORCE','LN_FA LN_LOAD',note);
    e.product('LN.KF','LN_FORCE','LN_KF IKT',1,'','限推力常数线性适用区，采用与 Kf 定义一致的电机电流，不能代入母线电流。');
    e.product('LN.POWER','LN_POWER','LN_FORCE LN_V',1,'','推力与速度同向，取同一工作点的瞬时机械功率。');
    e.product('LN.SYSTEM','LN_POWER','PDC ETASYS',1,'','直流母线至工作点的总效率，限同一功率边界、忽略短时储能释放。');
    for(const id of ['LN_V','LN_FORCE'])rule('LN.ZERO.'+id,'LN_POWER',id,'0',
      x=>exactZero(x)?range(0):null,'零速度或零推力时机械功率为零，静止保持仍可能需要电流。');
    if(!first('LN_MASS'))rule('LN.ZERO.ACC','LN_FA','LN_ACC','0',
      x=>exactZero(x)?range(0):null,'匀速时不需额外惯性推力。');
    g.execute();
    const f=first('LN_FORCE'),peak=first('LN_PEAK'),cont=first('LN_CONT'),p=first('LN_POWER'),bus=first('PDC');
    if(bus&&exactZero(bus)&&first('ETASYS'))issue('直流输入为零时，系统效率无定义。');
    if(bus&&p&&p.lo>bus.hi*(1+1e-9))issue('工作点机械功率高于直流输入。请复核工况、端口及短时储能。');
    if(peak&&cont&&peak.hi<cont.lo)issue('峰值推力小于连续推力，请核实数据口径。');
    if(f&&peak&&f.lo>peak.hi*(1+1e-9))issue('工作点推力超过峰值推力。');
    else if(f&&peak&&f.hi>peak.lo*(1+1e-9))tip('部分工作点可能超过峰值推力，需复核瞬态能力。');
    if(f&&cont&&f.hi>cont.lo*(1+1e-9))tip('工作点推力'+(f.lo>cont.hi*(1+1e-9)?'超过':'可能超过')+'连续推力，需结合持续时间、负载周期和温升核对。');
    if(first('LN_FA')&&!f&&!first('LN_LOAD'))tip('请补充等效阻力。确认无阻力时填 0，不能把惯性推力直接用作总推力。');
    if(!p)tip('给出同一工作点的推力与直线速度即可求机械功率。');
    return g.finish();
  }
  // Compare voltage scenarios without introducing any of them into the shaft,
  // measured no-load or rated speed equations. Each source keeps its own proof.
  function brushlessSpeeds(g) {
    const kv=g.first('KV'),max=g.first('BV_MAX');
    for(const id of ['UDC','BV_RATED','BV_MAX','U0']){
      const u=g.first(id);
      if(!u)continue;
      if(max&&id!=='BV_MAX'){
        if(u.lo>max.hi*(1+2e-12))g.issue(label(id)+'超过最高母线电压，请核对供电口径和允许上限。');
        else if(u.hi>max.lo*(1+2e-12))g.tip(label(id)+'部分取值可能超过最高母线电压，请核对允许上限。');
      }
      // Do not reuse a measured N0 to predict itself through U0 = N0 / Kv₀.
      const supply=g.pathsOf(id).find(p=>p.rule!=='BLDC.TEST.U0');
      if(!kv||!supply)continue;
      const speed=mul(kv,supply);
      if(!Number.isFinite(speed.hi)){
        g.tip('按'+label(id)+'计算的理想空载转速超出数值范围，请检查单位。');
        continue;
      }
      g.terminal('N0',speed,'候选','n₀ ≈ Kv × '+sym(id),
        '按'+label(id)+'估算。须确认 Kv 对应此电压且驱动器可全占空比输出。忽略压降和空载损耗，不能作为额定转速、实测转速或机械安全限速。',
        [kv,supply],id==='UDC'?'BLDC.KV':'BLDC.KV.'+id);
    }
    g.tip('同步关系中的频率为电机端电气基波。直流母线供电无需填写工频，Kv 和 Kt 应分别核对厂家定义。');
  }
  // The no-load AC fields refer to a single-phase or balanced three-phase
  // terminal test. This convention never sets the rated or running phase count.
  function noLoadAC(kind,m) {
    const phases=kind==='im1'?1:['im3','pmsm','syn','axial'].includes(kind)?3:0;
    if(!phases||m&&(m.lo>phases||m.hi<phases))return null;
    return {factor:phases===3?Math.sqrt(3):1,term:phases===3?'√3':'',
      note:(phases===3?'按平衡三相空载试验，取电机端线电压与线电流有效值。':'按单相空载试验，取端电压和电流有效值。')+
        '电压与电流须同时测得。空载视在功率用 VA，不能直接作为有功功率或损耗。'};
  }
  function solve(values,kind='unknown',options={}) {
    const g=graph(admissible(values,kind,false,options)),e=equations(g);
    const geo=radialGeometry(kind,options);
    const {known,first,rule,tip,issue}=g;
    e.product('BUS','PDC','UDC IDC',1,'','稳态直流同一端口，存在纹波时需取瞬时功率的时间平均。');
    e.wire();
    if(kind!=='dc'){
      e.temperature();
      e.product('PHASE.RL','LPH','TAUE RPH',1,'',
        '同一绕组和接线，按单相线性 RL 模型估算。相电感用 H，相电阻用 Ω，电气时间常数用 s。请核对测量频率、转子位置与温度。');
    }
    if(kind==='linear')return linear(g,e);
    const im=kind==='im3'||kind==='im1';
    const syn=['syn','pmsm','bldc','axial'].includes(kind);
    const m=first('M');
    let phases=kind==='im3'?3:kind==='im1'?1:0;
    if(phases && (g.invalid.has('M')||(m&&(m.lo>phases||m.hi<phases)))){
      issue('相数与所选机型不符，未应用交流端口公式。');phases=0;
    }
    if(['pmsm','syn','axial'].includes(kind)){
      if(m&&m.lo===3&&m.hi===3)phases=3;
      else tip('若确认电机端平衡三相，请在“绕组设置”输入相数 3 以计算额定及运行交流功率。');
    }
    e.shaft(true);e.shaft();e.omega();
    e.efficiency(true,kind==='bldc'?'同一额定工作点，输入取直流母线功率，系统效率包含驱动器和电机损耗。':undefined);
    e.efficiency();
    if(kind!=='step')e.poles();
    if(phases)for(const rated of [true,false]) e.ac(phases,rated,m?['M']:[]);
    const ac0=noLoadAC(kind,m);
    if(ac0&&!g.invalid.has('M')){
      e.product('AC.NOLOAD','AC_S0','AC_U0 I0',ac0.factor,ac0.term,ac0.note,m?['M']:[]);
    }else if(['syn','pmsm','axial'].includes(kind)&&(known('AC_U0')||known('AC_S0'))){
      tip('空载视在功率仅按平衡三相估算。相数不符，已暂停该项推断。');
    }
    if(kind==='dc'){
      e.product('DC.NOLOAD','DC_P0','DC_U0 I0',1,'','同一次空载试验的稳态电枢端电压与电枢电流，未计独立励磁或驱动器损耗。');
      e.product('DC.N','PIN_N','UN INOM',1,'','仅限单一稳态直流供电端。独立励磁需另行核算。');
      e.product('DC.ARM','DC_PA','DC_UA DC_IA',1,'','仅电枢两端直流输入，未包含独立励磁。');
      e.product('DC.KT','TEM','DC_KT DC_IA',1,'','同一励磁水平下，按电枢电流求电磁转矩，未扣除机械损耗。');
    }
    if(kind==='axial'||kind==='bldc'){
      e.product('PM.KT','TEM','KT IKT',1,'','使用与 Kt 相同口径的电机电流，须核对相电流、线电流、峰值或有效值。直流母线电流不能替代。电磁转矩尚未扣除机械损耗。');
    }
    if(profiles.emfKinds.includes(kind)){
      e.product('PM.EMF','EMF_LL','SY_KELL EMF_N',1/1000,'(1/1000)',
        '开路线间基波有效值，机械转速用 r/min，Ke 用 V/(kr/min)。须核对绕组接法与温度，不能直接用厂家 Kv 或 Kt 替代。');
      if([...backEMF].filter(known).length===1)tip('开路反电势、测试转速和 Ke 中再补充一项，即可推算第三项。');
    }
    if(kind==='bldc'){
      if(values?.BIR_KIND==='bus')
        e.product('BLDC.RATED','PIN_N','BV_RATED INOM',1,'',
          '额定电流类型已选直流母线电流。使用同一额定工作点的稳态母线电压、电流和输入功率。');
      else if(known('INOM'))
        tip(values?.BIR_KIND?'电机侧额定电流不能与母线电压相乘。可另填额定母线输入功率。':
          '请核对额定电流类型。未确认是直流母线电流前，暂不据此推算额定输入功率。');
      e.product('BLDC.NOLOAD','P0DC','U0 I0',1,'',
        '同一次空载试验的稳态直流母线输入，含驱动器损耗。若纹波显著，需取瞬时功率的时间平均。');
      e.product('BLDC.TEST','N0','KV0 U0',1,'',
        '空载试验的转速与母线电压之比，仅限同一工况。表观 Kv₀ 受驱动占空比和损耗影响，与厂家标称 Kv 分开记录。');
    }
    if(kind==='step'){
      rule('STEP.CMD','ST_NCMD','ST_ANGLE ST_FREQ ST_MICRO','整步角 × 脉冲频率 / (6 × 细分数)',
        (a,f,m)=>div(mul(a,f),scale(m,6)),'一个有效脉冲对应一个细分步。仅为指令转速，实际轴速须另测，不能据此确认无失步。');
    }
    e.product('DRIVE','PIN','PDC ETADRV',1,'','驱动器仅向本电机供电，无其他独立输入。');
    e.product('SYSTEM','POUT','PDC ETASYS',1,'','直流电源至轴端的总效率，包含驱动器损耗。');
    e.product('CASCADE','ETASYS','ETADRV ETA',1,'','同一机械输出及串接的驱动器和电机。');
    e.product('LOAD','POUT','PN LOADR',1,'','同机运行轴功率与额定轴功率的比值。');
    if(im||syn)for(const [f,ns,n,s,f2] of ports) {
      e.synchronous(f,ns);
      if(im)e.slip(ns,n,s,f,f2);
      if(syn){
        const note='仅稳态同步运行，使用电机端电气基波。';
        rule('LOCK.'+n,n,[ns],sym(ns),x=>x,note);
        rule('LOCK.'+ns,ns,[n],sym(n),x=>exactZero(x)?null:x,note);
      }
    }
    if(kind==='axial')axial(g);
    else{
      e.geometry(geo);
      if(!geo.outer)e.product('SPLIT','DI','DS SPLIT',1,'',geo.note);
    }
    if(im||syn)e.slots(geo);
    g.execute();
    if(known('PIN')&&exactZero(first('PIN'))&&known('ETA'))issue('输入功率为零时，电机效率无定义。');
    if(known('PDC')&&exactZero(first('PDC'))&&(known('ETASYS')||known('ETADRV')))issue('直流输入为零时，驱动器或系统效率无定义。');
    if(im)candidates(g);
    bounds(g,kind);
    if(known('PDC')&&!known('POUT'))tip('补充直流至轴端效率，或同时测量电机轴转矩与转速。');
    if(known('DC_PA')&&!known('PIN'))tip('只有在电枢是唯一输入时，电枢输入才可当作电机总输入。');
    if(known('SAPP_N')&&!known('PIN_N'))tip('补充额定功率因数或输入有功，可进一步区分效率和功率因数。');
    if(known('PN')&&!known('NN')&&!known('TN'))tip('补充额定转速或额定转矩即可推算另一项。');
    if(kind==='bldc')brushlessSpeeds(g);
    if(kind==='dc'){
      const k=first('DC_KN'),u=first('DC_UA');
      if(k&&u)g.terminal('N0',mul(k,u),'候选','n₀ ≈ Kn × Uₐ',
        '限相同励磁水平。忽略压降和空载损耗，理想空载转速不作为额定转速或实测值。',[k,u],'DC.KN');
    }
    if(kind==='unknown')tip('先确认电机类型与接线端口，避免误用三相功率公式。');
    if(im&&!known('POLES')&&!(known('N')&&known('F'))&&!(known('NN')&&known('FN')))tip('补充极数，或同工况下的电机端频率与轴速。');
    if(!g.finish().paths.length)tip('请填写至少一个已知参数或区间，未知量留空。');
    return geo?.outer?{...g.finish(),rotor:'outer'}:g.finish();
  }
  function calculate(id,values) {
    const spec=calculators.find(c=>c.id===id);
    if(!spec)return {paths:[],issues:['未找到对应的计算器。'],tips:[]};
    const g=graph(values,spec.fields),e=equations(g);
    const p=(out,ids,k=1,s='')=>e.product('CALC.'+id,out,ids,k,s,spec.note||spec.description);
    switch(id) {
      case 'shaft':e.shaft();break;
      case 'omega':e.omega();p('N','INS_FREQ',60,'60');break;
      case 'sync':case 'slip':
        e.poles();e.synchronous('F','NS');
        if(id==='slip')e.slip('NS','N','IM_S','F','IM_F2');
        break;
      case 'ac3':case 'ac1':e.ac(id==='ac3'?3:1,false);e.efficiency();break;
      case 'dc':p('PDC','UDC IDC');p('POUT','PDC ETASYS');e.shaft();break;
      case 'efficiency':
        e.efficiency();
        // Eliminate the shared power instead of accepting two paths derived
        // from the same measurement. η rises with Pout and falls with P损.
        g.rule('LOSS.FROM_IN','ETA','PIN PLOSS','1 − P损 / Pin',
          (p,l)=>zero(p)?ZERO_DIV:sub(one,div(l,p)));
        g.rule('LOSS.FROM_OUT','ETA','POUT PLOSS','Pout / (Pout + P损)',
          (p,l)=>zero(add(p,l))?ZERO_DIV:range(p.lo/(p.lo+l.hi),p.hi/(p.hi+l.lo)));
        break;
      case 'star':p('UL','UP',Math.sqrt(3),'√3');p('IL','IP');break;
      case 'delta':p('UL','UP');p('IL','IP',Math.sqrt(3),'√3');break;
      case 'gear':p('N','RATIO NLOAD');p('TLOAD','RATIO ETAG T');break;
      case 'inertia':p('JLOAD','JREF RATIO²');e.sum('INERTIA','JTOT','J JTR JREF',spec.note);break;
      case 'radius':p('J','MROT RGYR²',1e-6,'10⁻⁶');break;
      case 'acceleration':p('TACC','JTOT ACC');break;
      case 'energy':e.omega();p('EK','J W²',0.5,'½');break;
      case 'gap':e.geometry(radialGeometry());break;
      case 'gapOuter':e.geometry(radialGeometry('unknown',{rotor:'outer'}));break;
      case 'slots':e.slots(radialGeometry());break;
      case 'wire':e.wire();break;
      case 'resistance':e.temperature();break;
      case 'copper':p('PCU','M RPH IP²');break;
      case 'thermal':p('RISE','PLOSS RTH');p('TAUTH','RTH CTH');break;
      default:return {paths:[],issues:['此计算器暂不支持区间。'],tips:[]};
    }
    g.execute();
    if(g.known('PIN')&&exactZero(g.first('PIN'))&&g.known('ETA'))g.issue('输入功率为零时，电机效率无定义。');
    if(id==='dc')bounds(g,'dc');
    const out=g.finish();
    if(!out.issues.length&&!out.paths.some(x=>x.source!=='输入'))out.tips.push('请补充相互独立的已知参数，待求量留空。');
    return out;
  }
  const api={solve,calculate,fields,admissible,annulus,positive,noLoadAC,limitKeys,radialGeometry};
  root.MMInterval=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
