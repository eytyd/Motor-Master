// SPDX-License-Identifier: GPL-3.0-only AND CC-BY-4.0
// Code GPL-3.0-only. Selected data by Ragusa, Dobák, Beatrice and Fiorillo (2023).
// CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · third-party/ribbon-notices.txt
;(function (root) {
  'use strict'
  const source = 'Ragusa et al. · HEFMAG (2023) v1.0.0'
  const doi = '10.5281/zenodo.8292861'
  const url = 'https://zenodo.org/records/8292861'
  const license = 'CC-BY-4.0'
  const frequencies = [50, 100, 200, 500, 1000, 2000]
  const peaks = [0.05, 0.1, 0.2, 0.5] // label Jp_XmT in source, converted to T
  // Sample id, thickness µm, density kg/m³, cycle loss J/m³ for each frequency and peak.
  const data = /* BEGIN EXPERIMENTS */[
    [1, 13.65, 7730, [[0.00639, 0.03713, 0.15648, 0.87424], [0.00667, 0.03727, 0.16137, 0.91037], [0.00742, 0.03989, 0.17486, 1.0115], [0.00818, 0.04455, 0.1992, 1.2441], [0.00913, 0.04904, 0.22598, 1.5002], [0.01144, 0.05961, 0.27437, 1.9677]]],
    [2, 25, 7730, [[0.01748, 0.09303, 0.2851, 0.86377], [0.01804, 0.09817, 0.30162, 0.94508], [0.0196, 0.10284, 0.30405, 1.1474], [0.02188, 0.11531, 0.39425, 1.5395], [0.02505, 0.12777, 0.45628, 1.958], [0.03004, 0.15043, 0.55327, 2.6629]]],
    [3, 12.9, 7200, [[0.011, 0.06956, 0.40251, 2.4423], [0.01099, 0.07008, 0.40966, 2.512], [0.01154, 0.07194, 0.42717, 2.6561], [0.01225, 0.07616, 0.46128, 2.9497], [0.01316, 0.08086, 0.49514, 3.238], [0.01552, 0.09069, 0.5409, 3.7065]]],
    [4, 20.3, 7200, [[0.00389, 0.02564, 0.20225, 1.8441], [0.00409, 0.02703, 0.20332, 1.95863], [0.00436, 0.02761, 0.19801, 2.12019], [0.00501, 0.03105, 0.20073, 2.31742], [0.00596, 0.03471, 0.2043, 2.51457], [0.00838, 0.04426, 0.2316, 2.81212]]]
  ]/* END EXPERIMENTS */
  const records = Object.freeze(data.map(([sample, thicknessUm, densityKgM3, matrix]) => {
    const amorphous = sample === 1 || sample === 2
    const alloy = amorphous ? 'Co67' : 'FMET'
    const ribbonTable = Object.freeze(matrix.flatMap((row, i) => row.map((energy, j) => {
      const frequency = frequencies[i]
      const power = Number((energy * frequency).toPrecision(12))
      return Object.freeze([frequency, peaks[j], energy, power])
    })))
    return Object.freeze({
      id: 'hefmag-ribbon-' + sample,
      name: 'HEFMAG · ' + alloy + ' · ' + thicknessUm + ' µm',
      sample, source, license, url, doi, kind: 'ribbon', referenceOnly: true,
      thicknessUm, densityKgM3, ribbonTable,
      notes: (amorphous ? '钴基非晶带材' : '铁基纳米晶带材') + '，横向各向异性。原表为每周期体积损耗，功率密度按频率换算。仅供比较。',
      notesEn: (amorphous ? 'Co-based amorphous ribbon' : 'Fe-based nanocrystalline ribbon') + ' with transverse anisotropy. Power density is cycle energy per volume multiplied by frequency. For comparison only.'
    })
  }))
  const api = Object.freeze({ records, source, license, doi, url })
  root.MMRibbon = api
  if (typeof module !== 'undefined' && module.exports) module.exports = api
})(globalThis)
