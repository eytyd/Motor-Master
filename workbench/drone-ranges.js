// SPDX-License-Identifier: GPL-3.0-only
// An optional, homogeneous set of multirotor outrunners. Never mix these
// manufacturer maxima with rated values, measurements or formula inputs.
(function (root) {
  'use strict'
  const present = x => x != null && String(x).trim() !== ''
  const positive = x => Number.isFinite(x) && x > 0
  function span(x) {
    const lo = +(typeof x === 'object' ? x.lo : x)
    const hi = +(typeof x === 'object' ? x.hi : x)
    if (positive(lo) && positive(hi) && lo <= hi) return {lo, hi}
  }
  function valid(row) {
    return row?.id && row.family && row.title && row.url &&
      positive(row.KV) && positive(row.MASS) && positive(row.BIMAX) &&
      Number.isInteger(row.minS) && Number.isInteger(row.maxS) &&
      row.minS > 0 && row.minS <= row.maxS
  }
  function estimate(known = {}, kind, opts = {}) {
    const data = opts.droneSamples
    if (kind !== 'bldc' || opts.rotor !== 'outer' || !Array.isArray(data) || !data.length) return []
    const rawCurrent = !present(known.BI_KIND) && !present(known.BI_SEC)
    const matches = [], rules = []
    // These search windows are heuristics, not measurement tolerances.
    for (const [id, name, margin] of [['KV','Kv',20], ['MASS','质量',25], ['BIMAX','最大电流',20]]) {
      if (!present(known[id]) || (id === 'BIMAX' && !rawCurrent)) continue
      const range = span(known[id])
      if (!range) return []
      matches.push(row => row[id] >= range.lo * (1 - margin/100) && row[id] <= range.hi * (1 + margin/100))
      rules.push(name + ' ±' + margin + '%')
    }
    // Pack size alone cannot identify a motor. Only use battery voltage as
    // a filter, not a continuous voltage rating, nor a working-point voltage.
    if (!matches.length) return []
    for (const [id, label, fallback] of [['BV_MAX','最高串数',4.2], ['BV_RATED','适用串数',3.7]]) {
      if (!present(known[id])) continue
      const voltage = span(known[id]), cell = opts.cells?.[id] ?? fallback
      if (!voltage || !positive(cell)) return []
      const lo = Math.ceil(voltage.lo / cell - 1e-9), hi = Math.floor(voltage.hi / cell + 1e-9)
      if (lo > hi) return []
      matches.push(row => row.maxS >= lo && (id === 'BV_MAX' ? row.maxS : row.minS) <= hi)
      rules.push(label + '按 ' + cell + ' V/节折算')
    }
    const rows = new Map()
    for (const row of data) if (valid(row) && matches.every(test => test(row))) rows.set(row.id, row)
    const peers = [...rows.values()], families = new Set(peers.map(row => row.family)).size
    if (families < 2) return []
    const results = []
    for (const id of ['MASS','KV','BIMAX']) {
      if (present(known[id]) || (id === 'BIMAX' && !rawCurrent)) continue
      const series = peers.map(row => row[id])
      const lo = Math.min(...series), hi = Math.max(...series)
      if (!(hi > lo)) continue
      const current = id === 'BIMAX' || (rawCurrent && present(known.BIMAX))
      const note = ['仅适用于多旋翼无人机外转子，其他用途须另行核实。']
      if (current) note.push('厂标最大电流未注明端口和持续时间，不能据此设限流或推算额定值。')
      if (id === 'MASS') note.push('厂家未说明是否含引线。')
      if (!rawCurrent && present(known.BIMAX)) note.push('电流口径或时长无法核对，未按电流筛选。')
      results.push({
        id, lo, hi, method: '多旋翼外转子样本',
        grade: !current && families >= 3 && matches.length >= 2 && hi/lo <= 2 ? '较低' : '低',
        reason: '单一厂家，' + families + ' 种机型、' + peers.length + ' 个绕组版本，按 ' +
          rules.length + ' 项条件筛选' + (current ? '，电流测试条件不全' : ''),
        note: note.join(''),
        formula: rules.join('，') + '。取匹配样本的最小值至最大值。',
        refs: [...rows.keys()], n: peers.length
      })
    }
    return results
  }
  root.MMDroneRanges = {estimate}
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MMDroneRanges
})(globalThis)
