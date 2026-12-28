// SPDX-License-Identifier: GPL-3.0-only
/* 离线样本筛选。只使用库内明示的字段，不将运行值改写为额定值。 */
(function (root) {
  'use strict';
  const present = v => v != null && String(v).trim() !== '';
  const norm = v => String(v ?? '').normalize('NFKC').trim().toUpperCase()
    .replace(/[‐‑–−]/g, '-').replace(/\s+/g, '');
  const digits = v => present(v) && Number.isFinite(Number(v));
  const distinct = xs => new Set(xs).size;
  const discrete = new Set(('POLES PP M Q IM_Q2 X_IM_BARS BRANCH LAYERS NC NT NWIRE ST_ZR SR_NR SR_NS ' +
    'DC_SEG ZS COILS PITCH SY_BAR AX_N FN FRAME BEARING').split(' '));
  const categories = {
    im1:['异步'], im3:['异步'], dc:['有刷直流'], pmsm:['永磁同步及伺服'],
    bldc:['永磁无刷'], step:['步进'], syn:['同步磁阻','电励磁同步']
  };
  function phases(s) {
    return s.params.M ?? (/三相/.test(s.type) ? 3 : /单相/.test(s.type) ? 1 : undefined);
  }
  function belongs(s, kind, series) {
    if (kind && kind !== 'unknown' && !categories[kind]?.includes(s.category)) return false;
    if ((kind === 'im3' || kind === 'im1') && +phases(s) !== +kind[2]) return false;
    if (!series) return true;
    if (s.group !== '手册选例') return false;
    const family = norm(s.family);
    if (series === 'Y2') return /^Y2-\d/.test(family);
    return family.startsWith(series + '-');
  }
  function facts(s, id) {
    const p = s.params;
    if (present(p[id])) return p[id];
    if (id === 'M') return phases(s);
    if (id === 'POLES' && digits(p.PP)) return 2 * p.PP;
    if (id === 'PP' && digits(p.POLES)) return p.POLES / 2;
    if (id === 'MODEL' && s.group === '手册选例') return s.object;
  }
  function compare(s, key, wanted, tolerance) {
    const actual = facts(s, key);
    const a = norm(actual), b = norm(wanted);
    if ((key === 'MODEL' || key === 'MAKER') && b) {
      if (a.includes(b)) return {text:key + ' ' + actual, distance:a === b ? 0 : 0.01};
      if (norm(s.object).includes(b) && /[^0-9]/.test(b)) {
        return {text:'名称含“' + wanted + '”', distance:0.05, keyword:true};
      }
    }
    if (!present(actual)) return null;
    const text = key + ' ' + actual;
    if (a === b) return {text, distance:0};
    if (key === 'FRAME' && /^\d+$/.test(b) && /^\d+[SML]\d*$/.test(a) && a.match(/^\d+/)[0] === b) {
      return {text:'FRAME ' + actual + '（数字段）', distance:0.02};
    }
    if (!discrete.has(key) && digits(actual) && digits(wanted)) {
      const distance = Math.abs(+actual - +wanted) / (Math.abs(+wanted) || 1);
      const ok = +wanted === 0 ? +actual === 0 : distance <= tolerance / 100 + 1e-12;
      if (ok) return {text, distance};
      return {text:text + '，输入 ' + wanted, distance:Math.min(distance, 3), diff:true};
    }
    return {text:text + '，输入 ' + wanted, distance:1, diff:true, hard:true};
  }
  function invalid(v, kind) {
    const bad = [];
    if (present(v.POLES) && (!Number.isInteger(+v.POLES) || +v.POLES < 1 || +v.POLES % 2)) {
      bad.push('POLES 应填写正偶数，极对数请填 PP。');
    }
    if (present(v.POLES) && present(v.PP) && +v.POLES !== 2 * v.PP) bad.push('POLES 和 PP 不满足两倍关系。');
    if (present(v.M) && (kind === 'im1' || kind === 'im3') && +v.M !== +kind[2]) bad.push('相数与所选异步机型冲突。');
    return bad;
  }

  function find(db, values = {}, kind = 'unknown', options = {}) {
    const issues = invalid(values, kind), tips = [], summary = [];
    const out = {matches:[], count:0, tips, issues, summary};
    const series = norm(options.series);
    const tolerance = options.tolerance == null ? 5 : Number(options.tolerance);
    const limit = Number.isInteger(options.limit) && options.limit >= 0 ? options.limit : 6;
    const keys = Object.keys(values).filter(k => present(values[k]) && !(k === 'PP' && present(values.POLES) && !issues.length));
    if (!keys.length) {
      tips.push('请补充型号关键词、额定功率、极数或机座。只选机型不足以识别相似电机。');
      return out;
    }
    if (!Number.isFinite(tolerance) || tolerance < 0) {
      issues.push('筛选偏差须为非负的百分数。');
      return out;
    }
    const rows = [];
    const evidence = root.MMEvidence || (typeof require==='function' && require('./evidence.js'));
    for (const s of db.samples || []) {
      if (!belongs(s, kind, series)) continue;
      if (evidence ? !evidence.rotorMatches(s,kind,options.rotor) : options.rotor==='outer') continue;
      if (!options.includeTransport && s.group === '交通对照') continue;
      if (!options.includeDesign && (s.group === '设计研究' || s.evidence === '论文设计')) continue;
      const matched = [], differences = [], missing = [];
      let hard = 0, distance = 0, keyword = false, identity = 0;
      for (const key of keys) {
        const r = compare(s, key, values[key], tolerance);
        if (!r) { missing.push(key); continue; }
        if (r.diff) {
          differences.push(r.text);
          if (r.hard) hard++;
        } else {
          matched.push(r.text);
          if (r.keyword) keyword = true;
          if (key === 'MODEL' || key === 'MAKER') identity++;
        }
        distance += r.distance;
      }
      const conflicts = differences.length;
      // 单个连续量超窗时可以展示最近读数。完全无交集、仅离散冲突的行不作为近邻。
      if (!matched.length && (conflicts === 0 || hard === conflicts)) continue;
      if (missing.length) differences.push('未记录 ' + missing.join('、'));
      if (keyword) differences.push('名称关键词命中，厂牌或型号字段仍需确认');
      rows.push({s, matched, differences, conflicts, identity, hard, distance});
    }
    const strict = issues.length ? [] : rows.filter(r => !r.differences.length);
    const similar = rows.filter(r => !r.conflicts);
    let pool = strict.length ? strict : similar.length ? similar : rows;
    // 身份线索命中却有明确反证时，不让缺失型号的记录遮住该矛盾。
    if (!strict.length && keys.includes('MODEL') && rows.some(r => r.identity && r.matched.some(x => x.startsWith('MODEL ')))) {
      pool = rows.filter(r => r.matched.some(x => x.startsWith('MODEL ')));
    }
    pool.sort((a,b) => b.identity - a.identity || a.hard - b.hard ||
      b.matched.length - a.matched.length || a.conflicts - b.conflicts ||
      a.distance - b.distance || a.s.id.localeCompare(b.s.id));
    out.count = strict.length;
    const families = distinct(pool.map(r => r.s.family || r.s.id));
    summary.push('严格匹配 ' + out.count + ' 条。' + (pool.length ?
      (out.count ? '共 ' : '参考记录 ' + pool.length + ' 条，共 ') + families + ' 个设计族。' : ''));
    if (!pool.length) {
      issues.push('没有可比记录。请核对机型、系列和参数口径，未披露的量不会作为命中。');
      return out;
    }
    if (!strict.length) {
      issues.push(pool.some(r => r.conflicts) ?
        '没有严格匹配。所列记录存在差异，仅供核对输入和原文。' :
        '没有严格匹配。以下记录仅部分相符，缺项不能视为已验证。');
    }
    if (families < pool.length) tips.push('同族变体分别列出，统计独立设计时合并计数。');
    if (pool.some(r => r.s.group === '手册选例')) tips.push('手册选例只覆盖部分规格，未标出的频率或转速不作补填。');
    if (pool.length > 1) {
      const fields = ['IECODE','FRAME','MODEL','POLES','PN','NN','UN','Q','DS','LSTACK','MASS','IPCODE'];
      const scores = fields.filter(k => !keys.includes(k)).map(k => {
        const buckets = new Map();
        for (const r of pool) {
          const value = facts(r.s,k);
          if (present(value)) buckets.set(value,(buckets.get(value) || 0)+1);
        }
        const n = [...buckets.values()];
        return {k, ruledOut:n.length ? n.reduce((a,b) => a+b,0) - Math.max(...n) : 0};
      }).sort((a,b) => b.ruledOut - a.ruledOut);
      if (scores[0]?.ruledOut) tips.push('可优先核对 ' + scores[0].k + '，现有记录在该项上有差异。');
    }
    out.matches = pool.slice(0,limit).map(r => ({id:r.s.id, matched:r.matched, differences:r.differences}));
    return out;
  }

  function frameCode(frame) {
    const s = norm(frame);
    const short = s.match(/^(63|71|80)[12]$/);
    const code = short || s.match(/^(\d{2,3})(?:[SML]\d*)?$/);
    return code ? Number(code[1]) : NaN;
  }
  function estimate(db, values = {}, kind = 'unknown', series = '', options = {}) {
    const results = [], tips = [], issues = invalid(values,kind), summary = [];
    const out = {results,tips,issues,summary};
    const stop = msg => { issues.push(msg); return out; };
    if (series && typeof series==='object') {
      options = series;
      series = options.series;
    }
    if (options.rotor==='outer') return stop('外转子不适用 Y2 系列的内转子尺寸模型。');
    series = norm(series);
    if (!['im3','unknown'].includes(kind)) return stop('尺寸模型仅适用于三相笼型异步电机。');
    if (!['Y2','Y2-E'].includes(series) || !present(values.POLES)) {
      tips.push('请明确选择 Y2 或 Y2-E，并提供总极数及额定轴功率或机座代码。');
      return out;
    }
    if (issues.length) return out;
    if (present(values.M) && +values.M !== 3) return stop('该系列为三相电机，输入相数不符。');
    const poles = Number(values.POLES);
    const models = (db.models || []).filter(m => m.series === series && m.poles === poles);
    if (!models.length) return stop(series + ' ' + poles + ' 极没有满足建模条件的系数，不跨极数借用。');
    const yname = norm(values.MODEL).match(/^Y2-(\d+[A-Z]?\d*)-(\d+)(E?)$/);
    if (yname && (+yname[2] !== poles || (yname[3] ? 'Y2-E' : 'Y2') !== series)) {
      return stop('完整型号与所选系列或总极数冲突。');
    }
    const frame = norm(values.FRAME);
    const code = frameCode(frame);
    if (frame && yname && frame !== yname[1] && String(frameCode(yname[1])) !== frame) {
      return stop('机座与型号中标明的规格冲突。');
    }
    const hasPower = present(values.PN);
    const kw = Number(values.PN) / 1000;
    if (!frame && !hasPower) {
      tips.push('还需 PN（W）或 FRAME 机座代码。轴中心高不能替代机座。');
      return out;
    }
    const pm = models.find(m => m.x === 'PN_kW');
    const fm = models.find(m => m.x === 'FRAME_code');
    if (hasPower && (!pm || !(kw >= pm.lo && kw <= pm.hi))) {
      return stop('额定功率超出该组模型的适用范围' + (pm ? ' ' + pm.lo + '–' + pm.hi + ' kW' : '') + '，不作外推。');
    }
    if (frame && !fm?.frames.includes(code)) return stop('机座数字段未出现在该组手册记录中，请核对系列及规格。');
    const examples = (db.samples || []).filter(s => belongs(s,'im3',series) && +s.params.POLES === poles);
    const same = examples.find(s => (frame && norm(s.params.FRAME) === frame) ||
      (present(values.MODEL) && norm(s.object) === norm(values.MODEL)));
    if (same && hasPower && digits(same.params.PN) && +same.params.PN !== +values.PN) {
      return stop('手册选例 ' + same.id + ' 同规格额定功率为 ' + same.params.PN + ' W，与输入不符，请先核对。');
    }
    const inputs = {PN_kW:hasPower ? kw : null, FRAME_code:frame ? code : null};
    const active = models.filter(m => inputs[m.x] != null && inputs[m.x] >= m.lo && inputs[m.x] <= m.hi);
    const byTarget = new Map();
    for (const m of active) {
      const x = inputs[m.x];
      const y = m.a * Math.pow(x,m.b);
      const result = {id:m.target,value:y,lo:y*m.r10,hi:y*m.r90,model:m.id,n:m.n,med:m.med,
        basis:m.source + ' · ' + series + ' ' + poles + ' 极 · ' +
          (m.x === 'PN_kW' ? x+' kW' : '机座数字段 '+x) + ' · ' + m.nFrame + ' 个机座'};
      if (!byTarget.has(m.target)) byTarget.set(m.target,[]);
      byTarget.get(m.target).push(result);
    }
    const disagreements = [];
    for (const [key,rows] of byTarget) {
      rows.sort((a,b) => a.med - b.med);
      if (rows.length > 1 && (rows[0].lo > rows[1].hi || rows[1].lo > rows[0].hi)) {
        disagreements.push(key);
      }
    }
    if (disagreements.length) {
      const msg = '功率与机座两条路径在 ' + disagreements.join('、') + ' 的经验带不重叠。';
      if (!same || +same.params.PN !== +values.PN) return stop(msg + '请核对功率和机座，暂不推算。');
      issues.push(msg + '手册有同规格记录可核实，优先查看原表，不合并估值。');
    }
    for (const [key,rows] of byTarget) {
      const r = rows[0];
      if (present(values[key])) {
        if (!(values[key] >= r.lo && values[key] <= r.hi)) issues.push(key + ' 实录超出 ' + r.model + ' 经验带，保留原值，请核对规格。');
      } else results.push(r);
    }
    summary.push(series + ' ' + poles + ' 极，' + models[0].n + ' 条手册观测。' +
      (frame && hasPower ? '按目标选留组中位误差较低的模型。' : '仅在已观测范围内估算。'));
    if (same) {
      const dims = ['DS','DI','LSTACK','GAP'].filter(k => present(same.params[k])).map(k => k + ' ' + same.params[k]);
      summary.push('同规格手册选例 ' + same.id + '（mm）' + dims.join('、') + '。');
    } else if (hasPower) {
      const group = (db.handbookGroups || []).find(g => {
        if (g.series !== series || g.poles !== poles) return false;
        const [lo,hi=lo] = String(g.pminmax).split('–').map(Number);
        return kw >= lo && kw <= hi;
      });
      if (group) {
        const spans = Object.entries(group.range || {}).filter(([,r]) => r && r[0] != null && r[2] != null)
          .map(([k,r]) => k + ' ' + (r[0] === r[2] ? r[0] : r[0] + '–' + r[2]));
        if (spans.length) summary.push('同组手册 ' + group.pminmax + ' kW 共 ' + group.n +
          ' 条，实录跨度（mm）' + spans.join('、') + '。');
      }
    }
    tips.push('经验带取按机座留组时实值与预测值之比的 P10–P90，不代表公差或保证覆盖率。');
    tips.push('模型没有使用转速、频率、冷却或厂牌，需另核对工况。');
    return out;
  }
  const api = {find, estimate};
  root.MWMatch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
