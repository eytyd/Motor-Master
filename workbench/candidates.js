// SPDX-License-Identifier: GPL-3.0-only
/* 结构候选仅依赖一条可比记录和用户输入。同一记录的不同绕组条件分开显示。
   公式口径见 motor-parameters.json 的 SLOTANG、KD、KP、KW、CSER 等条目。 */
(function(root){
  'use strict';
  const list = s => s.split(' ');
  const finite = Number.isFinite;
  const norm = x => String(x ?? '').normalize('NFKC').toUpperCase().replace(/\s+/g,'');
  const unique = a => [...new Set(a)];
  const shape = list('DS DI DR GAP LSTACK LFE Q IM_Q2 X_IM_BARS POLES M AX_G AX_N SY_HM ST_ZR SR_NR SR_NS DC_SEG');
  const outerShape = list('DS DRI GAP DAVG SLOTPITCH POLEPITCH LSTACK LFE Q IM_Q2 X_IM_BARS POLES M SY_HM ST_ZR SR_NR SR_NS DC_SEG');
  const shapeFor = (kind,outer) => kind==='linear'?list('LN_TAU LN_GAP LN_CONT LN_PEAK LN_KF LN_NORMAL LN_STROKE M'):
    kind==='axial'?list('AX_RO AX_RI AX_G AX_N SY_HM Q POLES M'):outer?outerShape:shape;
  const winding = list('LAYERS PITCH COILS BRANCH NC NT CSER ZS NWIRE DWIRE KW KD KP QSLOT SLOTANG');
  const counts = new Set(list('M POLES PP Q IM_Q2 X_IM_BARS AX_N ST_ZR SR_NR SR_NS DC_SEG LAYERS PITCH COILS BRANCH NC NT CSER ZS NWIRE'));
  const names = {
    LAYERS:'槽内线圈边层数',COILS:'总线圈数',PITCH:'线圈跨距',Q:'定子槽数',
    IM_Q2:'转子槽数',X_IM_BARS:'导条根数',LSTACK:'铁心叠长',DI:'定子孔径',DS:'定子铁心外径',
    DR:'转子外径',DRI:'转子气隙侧内径',GAP:'单边气隙',BRANCH:'每相并联支路数',NT:'每支路串联匝数',NC:'每线圈匝数',
    NWIRE:'并绕股数',DWIRE:'裸线直径',M:'相数',POLES:'总极数',SY_HM:'磁体厚度'
  };
  const pretty = x => String(+x.toPrecision(6));
  const range = x => finite(x) ? {lo:x,hi:x} :
    x && finite(x.lo) && finite(x.hi) && x.hi >= x.lo ? {lo:x.lo,hi:x.hi} : null;
  const value = r => r && r.lo === r.hi ? r.lo : undefined;
  const near = (a,b) => Math.abs(a-b) <= 1e-9*Math.max(1,Math.abs(a),Math.abs(b));
  const overlap = (x,y) => (x.hi >= y.lo || near(x.hi,y.lo)) && (y.hi >= x.lo || near(y.hi,x.lo));
  const fmt = r => r.lo===r.hi ? pretty(r.lo) : pretty(r.lo)+'–'+pretty(r.hi);
  const bound = (a,b) => ({lo:Math.max(a.lo,b.lo),hi:Math.min(a.hi,b.hi)});
  const mul = (x,f) => ({lo:x.lo*f,hi:x.hi*f});
  const different = (id,a,b) => (names[id]||id)+'（'+id+'）要求 '+fmt(a)+'，候选为 '+fmt(b);
  const add = (state,id,r,basis) => {
    const x = range(r);
    if (!x) return;
    const wanted = state.hard[id];
    if (wanted && !overlap(x,wanted)) state.bad.push(different(id,wanted,x));
    if (counts.has(id) && !(Number.isSafeInteger(x.lo) && Number.isSafeInteger(x.hi) && x.lo>=1)) {
      state.bad.push(id+' 需要正整数');
    }
    const prev = state.fields[id];
    if (prev && !overlap(prev,x)) state.bad.push(different(id,prev,x));
    else if (!prev) state.fields[id] = {id,...x,basis};
    else if (prev.lo!==prev.hi) {
      const reduced = bound(prev,x);
      if (reduced.lo<=reduced.hi) state.fields[id]={id,...reduced,basis:prev.basis+'，并核对 '+basis};
    }
  };

  function constraints(v,core,kind,outer){
    const hard = Object.create(null);
    const extra=outer?[]:['SLOTPITCH','DAVG','SPLIT'];
    for (const id of [...shapeFor(kind,outer),...winding,...extra,'PP','DOUT','DSHAFT']) {
      const raw = range(v[id]), proof = core.byId?.[id];
      const proven = proof?.nodes?.some(p=>p.source==='公式') && !proof.conflict ? range(proof) : null;
      if (raw || proven) hard[id] = raw && proven ? bound(raw,proven) : raw || proven;
    }
    if (hard.PP) hard.POLES = hard.POLES ? bound(hard.POLES,mul(hard.PP,2)) : mul(hard.PP,2);
    if (kind==='im3' || kind==='im1') {
      const phases = range(Number(kind[2]));
      hard.M = hard.M ? bound(hard.M,phases) : phases;
    }
    return hard;
  }

  // 使用已通过证据筛选的对象。补填的绕组条件在下一阶段验证，避免漏掉未披露绕组的同型号记录。
  function comparable(db,v,kind,opts,core,out) {
    if (opts.samples===false) return [];
    const permitted = new Set();
    const rows = new Map((db.samples||[]).map(s=>[s.id,s]));
    const admit = p => { if (p.source==='样本' && rows.has(p.rule)) permitted.add(p.rule); };
    for (const r of Object.values(core.byId||{})) for (const p of r.nodes||[]) admit(p);
    let match = core.match;
    const extra = new Set([...winding,'SLOTPITCH','SLOTANG','DAVG','SPLIT']);
    const ev = root.MMEvidence || (typeof require==='function' && require('./evidence.js'));
    if (ev && (!match || Object.keys(v).some(id=>extra.has(id)))) {
      const probe = Object.fromEntries(Object.entries(v).filter(([id])=>!extra.has(id)));
      const response = ev.collect(db,{},probe,kind,{...opts,experience:false});
      match = response.match;
      response.paths.forEach(admit);
    }
    for (const r of match?.matches||[]) {
      if (!rows.has(r.id) || permitted.has(r.id)) continue;
      const s = rows.get(r.id), p = s.params;
      const complete = norm(v.MODEL) && norm(v.MODEL)===norm(p.MODEL || s.object);
      const anchor = opts.series && norm(v.FRAME) && norm(v.FRAME)===norm(p.FRAME) &&
        p.POLES===value(range(v.POLES)) && s.group==='手册选例';
      if (!r.differences.length && (complete || anchor || (kind!=='unknown' && r.matched.length>=2 &&
          ['PN','DS','DI','DR','DRI','Q','FRAME'].some(k => v[k]!=null)))) permitted.add(r.id);
      else if (r.differences.some(x=>x.includes('，输入 ')) && out.rejected.length<4) {
        out.rejected.push({id:r.id,reason:r.differences.join('。')});
      }
    }
    return [...permitted].map(id=>rows.get(id)).filter(s =>
      (ev ? ev.rotorMatches(s,kind,opts.rotor) : opts.rotor!=='outer') &&
      (opts.includeDesign || s.group!=='设计研究') && (opts.includeTransport || s.group!=='交通对照')
    ).slice(0,4);
  }

  function outerGeometry(state,kind) {
    const {fields:f,bad,checks,assumptions}=state;
    const ids=list('DS DRI GAP DAVG Q POLES SLOTPITCH POLEPITCH');
    if (!f.DS && !f.DRI && !f.GAP && !f.DAVG && !f.SLOTPITCH && !f.POLEPITCH) return;
    const interval=root.MMInterval || require('./interval.js');
    const known=Object.fromEntries(ids.filter(k=>f[k]).map(k=>[k,range(f[k])]));
    const geometry=interval.solve(known,kind,{rotor:'outer'});
    assumptions.push('按同心径向外转子、同一截面和单边气隙核算。');
    bad.push(...geometry.issues);
    for(const n of geometry.paths) if(n.source==='公式' && ids.includes(n.id)) add(state,n.id,n,n.formula);
    if(f.DS && f.DRI && f.GAP && !bad.length) checks.push('几何范围满足 DRI = DS + 2 × GAP');
  }

  function start(s,v,kind,hard,outer) {
    const p = s?.params||{};
    const state = {fields:{},hard,assumptions:[],checks:[],missing:[],bad:[]};
    const {checks,missing,bad,assumptions} = state;
    if (s) {
      checks.push(s.id+' · '+s.evidence+' · '+s.locator);
      const absent = Object.keys(v).filter(k=>p[k]==null && !winding.includes(k) &&
        !['M','PP','MODEL','SERIES','KIND'].includes(k));
      if (absent.length) missing.push('原表未核实 '+absent.join('、'));
      if (norm(v.WTYPE) && norm(p.WTYPE) && !norm(p.WTYPE).includes(norm(v.WTYPE))) bad.push('绕组型式与原记录不符');
    }
    for (const id of [...shapeFor(kind,outer),...winding]) {
      const sample = id==='POLES' ? (p.POLES ?? (finite(p.PP) ? 2*p.PP : null)) : p[id];
      if (finite(sample)) add(state,id,sample,id==='POLES' && p.POLES==null ? s.id+' · 2×PP' : s.id+' 记录');
      else if (hard[id]) add(state,id,hard[id],id==='M' && !v.M ? '已选机型' : v[id]!=null?'已知条件':'输入关系换算');
    }
    const f = state.fields;
    if (outer) outerGeometry(state,kind);
    const P = value(f.POLES), Q = value(f.Q), M = value(f.M);
    if (P && P%2!==0) bad.push('常规旋转磁场的磁极总数应为偶数');
    if (kind==='im3' || kind==='im1') {
      const hz = range(v.FN) || range(p.FN), rpm = range(v.NN) || range(p.NN);
      if (P && hz && rpm && rpm.lo>=120*hz.hi/P) bad.push('该极数与额定频率下，轴速未低于同步速，请核对转速口径');
      if (P && hz && rpm && rpm.hi<120*hz.lo/P) checks.push('额定电动工况满足 NN < 120 × FN / POLES');
    }
    const topology = [v.STRUCT,p.STRUCT,s?.type,s?.object].join(' ');
    const radial = !/外转子|轴向|盘式|直线|轴径向|无铁心/.test(topology) &&
      !['linear','axial','dc','step','srm','unknown'].includes(kind);
    if (!outer && radial && (f.DI || f.DR || f.DS)) {
      assumptions.push('按同心径向内转子、同一截面和单边气隙核算。');
      if (f.DS && hard.DOUT && f.DS.lo>hard.DOUT.hi) bad.push('铁心外径 DS 超过机壳外径 DOUT');
      if (f.DI && f.GAP) {
        const dr = {lo:f.DI.lo-2*f.GAP.hi,hi:f.DI.hi-2*f.GAP.lo};
        if (dr.hi<=0) bad.push('气隙大于或等于孔半径');
        else if (dr.lo>0) add(state,'DR',dr,'DI − 2 × GAP');
      } else if (f.DR && f.GAP) {
        add(state,'DI',{lo:f.DR.lo+2*f.GAP.lo,hi:f.DR.hi+2*f.GAP.hi},'DR + 2 × GAP');
      } else if (f.DI && f.DR && f.DI.lo>f.DR.hi) {
        add(state,'GAP',{lo:(f.DI.lo-f.DR.hi)/2,hi:(f.DI.hi-f.DR.lo)/2},'(DI − DR) / 2');
      }
      if (f.DS && f.DI && f.DS.hi<=f.DI.lo) bad.push('铁心外径 DS 必须大于孔径 DI');
      if (f.DI && f.DR && f.DI.hi<=f.DR.lo) bad.push('孔径 DI 必须大于转子外径 DR');
      if (f.DR && hard.DSHAFT && hard.DSHAFT.lo>=f.DR.hi) missing.push('轴伸径不小于转子外径，请核对轴段');
      if (f.DI && f.DR && f.GAP && !bad.length) checks.push('几何范围满足 DI = DR + 2 × GAP');
      if (f.DS && f.DI && hard.SPLIT) add(state,'SPLIT',{lo:f.DI.lo/f.DS.hi,hi:f.DI.hi/f.DS.lo},'DI / DS');
      if (f.DI && f.DR && hard.DAVG) add(state,'DAVG',{lo:(f.DI.lo+f.DR.lo)/2,hi:(f.DI.hi+f.DR.hi)/2},'(DI + DR) / 2');
      if (f.DI && Q) add(state,'SLOTPITCH',mul(f.DI,Math.PI/Q),'等距定子孔圆 π × DI / Q');
    }
    if (P && Q && M && ['im3','pmsm','bldc','syn','axial'].includes(kind)) {
      add(state,'QSLOT',Q/(M*P),'Q / (M × POLES)');
      add(state,'SLOTANG',Math.PI*P/Q,'等槽距 π × POLES / Q');
    }
    return state;
  }

  // 逐个检查每相线圈数的整数因数，不把两个可行支路数之间的值也当作可行。
  function branchOptions(f,count,u) {
    if (!Number.isSafeInteger(count) || count<1 || count>1e8) return null;
    const has=(key,x)=>!f[key] || (x>=f[key].lo && x<=f[key].hi);
    const possible=[];
    for (let k=1;k*k<=count;k++) {
      if (count%k) continue;
      for (const a of new Set([k,count/k])) {
        const c=count/a;
        if (!has('BRANCH',a) || !has('CSER',c)) continue;
        const lo=Math.ceil(Math.max(1,f.NC?.lo||1,(f.NT?.lo||1)/c,(f.ZS?.lo||1)/u));
        const hi=Math.floor(Math.min(f.NC?.hi??Infinity,(f.NT?.hi??Infinity)/c,(f.ZS?.hi??Infinity)/u));
        if (lo<=hi) possible.push({a,c,lo,hi});
      }
    }
    return possible.sort((a,b)=>a.a-b.a);
  }

  function wind(base,u) {
    const t = {fields:{...base.fields},hard:base.hard,bad:[],checks:[...base.checks],
      assumptions:[...base.assumptions],missing:[...base.missing]};
    const f=t.fields, {bad,assumptions,checks,missing}=t;
    const Q=value(f.Q), P=value(f.POLES), q=Q/(3*P), alpha=Math.PI*P/Q;
    const full=Q/P;
    const pitch=value(f.PITCH) ?? (u===2 && f.PITCH ? Math.min(full,Math.floor(f.PITCH.hi)) : full);
    const coils=Q*u/2;
    add(t,'LAYERS',u,'分支条件，须查槽截面');
    add(t,'COILS',coils,'全部槽有效，Q × LAYERS / 2');
    if (pitch<1 || pitch>full || (u===1 && pitch!==full)) {
      bad.push('当前示例单层只检验整距，双层只检验不超过整距的等跨距排布');
      return t;
    }
    add(t,'PITCH',pitch,pitch===full?'整距假设 Q / POLES':'已给双层跨距');
    if (bad.length) return t;
    if (base.fields.PITCH && !value(base.fields.PITCH)) assumptions.push('跨距在给定范围内取 '+pitch+' 槽距作示例，未穷举全部跨距。');
    assumptions.push('假设三相对称、60° 相带、等匝等跨距，无空槽。'+
      (pitch===full?'按整距演算。':'按指定跨距演算。')+'未验证线圈端部空间和温升。');
    // 每极每相 q 槽。单层让前一极的每个槽与下一极配对，双层则每槽放置一条上层边。
    if (coils%3 || !Number.isInteger(q) || q<=0) bad.push('线圈不能按当前对称整数槽方案均分');
    checks.push('每极每相 '+q+' 槽，每相 '+(coils/3)+' 只线圈。');
    const kp=Math.abs(Math.sin(pitch*alpha/2));
    const kd=Math.abs(Math.sin(q*alpha/2)/(q*Math.sin(alpha/2)));
    add(t,'KP',kp,'|sin(PITCH × α/2)|，α 为槽电角');
    add(t,'KD',kd,'|sin(qα/2) / (q sin(α/2))|');
    add(t,'KW',kp*kd,'基波 KP × KD，不计斜槽');
    const options=branchOptions(f,coils/3,u);
    if (options && !options.length) {
      bad.push('BRANCH、CSER 或匝数与每相 '+coils/3+' 只线圈不符，无法按等匝整数支路排布');
      return t;
    }
    if (options?.length===1) {
      const {a,c,lo,hi}=options[0];
      add(t,'BRANCH',a,'满足线圈数与给定条件的整数支路数');
      add(t,'CSER',c,'COILS / (3 × BRANCH)');
      if (lo===hi) add(t,'NC',lo,'支路匝数与槽内导体数的整数约束');
    } else if (options?.length && options.length<=8 && f.BRANCH) {
      checks.push('仅按线圈数整除与匝数检查，BRANCH 可选 '+options.map(o=>o.a).join('、')+'。');
    }
    const a=value(f.BRANCH), nc=value(f.NC), nt=value(f.NT), c=value(f.CSER);
    const series = a ? coils/(3*a) : c ?? (nc && nt ? nt/nc : null);
    if (series!=null) {
      const branch=coils/(3*series);
      if (!Number.isInteger(series) || !Number.isInteger(branch) || series<1 || branch<1) {
        bad.push('每相线圈不能按指定支路或匝数等分');
      } else {
        add(t,'BRANCH',branch,'COILS / (3 × CSER)');
        add(t,'CSER',series,a?'COILS / (3 × BRANCH)':'由串联匝数与每线圈匝数核对');
        if (nc) add(t,'NT',nc*series,'NC × CSER');
        if (nt) add(t,'NC',nt/series,'NT / CSER，等匝须为整数');
        if (branch>1) missing.push('还需核对各并联支路电势的相位与幅值');
      }
    } else missing.push('核对每相并联支路数 BRANCH 和串联接线图');
    if (value(f.NC)) add(t,'ZS',u*value(f.NC),'每槽有效导体数 LAYERS × NC');
    else missing.push('每线圈匝数 NC 尚未确定');
    return t;
  }

  function distinguish(candidates,v) {
    const answer=[];
    for (const [id,label] of Object.entries(names)) {
      if (value(range(v[id]))!=null) continue;
      const data=candidates.map(c=>c.fields.find(f=>f.id===id)).filter(Boolean);
      if (data.length<2) continue;
      // 缺项在任一回答下均无法排除。闭区间最大重叠数必在某个左端点达到。
      const max=Math.max(...data.map(x=>data.filter(r=>r.lo<=x.lo && r.hi>=x.lo).length));
      const eliminate=data.length-max;
      if (eliminate>0) answer.push({id,eliminate,reason:label+'可区分 '+unique(data.map(fmt)).join('、')+'。'});
    }
    return answer.sort((a,b)=>b.eliminate-a.eliminate).slice(0,4);
  }

  function generate(db,values={},kind='unknown',opts={},core={}) {
    const candidates=[], rejected=[], issues=[], tips=[], summary=[];
    const out={candidates,rejected,issues,tips,summary,distinguish:[]};
    const stop=msg=>{issues.push(msg);return out;};
    if (Object.keys(core.invalid||{}).length) return stop('请先补齐输入或修复范围，结构枚举已暂停。');
    if (core.conflicts?.length) return stop('请先解决 '+core.conflicts.map(x=>x.id).join('、')+' 的输入与公式冲突。');
    if (opts.joint?.status==='infeasible') return stop('联合约束不相容，已暂停结构枚举。');
    const radial=!['axial','linear'].includes(kind);
    if (radial && opts.rotor && core.rotor && opts.rotor!==core.rotor) return stop('请按当前转子位置重新计算。');
    opts={...opts,rotor:radial?opts.rotor??core.rotor:''};
    const outer=opts.rotor==='outer';
    const interval=root.MMInterval || (typeof require==='function' && require('./interval.js'));
    if (interval) values=interval.admissible(values,kind,true,opts);
    else if (outer) return stop('缺少外转子几何计算模块。');
    const hard=constraints(values,core,kind,outer);
    const linked=[...(opts.joint?.slotPairs||[])];
    for(const k of ['Q','POLES','PP']){
      const domain=opts.joint?.ranges?.[k];
      if (domain?.changed && range(domain)) hard[k]=hard[k]?bound(hard[k],domain):range(domain);
    }
    if (!linked.length && opts.joint && value(hard.Q) && value(hard.POLES) &&
        (opts.joint.ranges?.Q?.changed||opts.joint.ranges?.POLES?.changed)) {
      linked.push({Q:value(hard.Q),POLES:value(hard.POLES)});
    }
    if (Object.values(hard).some(r=>r.lo>r.hi && !near(r.lo,r.hi))) return stop('机型、相数或极数约束互相冲突。');
    const records=comparable(db,values,kind,opts,core,out);
    const conditionalPairs=()=>{
      for(const pair of linked.slice(0,4)){
        const group=generate(db,{...values,...pair},kind,{...opts,samples:false,fromPair:true},core);
        const code='Q'+pair.Q+'-P'+pair.POLES;
        for(const c of group.candidates){
          c.id=code+'-'+c.id;
          c.title=c.title.replace('已知槽极组合',pair.Q+' 槽 '+pair.POLES+' 极');
          c.assumptions.unshift('槽数与极数来自同一个未被排除的联合分支。');
          for (const f of c.fields) if (['Q','POLES'].includes(f.id)) f.basis='联合约束条件分支 '+code;
          candidates.push(c);
        }
        for(const r of group.rejected)rejected.push({...r,id:code+'-'+r.id});
      }
      summary.push('保留 '+linked.length+' 组槽极配对，按前 '+Math.min(4,linked.length)+' 组分别展开绕组假设。');
      tips.push('结构候选源自联合分支，尚未核实实物、接线与制造条件。');
      out.distinguish=distinguish(candidates,values);
      if(!candidates.length)issues.push('保留的槽极配对未产生适用的整数槽绕组候选。');
      return out;
    };
    if (!records.length && kind==='im3' && value(hard.Q) && value(hard.POLES)) {
      records.push(null);
      tips.push('仅按给定槽极组合检验绕组条件，未证实对应型号、功率和机座。');
    }
    const push=(s,t,u)=>{
      const key=s?.id || 'INPUT';
      const id=key+(u?'-L'+u:'');
      if(linked.length&&!linked.some(p=>['Q','POLES'].every(k=>!t.fields[k]||overlap(t.fields[k],range(p[k]))))){
        t.bad.push('槽数与极数不属于同一可行分支');
      }
      if (t.bad.length) {
        rejected.push({id,reason:unique(t.bad).join('。')});
        return;
      }
      const fields=Object.values(t.fields);
      if (!fields.some(x=>!['M','POLES'].includes(x.id))) return;
      if (u && !hard.LAYERS && !s?.params.LAYERS) t.missing.push('原始绕组的槽内层数 LAYERS 仍需核实');
      if (s && !t.fields.LSTACK && !/直线|轴向/.test(s.type)) t.missing.push('缺少叠压总长 LSTACK');
      const title=(s?.object || '已知槽极组合')+(u?' · '+(u===1?'单层':'双层')+
        (value(t.fields.PITCH)===value(t.fields.Q)/value(t.fields.POLES)?'整距':'短距'):'');
      candidates.push({id,title,source:s?.group||'条件推演',sample:s?.id||'',ref:s?.source||'',
        grade:u?'条件假设':'结构参考',fields,checks:unique(t.checks),assumptions:unique(t.assumptions),
        missing:unique(t.missing)});
    };
    for (const s of records) {
      const t=start(s,values,kind,hard,outer);
      const q=value(t.fields.QSLOT);
      const shapeText=[s?.params.WTYPE,values.WTYPE].join('');
      const layer=/单层/.test(shapeText)?1:/双层/.test(shapeText)?2:0;
      const possible=kind==='im3' && q>0 && Number.isInteger(q) && !/同心|不等|变极/.test(shapeText);
      if (t.bad.length) {push(s,t);continue;}
      if (possible) {
        for (const u of [1,2]) {
          if (layer && layer!==u) {
            rejected.push({id:(s?.id||'INPUT')+'-L'+u,reason:'与明示绕组型式不符'});
            continue;
          }
          push(s,wind(t,u),u);
        }
      } else if (s) {
        if (q && !Number.isInteger(q)) t.missing.push('分数槽需按实际槽相图求相量和，未套用整数槽系数');
        if (kind==='im3' && !q) t.missing.push('核对定子槽数 Q 和总极数 POLES');
        push(s,t);
      } else tips.push('当前只枚举三相对称整数槽绕组。分数槽需提供槽相图或实物绕组记录。');
    }
    if (!candidates.length && kind==='im3' && linked.length && !opts.fromPair) return conditionalPairs();
    if (!candidates.length) {
      tips.push('暂无可支持的结构分支。'+(kind==='linear'?'可补充完整型号、连续推力或法向气隙。':
        kind==='axial'?'仅比较相同定转子组合的轴向磁通样本。':outer?'仅比较明确标注外转子的样本。':'可补充完整型号、机座、总极数或定子槽数。'));
      if (rejected.length) issues.push('已排除不满足当前约束的记录或分支，请核对原始读数。');
      return out;
    }
    const sources=unique(candidates.map(c=>c.sample).filter(Boolean));
    summary.push((sources.length?'引用 '+sources.length+' 条原始记录。':'依据输入的槽极组合。')+
      '保留 '+candidates.length+' 个结构分支，同一记录的不同假设只计一条记录。');
    if (candidates.some(c=>c.grade==='条件假设')) {
      tips.push('所列绕组是有条件的排布示例，不能据此确认原机层数、匝数或可制造性。');
    }
    out.distinguish=distinguish(candidates,values);
    if (out.distinguish.length) {
      const d=out.distinguish[0];
      tips.unshift('优先核对 '+d.id+'（'+names[d.id]+'）。按准确读数，至少可排除 '+d.eliminate+' 个当前分支。');
    }
    return out;
  }
  root.MMCandidates={generate};
  if (typeof module!=='undefined' && module.exports) module.exports=root.MMCandidates;
})(globalThis);
