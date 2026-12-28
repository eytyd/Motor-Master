// SPDX-License-Identifier: GPL-3.0-only
// Compilation logic only. Each measured dataset retains CC BY 4.0.
(function(root){
 'use strict'
 const UF=root.MMUFSC||require('./ufsc-data')
 const HE=root.MMHEFMAG||require('./hefmag-data')
 const ST=root.MMStress||require('./open-stress')
 const RI=root.MMRibbon||require('./open-ribbon')
 const groups=[['UFSC',UF],['HEFMAG',HE],['Stress',ST],['Ribbon',RI]]
 const records=Object.freeze(groups.flatMap(([family,db])=>
   db.records.map(m=>Object.freeze({...m,family}))))
 const eligible=records.filter(m=>m.verifiedLoss===true)
 const reference=m=>{
   if(!eligible.includes(m))throw Error('Unsupported measurement')
   return m.name+' · '+m.density+' kg/m³ · '+m.thickness+' mm · 50/100 Hz · Silva et al. (2025) · https://doi.org/'+m.doi+
     ' · J/kg × Hz → W/kg · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'
 }
 const bands=m=>[...new Set(m.lossTable.map(r=>r[0]))].map(hz=>{
   const rows=m.lossTable.filter(r=>r[0]===hz)
   return {hz,min:rows[0][1],max:rows.at(-1)[1],count:rows.length}
 })
 const api=Object.freeze({records,eligible:Object.freeze(eligible),reference,bands})
 root.MMExperiments=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
