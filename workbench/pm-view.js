// SPDX-License-Identifier: GPL-3.0-only
// Independent editor for the parameterized section and PM candidate comparison.
(function(root){
 'use strict'
 const M=root.MMPMDesign
 const E=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 const icon=k=>root.MWView.icon(k,16)
 const n=(x,d=2)=>Number.isFinite(x)?String(+x.toFixed(d)):'—'
 const button=(key,label,img='',cls='')=>'<button type="button" data-pma="'+key+'" class="'+cls+'">'+(img?icon(img):'')+label+'</button>'
 const choice=(k,v)=>M.choices[k].find(a=>a[0]===v)?.[1]||'—'
 const presetNames={servo:'工业伺服',air:'航模外转子',torque:'无框力矩',flat:'一字形',vee:'V 形'}
 const modes={rotor:'转子位置',control:'驱动方式',structure:'磁钢布置',mount:'安装形式',goal:'排序偏好',slotShape:'定子槽型',magneticModel:'磁路模型'}
 const keyOf=a=>a?.id||''
 const shaped=x=>x.structure==='vee'&&(x.barrierRadius||x.barrierAngle)
 const model='PM 0.29'
 const buried=root.MMPMIPMView||(typeof require==='function'&&require('./pm-ipm-view.js'))
 modes.ipmSearch='转子尺寸搜索'
 modes.fieldModel='电磁模型'
 modes.inductanceModel='电感模型'
 modes.magnetization='充磁方向'
 modes.saturationModel='带载饱和模型'
 modes.emfModel='开路槽口模型'
 modes.lossModel='齿部铁损算法'
 const load=root.MMPMLoadCheck,loadView=root.MMPMLoadView,lossView=root.MMPMLossView
 const V=root.MMPMValidation,check=root.MMPMValidationView
 const materialLabel=m=>{
   if(m?.name===root.MMPMMaterials.example.name)return E(m.name)
   const estimate=root.MMPMMagnetDB?.match(m)||root.MMPMMaterialView?.steel.match(m?.bh,'bh')
   return '<span translate="no">'+E(m.name)+'</span>'+(estimate?' · 工程估算':'')
 }
 // Persist the operating-point inputs only. A reopened design needs a fresh field solve.
 function seedOf(data,seed){
   if(!seed||data.structure==='spm'||data.ipmSearch!=='fixed')return null
   const {id,iq,margin}=seed
   return [id,iq,margin].every(Number.isFinite)&&id>=-1e5&&id<=0&&iq>0&&iq<=1e5&&margin>=0&&margin<=15?
     {id,iq,margin}:null
 }
 function clean(s={data:M.presets.servo}){
   const snapshot=v=>{
     const data=M.clean(v?.data&&(v.model||s?.model||v.pick)&&(v.model||s?.model)!==model?
       {...v.data,fieldModel:v.data.fieldModel??'classic',inductanceModel:v.data.inductanceModel??'uniform'}:v?.data)
     return {data,pick:typeof v?.pick==='string'?v.pick.slice(0,640):'',optimized:seedOf(data,v?.optimized)}
   }
   return {...snapshot(s),model,mapCheck:root.MMPMDQCheck?.clean(s?.mapCheck)??null,base:s?.base?.data?snapshot(s.base):null,validation:V.clean(s?.validation),loadCheck:load.clean(s?.loadCheck)}
 }
 function type(a){
   return (a.g.rotor==='inner'?'内转子':'外转子')+' · '+(a.g.layerGap?'双层 V 形内埋':a.g.structure!=='spm'?choice('structure',a.g.structure):a.control==='six'?'BLDC 六步':'PMSM 正弦')
 }
 const headingOf=a=>type(a)+' · '+a.g.Q+' 槽 '+a.g.poles+' 极 · '+choice('slotShape',a.g.slotShape)
 const units=(v,u)=>((u==='A·匝'||!u||u==='nH')&&v&&Math.abs(v)<.001?v.toExponential(2):n(v,3))+' '+u
 function facts(a){
   const g=a.g,r=a.result
   const geom=[['铁心最大外径',g.od,'mm'],['定子气隙圆直径',g.bore,'mm'],['单边气隙',g.gap,'mm'],['有效叠长',g.stack,'mm'],['轴 / 支座直径',g.shaft,'mm'],['中心通孔直径',g.hollow,'mm'],
     ['定子轭厚',g.yoke,'mm'],['槽深（含槽口）',g.slotDepth,'mm'],['槽身宽度',g.slotWidth,'mm'],['槽口净宽',g.opening,'mm'],['磁钢厚度',g.magnet,'mm'],['磁极覆盖率',g.arc*100,'%']]
   if(g.slotShape==='trap')geom.push(['槽身底宽',g.slotBottom,'mm'])
   if(g.slotShape==='u')geom.push(['槽底半径',g.slotWidth/2,'mm'])
   geom.push(['槽楔占高',g.wedge,'mm'])
   const ipm=g.structure!=='spm'
   if(ipm){
     geom.push([shaped(g)?'名义外磁桥厚':'外磁桥厚',g.bridge,'mm'])
     if(g.structure==='vee')geom.push([shaped(g)?'名义中柱宽度':'内侧间距',g.web,'mm'],['V 形夹角',g.vAngle,'°'])
     if(g.structure==='vee'&&(g.barrierInner||g.barrierOuter||g.layerGap)){
       const p=root.MMSection.inserts(g)
       if(p.inner||p.outer)geom.push(['磁钢向外偏移',g.barrierShift,'mm'],['实际内端磁障',p.inner,'mm'],['实际外端磁障',p.outer,'mm'])
       if(p.shaped)geom.push(['磁障端壁斜角',g.barrierAngle,'°'],['磁桥圆角半径',g.barrierRadius,'mm'],
         ['最薄外缘磁桥厚度',p.minBridge,'mm'],['最窄中柱宽度',p.minWeb,'mm'])
       if(p.second){
         const width=o=>Math.hypot(o.bar[0][0]-o.bar[1][0],o.bar[0][1]-o.bar[1][1])
         geom.push(['V 形层间距',g.layerGap,'mm'],['外层磁钢单片宽度',width(p),'mm'],['内层磁钢单片宽度',width(p.second),'mm'])
       }
     }
     if(a.circuit&&!g.layerGap)geom.push(['磁钢单片宽度',a.circuit.barWidth,'mm'])
   }else geom.push(['转子背铁厚',g.back,'mm'])
   if(!r)return [['几何尺寸',geom]]
   const foc=a.control==='foc'
   const op=[['轴端转矩',r.torque,'N·m'],['电磁转矩',r.electromagneticTorque,'N·m'],['基波频率',r.hz,'Hz'],
     [foc?'开路线间基波有效值':'导通线间反电势平台',r.emf,'V'],[foc?'所需线间有效值':'导通线间平均需求',r.voltage,'V'],
     ['可用电压',r.available,'V'],['电压余量',r.margin,'V'],['相电流有效值',r.current,'A'],
     [foc?'相电流峰值':'导通平台电流',r.peak,'A'],['母线平均电流',r.busCurrent,'A'],['母线输入功率',r.busPower,'W'],['三相直流铜耗',r.copper,'W']]
   if(!foc)op.push(['理想占空比',r.duty*100,'%'],['换相次数',r.commutationHz,'次/s'])
   const coil=[['线圈跨距',a.pitch,'槽'],['每相并联支路',a.branch,'路'],['每线圈匝数',a.turns,'匝'],['每支路串联匝数',a.series,'匝'],
     ['并绕股数',a.strands,'股'],['单股裸径',a.wire,'mm'],['基波绕组系数',a.kw,''],['机械槽满率',a.fill,'%'],['铜电流密度',a.J,'A/mm²'],['估算平均匝长',a.mlt,'mm'],['20 ℃ 相电阻',1000*a.R20,'mΩ'],['热态相电阻',1000*a.resistance,'mΩ']]
   const flux=[['极下气隙磁密',a.Bg,'T'],['齿部磁密初估',a.toothB,'T'],['较薄轭部磁密初估',a.yokeB,'T'],['每极基波磁通',a.phi*1e3,'mWb'],
    [foc?'线间基波 Ke':'导通线间平台常数',a.ke,'V/(kr/min)']]
   if(foc&&!a.inductances)flux.push(['估算交轴电感',1e6*a.inductance,'µH'])
   coil.push(['20 ℃ 线间直流电阻',2000*a.R20,'mΩ'],['热态线间直流电阻',2000*a.resistance,'mΩ'])
   if(a.mltArc)coil.push(['半圆端部参考匝长',a.mltArc,'mm'])
   const c=a.circuit
   const groups=[['几何尺寸',geom],[a.nominal?'带载工作点 · 最低母线':'带载工作点',op],['绕组与铜耗',coil],[c?'开路磁路 · B-H 曲线':'线性磁路估算',flux]]
   if(ipm){
     groups.pop()
     groups.push(...buried.facts(a))
   }else if(c?.polar){
     groups[3][0]='极坐标开路磁场'
     if(c.emfModel==='slot'){
       flux.push(['磁场等效槽口',c.slotAperture,'mm'])
       if(c.slotLimit!=null)flux.push(['未修正齿肩磁密需求',c.slotDemand,'T'],['齿肩极化参考',c.slotLimit,'T'],['开路基波变化',(c.slotRatio-1)*100,'%'])
     }
     flux[0]=['极中心径向磁密',c.Bg,'T']
     flux.splice(2,1,['定子轭磁密',c.statorB,'T'],['转子背铁磁密',c.rotorB,'T'])
     flux.push(['磁钢回复相对磁导率',c.muR,''],['卡特系数',c.carter,''],['槽口等效附加气隙',c.extraGap,'mm'],
       ['空间基波幅值',c.B1,'T'],['三次空间谐波幅值',Math.abs(c.B3),'T'],['五次空间谐波幅值',Math.abs(c.B5),'T'])
     if(!foc)flux.push(['开路线间基波有效值',r.emf*Math.sqrt(1.5)*6/Math.PI**2,'V'])
     if(c.iterations)groups.push(['铁心磁势消耗 · 每极',[
       ['磁钢源磁势',c.sourceMMF,'A·匝'],['铁心磁势降',c.ironMMF,'A·匝'],
       ['其中 · 定子齿',c.toothMMF,'A·匝'],['其中 · 定子轭',c.statorMMF,'A·匝'],['其中 · 转子背铁',c.rotorMMF,'A·匝'],
       ['有效励磁比例',100*c.scale,'%'],['二分求解次数',c.iterations,'次']]])
     const l=a.inductances
     groups.push(['每相正序电感',[
       ['基波励磁电感',1e6*l.main,'µH'],['槽漏感',1e6*l.slot,'µH'],['端部漏感',1e6*l.end,'µH'],
       ['差漏感',1e6*l.differential,'µH'],[l.local||l.network?'修正前每相总电感':'每相总电感',1e6*l.total,'µH'],['等效磁隙',l.effectiveGap,'mm']]])
     if(l.spectral){
       const details=[['等效电流片宽度',l.sheetWidth,'mm'],['空间谐波最高阶次',l.orders,''],
         ['槽身漏感',1e6*l.slotBody,'µH'],['槽口漏感',1e6*l.slotOpening,'µH'],['槽楔区漏感',1e6*l.slotWedge,'µH'],
         ['槽口等效宽度',l.tipWidth,'mm'],['齿顶修正量',1e6*(l.slotOpening-l.uncorrectedOpening),'µH'],
         ['端部螺线管模型权重',l.endWeight*100,'%']]
       if(l.tipReference!=null)details.push(['齿顶横向磁密需求',l.tipDemand,'T'],['钢材极化强度 J10000',l.tipReference,'T'])
       groups.push(['谐波与槽漏感分解',details])
       if(l.local&&!l.network)groups.push(['局部饱和与交叉耦合',[
         ['叠内耦合电感',1e6*l.active,'µH'],['转子非线性权重',100*l.rotorShare,'%'],
         ['齿肩磁密需求',l.shoulderDemand,'T'],['齿肩极化参考',l.shoulderLimit,'T'],
         ['直轴未饱和权重',l.fd*100,'%'],['交轴未饱和权重',l.fq*100,'%'],
         ['双轴共同修正',1e6*l.commonGain,'µH'],['直轴方向修正',1e6*l.shoulderGain,'µH']]])
     }
   }else if(c){
     flux.splice(2,1,['定子轭磁密',c.statorB,'T'],['转子背铁磁密',c.rotorB,'T'])
     groups.push(['开路磁势平衡 · 每极',[
       ['磁钢净磁势',c.magnetMMF,'A·匝'],['气隙磁势降',c.gapMMF,'A·匝'],['铁心磁势降',c.ironMMF,'A·匝'],
       ['其中 · 定子齿',c.toothMMF,'A·匝'],['其中 · 定子轭',c.statorMMF,'A·匝'],['其中 · 转子背铁',c.rotorMMF,'A·匝'],
       ['二分求解次数',c.iterations,'次']
     ]])
   }
   if(a.loaded&&!ipm){
     const z=a.loaded
     groups.push(['带载磁路 · 直轴电流为零',[
       ['交轴基波峰值电流',z.iq,'A'],['电枢反应基波磁密',1e3*z.armatureB,'mT'],
       ['合成基波磁密',z.B1,'T'],['带载齿部磁密',z.toothB,'T'],['带载定子轭磁密',z.statorB,'T'],['带载转子背铁磁密',z.rotorB,'T'],
       ['直轴磁链',1e3*z.psiD,'mWb'],['交轴磁链',1e3*z.psiQ,'mWb'],
       ['交轴割线电感',1e6*z.Lq,'µH'],['直轴增量电感',1e6*z.Ld,'µH'],['交轴增量电感',1e6*z.LqIncremental,'µH'],
       ['交叉增量电感',1e9*z.Ldq,'nH'],['带载铁心磁势降',z.ironMMF,'A·匝'],
       ['电磁转矩',z.torque,'N·m'],['电流迭代次数',z.iterationsCurrent,'次']]])
     const net=z.network,mesh=net?.adaptive
     if(net)groups.push([mesh?'逐槽支路分解':net.slots?'逐槽空间磁路网络':'分区非线性磁路网络',[
       ['非线性支路数',net.zones,''],['齿肩峰值磁密',net.shoeB,'T'],
       ['增量磁通转移份额',net.transfer*100,'%'],['磁势方程残差',net.residual,'A·匝'],
       ['交叉电感 · 铁心路径',1e9*net.coreLdq,'nH'],[net.slots?'交叉电感 · 逐槽支路合计':'交叉电感 · 齿肩支路',1e9*net.shoeLdq,'nH'],
       ...(net.slots?[['其中 · 谐波项',net.harmonicLdq*1e9,'nH'],['其中 · 耦合项',net.mixedLdq*1e9,'nH'],
         ['计算槽数',net.slots,''],['峰值槽号',net.peakSlot,''],['谐波漏感降幅',net.harmonicLoss*1e6,'µH']]:[])]])
     if(mesh)groups.push(['二维自适应磁阻网络',[
       ['网络节点数',mesh.nodes,''],['磁阻支路数',mesh.branches,''],['最大径向层数',mesh.layers,''],['加密槽数',mesh.refined,''],
       ['网络迭代次数',mesh.iterations,'次'],['相对残差',mesh.residual,''],
       ['Ldd 贡献',1e9*mesh.deltaD,'nH'],['Lqq 贡献',1e9*mesh.deltaQ,'nH'],['Ldq 贡献',1e9*mesh.deltaDQ,'nH']]])
   }
   groups.push(lossView.facts(a))
   if(a.losses?.distribution==='distributed')groups.push(['沿齿高积分',[
     ['最低齿部磁密',a.losses.minToothB,'T'],['按峰值折算的齿部铁损',a.losses.peakToothIron,'W']]])
   if(a.nominal)groups.push(['带载母线 · 上端点',[
     ['可用电压',a.nominal.available,'V'],['电压余量',a.nominal.margin,'V'],['母线平均电流',a.nominal.busCurrent,'A']
   ]])
   if(a.alternate){
     const b=a.alternate,t=b.result
     const verdict=b.issues.length?b.issues.join('、'):'通过所列初筛'
     groups.push(['同一绕组 · '+choice('control',b.control)+' · '+verdict,t?[
       ['相电流有效值',t.current,'A'],['电流密度',b.J,'A/mm²'],['三相直流铜耗',t.copper,'W'],
       ['母线平均电流',t.busCurrent,'A'],['所需电压',t.voltage,'V'],['可用电压',t.available,'V'],['相对电压余量',100*t.margin/t.available,'%']
     ]:[]])
   }
   return groups
 }
 function notes(out){
   const x=out.x
   const selected=x.material&&x.fieldModel==='loaded'&&x.inductanceModel==='spectral'?x.saturationModel:'shared'
   const adaptive=selected==='adaptive'||selected==='coupled',spatial=adaptive||selected==='spatial'
   const zoned=(selected==='network'||spatial)&&out.candidates.some(a=>a.loaded?.network)
   const local=selected==='local'&&out.candidates.some(a=>a.inductances?.local)
   if(out.ipm)return [...buried.notes(x),...lossView.notes({...x,fieldModel:'loaded'})]
   return [
    '三相 Y 接、等匝双层、直驱、电动稳态。FOC 取 id = 0，无弱磁。六步取理想 120° 两相导通，平台按理想梯形波基波折算，未计换相重叠和纹波。',
    ...lossView.notes(x),
    ...(adaptive&&out.candidates.length?[out.candidates.some(a=>a.loaded?.network?.adaptive)?
      '局部截面采用二维自适应磁阻网络，未进行有限元求解。逐槽支路合计包含加权谐波项、加权耦合项及二维网络的 Ldq 贡献。':
      '当前条件未启用二维网络，请检查材料曲线和电感模型。']:[]),
    ...(spatial&&out.candidates.length?[out.candidates.some(a=>a.loaded?.network?.slots)?
      '按槽估算齿肩磁密及局部饱和引起的谐波漏感变化。峰值槽号从 1 起算。交叉电感的符号与大小需要独立核验。':
      '当前条件未启用逐槽模型，请检查材料曲线和电感模型。']:[]),
    ...(selected==='network'&&out.candidates.length?[zoned?
      '分区网络按电流求解非线性磁路。齿肩峰值和增量磁通转移份额为估算值。交叉电感的符号与大小需要独立核验。':
      '当前条件未启用分区网络，沿用主磁路饱和模型。请检查 B-H 曲线与电感模型。']:[]),
    ...(selected==='local'?
       [x.material.bh.at(-1)?.[1]>=10000?'按齿肩方向估算电感差，叠内磁链参与饱和。各分项为工程估算，直轴与交轴增量电感随电流改变。':'磁化表未覆盖 10000 A/m，沿用主磁路饱和模型。']:[]),
    ...(x.fieldModel==='loaded'&&x.emfModel==='slot'&&x.material?['齿肩修正用于开路磁场，槽漏电感单独估算。',
      ...(x.material.bh.at(-1)?.[1]<10000?['曲线未覆盖齿肩极化参考，保持物理槽口。']:[])]:[]),
    '匝长修正按每匝两端合计，留空取零。',
    ...(x.material?[
     ...(x.material.alphaRange?['磁钢温度系数适用范围 · '+x.material.alphaRange.join('–')+' ℃']:[]),
     '材料组合 · '+x.material.name+'。来源 · '+x.material.source,
     '磁钢 20 ℃ 剩磁 '+x.material.br20+' T，温度系数 '+x.material.alpha+' %/℃，按 '+x.magnetTemp+' ℃ 线性修正为 '+n(x.br,5)+' T。定转子共用一条铁心 B-H 曲线（'+x.material.bh.length+' 点），分段线性插值，不外推。'
    ]:[]),
    ...(x.fieldModel!=='classic'?[
      ...(x.inductanceModel==='spectral'?[
       '按双向空间谐波计算气隙和磁钢磁导。槽口漏感单列，电流片按槽身宽展开。单齿线圈端部采用螺线管与圆环近似，环境相对磁导率取 1.2。',
       '若磁化表覆盖 10000 A/m，按该处极化强度估算齿顶有效槽口。横向需求是筛查指标，未求解局部峰值。缺少该点时保留几何槽口。'
      ]:[]),
      choice('magnetization',x.magnetization)+'，按极坐标求解至第 127 次奇空间谐波。槽口按卡特系数等效，叠压系数 0.95。齿、轭初筛上限为 1.95 T、1.90 T。',
      x.fieldModel==='loaded'?zoned||local?
        '按带载磁密迭代电流与分项铁损。FOC 用交轴割线电感，六步按基波估算电枢反应。未校核不可逆退磁。':
        '磁钢与电枢基波按正交合成，齿轭共用饱和修正。按带载磁密迭代电流与分项铁损。FOC 用交轴割线电感，六步按基波估算电枢反应。未求解局部饱和和不可逆退磁。':'启用 B-H 后按铁心磁势降缩放励磁。电感取平衡正序、未饱和值，FOC 用于交轴压降，六步仅列作参考。未计算交叉饱和、换相过程或三维端部场。'
    ]:[
      '磁钢相对磁导率 '+(x.material?.muR??1.05)+'，气隙修正 1.15、漏磁折减 0.86、叠压系数 0.95。按矩形极下磁密取基波。齿部与轭部初筛阈值 1.95 T、1.90 T，需按实际材料曲线复核。电感为气隙近似乘 1.18，未解局部饱和。'
    ]),
    '铜线电阻率取 0.01724 Ω·mm²/m，温度系数 0.00393/K，平均匝长按两倍叠长、两段跨距弦长各乘 1.15 及 8 mm 余量估计。槽口颈深 0.8 mm，线规自动搜索 0.18～2 mm 国标圆线，按所列排列方式检查含漆外形。',
    (x.busMin?('母线按 '+n(x.busMin)+'～'+n(x.bus)+' V 校核。固定轴功率、转速与效率时，母线电流最大值与电压最小余量均在下端点。'):('母线按 '+n(x.bus)+' V 定点估算。'))+'绕组温度 '+n(x.temp)+' ℃、其余电机损耗 '+n(x.otherLoss)+' W 和逆变器效率 '+n(x.driveEff)+'% 为输入假设。未定限值的项目不参与筛除。未计算真实温升、转子强度、轴承、退磁、总长和寿命，不能据此确认连续额定能力。'
   ]
 }
 function report(state,selectedOnly=false){
   const o=M.generate(state.data),x=o.x
   const lines=[model+'　/　参数化概念初筛　/　'+(o.ipm?'内埋式':'表贴永磁')+'　/　'+choice('goal',x.goal)]
   for(const [k,label] of Object.entries(modes))if((o.ipm?!['fieldModel','magnetization','inductanceModel','emfModel','saturationModel','lossModel'].includes(k):k!=='ipmSearch')&&
      !(k==='saturationModel'&&(x.fieldModel!=='loaded'||!x.material||x.inductanceModel!=='spectral'))&&!(k==='emfModel'&&(x.fieldModel!=='loaded'||!x.material))&&!(k==='lossModel'&&!x.losses?.lossTable)&&!(['magnetization','inductanceModel'].includes(k)&&x.fieldModel==='classic'))lines.push(label+'　'+choice(k,x[k]))
   for(const [k,[label,u]] of Object.entries(M.schema))if(Number.isFinite(x[k]))lines.push(label+'　'+x[k]+' '+u)
   if(o.errors.length)return lines.concat(o.errors).join('\r\n')
   const seed=seedOf(state.data,state.optimized)
   if(o.ipm&&seed&&o.candidates.length===1&&(!state.pick||state.pick===o.candidates[0].id)){
     lines.push('有限元设计点输入（峰值）　Id '+seed.id+' A　Iq '+seed.iq+' A　目标转矩余量 '+seed.margin+'%',
       '下列性能按磁路初筛计算。请在二维有限元中重新求解设计点。')
   }
   lines.push('每侧径向装配预留 '+o.reserve+' mm，截面只画铁心及内部结构。')
   for(const [i,a] of o.candidates.entries()){
     if(selectedOnly&&state.pick&&a.id!==state.pick)continue
     lines.push('','方案 '+(i+1)+(state.pick===a.id?'（选中）':'')+'　'+headingOf(a))
     for(const [label,rows] of facts(a))lines.push(label,...rows.map(([k,v,u])=>k+'　'+units(v,u)))
   }
   if(!o.candidates.length)lines.push('本次搜索没有找到满足所列条件的候选。')
   for(const [k,v] of Object.entries(o.rejected))lines.push(k+'　'+v+' 次')
   if(!o.ipm&&state.validation)lines.push(...check.report(state.validation,x,o.candidates.find(a=>a.id===state.pick)||o.candidates[0]))
   if(!o.ipm&&state.loadCheck)lines.push(...loadView.report(state.loadCheck,x,o.candidates.find(a=>a.id===state.pick)||o.candidates[0]))
   lines.push(...notes(o))
   if(x.material)lines.push('','铁心 B-H 输入数据',root.MMPMMaterials.formatBH(x.material.bh).replace(/\r?\n/g,'\r\n'))
   if(x.losses?.lossTable)lines.push('','铁损数据表',root.MMPMLosses.lossCSV(x.losses.lossTable).replace(/\r?\n/g,'\r\n'))
   return lines.join('\r\n')
 }
 function field(data,k){
   if(M.choices[k]){
     const fixed=data.structure!=='spm'?({rotor:'inner',control:'foc',lossModel:'peak'})[k]:null
     return '<label>'+modes[k]+'<select data-pmf="'+k+'"'+(fixed&&data[k]===fixed?' disabled':'')+'>'+M.choices[k].map(([id,t])=>'<option value="'+id+'" '+(data[k]===id?'selected ':'')+(fixed&&id!==fixed?'disabled':'')+'>'+t+'</option>').join('')+'</select></label>'
   }
   const [label,u]=M.schema[k],optional=k!=='torque'&&!(k in M.presets.servo)
   const bounded=['busMin','busLimit','phaseLimit','hzLimit','stackMax','rotorLimit','speedLimit'].includes(k)
   const switcher=k===data.demand?'<button class="link pm-change" data-pma="demand" type="button" title="切换功率或转矩输入">'+(k==='watts'?'改用转矩':'改用功率')+'</button>':''
   return '<label>'+switcher+label+'<span class="pm-entry"><input data-pmf="'+k+'" type="number" step="any" inputmode="decimal" value="'+E(data[k])+'" placeholder="'+(k.startsWith('barrier')||k==='layerGap'?'0':k==='busMin'?'定点':bounded?'不限':optional?'自动':'必填')+'" aria-label="'+label+'"><small>'+u+'</small></span></label>'
 }
 function inputPanel(state){
   const data=state.data,ipm=data.structure!=='spm'
   const bh=data.magneticModel==='bh'
   const radial=data.rotor==='inner'?' rotorBack':data.rotor==='outer'?' statorYoke':''
   const fields=s=>'<div class="pm-fields">'+s.split(' ').map(k=>field(data,k)).join('')+'</div>'
   const details=(i,t,s,open=false)=>'<details data-group="'+i+'" '+(open?'open':'')+'><summary>'+t+icon('down')+'</summary>'+fields(s)+'</details>'
   return '<div class="pm-formhead"><b>设计条件</b>'+button('undo','撤销','reload','link')+'</div>'+
     fields('bus '+data.demand+' rpm dia')+fields('rotor structure control goal')+
     '<div class="pm-fields pm-model">'+(ipm?field(data,'ipmSearch'):field(data,'fieldModel')+(data.fieldModel==='classic'?'':field(data,'magnetization')+field(data,'inductanceModel')+(data.fieldModel==='loaded'&&bh?field(data,'emfModel')+(data.inductanceModel==='spectral'?field(data,'saturationModel'):''):'')))+'</div>'+
     '<div class="pm-material-bar"><div>'+button('materials','材料与磁路')+'<span>'+(bh?data.material?materialLabel(data.material):'需补充材料':'快速初算')+'</span></div>'+
      (bh?'<div class="pm-fields">'+field(data,'magnetTemp')+'<div>修正剩磁<strong id="pm-brNow"></strong></div></div>':'')+'</div>'+
     '<div class="pm-material-bar pm-loss-bar"><div>'+button('losses','损耗与效率')+'<span>'+(data.losses?'分项估算':'合并损耗')+'</span></div>'+
      (data.lossModel==='distributed'||!ipm&&bh&&data.fieldModel==='loaded'&&data.losses?.lossTable?'<div class="pm-fields pm-model">'+field(data,'lossModel')+'</div>':'')+'</div>'+
     '<p class="pm-hint">'+(ipm&&data.ipmSearch==='explore'?buried.explore(data):'填值即固定，留空自动搜索。限值留空表示不限。修改后自动重算。')+'</p>'+
     details('locks','槽极与边界','Q poles stack stackMax hzLimit phaseLimit busLimit busMin speedLimit rotorLimit',true)+
     details('sizes','截面与安装','mount od bore shaft hollow gap slotShape slotDepth slotWidth'+(data.slotShape==='trap'?' slotBottom':'')+' opening wedge magnet arc'+(ipm?' bridge'+(data.structure==='vee'?' web vAngle barrierInner barrierOuter barrierShift barrierAngle barrierRadius layerGap':''):radial),ipm)+
     (data.structure==='vee'?'<p class="pm-hint">磁障长度沿磁钢长边量取，留空为零。磁槽尺寸不变时，增加磁障会缩短磁钢。正偏移将磁钢移向外磁桥，负偏移移向中柱。</p>'+
       '<p class="pm-hint">斜角从垂直于磁钢长边的端壁量起，向轴侧收窄。靠气隙侧可加圆角。层间距留空或填零为单层，正值为双层 V 形磁槽之间的法向铁心厚度。</p>':'')+
     details('wire','绕组与工艺','turns branch strands wire pitch coat liner sep fill jMax turnExtra')+details('physics','磁路与驱动假设',(bh?'':'br ')+'temp util driveEff otherLoss')+
     '<div class="pm-commands">'+button('clear','释放固定值')+button('search','生成方案','bolt','primary')+'</div>'
 }
 function values(title,rows){
   return '<div class="pm-facts"><h3>'+title+'</h3><dl>'+rows.map(([k,v,u])=>'<div><dt>'+k+'</dt><dd>'+units(v,u)+'</dd></div>').join('')+'</dl></div>'
 }
 function caption(a){return headingOf(a)+(a.turns?' · '+a.turns+' 匝':'')+' · 叠长 '+n(a.g.stack)+' mm'}
 function compare(o,chosen,more){
   const many=more?o.candidates:o.candidates.slice(0,Math.max(3,o.candidates.indexOf(chosen)+1))
   const cols=o.ipm?['槽 / 极','每线圈匝数 × 并绕股数','相电流有效值','电压余量','电机效率','叠长',shaped(o.x)?'极弧 / 名义桥厚 / 夹角':o.x.structure==='vee'?'极弧 / 磁桥 / 夹角':'极弧 / 磁桥','电流超前角','Lq / Ld','裸径 / 每相支路','铜耗']:['转子 / 驱动','槽 / 极','叠长','电机效率','系统效率','每线圈匝数','机械槽满率','相对电压余量','铜耗']
   return '<section class="pm-table"><div class="pm-bar"><h2>方案对比</h2><span>'+o.checked+' 次电气核算 · '+o.passed+' 个组合通过初筛</span>'+
      (o.candidates.length>3?button('more',more?'收起':'更多候选','down','link'):'')+'</div>'+
      '<div class="pm-scroll"><table><thead><tr><th>选择</th>'+cols.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+
      many.map((a,i)=>{
        const g=a.g,r=a.result
        const shape=o.x.slotShape==='auto'?' · '+choice('slotShape',g.slotShape):''
        const row=o.ipm?[g.Q+' / '+g.poles+shape,a.turns+' × '+a.strands,n(r.current)+' A',n(r.margin)+' V',n(r.efficiency*100)+'%',n(g.stack)+' mm',
          n(g.arc*100)+'% / '+n(g.bridge)+' mm'+(g.structure==='vee'?' / '+n(g.vAngle)+'°':''),n(a.loaded.advance,1)+'°',n(a.loaded.Lq/a.loaded.Ld),'Ø '+n(a.wire,3)+' mm / '+a.branch,n(r.copper,1)+' W']:
          [type(a)+shape,g.Q+' / '+g.poles,n(g.stack)+' mm',n(r.efficiency*100,2)+'%',n(r.systemEfficiency*100,2)+'%',a.turns,n(a.fill,1)+'%',n(100*r.margin/r.available,1)+'%',n(r.copper,1)+' W']
        return '<tr data-row="'+i+'" class="'+(chosen===a?'pm-picked':'')+'"><td><button data-pma="select:'+i+'" aria-pressed="'+(chosen===a)+'" aria-label="选中方案 '+(i+1)+'">'+String(i+1).padStart(2,'0')+'</button></td>'+row.map(k=>'<td>'+k+'</td>').join('')+'</tr>'
      }).join('')+'</tbody></table></div></section>'
 }
 function renderDetail(o,a,tab){
   const g=a.g,r=a.result
   const rows=facts(a)
   if(tab==='facts')return '<div class="pm-sheet">'+rows.map(([t,list])=>values(t,list)).join('')+'</div>'
   if(tab==='coil'){
     const W=root.MMWindingLayout.solve({Q:g.Q,POLES:g.poles,PITCH:a.pitch,BRANCH:a.branch})
     const cavity=M.cavity(o.x,g),wire={d:a.wire+2*o.x.coat,coat:o.x.coat}
     const pack=root.MMSlotGeometry.pack(cavity,wire,2*a.strands*a.turns,true)
     return '<div class="pm-coils">'+root.MMWindingView.html(W,{kind:'pmsm',rotor:g.rotor,CONN:'Y',NC:a.turns,BRANCH:a.branch})+
       '<div class="pm-slot"><div class="pm-bar"><h3>槽身试排 · '+pack.pattern+'</h3><button class="link" data-act="saveSlot">导出单槽 SVG</button></div>'+root.MMSlotDiagram.render(cavity,wire,{...pack,count:2*a.strands*a.turns})+'</div></div>'
   }
   const basic=r?[
     ['铁心外径 × 叠长',n(g.od)+' × '+n(g.stack)+' mm'],['中心通孔',n(g.hollow)+' mm'],['气隙 / 磁钢厚',n(g.gap)+' / '+n(g.magnet)+' mm'],['每线圈匝数 × 并绕股数',a.turns+' × '+a.strands],['裸径 / 每相支路','Ø '+n(a.wire,3)+' mm / '+a.branch],['相电流有效值',n(r.current)+' A'],[a.nominal?'最低电压下母线电流':'母线平均电流',n(r.busCurrent)+' A'],['电流密度',n(a.J)+' A/mm²'],['基波频率',n(r.hz)+' Hz']
   ]:rows[0][1].slice(0,10).map(([k,v,u])=>[k,units(v,u)])
   if(o.ipm&&r){
     const bridge=shaped(g)?['磁极覆盖率 / 最薄桥厚',n(g.arc*100)+'% / '+n(root.MMSection.inserts(g).minBridge,3)+' mm']:
       ['磁极覆盖率 / 外磁桥厚',n(g.arc*100)+'% / '+n(g.bridge)+' mm']
     basic.splice(1,1,bridge,...(g.structure==='vee'?[['V 形夹角',n(g.vAngle)+'°']]:[]),
       ...(g.layerGap?[['V 形层间距',n(g.layerGap,3)+' mm']]:[]),
       ['Ld / Lq',n(a.loaded.Ld*1e6,1)+' / '+n(a.loaded.Lq*1e6,1)+' µH'])
   }
   return '<div class="pm-plot"><div class="pm-board"><div class="pm-drawing">'+root.MMSection.svg(g)+'</div>'+
     '<div class="pm-legend"><span>定子</span><span>绕组</span><span>磁极 N</span><span>磁极 S</span><small>点图定位参数</small></div></div>'+
     '<div class="pm-summary"><div class="pm-name">'+type(a)+' · '+choice('slotShape',g.slotShape)+'</div><strong>'+g.Q+' 槽 <i>/</i> '+g.poles+' 极</strong>'+
     '<dl>'+basic.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'+
     '<span class="pm-hint">'+(o.ipm?buried.mode(a.loaded)+' · '+n(a.loaded.advance,1)+'°。':a.nominal?'按 '+n(o.x.busMin)+' V 初筛。':'表贴式 · 已通过初筛。')+'温升和强度待核。</span>'+(o.ipm?'<p class="pm-hint">'+(buried.profileWarning(g)||'内埋初筛模型在四台电机的仿真对比中高估了转矩，选型前请复核。')+'</p>':'')+'</div></div>'
 }
 // Keep undo history while moving between editors, without putting it in the project file.
 const histories=new WeakMap()
 function mount(host,state,{persist,saveFile,dialog,toast,review,restorePrevious}){
   let out,current,more=false,tab='drawing',replacement='',optimization={}
   const history=histories.get(state)||[]
   histories.set(state,history)
   const by=id=>host.querySelector('#pm-'+id)
   const targets={stator:'bore',slots:'slotWidth',magnets:'magnet','barrier-inner':'barrierInner','barrier-outer':'barrierOuter',shaft:'shaft',rotor:'gap',hub:'shaft',support:'shaft'}
   const snapshot=()=>({data:{...state.data},pick:state.pick,optimized:seedOf(state.data,state.optimized)})
   function remember(){
     history.unshift({...snapshot(),validation:state.validation,loadCheck:state.loadCheck})
     if(history.length>20)history.pop()
     syncUndo()
   }
   function syncUndo(){
     const undo=host.querySelector('[data-pma="undo"]')
     undo.disabled=!history.length
     undo.title=history.length?'撤销上一步':'当前没有可撤销的修改'
   }
   function edit(){
     remember()
     state.optimized=null
   }
   function adopt(row,margin){
     if(!row?.data||row.stage!=='verify'||!row.ok||row.level!==2)return false
     // The solver drops inactive inputs (e.g. a saved steel curve in linear
     // mode). Transfer the verified build onto the original editor draft.
     const verified=M.generate(row.data).candidates
     if(verified.length!==1)return false
     const data=M.clean({...state.data,...M.freeze(verified[0])}),seed=seedOf(data,{id:row.id,iq:row.iq,margin})
     const {candidates}=M.generate(data),a=candidates[0]
     if(!seed||candidates.length!==1||a.id!==verified[0].id||a.g.structure!==current.g.structure||a.g.Q!==current.g.Q||a.g.poles!==current.g.poles||
       a.turns!==row.turns||a.strands!==row.strands||![[a.wire,row.wire],[a.g.stack,row.stack],[a.g.magnet,row.magnet],[100*a.g.arc,row.arc],
          [a.g.barrierInner??0,row.barrierInner??0],[a.g.barrierOuter??0,row.barrierOuter??0]]
         .every(([v,w])=>Math.abs(v-w)<1e-7))return false
     if(['layerGap','barrierRadius','barrierAngle','barrierShift'].some(k=>(a.g[k]??0)!==(current.g[k]??0)))return false
     remember()
     if(!state.base)state.base=snapshot()
     Object.assign(state,{data,pick:a.id,optimized:seed})
     tab='ipm-field'
     render()
     by('ipm-field')?.scrollIntoView({block:'nearest'})
     return true
   }
   function render(){
     const opened=Array.from(host.querySelectorAll('details[data-group][open]'),e=>e.dataset.group)
     host.innerHTML='<div class="design-context pm-title"><p>三相径向永磁机 · PMSM / BLDC</p>'+
       '<div class="pm-presets">'+(restorePrevious?button('before','恢复带入前草稿','reload','link'):'')+'<span>示例</span>'+Object.entries(presetNames).map(([k,label])=>button(k,label)).join('')+'</div></div>'+
       '<div class="pm-layout"><div id="pm-form">'+inputPanel(state)+'</div><div id="pm-result"></div></div>'
     for(const d of host.querySelectorAll('details[data-group]'))if(opened.includes(d.dataset.group))d.open=true
     solve()
   }
   function solve(){

     if(!host.isConnected)return
     optimization={}
     out=M.generate(state.data)
      if(by('brNow'))by('brNow').textContent=Number.isFinite(out.x.br)?n(out.x.br,5)+' T':'—'
     current=out.candidates.find(a=>keyOf(a)===state.pick)||out.candidates[0]
     if(!out.ipm||out.candidates.length!==1||state.pick&&state.pick!==keyOf(current))state.optimized=null
     state.pick=keyOf(current)
     paint()
     persist()
   }
   function paint(){
     const o=out,x=o.x,a=current
     syncUndo()
     const reasons=Object.entries(o.rejected).sort((a,b)=>b[1]-a[1])
     const info='<details class="pm-method" '+(!a?'open':'')+'><summary>搜索范围与依据'+icon('down')+'</summary>'+
       '<p>每侧外径预留 '+n(o.reserve)+' mm。轴套和铜包仅示意，图中不含壳体和端盖。</p>'+
       '<p>按槽极模板、工作面直径和切向应力试选尺寸，搜索整数匝、支路和股数，按每组可排入的最大裸径试算。已复核 '+o.checked+' 个电气组合。排序优先考虑'+choice('goal',x.goal)+'，保留不同结构。</p>'+
       (reasons.length?'<h3>未入选原因 · 按筛选步骤计次</h3>'+reasons.slice(0,9).map(([k,v])=>'<p>'+E(k)+'　× '+v+'</p>').join(''):'')+
       notes(o).map(t=>'<p>'+E(t)+'</p>').join('')+'</details>'
     const pinned=state.base?M.generate(state.base.data):null
     const ref=pinned?.candidates.find(b=>keyOf(b)===state.base.pick)
     let base=''
     if(ref){
       const difference=(v,w,unit)=>{const d=n(v-w,unit==='T'?4:3);return (+d>0?'+':'')+d+' '+unit}
       const same=pinned.x.rpm===x.rpm&&Math.abs(pinned.x.watts-x.watts)<1e-6&&pinned.x.bus===x.bus&&pinned.x.busMin===x.busMin
       const magnetic=pinned.x.material?' · '+materialLabel(pinned.x.material)+' '+n(pinned.x.magnetTemp)+' ℃':ref.result?' · 快速初算':''
       const change=a?.result&&ref.result&&same?'<p>当前相对对照　铜耗 '+difference(a.result.copper,ref.result.copper,'W')+'　电压余量变化 '+difference(100*a.result.margin/a.result.available,100*ref.result.margin/ref.result.available,'个百分点')+
         '　气隙磁密 '+difference(a.Bg,ref.Bg,'T')+(a.control===ref.control?'　反电势 '+difference(a.result.emf,ref.result.emf,'V'):'')+'</p>':!same?'<p>需求工况已改变</p>':''
       base='<div class="pm-reference"><div><b>对照　</b>'+caption(ref)+magnetic+change+'</div>'+button('restore','恢复')+button('unpin','取消对照','','link')+'</div>'
     }
     if(!a){
       const failure=o.errors.length?o.errors:['本次搜索未找到符合当前条件的方案。可以释放部分固定值，或改变尺寸、叠长和驱动条件再试。']
       by('result').innerHTML=base+'<div role="alert" class="pm-blocked"><h2>'+icon('warn')+'请核对设计条件</h2>'+failure.map(t=>'<p>'+E(t)+'</p>').join('')+'</div>'+
        (o.drawing?'<div class="pm-fallback"><div class="pm-bar"><h3>仅预览几何 · 未通过工作点筛选</h3>'+button('svg','导出 SVG','download','link')+'</div><div class="pm-drawing">'+root.MMSection.svg(o.drawing.g)+'</div></div>':'')+(!o.errors.length?info:'')
       return
     }
     const tabs=[['drawing','横截面'],['facts','设计明细'],['coil','绕组与单槽'],...(o.ipm?[['ipm','电流角扫描'],['ipm-speed','转速与效率'],['ipm-thermal','电磁与温升'],['ipm-field','二维有限元'],['ipm-opt','有限元优化']]:[...(a.loaded?.ok?[['map','电流图谱']]:[]),['validation','样机验证'],['loads','多工况']])]
     if(!tabs.some(([id])=>tab===id))tab='drawing'
     const seed=seedOf(state.data,state.optimized)
     const point=seed?'<div class="pm-opt-point"><div><b>有限元设计点输入（峰值）</b>　Id '+n(seed.id,4)+' A · Iq '+n(seed.iq,4)+' A · 目标转矩余量 '+n(seed.margin)+'%'+
       '<p>几何和绕组已锁定。磁路初筛采用独立电流。工程只保存设计点输入，场解需重新计算。</p></div>'+
       (tab==='ipm-field'?'':button('field','查看磁场'))+'<button type="button" data-act="export">导出工程</button></div>':''
     by('result').innerHTML=base+'<section class="pm-view"><div class="pm-bar"><div class="pm-tabs">'+tabs.map(([k,t])=>button('tab:'+k,t,'',tab===k?'pm-active':'')).join('')+'</div>'+
      '<div class="pm-actions">'+button('zoom','放大','search','link')+button('svg','导出 SVG','download','link')+'</div></div>'+point+
      (['ipm','ipm-speed','ipm-thermal','ipm-field','ipm-opt','map','loads'].includes(tab)?'<div id="pm-'+tab+'" translate="no"></div>':tab==='validation'?check.html(state,x,a,replacement):renderDetail(o,a,tab))+
      '<div class="pm-foot"><span>方案 '+String(o.candidates.indexOf(a)+1).padStart(2,'0')+'　'+(o.ipm?'轴端需求 · ':'')+(a.result?n(a.result.torque,3)+' N·m · '+n(x.watts,1)+' W':'几何检查')+'</span>'+
      button('pin',ref?'更新对照':'设为对照','stack')+(seed||tab==='ipm-opt'?'':button('freeze',a.result?'锁定整套参数':'锁定截面','check','primary'))+
      (!o.ipm&&a.result&&review?button('review','带入手动复核','design'):'')+'</div></section>'+
      compare(o,a,more)+info
     if(tab==='ipm')buried.mount(by('ipm'),{a,x,saveFile})
     if(tab==='ipm-speed'||tab==='ipm-thermal'){
       const panel=tab==='ipm-speed'?root.PMIPMSpeedView:root.PMIPMThermalView
       panel.mount(by(tab),{x,a,saveFile,seed,session:optimization.thermal??={}})
     }
     if(tab==='ipm-field')root.MMPMIPMFieldView.mount(by(tab),{a,x,saveFile,seed})
     if(tab==='ipm-opt')root.MMPMIPMOptView.mount(by(tab),{a,x,saveFile,seed,session:optimization,adopt})
     if(tab==='map'){
       const mapHost=by('map')
       root.MMPMMapView.mount(mapHost,{state,x,a,saveFile,toast})
       if(state.mapCheck&&root.MMPMDQCheck.matches(state.mapCheck,x,a)){
         const panel=document.createElement('div')
         mapHost.after(panel)
         root.MMPMMapCheckView.mount(panel,{mapHost,a,x,record:state.mapCheck})
       }
     }
     if(tab==='loads')loadView.mount(by('loads'),{state,x,a,persist,remember,restore:data=>{
       edit();state.data=M.clean(data);state.pick='';render()
     }})
     for(const part of host.querySelectorAll('.pm-board [data-part]')){
       const k=targets[part.dataset.part]
       if(!k)continue
       const title=document.createElementNS('http://www.w3.org/2000/svg','title')
       title.textContent=M.schema[k][0]+' · 点击定位参数'
       part.prepend(title)
     }
   }
   let editing=null
   host.addEventListener('focusout',ev=>{
     if(ev.target===editing)editing=null
   })
   host.addEventListener('input',ev=>{
     const input=ev.target,k=input.dataset.pmf
     if(input.dataset.val&&current?.result){
       if(input!==editing)remember()
       editing=input
       const prev=state.validation||V.bind(state.data,current)
       state.validation={...prev,record:V.record({...prev.record,[input.dataset.val]:input.value})}
       by('check-results').innerHTML=check.results(state.validation)
       persist();return
     }
     if(!k)return
     if(input!==editing)edit()
     editing=input
     if(!out.ipm&&['fieldModel','inductanceModel','emfModel','saturationModel','lossModel'].includes(k)&&current?.result){
       // Carry the readings only when the same physical build survives the change.
       for(const [key,api] of [['validation',V],['loadCheck',load]]){
         const record=state[key]
         if(record&&api.matches(record,out.x,current)){
           const v=api.bind({...state.data,[k]:input.value},current,record.record)
           if(api.baseline(v))state[key]=v
         }
       }
     }
     state.data[k]=input.validity.badInput?'无效':input.value
     state.pick=''

     if(k==='structure'){
       if(input.value!=='spm')Object.assign(state.data,{rotor:'inner',control:'foc',lossModel:'peak'})
       render()
     }else if(k==='slotShape'||k==='rotor'||k==='fieldModel'||k==='inductanceModel'||k==='ipmSearch')render()
     else solve()
   })
   function previewMaterial(material){
     root.MMPMMaterialView.open({data:material?{...state.data,material}:state.data,selected:current,saveFile,dialog,toast,apply:patch=>{
       edit();state.data=M.clean({...state.data,...patch});state.pick='';render()
     }})
   }
   host.addEventListener('click',ev=>{
     const part=ev.target.closest('.pm-board [data-part]')
     const field=part&&targets[part.dataset.part]
     if(field&&current){
       const input=host.querySelector('[data-pmf="'+field+'"]')
       input.closest('details').open=true
       input.focus({preventScroll:true})
       input.scrollIntoView({block:'nearest'})
       input.select()
       if(!input.value){
         input.placeholder='自动 · '+n(current.g[field],4)
         input.addEventListener('blur',()=>{input.placeholder='自动'},{once:true})
       }
       return
     }
     const target=ev.target.closest('[data-pma],[data-row]')
     if(!target)return
     const [act,id]=(target.dataset.pma||'select:'+target.dataset.row).split(':')
     if(act!=='val')replacement=''
     if(act==='val'&&current?.result){
       if(id==='restore'){
         edit();state.data=M.clean(state.validation.data);state.pick='';render();return
       }
       if(['sample','reset'].includes(id)&&state.validation){replacement=id;paint();return}
       const op=id==='confirm'?replacement:id
       replacement=''
       if(['sample','reset'].includes(op)){
         remember()
         state.validation=op==='sample'?V.example(state.data,current):V.bind(state.data,current)
       }
       paint();persist();return
     }
     if(act==='before'){restorePrevious();return}
     if(act==='losses'){
       lossView.open({data:state.data,dialog,selected:current,saveFile,apply:patch=>{
         edit();state.data=M.clean({...state.data,...patch});state.pick='';render()
       }})
       return
     }
     if(act==='materials'){
       previewMaterial()
       return
     }
     if(Object.hasOwn(presetNames,act)){
       edit();state.data=M.clean(M.presets[act]);state.pick='';more=false
       if(!['validation','loads'].includes(tab))tab='drawing'
       render();return
     }
     if(act==='demand'){
       edit()
       const d=state.data,w=Number(d.rpm)*Math.PI/30,prior=d.demand
       d.demand=prior==='watts'?'torque':'watts'
       const v=Number(d[prior])*(d.demand==='torque'?1/w:w)
       d[d.demand]=w>0&&Number.isFinite(v)&&v>0?String(v):''
       state.pick='';render();return
     }
     if(act==='undo'){
       if(!history.length){toast('当前没有可撤销的修改');return}
       Object.assign(state,history.shift());render();return
     }
     if(act==='clear'){
       edit()
       const limits=['hzLimit','phaseLimit','busLimit','stackMax','busMin','torque','speedLimit','rotorLimit']
       for(const k of Object.keys(M.schema))if(!(k in M.presets.servo)&&!limits.includes(k))delete state.data[k]
       state.pick='';render();return
     }
     if(act==='restore'&&state.base){
       remember();state.data={...state.base.data};state.pick=state.base.pick;state.optimized=seedOf(state.data,state.base.optimized);render();return
     }
     if(act==='search'){solve();return}
     if(act==='unpin'){state.base=null;paint();persist();return}

     if(act==='svg'&&(current||out.drawing)){
       saveFile(root.MMSection.svg((current||out.drawing).g),' · 电机截面.svg','image/svg+xml;charset=utf-8');return
     }
     if(!current)return
     switch(act){
      case 'tab':tab=id;break
      case 'field':tab='ipm-field';break
      case 'more':more=!more;break
      case 'pin':state.base=snapshot();break
      case 'review':review(out.x,current);return
      case 'select':
       if(!out.candidates[+id])return
       if(current!==out.candidates[+id]){state.optimized=null;optimization={}}
       current=out.candidates[+id];state.pick=current.id;break
      case 'freeze':
       remember()
       if(!state.base)state.base=snapshot()
       state.data=M.clean({...state.data,...M.freeze(current)})
       render();return

      case 'zoom':dialog(headingOf(current),'<div class="pm-zoom">'+root.MMSection.svg(current.g)+'</div>',true);return
      default:return
     }
     paint();persist()
   })
   host.addEventListener('languagechange',()=>{if(['ipm','ipm-speed','ipm-thermal','ipm-field','ipm-opt'].includes(tab))by(tab)?.dispatchEvent(new Event('translate-panel'));else if(['validation','loads','map'].includes(tab))paint()})
   render()
   return previewMaterial
 }
 root.MMPMView={clean,mount,report}
})(globalThis)
