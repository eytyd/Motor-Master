// SPDX-License-Identifier: GPL-3.0-only
/* 区间证据。匹配以整行核对，估算保留各路径的独立工况和来源。 */
(function (root) {
  'use strict';
  const words = s => s.trim().split(/\s+/);
  const types = {
    im1:['异步'], im3:['异步'], pmsm:['永磁同步及伺服'], axial:['永磁同步及伺服'], dc:['有刷直流'],
    bldc:['永磁无刷'], step:['步进'], syn:['同步磁阻','电励磁同步'],
    srm:['开关磁阻'], linear:['直线']
  };
  const coded = new Set(words('FRAME MODEL MAKER MAT CONN FEGRADE BEARING STRUCT WTYPE IPCODE ICCODE IECODE INSUL DUTY SY_GRADE'));
  const discrete = new Set(words('FN POLES PP Q IM_Q2 X_IM_BARS M BRANCH NC NT PITCH LAYERS NWIRE DC_SEG ZS COILS ST_ZR SR_NR SR_NS AX_N SY_BAR'));
  const anchors = new Set(words('PN MODEL FRAME DOUT DS DI DR DRI LSTACK MASS HAX DSHAFT Q IM_Q2 LN_CONT TCONT TN LALL ST_HOLD'));
  // 代号、运行点、温升和损耗没有同一工况保证，不把这些读数移到目标电机。
  const targets = words('DS DI LSTACK GAP DR Q IM_Q2 X_IM_BARS NT NC LFE AX_G SY_HM ST_ZR ST_ANGLE ST_HOLD SR_NR SR_NS DC_SEG LN_GAP LN_CONT BRANCH LAYERS PITCH NWIRE DWIRE DINS BOPEN BTMIN HSLOT HY TLAM MLT ASLOT SY_ARC SY_ALPHA POLES PP PN NN FN UN INOM TN ETAN PFN MASS DOUT LALL HAX DSHAFT LSHAFT J DC_KT DC_KN');
  const axialTargets = words('AX_G AX_RO AX_RI Q NT NC SY_HM BRANCH LAYERS PITCH NWIRE DWIRE POLES PP MASS DOUT LALL');
  const linearTargets = words('LN_GAP LN_TAU LN_CONT LN_PEAK LN_KF LN_NORMAL LN_STROKE');
  const outerTargets = ['DS','DRI',...targets.filter(id=>!['DS','DI','DR','AX_G','LN_GAP','LN_CONT'].includes(id))];
  const norm = v => String(v ?? '').normalize('NFKC').toUpperCase().replace(/\s+/g,'').replace(/[‐‑−–]/g,'-');
  const blank = v => v == null || String(v).trim() === '';
  const point = n => n && n.lo === n.hi && Number.isFinite(n.lo) ? n.lo : undefined;
  const textNode = (id,text) => ({id,source:'输入',text:String(text),deps:[]});
  const rangeNode = (id,lo,hi) => ({id,source:'输入',lo,hi,deps:[]});
  const format = n => n.text ?? (n.lo === n.hi ? String(n.lo) : n.lo + '–' + n.hi);
  const inside = (v,n) => v >= n.lo && v <= n.hi;
  const unique = list => [...new Set(list)];

  function inputs(values,issues) {
    const nodes = Object.create(null);
    for (const [id,value] of Object.entries(values)) {
      if (blank(value)) continue;
      if (typeof value === 'object') {
        if (coded.has(id) || blank(value.lo) || blank(value.hi) ||
            !Number.isFinite(+value.lo) || !Number.isFinite(+value.hi) || +value.lo > +value.hi) {
          issues.push(id + ' 请填写有效的闭区间或原始代号。');
          continue;
        }
        nodes[id] = rangeNode(id,+value.lo,+value.hi);
      } else if (coded.has(id) || (typeof value === 'string' && !Number.isFinite(+value))) {
        nodes[id] = textNode(id,value);
      } else if (Number.isFinite(+value)) nodes[id] = rangeNode(id,+value,+value);
      else issues.push(id + ' 必须为有限数。');
    }
    return nodes;
  }
  function code(raw) {
    const m = norm(raw).match(/^(63|71|80)[12]$/) || norm(raw).match(/^(\d{2,3})(?:[SML]\d*)?$/);
    return m ? +m[1] : NaN;
  }
  function phases(s) {
    return s.params.M ?? (/三相/.test(s.type) ? 3 : /单相/.test(s.type) ? 1 : undefined);
  }
  // A BLDC label or the presence of a rotor diameter does not establish
  // which surface faces the stator. Keep unclassified rows out of outer mode.
  function rotorMatches(s,kind,rotor) {
    if (kind==='axial' || kind==='linear') return true;
    const description=[s.params.STRUCT,s.type,s.object].join(' ');
    const tag=norm(s.rotor || s.params.ROTOR);
    const outer=tag==='OUTER'||tag==='外转子'||/外转子|外转式|\boutrunner\b|\b(?:outer|external)[ -]?rotor\b/i.test(description);
    const inner=tag==='INNER'||tag==='内转子'||/内转子|内转式|\binrunner\b|\b(?:inner|internal)[ -]?rotor\b/i.test(description);
    if (rotor && (/轴向磁通|盘式|直线电机/.test(description) || s.category==='直线')) return false;
    return rotor==='outer' ? outer && !inner : !outer;
  }
  function applies(s,kind,series,options,nodes) {
    if (!options.includeTransport && s.group === '交通对照') return false;
    if (!options.includeDesign && (s.group === '设计研究' || s.evidence === '论文设计')) return false;
    if (kind !== 'unknown' && !types[kind]?.includes(s.category)) return false;
    if (!rotorMatches(s,kind,options.rotor)) return false;
    if(kind==='axial'){
      if(!/轴向磁通/.test(s.type))return false;
      const faces=s.params.AX_N;
      if(nodes.AX_N&&!inside(faces,nodes.AX_N))return false;
      // Two active faces alone do not identify a dual-rotor or dual-stator stack.
      // Use explicit source metadata; an unconfirmed arrangement stays unclassified.
      const description=[s.object,s.condition,s.params.STRUCT].join(' ');
      const topology=faces===1?'1s1r':faces!==2?'':/双定子/.test(description)?'2s1r':/双转子/.test(description)?'1s2r':'';
      if(!topology || (options.topology&&options.topology!==topology))return false;
    }else if(kind!=='unknown'&&/轴向磁通/.test(s.type))return false;
    if ((kind === 'im1' || kind === 'im3') && +phases(s) !== +kind[2]) return false;
    if (!series) return true;
    if (s.group !== '手册选例') return false;
    return series === 'Y2' ? /^Y2-\d/.test(norm(s.family)) : norm(s.family).startsWith(series+'-');
  }
  function actual(s,id) {
    const p = s.params;
    if (!blank(p[id])) return p[id];
    if (id === 'M') return phases(s);
    if (id === 'POLES' && Number.isFinite(p.PP)) return 2*p.PP;
    if (id === 'PP' && Number.isFinite(p.POLES)) return p.POLES/2;
    if (id === 'MODEL' && s.group === '手册选例') return s.object;
  }

  function compare(s,known,tolerance) {
    const matched = [], missing = [], differences = [], deps = [];
    let hard = 0, identity = false, keyword = false, distance = 0, hits = 0, anchor = false;
    for (const n of known) {
      const id = n.id, v = actual(s,id);
      const label = id + ' ' + v;
      const a = norm(v), b = norm(n.text);
      if (id === 'MODEL' || id === 'MAKER') {
        const fullCode = id === 'MODEL' && /^Y2-\d+[A-Z]?\d*-\d+E?$/.test(b);
        if (a && (fullCode ? a === b : a.includes(b))) {
          matched.push(label);
          deps.push(n);
          if (id === 'MODEL' && a === b) identity = true;
          if (a !== b) distance += 0.05;
          continue;
        }
        if (blank(v) && /[^0-9]/.test(b) && norm(s.object).includes(b)) {
          matched.push('名称含“' + n.text + '”');
          keyword = true;
          continue;
        }
      }
      if (blank(v)) { missing.push(id); continue; }
      const numeric = n.text == null && Number.isFinite(+v);
      let ok, d = 0;
      if (numeric) {
        // 明示的区间已经表达不确定性，禁止按百分比再次扩张。
        const exact = n.lo === n.hi;
        const margin = exact && !discrete.has(id) ? Math.abs(n.lo)*tolerance/100 : 0;
        const epsilon = margin ? Number.EPSILON * Math.max(Math.abs(n.lo),Math.abs(+v))*4 : 0;
        ok = v >= n.lo-margin-epsilon && v <= n.hi+margin+epsilon;
        d = Math.abs(v - (n.lo+n.hi)/2) / (Math.max(Math.abs(n.lo),Math.abs(n.hi)) || 1);
      } else {
        ok = a === b;
        if (!ok && id === 'FRAME' && /^\d+$/.test(b) && /^\d+[SML]\d*$/.test(a) && code(a) === +b) {
          ok = true;
          d = 0.02;
        }
      }
      if (ok) {
        matched.push(label);
        deps.push(n);
        if (id !== 'M' && id !== 'FN') hits++;
        if (anchors.has(id)) anchor = true;
      } else {
        differences.push(label + '，输入 ' + format(n));
        if (!numeric || discrete.has(id)) hard++;
      }
      distance += Math.min(3,d);
    }
    const conflicts = differences.length;
    if (missing.length) differences.push('未记录 ' + missing.join('、'));
    if (keyword) differences.push('名称命中，未确认对应型号或厂牌');
    return {s,id:s.id,matched,differences,missing,conflicts,hard,identity,keyword,distance,deps,hits,anchor};
  }
  function search(db,ctx) {
    const {kind,series,nodes,options,match,paths,scope,tolerance} = ctx;
    const known = Object.values(nodes).filter(n => !(n.id === 'PP' && nodes.POLES));
    if (!known.length) {
      match.tips.push(kind==='linear'?'请填写完整型号、连续推力或法向工作气隙。':'请填写完整型号、机座、功率或尺寸，空白不作筛选条件。');
      return;
    }
    const rows = (db.samples || []).filter(s => applies(s,kind,series,options,nodes))
      .map(s => compare(s,known,tolerance))
      .filter(r => r.matched.length || r.conflicts > r.hard);
    const full = rows.filter(r => !r.differences.length);
    const near = rows.filter(r => !r.conflicts);
    const identity = rows.filter(r => r.identity);
    const selected = full.length ? full : identity.length ? identity : near.length ? near :
      rows.some(r => r.matched.length) ? rows.filter(r => r.matched.length) : rows;
    selected.sort((a,b) => +b.identity - +a.identity || a.hard-b.hard ||
      b.matched.length-a.matched.length || a.conflicts-b.conflicts || a.distance-b.distance ||
      a.id.localeCompare(b.id));
    match.count = full.length;
    const limit = Number.isInteger(options.limit) && options.limit >= 0 ? options.limit : 6;
    const listed = selected.slice(0,limit);
    match.matches = listed.map(({id,matched,differences}) => ({id,matched,differences}));
    const families = unique(selected.map(r => r.s.family || r.id)).length;
    match.summary.push('严格匹配 ' + full.length + ' 条，' + (full.length ? '涵盖 ' : '可供对照的记录涉及 ') + families + ' 个设计族。');
    if (!full.length) match.issues.push(!selected.length ? (ctx.outer?'没有与输入相符且明确标注外转子的样本。':kind==='axial'?'当前资料库没有定转子组合与输入条件相符的轴向永磁样本。':'没有可比记录，请核对机型和字段口径。') :
      selected.some(r => r.conflicts) ? '没有严格匹配，存在差异的记录仅供对照。' : '没有严格匹配，未记录项不能视为相符。');
    if (families < selected.length) match.tips.push('同一设计族的变体分别列示，不能视为独立重复验证。');
    if (known.some(n => n.lo < n.hi)) match.tips.push('区间含两端，不叠加点值容差。'+(kind==='linear'?'':'槽数、极数和铭牌频率按原值比较。'));
    if (options.samples === false) {
      match.tips.push('样本参与检索，样本推断已关闭。');
      return;
    }
    let num = 0;
    for (const r of listed) {
      if (r.conflicts || r.keyword) continue;
      const s = r.s;
      // 例外限于型号能够直接定位的记录。未列电压、频率等仍标为缺项。
      const byFrame = series && s.group === '手册选例' && point(nodes.POLES) === s.params.POLES &&
        nodes.FRAME && norm(nodes.FRAME.text) === norm(s.params.FRAME);
      const anchored = byFrame || r.identity;
      if (!anchored && (r.missing.length || !r.anchor || r.hits < 2 || kind === 'unknown')) continue;
      if (num >= 4) {
        match.tips.push('本次仅展示前 4 条符合取证条件的样本路径，可补充条件缩小范围。');
        break;
      }
      const lack = r.missing.length ? '未核实 ' + r.missing.join('、') + '。' : '';
      const margin = r.deps.some(n => n.text == null && !inside(+actual(s,n.id),n))
        ? '部分点值使用 ±' + tolerance + '% 检索容差。' : '';
      const note = s.evidence + ' · ' + s.locator + '。' + lack + margin + '仅反映该条记录，不能保证待测机相同。';
      const deps = [...scope,...r.deps];
      const pool=kind==='axial'?axialTargets:kind==='linear'?linearTargets:ctx.outer?outerTargets:targets;
      const fields = pool.filter(id => !nodes[id] && Number.isFinite(s.params[id])).slice(0,12);
      for (const id of fields) {
        const value = s.params[id];
        paths.push({id,lo:value,hi:value,source:'样本',rule:s.id,ref:s.source,n:1,
          formula:s.object + ' · ' + id + ' 原表记录',note,deps});
      }
      if (fields.length) num++;
    }
    if (num) ctx.summary.push('保留 ' + num + ' 条样本的独立记录，'+(kind==='linear'?'推力、气隙与电流定义需配套核对。':'同机的槽数、极数及尺寸需配套核对。'));
    if (!num && full.length) match.tips.push('现有信息不足以选取结构证据，请确认机型并补充型号、功率或尺寸。');
  }

  function gap(ctx,exp,poles) {
    const {nodes,kind,paths,scope} = ctx;
    if (kind !== 'im3' || !poles || !(nodes.PN?.lo > 0) || point(nodes.FN) !== 50) return;
    if (/高速|实心|直线|轴向|外转子|盘式|特殊/.test([nodes.STRUCT?.text,nodes.IM_CAGE?.text,nodes.MODEL?.text].join(''))) {
      ctx.tips.push('结构或用途较特殊，未套用常规异步机的 50 Hz 气隙公式。');
      return;
    }
    const two = poles === 2;
    const rule = (exp.design || []).find(d => d.id === (two ? 'D0013' : 'D0014') && d.key === 'GAP');
    if (!rule) return;
    const y = p => two ? 0.20 + 0.010*Math.pow(p,0.4) : 0.18 + 0.006*Math.pow(p,0.4);
    const deps = [scope[0],nodes.POLES || nodes.PP,nodes.FN,nodes.PN];
    paths.push({id:'GAP',lo:y(nodes.PN.lo),hi:y(nodes.PN.hi),source:'经验',
      formula:rule.formula,note:rule.condition + ' 仅传播输入端点，未附加误差带。' + rule.locator,
      deps,rule:rule.id,ref:rule.source,n:0});
  }
  function regress(db,ctx,poles) {
    const {series,nodes,scope,paths,tips,issues,summary} = ctx;
    if (!['Y2','Y2-E'].includes(series)) return;
    if (!poles) {
      tips.push('系列尺寸模型需要已确认的单一极数。');
      return;
    }
    const group = (db.models || []).filter(m => m.series === series && m.poles === poles);
    if (!group.length) {
      tips.push(series + ' ' + poles + ' 极没有可用的留组模型，未跨极数借用。');
      return;
    }
    const frame = code(nodes.FRAME?.text);
    const pn = nodes.PN;
    const excluded = new Set();
    const added = [];
    for (const m of group) {
      const power = m.x === 'PN_kW';
      const x = power ? pn : nodes.FRAME;
      if (!x || (!power && m.x !== 'FRAME_code')) continue;
      const a = power ? x.lo/1000 : frame, b = power ? x.hi/1000 : frame;
      if (!(a >= m.lo && b <= m.hi) || (!power && !m.frames.includes(frame))) {
        excluded.add(power ? '功率须完整落在 ' + m.lo + '–' + m.hi + ' kW 内，未沿功率外推。'
          : '该机座代码在本组没有观测，未沿机座外推。');
        continue;
      }
      const f = t => m.a * Math.pow(t,m.b);
      const ya = f(a), yb = f(b);
      const lo = Math.min(ya,yb)*m.r10, hi = Math.max(ya,yb)*m.r90;
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi >= lo && lo > 0)) continue;
      const variable = power ? 'x = PN/1000（kW）' : 'x = 机座数字段 ' + frame + '，非实测轴高';
      const formula = variable + '。y = ' + m.a + ' × x^' + m.b +
        '，下限取 min(y) × ' + m.r10 + '，上限取 max(y) × ' + m.r90;
      const note = series + ' ' + poles + ' 极，' + m.nFrame +
        ' 个机座。按机座留组的实值/预测值 P10–P90，仅作经验带，工况另核。';
      const result = {id:m.target,lo,hi,source:'经验',formula,note,rule:m.id,ref:m.source,
        n:m.n,med:m.med,deps:[...scope,nodes.POLES || nodes.PP,x]};
      paths.push(result);
      added.push(result);
    }
    issues.push(...excluded);
    if (!added.length) {
      if (!pn && !nodes.FRAME) tips.push('可补充额定轴功率或机座代码以估算系列尺寸。');
      return;
    }
    const split = unique(added.filter(x => added.some(y => y.id === x.id && x.hi < y.lo)).map(x => x.id));
    if (split.length) issues.push(split.join('、') + ' 的功率与机座经验带不重叠，请核对型号与规格。');
    summary.push(series + ' ' + poles + ' 极，' + group[0].n + ' 条手册记录。功率、机座和原表选例可能同源，不宜重复计权。');
    tips.push('回归带反映样本留组误差，不代表制造公差或保证覆盖率。');
  }

  function collect(db,exp,values={},kind='unknown',options={}) {
    const paths = [], issues = [], tips = [], summary = [];
    const match = {matches:[],count:0,issues:[],tips:[],summary:[]};
    const out = {paths,match,issues,tips,summary};
    const nodes = inputs(values,issues);
    const outer = options.rotor==='outer' && kind!=='linear' && kind!=='axial';
    if (outer) for (const id of ['DI','DR','SPLIT']) delete nodes[id];
    else delete nodes.DRI;
    const series = norm(options.series);
    const scope = [textNode('KIND',kind)];
    if (series) scope.push(textNode('SERIES',series));
    const tolerance = +(options.tolerance ?? 5);
    const ctx = {...out,scope,nodes,kind,options,series,tolerance,outer};
    if (!Number.isFinite(tolerance) || tolerance < 0) issues.push('筛选容差应为非负百分数。');
    if (nodes.M && ['im3','im1'].includes(kind) && !inside(+kind[2],nodes.M)) issues.push('相数与机型冲突。');
    if (series && kind !== 'im3' && kind !== 'unknown') issues.push('所选系列与机型冲突。');
    if (series && nodes.M && !inside(3,nodes.M)) issues.push('所选系列为三相，输入相数不符。');
    for (const id of ['M','POLES','PP']) {
      const n = nodes[id], step = id === 'POLES' ? 2 : 1;
      if (n && (!(n.lo > 0) || Math.ceil(n.lo/step) > Math.floor(n.hi/step))) {
        issues.push(id + ' 没有可行的正整数取值，请核对总极数和极对数。');
      }
    }
    if (nodes.POLES && nodes.PP && Math.ceil(Math.max(nodes.POLES.lo/2,nodes.PP.lo)) >
        Math.floor(Math.min(nodes.POLES.hi/2,nodes.PP.hi))) issues.push('总极数与极对数冲突。');
    if (issues.length) {
      match.issues.push(...issues);
      return out;
    }
    const poles = nodes.POLES ? point(nodes.POLES) : point(nodes.PP) * 2;
    const model = norm(nodes.MODEL?.text).match(/^Y2-(\d+[A-Z]?\d*)-(\d+)(E?)$/);
    if (model && ((series && series !== (model[3] ? 'Y2-E' : 'Y2')) ||
      (poles && +model[2] !== poles) ||
      (nodes.FRAME && ![model[1],String(code(model[1]))].includes(norm(nodes.FRAME.text))))) {
      issues.push('完整型号与所选系列、极数或机座不符。');
      match.issues.push(...issues);
      return out;
    }
    search(db,ctx);
    if (outer && (kind==='im3'||series) && options.experience !== false) {
      tips.push('外转子不套用常规内转子异步机的气隙经验式和 Y2 系列尺寸回归。');
    } else if (!outer && options.experience !== false) {
      gap(ctx,exp,poles);
      regress(db,ctx,poles);
    }
    return out;
  }

  root.MMEvidence = {collect,rotorMatches};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MMEvidence;
})(globalThis);
