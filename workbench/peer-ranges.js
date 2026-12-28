// SPDX-License-Identifier: GPL-3.0-only
/* 近邻样本给出观察范围。只读原始输入，不把估算值作为下一次估算的条件。 */
(function (root) {
  'use strict'
  const categories = {
    im1:['异步'], im3:['异步'], pmsm:['永磁同步及伺服'], axial:['永磁同步及伺服'],
    dc:['有刷直流'], bldc:['永磁无刷'], step:['步进'], syn:['同步磁阻','电励磁同步'],
    srm:['开关磁阻'], linear:['直线']
  }
  const words = s => s.trim().split(/\s+/)
  const norm = v => String(v ?? '').normalize('NFKC').toUpperCase().replace(/\s+/g,'').replace(/[‐‑−–]/g,'-')
  const blank = v => v == null || !String(v).trim()
  const positive = v => Number.isFinite(+v) && +v > 0
  const discrete = new Set(words('POLES PP M Q IM_Q2 X_IM_BARS AX_N BRANCH NC NT PITCH LAYERS NWIRE COILS ST_ZR SR_NR SR_NS'))
  const codes = new Set(words('FRAME MODEL MAKER CONN DUTY IECODE ICCODE'))
  // 相似度阈值是检索规则，不是参数误差。近邻比例为 max(x,y) / min(x,y)。
  const scale = {
    PN:1.65, TN:1.6, ST_HOLD:1.5, LN_CONT:1.6, LN_PEAK:1.5, MASS:1.5, LSTACK:1.35,
    DS:1.25, DI:1.25, DR:1.25, DRI:1.25, DOUT:1.25, DSHAFT:1.2, HAX:1.2,
    AX_RO:1.25, AX_RI:1.25, LALL:1.25, LBODY:1.25, J:1.4
  }
  const near = {...scale, INOM:1.4, NN:1.12, ETAN:1.1, PFN:1.15, KV:1.2, KT:1.2,
    SY_KELL:1.2, DC_KN:1.2, DC_KT:1.2, LN_KF:1.2, GAP:1.25, AX_G:1.25, LN_GAP:1.25,
    RPH:1.35, LPH:1.35, RLL:1.35, DWIRE:1.2, SY_HM:1.25}
  const fixed = new Set(words('FN NS_N UN BV_RATED BV_MAX ST_ANGLE LN_TAU'))
  const electrical = new Set(words('INOM RPH LPH RLL DC_KN DC_KT KV KT ETAN PFN SY_KELL NT NC BRANCH NWIRE DWIRE'))
  const rated = 'PN NN TN INOM ETAN PFN'
  const targets = {
    im3:rated+' IM_Q2 X_IM_BARS', im1:rated+' IM_Q2 X_IM_BARS',
    pmsm:rated+' SY_HM SY_KELL', syn:rated, srm:'SR_NS SR_NR',
    step:'ST_ANGLE ST_HOLD', dc:'PN NN TN INOM ETAN DC_KT DC_KN',
    bldc:'PN NN TN KV SY_HM SY_KELL', axial:rated+' AX_RO AX_RI AX_G SY_HM SY_KELL',
    linear:'LN_GAP LN_TAU LN_CONT LN_PEAK LN_KF LN_NORMAL LN_STROKE'
  }
  function fields(kind,outer) {
    let list = targets[kind]+' MASS LALL LBODY'
    if (kind !== 'linear') {
      list += ' DSHAFT DOUT J'
      if (kind !== 'axial') list += ' HAX DS GAP LSTACK '+(outer?'DRI':'DI DR')
      if (kind !== 'dc') list += ' Q'
      if (!['step','dc','srm'].includes(kind)) list += ' POLES NC NT BRANCH PITCH LAYERS'
    }
    if (kind !== 'dc') list += ' RPH LPH'
    return words(list+' RLL NWIRE DWIRE')
  }
  function cohort(s,kind,opts) {
    if (!s?.id || !s.params || !categories[kind].includes(s.category)) return
    const design = s.group==='设计研究' || s.evidence==='论文设计'
    if ((s.group==='交通对照' && !opts.includeTransport) || (design && !opts.includeDesign)) return
    if (opts.series) {
      const series = norm(opts.series), family = norm(s.family)
      if (kind!=='im3' || s.group!=='手册选例' ||
        !(series==='Y2' ? /^Y2-\d/.test(family) : family.startsWith(series+'-'))) return
    }
    const evidence = root.MMEvidence || (typeof require==='function' && require('./evidence.js'))
    if (!evidence?.rotorMatches(s,kind,opts.rotor||'inner')) return
    const p = s.params
    const phases = p.M ?? (/三相/.test(s.type)?3:/单相/.test(s.type)?1:undefined)
    if ((kind==='im1' || kind==='im3') && +phases!==+kind[2]) return
    let topology = ''
    if (kind==='axial') {
      if (!/轴向磁通/.test(s.type)) return
      const description = [s.type,s.object,s.condition,p.STRUCT].join(' ')
      topology = +p.AX_N===1 ? '1s1r' : +p.AX_N!==2 ? '' :
        /双定子/.test(description) ? '2s1r' : /双转子/.test(description) ? '1s2r' : ''
      if (!topology || (opts.topology && topology!==opts.topology)) return
    } else if (/轴向磁通|轴径向复合磁通/.test(s.type)) return
    // 分开笼型与绕线型、永磁与励磁、双定子与双转子、产品与设计等资料。
    const type = (s.type || s.category).replace(/^(单相|三相)(?=.*异步)/,'')
    const group = design ? '设计研究' : s.group || '未分组'
    const phase = ['bldc','srm','syn','pmsm','axial'].includes(kind) ? phases : ''
    return {key:[group,type,topology,phase].join('|'),group,type:s.type||type,phases}
  }
  function constraints(known,kind,outer) {
    const out = []
    for (const [id,value] of Object.entries(known)) {
      if (blank(value) || (outer ? ['DI','DR'].includes(id) : id==='DRI')) continue
      if (id==='NS_N' && !blank(known.FN) && (!blank(known.POLES)||!blank(known.PP))) continue
      const anchor = Object.hasOwn(scale,id) || id==='FRAME'
      if (codes.has(id)) {
        if (typeof value==='object') return []
        out.push({id,code:norm(value),anchor})
        continue
      }
      if (!Object.hasOwn(near,id) && !fixed.has(id) && !discrete.has(id)) continue
      const lo = +(typeof value==='object'?value.lo:value), hi = +(typeof value==='object'?value.hi:value)
      if (!positive(lo) || !positive(hi) || lo>hi) return []
      const step = id==='POLES'?2:1
      if (discrete.has(id) && (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
        Math.ceil(lo/step)>Math.floor(hi/step))) return []
      if ((id==='ETAN'||id==='PFN') && hi>1) return []
      // 额定电流配合同口径额定电压也能反映电机容量。
      const power = id==='INOM' && kind!=='bldc' && !blank(known.UN)
      out.push({id,lo,hi,anchor:anchor||power})
    }
    return out
  }
  function compare(s,group,conditions) {
    const p = s.params, missing = [], anchors = []
    let sum = 0, worst = 0, n = 0, broad = false
    for (const {id,code,lo,hi,anchor} of conditions) {
      let v = p[id]
      if (id==='M') v = group.phases
      if (id==='POLES' && blank(v) && positive(p.PP)) v = 2*p.PP
      if (id==='PP' && blank(v) && positive(p.POLES)) v = p.POLES/2
      if (id==='NS_N' && blank(v)) {
        const poles = p.POLES ?? 2*p.PP
        if (!positive(p.FN) || !positive(poles)) return
        v = 120*p.FN/poles
      }
      if (id==='MODEL' && blank(v)) v = s.object
      if (code) {
        const raw = norm(v)
        const frame = raw.match(/^(63|71|80)[12]$|^(\d+)[SML]\d*$/)
        if (raw!==code && !(id==='FRAME' && frame && (frame[1]||frame[2])===code)) return
      } else if (blank(v)) {
        if (discrete.has(id) || lo!==hi || (id==='UN' && conditions.some(c=>c.id==='INOM' && c.anchor))) return
        missing.push(id)
        continue
      } else {
        if (!positive(v) || (discrete.has(id) && !Number.isSafeInteger(+v))) return
        if (lo!==hi || !near[id]) {
          if (+v<lo || +v>hi) return
          if (anchor && hi/lo>1.25) broad = true
        } else {
          const distance = Math.abs(Math.log(+v/lo))/Math.log(near[id])
          if (distance>1+1e-12) return
          sum += distance
          worst = Math.max(worst,distance)
        }
      }
      if (anchor) anchors.push(id)
      if (id!=='PP' || !conditions.some(c=>c.id==='POLES')) n++
    }
    if (!anchors.length) return
    const score = (sum + missing.length)/conditions.length + worst/2
    return {s,group,missing,anchors,n,worst,score,broad}
  }
  function valid(id,value,row,bounds,kind) {
    if (!positive(value) || (discrete.has(id) && !Number.isInteger(value))) return false
    if (id==='POLES' && value%2) return false
    if ((id==='ETAN'||id==='PFN') && value>1) return false
    if (electrical.has(id) && row.missing.some(k=>fixed.has(k))) return false
    // 估值要与用户已给定的几何、推力、异步机同步速边界相容。
    for (const [small,large] of [['DR','DI'],['DI','DS'],['DR','DS'],['DS','DRI'],
      ['DS','DOUT'],['DRI','DOUT'],['DSHAFT','DOUT'],['AX_RI','AX_RO'],['LSTACK','LALL']]) {
      if ((id===small && value>=bounds[large]?.hi) || (id===large && value<=bounds[small]?.lo)) return false
    }
    if ((id==='LN_CONT' && value>bounds.LN_PEAK?.hi) || (id==='LN_PEAK' && value<bounds.LN_CONT?.lo)) return false
    if ((id==='AX_RO' && value*2>bounds.DOUT?.hi) || (id==='DOUT' && value<2*bounds.AX_RO?.lo)) return false
    if (kind==='im1' || kind==='im3') {
      const poles = id==='POLES' ? value : bounds.POLES?.lo ?? 2*bounds.PP?.lo
      const speed = id==='NN' ? value : bounds.NN?.lo
      if (speed>=bounds.NS_N?.hi || poles*speed>=120*bounds.FN?.hi) return false
    }
    return true
  }
  function label(id) {
    return root.MMInterval?.fields[id]?.label || (id==='FRAME' ? '机座' : id)
  }
  function scaleNote(rows,anchors) {
    const id = anchors.find(k=>rows.every(r=>r.anchors.includes(k)))
    const unit = root.MMInterval?.fields[id]?.unit
    if (!id || !unit) return '按 '+anchors.map(label).join('、')+' 等条件选近邻'
    const points = rows.map(r=>+r.s.params[id])
    const lo = Math.min(...points), hi = Math.max(...points)
    return '近邻样本的'+label(id)+'为 '+lo+(hi>lo?'～'+hi:'')+' '+unit
  }
  function summarize(id,list) {
    // 每族保留最近一条记录。完全等距的同族变体一起决定边界，只计一个设计族。
    const families = new Map(), rows = []
    for (const r of list) {
      const family = norm(r.s.family || r.s.params.MODEL || r.s.id)
      if (!families.has(family) && families.size<8) families.set(family,r.score)
      if (families.get(family)===r.score) rows.push(r)
    }
    const n = families.size
    if (n<2) return
    const values = [...new Set(rows.map(r=>+r.s.params[id]))].sort((a,b)=>a-b)
    if (values.length<2) return
    const lo = values[0], hi = values[values.length-1]
    const categorical = discrete.has(id) || id==='ST_ANGLE'
    // 连续量相差一个数量级以上，说明仅靠现有尺度无法选出有参考意义的近邻。
    if (!categorical && hi/lo>10) return
    const unique = a => [...new Set(a)]
    const sources = unique(rows.map(r=>r.s.source).filter(Boolean)).length
    const anchors = unique(rows.flatMap(r=>r.anchors))
    const missing = unique(rows.flatMap(r=>r.missing))
    const group = rows[0].group
    const worst = Math.max(...rows.map(r=>r.worst))
    const matched = Math.min(...rows.map(r=>r.n))
    const broad = rows.some(r=>r.broad)
    const weak = n<3 || matched<2 || missing.length || worst>.85 || hi/lo>2 || broad ||
      ['交通对照','设计研究','未分组'].includes(group.group) || rows.some(r=>!r.s.family)
    const grade = weak ? '低' : n>=5 && sources>=2 && matched>=3 && worst<=.5 && hi/lo<=1.5 ? '中等' : '较低'
    const ratio = hi/lo<1.001?'小于 1.001':'约为 '+(hi/lo).toFixed(hi/lo<1.01?3:2)
    const reason = n+' 个设计族，'+sources+' 份标注资料，至少比对 '+matched+' 项，最大值与最小值之比'+ratio+
      (missing.length ? '，部分样本缺'+missing.map(label).join('、') : '')+(worst>.85?'，有样本接近筛选边界':'')+(broad?'，输入区间较宽':'')+'。'
    const note = group.group+' · '+group.type+'，'+scaleNote(rows,anchors)+'。各项独立统计，不能拼成同一工作点。'
    return {id,lo,hi,method:'同类近邻',grade,reason,note,n,refs:rows.map(r=>r.s.id),
      formula:'按归一化对数距离排序，取最近至多 8 个设计族的最小值和最大值。'+(categorical?'只取列出的离散值。':'仅表示样本分布。'),
      ...(categorical?{values}:{}),score:[...families.values()].reduce((sum,d)=>sum+d,0)/n}
  }
  function estimate(db,known={},kind,opts={}) {
    if (!known || opts.samples===false || !Object.hasOwn(categories,kind) || !Array.isArray(db?.samples)) return []
    const outer = opts.rotor==='outer' && !['linear','axial'].includes(kind)
    const conditions = constraints(known,kind,outer)
    if (!conditions.some(c=>c.anchor)) return []
    const bounds = Object.fromEntries(conditions.map(c=>[c.id,c]))
    const groups = new Map()
    for (const s of db.samples) {
      const group = cohort(s,kind,opts)
      if (!group) continue
      const row = compare(s,group,conditions)
      if (!row) continue
      if (!groups.has(group.key)) groups.set(group.key,[])
      groups.get(group.key).push(row)
    }
    for (const list of groups.values()) list.sort((a,b)=>a.score-b.score || a.s.id.localeCompare(b.s.id))
    const result = []
    for (const id of fields(kind,outer)) {
      if (!blank(known[id]) || (id==='POLES' && bounds.PP)) continue
      const options = []
      for (const list of groups.values()) {
        const summary = summarize(id,list.filter(r=>valid(id,+r.s.params[id],r,bounds,kind)))
        if (summary) options.push(summary)
      }
      if (!options.length) continue
      options.sort((a,b)=>a.score-b.score || b.n-a.n || a.refs[0].localeCompare(b.refs[0]))
      const {score,...entry} = options[0]
      result.push(entry)
    }
    return result
  }
  root.MMPeerRanges = {estimate}
  if (typeof module!=='undefined' && module.exports) module.exports = root.MMPeerRanges
})(globalThis)
