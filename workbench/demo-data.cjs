// SPDX-License-Identifier: GPL-3.0-only
// 开源 Beta 数据入口。字段说明取自程序，样本和经验库保持为空。
'use strict'
const {fields} = require('./physics.js')
const {items} = require('./measurement-map.js')

const parameters = Object.entries(fields).map(([id, f]) => ({
  id, name:f.label, unit:f.unit, group:f.group, meaning:f.hint
}))

// 预估表单和绕组候选还有一些不参与通用计算器的字段。
function add(group, rows) {
  for (const [id, name, unit, meaning] of rows) {
    parameters.push({id, name, unit, group, meaning:meaning || items[id].note})
  }
}
add('铭牌与资料', [
  ['FRAME','机座规格','代号'],
  ['MODEL','型号','文本'],
  ['MAKER','制造商','文本'],
  ['CONN','绕组接法','代号'],
  ['IECODE','能效等级','代号'],
  ['ICCODE','冷却方式','代号']
])
add('结构参数', [
  ['LALL','整机总长','mm'],
  ['SY_HM','磁钢厚度','mm'],
  ['X_IM_BARS','转子导条根数','根']
])
add('运行工况', [
  ['N0','空载转速','r/min','指定供电条件下的空载轴转速。'],
  ['I0','空载电流','A','记录空载运行时的电流及测量端口。']
])
add('绕组与热', [
  ['RLL','端间直流电阻','Ω'],
  ['NC','每线圈匝数','匝'],
  ['BRANCH','每相并联支路数','路'],
  ['LAYERS','槽内线圈边层数','层'],
  ['COILS','总线圈数','只'],
  ['PITCH','线圈跨距','槽距'],
  ['NT','每支路串联匝数','匝'],
  ['KW','基波绕组系数','1'],
  ['SLOTANG','槽电角','rad','相邻两槽之间的电角度，按弧度计算。'],
  ['KD','基波分布系数','1','反映线圈分布在不同槽中对基波幅值的影响。'],
  ['KP','基波节距系数','1','反映线圈跨距对基波幅值的影响。'],
  ['CSER','每支路串联线圈数','只','同一相内一条串联支路的线圈数量。'],
  ['ZS','每槽有效导体数','根','等匝绕组中取槽内线圈边层数乘以每线圈匝数。']
])

for (const [id,f] of Object.entries(require('./profiles.js').fields)) {
  if (!parameters.some(x=>x.id===id)) parameters.push({id,name:f.label,unit:f.choices?'枚举':f.unit,meaning:f.hint,group:f.group})
}
module.exports = {
  dict:{version:'内置字段 v1.0.0', parameters, rules:[], references:[]},
  exp:{version:'未载入', design:[], stats:[], fits:[], references:[]},
  db:{version:'未载入', samples:[], models:[], mapping:{}, references:[]}
}
