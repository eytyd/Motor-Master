// SPDX-License-Identifier: GPL-3.0-only AND CC-BY-4.0
// Code GPL-3.0-only. Selected loss data by Dias, Landgraf, Martin and Franco (2020).
// CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · third-party/stress-notices.txt
;(function (root) {
  'use strict'
  const source = 'Dias et al. (2020) · Mendeley Data v2'
  const doi = '10.17632/fb6jp8t374.2'
  const url = 'https://data.mendeley.com/datasets/fb6jp8t374/2'
  const license = 'CC-BY-4.0'
  // MPa, published mean W/kg, published standard deviation W/kg, three replicate values W/kg.
  const data = /* BEGIN EXPERIMENTS */[
    [0, 1.56429, 0.01448, [1.58218, 1.56398, 1.54671]],
    [2, 1.60967, 0.00376, [1.60444, 1.61314, 1.61143]],
    [4, 1.68352, 0.00888, [1.68806, 1.6914, 1.67111]]
  ]/* END EXPERIMENTS */
  const records = Object.freeze(data.map(([stressMPa, lossWkg, lossStdWkg, samples]) => Object.freeze({
    id: 'dias-loss-' + stressMPa + 'mpa',
    name: 'Dias · ' + stressMPa + ' MPa · 1.7 T / 60 Hz',
    source, license, url, doi, kind: 'loss', referenceOnly: true,
    stressMPa, frequency: 60, peakB: 1.7, lossWkg, lossStdWkg,
    replicatesWkg: Object.freeze(samples),
    notes: '未涂层电工钢。压应力按正值标示。比损耗均值与总体标准差经三次试验复核。单一工况，仅供比较。',
    notesEn: 'Uncoated electrical steel. Compression is shown as positive. Mean specific loss and population SD checked against three tests. Single operating point for comparison only.'
  })))
  const api = Object.freeze({ records, source, license, doi, url })
  root.MMStress = api
  if (typeof module !== 'undefined' && module.exports) module.exports = api
})(globalThis)
