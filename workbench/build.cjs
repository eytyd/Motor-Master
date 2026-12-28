// SPDX-License-Identifier: GPL-3.0-only
/* node workbench/build.cjs [--demo] — no external dependencies. */
const fs = require('node:fs'), path = require('node:path')
const root = path.dirname(__dirname)
const read = p => fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const file = f => read(path.join(__dirname,f))
const legal=JSON.stringify({
  license:read(path.join(root,'LICENSE')),
  notices:read(path.join(root,'NOTICE.md')),
  steelModel:read(path.join(root,'docs','steel-model.md')),
  magnetModel:read(path.join(root,'docs','magnet-model.md')),
  measurements:['ufsc','hefmag','stress','ribbon'].map(key=>read(path.join(root,'third-party',key+'-notices.txt'))).join('\n\n'),
  modelica:read(path.join(root,'third-party','modelica-notices.txt')),
  field:read(path.join(root,'third-party','field-data-notices.txt'))
}).replace(/</g,'\\u003c')
// This distribution builds strictly from the files in the repository.
if(process.argv.length>3 || process.argv[2] && process.argv[2]!=='--demo')
 throw Error('Usage: node workbench/build.cjs [--demo]')
const {dict,exp,db}=require('./demo-data.cjs')
// Keep source snapshots intact. Supply descriptions for new fields in either build.
const knownFields=new Set(dict.parameters.map(f=>f.id))
for(const [id,f] of Object.entries({...require('./profiles.js').fields,DRI:require('./physics.js').fields.DRI})){
 if(!knownFields.has(id))dict.parameters.push({id,name:f.label,unit:f.choices?'枚举':f.unit,meaning:f.hint,group:f.group})
}
for (const [items,key] of [[dict.parameters,'id'],[db.samples,'id'],[db.models,'id']]) {
 if(!Array.isArray(items) || (!items.length&&items===dict.parameters) || items.length!==new Set(items.map(r=>r[key])).size) throw Error('数据不完整，或主键重复')
}
const payload=JSON.stringify({dict,exp,db}).replace(/</g,'\\u003c')
const translations=JSON.stringify(require('./i18n/entries.cjs')()).replace(/</g,'\\u003c')
const worker=['pm-grade-db.js','pm-high-field.js','winding-layout.js','pm-subdomain.js','pm-machine-sdm.js','pm-machine-fem.js','pm-field-cycle.js','pm-field-audit.js','pm-field-link.js','pm-materials.js','pm-section.js','pm-ipm-mesh.js','pm-ipm-band.js','pm-ipm-annular.js','pm-ipm-grid.js','pm-ipm-wave.js','pm-ipm-punch.js','pm-ipm-local.js','pm-ipm-copper.js','pm-ipm-housing.js','pm-ipm-rotor-loss.js','pm-ipm-transient.js','pm-ipm-spectrum.js','pm-ipm-thermal-network.js','pm-ipm-axial.js','pm-ipm-boundary.js','pm-ipm-steady.js','pm-ipm-steel.js','pm-ipm-field.js','wire-sizes.js','slot-geometry.js','pm-drive.js','pm-magnetic.js','pm-inductance.js','pm-losses.js','pm-network.js','pm-spatial-spectrum.js','pm-spatial.js','pm-adaptive.js','pm-loaded.js','pm-dq.js','pm-loss-path.js','pm-operating.js','motor-platform.js','pm-ipm.js','pm-topologies.js','pm-design.js','pm-ipm-edge.js','pm-ipm-speed.js','pm-ipm-thermal.js','pm-ipm-source.js','pm-ipm-opt.js','pm-ipm-cog.js','pm-ipm-convergence.js','pm-ipm-phase.js','ac-design.js','ac-mesh.js','ac-fem.js','ac-motion.js','ac-transient.js','ac-opt.js','pm-field-worker.js'].map(f=>file(f)).join(';\n')
new Function(worker)
const acSamples=JSON.parse(file('validation/mcad/ac33_inputs.json'))
if(Object.keys(acSamples).length!==30)throw Error('Expected 30 AC samples')
const script='globalThis.MMACSamples='+JSON.stringify(acSamples).replace(/</g,'\\u003c')+';\n'+'globalThis.PMFieldSource='+JSON.stringify(worker).replace(/</g,'\\u003c')+';\n'+['physics.js','torque.js','limits.js','profiles.js','battery.js','match.js','design.js','design-range.js','winding-layout.js','winding-parameters.js','winding-design.js','wire-sizes.js','slot-geometry.js','slot-fill.js','slot-diagram.js','slot-view.js','drive-design.js','interval.js','evidence.js','engine.js','input-guide.js','measurement-map.js','joint.js','candidates.js','advisor.js','catalog-ranges.js','peer-ranges.js','drone-ranges.js','reference-ranges.js','view.js','winding-view.js','pm-section.js','pm-drive.js','pm-materials.js','pm-magnetic.js','pm-inductance.js','pm-grade-db.js','pm-high-field.js','pm-ipm-punch.js','pm-ipm-local.js','pm-ipm-copper.js','pm-ipm-housing.js','pm-ipm-rotor-loss.js','pm-ipm-transient.js','pm-ipm-spectrum.js','pm-ipm-thermal-network.js','pm-ipm-axial.js','pm-ipm-boundary.js','pm-ipm-steady.js','pm-ipm-steel.js','pm-magnet-db.js','material-library.js','open-modelica.js','ufsc-data.js','hefmag-data.js','open-stress.js','open-ribbon.js','experimental-materials.js','experiment-view.js','material-import.js','material-shelf.js','material-shelf-view.js','material-book.js','pm-material-view.js','pm-losses.js','pm-loss-view.js','pm-network.js','pm-spatial-spectrum.js','pm-spatial.js','pm-adaptive.js','pm-loaded.js','pm-dq.js','pm-loss-path.js','pm-operating.js','motor-platform.js','pm-ipm.js','pm-topologies.js','pm-design.js','pm-ipm-edge.js','pm-ipm-speed.js','pm-ipm-thermal.js','pm-ipm-source.js','pm-transfer.js','pm-reuse.js','pm-validation.js','pm-dq-check.js','pm-validation-view.js','pm-load-check.js','pm-load-view.js','pm-subdomain.js','pm-field-cycle.js','pm-field-plot.js','pm-field-scan.js','pm-field-options.js','pm-field-view.js','pm-map-view.js','pm-map-check-view.js','pm-ipm-view.js','pm-ipm-cog-view.js','pm-ipm-convergence.js','pm-ipm-phase.js','pm-ipm-reference.js','pm-ipm-field-view.js','pm-ipm-opt-view.js','pm-ipm-speed-view.js','pm-ipm-thermal-view.js','pm-view.js','ac-design.js','ac-field-view.js','ac-view.js','ac-transfer.js','design-launch.js','i18n.js','app.js'].map(f=>{
 const src=file(f);new Function(src);return '\n/* '+f+' */\n'+src+';\n'
}).join('').replace(/<\/script/gi,'<\\/script')
// The four supplied marks stay unmodified in assets. Clip only the embedded icons.
function icon(name){
const motor=file('assets/'+name+'.svg')
 .replace('width="4096" height="3072" viewBox="0 0 724 543"', 'width="512" height="512" viewBox="97 18 512 512"')
 .replace(/<rect id="background"[^>]*\/>/, '<defs><clipPath id="rim"><circle cx="353" cy="274" r="247"/></clipPath></defs><g clip-path="url(#rim)">')
 .replace('</svg>', '</g></svg>')
return 'data:image/svg+xml;base64,'+Buffer.from(motor).toString('base64')
}
const logos={yellow:icon('03-工业黄'),navy:icon('01-藏蓝橙'),ice:icon('02-冰川蓝'),red:icon('04-朱砂红')}
const doc=file('shell.html').replace('/*ICON*/',logos.yellow).replace('/*LOGOS*/',()=>JSON.stringify(logos)).replace('/*CSS*/',()=>['ui.css','winding-view.css','winding-ui.css','slot-ui.css','themes.css','pm-ui.css','pm-material-view.css','pm-validation.css','pm-loss.css','pm-load.css','pm-map.css','pm-field.css','pm-field-plot.css','pm-field-scan.css','pm-map-check.css','pm-ipm-speed.css','pm-ipm-thermal.css','ac-ui.css','i18n.css','workspace.css','material-book.css','material-shelf.css'].map(file).join('\n')).replace('/*EN*/',()=>translations).replace('/*DATA*/',()=>payload).replace('/*CODE*/',()=>script)
const target=require('./preview-path.cjs')(true)
fs.mkdirSync(path.dirname(target),{recursive:true})
const html=doc.replace('/*LICENSE_DATA*/',()=>legal)
fs.writeFileSync(target,html)
console.log(target,Buffer.byteLength(html),'bytes,',require('./pm-grade-db.js').grades.length,'steel scenarios,',require('./pm-magnet-db.js').grades.length,'magnet options,',require('./open-modelica.js').records.length,'Modelica records,',require('./experimental-materials.js').records.length,'experimental records')
