// SPDX-License-Identifier: GPL-3.0-only
// Motor-specific direct-drive screening. The original PMSM sizing tool retains
// its geared alternatives and its own interval and peak-load validation.
(function (root) {
  'use strict'
  const S=root.MMSlotFill||require('./slot-fill.js')
  const W=root.MMWindingDesign||require('./winding-design.js')
  const radial=root.MWDesign || require('./design.js')
  const radialRange=root.MMDesignRange || require('./design-range.js')
  const limits=root.MMLimits || require('./limits.js')
  const names={
    bldc:'无刷直流电机',axial:'轴向磁通永磁电机',linear:'直线电机',
    im1:'单相异步电机',im3:'三相异步电机',syn:'三相同步电机',
    step:'步进电机',dc:'有刷直流电机',unknown:'旋转电机'
  }
  const configurations={
    '1s1r':['单定子单转子',1,'单侧吸力需由轴承和支承结构承受。'],
    '2s1r':['双定子单转子',2,'按两定子同向出力且均分负荷试算，复核双绕组电流分配和中间转子挠度。'],
    '1s2r':['双转子单定子',2,'按两转子同轴且转矩相加试算，复核转子盘刚度、两侧气隙和中间定子散热。']
  }
  const group=(group,entries)=>entries.map(([id,label,unit,hint,choices])=>({id,label,unit,hint,group,...(choices?{choices}:{})}))
  const shaft=group('负载轴 · 直驱工作点',[
    ['TN','连续转矩','N·m','填写同一轴端的需求，三项已知两项可反算。'],
    ['NN','连续转速','r/min','功率换算转矩时取对应带载转速。未知可留空，静止保持填 0。'],
    ['PN','连续机械功率','W','填写负载输出，勿填电源输入。'],
    ['NMAX','机械限速','r/min','取电机与负载允许转速的较低值。']
  ])
  const busVoltage=['UDC','直流母线电压','V','取带载时驱动器输入端电压。']
  const driveEfficiency=['EDRIVE','电驱合计效率','%','母线至机械输出，90% 填 90。']
  const bus=group('直流母线与驱动器',[
    busVoltage,
    ['ILIM','母线限流','A','仅用于电源功率预算。'],
    driveEfficiency
  ])
  const ac=single=>group('电机端 · 交流供电',[
    ['UN',single?'端电压':'线电压','V','电机端基波有效值。'],
    ['INOM',single?'电流限值':'线电流限值','A','可持续的有效值。'],
    ['PFN','功率因数','1','0 至 1 之间的小数，如 0.85。'],
    ['ETAN','电机效率','%','电机端到轴端，90% 填 90。'],
    ['FN','电源频率','Hz','电机端基波频率。'],
    ['POLES','总极数','极','正偶数，填写磁极总数。']
  ])
  const kt=['KT','转矩常数 Kt','N·m/A','核对相电流、线电流及峰值或有效值定义。']
  const winding=group('绕组设置',[
    ['RPH','相电阻','Ω','同一相绕组在工作温度下的直流电阻。'],
    ['LPH','相电感','H','取同一绕组对应工况的等效相电感，核对测量频率。'],
    ['TAUE','电气时间常数','s','相电感、相电阻和时间常数已知两项可换算。']
  ])
  const backEmf=group('开路反电势 · 同一工况',[
    ['SY_KELL','反电势常数 Ke','V/(kr/min)','每千转每分对应的线间基波有效值。勿用相电压、峰值或母线电压。'],
    ['EMF_N','反电势测试转速','r/min','开路测试时的机械转速，独立于负载工作点。'],
    ['EMF_LL','开路线间反电势','V','取开路拖动时两相端子间反电势的基波有效值。']
  ])
  const ratings=group('额定工作点 · 厂家数据',[
    ['BV_RATED','额定母线电压','V','按标称电压试算，实际带载电压另填。'],
    ['INOM','额定电流','A','与额定电压对应。请核对电流类型，勿填峰值或驱动器限流。'],
    ['BIR_KIND','额定电流类型','','仅确认直流母线电流时，才按母线电压换算额定输入功率。',
      limits.designFields.find(f=>f.id==='BI_KIND').choices],
    ['PIN_N','额定直流输入功率','W','额定工作点的母线输入功率，轴端功率和最大功率另填。']
  ])
  const profiles={
    unknown:shaft,im3:[...shaft,...ac(false)],im1:[...shaft,...ac(true)],syn:[...shaft,...ac(false)],
    pmsm:[...radial.fields],
    bldc:[...group(limits.group,[
      ['KV','转速常数 Kv','r/min/V','配合电压估算空载转速。缺少 Kt 时可按匹配的电流定义试算转矩。']
    ]),...group('工作电压',[busVoltage]),ratings[0],...limits.designFields,...ratings.slice(1),
    ...shaft,...group('电机与母线 · 连续电流核算',[
      kt,['IMAX','电机连续电流上限','A','与 Kt 使用同一电流定义，需确认可持续运行。'],
      ['ILIM','母线连续限流','A','按电源和驱动器持续供电能力填写。'],driveEfficiency
    ]),
    ...group('空载试验 · 同一工况',[
      ['U0','空载电压（母线）','V','空载试验时驱动器输入端的直流电压。'],
      ['I0','空载电流（母线）','A','取同一端口的直流电流，勿填相电流。'],
      ['N0','实测空载转速','r/min','与空载电压配合，可得表观空载转速常数。'],
      ['P0DC','空载直流输入功率','W','含驱动器损耗，电压和电流稳定时可用乘积换算。'],
      ['KV0','表观空载转速常数','r/min/V','同次试验的空载转速除以空载电压，和厂家 Kv 分开。']
    ])],
    axial:[...shaft,...group('盘面尺寸与负荷',[
      ['AX_RO','有效外半径','mm','磁场作用环带外半径，不含机壳。'],
      ['AX_RI','有效内半径','mm','应小于有效外半径。'],
      ['AX_SIG','允许切向应力','Pa','每个工作面的平均值，按冷却和负荷选取。'],
      ['AX_G','单侧轴向气隙','mm','每个工作面分别控制，另校核形变。']
    ]),...bus,...group('永磁同步驱动',[
      kt,['IMAX','电机电流限值','A','与 Kt 使用相同的电流定义。'],
      ['POLES','转子总极数','极','单个转子工作面的磁极总数。'],
      ['FMAX','基波频率上限','Hz','逆变器允许的电机基波上限。']
    ])],
    linear:[
      ...group('直线运动 · 工作点',[
        ['LN_FORCE','所需推力','N','同一工作点的总切向推力。'],
        ['LN_V','运动速度','m/s','工作点瞬时速度，静止可填 0。'],
        ['LN_POWER','机械功率','W','推力与同一时刻速度的乘积。'],
        ['LN_STROKE','有效行程','mm','不含两端缓冲和机械限位余量。']
      ]),
      ...group('负载与加速',[
        ['LN_MASS','移动总质量','kg','包括动子、滑台及负载。'],
        ['LN_ACC','正向加速度','m/s²','匀速填 0。'],
        ['LN_LOAD','外部阻力','N','含摩擦、工艺阻力和反向重力分量，无阻力填 0。']
      ]),
      ...group('候选电机与驱动能力',[
        ['LN_KF','推力常数 Kf','N/A','取此工况、同一电流口径的常数。'],
        ['IMAX','电机电流限值','A','与 Kf 使用相同的电流定义和持续时间。'],
        ['LN_CONT','连续推力','N','按实际安装与冷却条件取值。'],
        ['LN_PEAK','峰值推力','N','还需核查允许时长与占空比。'],
        ['LN_VMAX','速度上限','m/s','电机和导轨中较低的速度上限。'],
        ['LN_GAP','工作气隙','mm','法向间隙，结合导轨精度校核。']
      ]),...bus
    ],
    dc:[...shaft,...group('电枢与励磁',[
      ['DC_UA','电枢端电压','V','取电枢端带载电压。'],
      ['DC_IA','电枢电流限值','A','按允许温升确定。'],
      ['DC_KN','转速常数 Kn','r/min/V','恒励磁、线性区。'],
      ['DC_KT','电枢转矩常数','N·m/A','与电枢电流及励磁条件对应。']
    ])],
    step:[...shaft,...group('步进指令与带载能力',[
      ['ST_ANGLE','整步步距角','°','细分前的基本步距角。'],
      ['MICRO','细分数','倍','整步填 1，十六细分填 16。'],
      ['PULSE_MAX','脉冲频率上限','Hz','控制器和驱动器可接受的较低值。'],
      ['T_DYNAMIC','工作点可用转矩','N·m','按目标转速查矩频曲线，勿填静态保持转矩。']
    ]),...bus]
  }
  for(const kind of ['bldc','pmsm','axial'])profiles[kind].push(...backEmf)
  for(const kind of ['im1','im3','syn','bldc','step','axial','linear','pmsm'])profiles[kind].push(...winding)
  const acTest=['im1','im3','syn','axial','pmsm']
  for(const kind of acTest){
    const single=kind==='im1'
    profiles[kind].push(...group('空载试验 · '+(single?'单相交流':'平衡三相交流'),[
      ['AC_U0','空载电压','V',single?'空载时电机端电压有效值。':'空载时电机端线电压有效值。'],
      ['I0','空载电流','A',single?'同次试验的电流有效值。':'同次试验的线电流有效值。'],
      ['AC_S0','空载视在功率','VA','取同次试验的总视在功率，勿填有功功率。']
    ]))
  }
  profiles.dc.push(...group('空载试验 · 直流电枢',[
    ['DC_U0','空载电压','V','取电枢端稳态直流电压。'],
    ['I0','空载电流','A','同次试验的电枢电流。'],
    ['DC_P0','空载电枢输入功率','W','仅计电枢端，不含独立励磁功率。']
  ]))
  const radialExtras=profiles.pmsm.slice(radial.fields.length)
  const gapField=['GAP','单边机械气隙','mm','同一截面单侧的径向间隙，直径差为气隙的两倍。']
  const airGap={
    inner:group('内转子 · 径向气隙',[
      ['DI','定子内径','mm','取定子齿顶内圆，须大于转子外径。'],
      ['DR','转子外径','mm','取气隙侧工作外圆，含护套。'],
      gapField
    ]),
    outer:group('外转子 · 径向气隙',[
      ['DS','定子铁心外径','mm','取定子齿顶外圆，不含机壳。'],
      ['DRI','转子气隙侧内径','mm','取面向定子的工作内圆，含磁体或护套，勿填转子壳体外径。'],
      gapField
    ])
  }
  const isRadial=kind=>Object.hasOwn(profiles,kind)&&kind!=='axial'&&kind!=='linear'
  for(const kind of Object.keys(profiles)){
    if(!isRadial(kind))continue
    profiles[kind]={
      inner:[...profiles[kind],...airGap.inner],
      outer:[...(kind==='pmsm'?[...radial.outerFields,...radialExtras]:profiles[kind]),...airGap.outer]
    }
  }
  const demos={
    unknown:{TN:2,NN:300},
    bldc:{TN:2,NN:3000,UDC:48,ILIM:20,EDRIVE:85,KV:100,KT:0.1,IMAX:25,
      U0:48,I0:0.5,N0:4680,RPH:0.08,LPH:0.00012},
    axial:{TN:20,NN:600,AX_RO:100,AX_RI:50,AX_SIG:15000,AX_G:0.8,POLES:16,FMAX:200,UDC:96,ILIM:20,EDRIVE:88},
    linear:{LN_V:1.5,LN_MASS:20,LN_ACC:2,LN_LOAD:60,LN_STROKE:750,LN_KF:25,LN_CONT:120,LN_PEAK:300,UDC:48,ILIM:8,EDRIVE:85},
    im3:{PN:5500,NN:1440,UN:380,INOM:12,FN:50,POLES:4,PFN:0.84,ETAN:86},
    im1:{PN:370,NN:1400,UN:220,INOM:4,FN:50,POLES:4,PFN:0.8,ETAN:75},
    syn:{PN:2200,NN:1500,UN:380,INOM:5,FN:50,POLES:4,PFN:0.9,ETAN:88},
    dc:{NN:1200,TN:0.45,DC_UA:24,DC_IA:4,DC_KN:65,DC_KT:0.15},
    step:{NN:300,TN:0.5,ST_ANGLE:1.8,MICRO:16,PULSE_MAX:50000,T_DYNAMIC:0.75,UDC:24,ILIM:2}
  }
  const baseFields=(kind,rotor='inner')=>!Object.hasOwn(profiles,kind)?[]:
    isRadial(kind)?profiles[kind][rotor==='outer'?'outer':'inner']:profiles[kind]
  function fields(kind,rotor){
    const before=baseFields(kind,rotor)
    const all=before.concat(W.entries(kind).filter(f=>!before.some(g=>g.id===f.id)))
    if(!Object.hasOwn(profiles,kind))return all
    // Non-circular windings can still have equal-turn slotted coil sides.
    for(const id of ['LAYERS','NC'])if(!all.some(f=>f.id===id))
      all.push({...W.catalog[id],group:'槽满率与选线'})
    return all.concat(S.fields)
  }
  const defaults=kind=>kind==='pmsm'?{...radial.defaults}:{}
  const example=(kind,rotor='inner')=>({
    ...(kind==='pmsm'?radial.example:demos[kind]),
    ...(isRadial(kind)&&rotor==='outer'?{DS:60,DRI:61}:{})
  })
  const counts=new Set(['MICRO','POLES'])
  const pmsmExtras=rotor=>[...radialExtras,...airGap[rotor==='outer'?'outer':'inner']]
  const baseRanges=(kind,rotor='inner')=>kind==='pmsm'?['TN','NN','PN','UN','ILIM','RATIO','GMIN','GMAX','SHEAR',...pmsmExtras(rotor).map(f=>f.id)]:
    baseFields(kind,rotor).filter(f=>!f.choices&&!counts.has(f.id)).map(f=>f.id)

  const ranges=(kind,rotor)=>baseRanges(kind,rotor).concat(W.entries(kind).filter(f=>W.continuous.includes(f.id)).map(f=>f.id))
  const allowZero=new Set('TN NN PN LN_FORCE LN_V LN_POWER LN_LOAD LN_ACC AX_RI UDC ILIM IMAX UN INOM DC_UA DC_IA T_DYNAMIC I0 P0DC AC_S0 DC_P0'.split(' '))
  const blank=v=>v==null || (typeof v==='string'&&!v.trim())
  const number=v=>!blank(v)&&['number','string'].includes(typeof v)?Number(v):NaN
  function parse(kind,values,invalid,rotor){
    const x={}
    // The PMSM sizing module validates its transmission and route choices.
    const form=kind==='pmsm'?[...shaft.slice(0,3),...pmsmExtras(rotor)]:baseFields(kind,rotor)
    for(const {id,choices} of form){
      const v=values[id]
      if(blank(v))continue
      if(choices){
        if(choices.some(([key])=>key===v))x[id]=v
        else invalid[id]='请选择有效的标注口径'
        continue
      }
      const range=typeof v==='object'
      const a=range?[number(v.lo),number(v.hi)]:[number(v),number(v)]
      const [lo,hi]=a
      if(!a.every(Number.isFinite)||lo>hi)invalid[id]='请补齐上下限并核对顺序'
      else if(kind==='bldc'&&id==='INOM'&&lo<=0)invalid[id]='额定电流须为正值'
      else if(lo<0||(!lo&&!allowZero.has(id)))invalid[id]=allowZero.has(id)?'请填非负值':'请填正值'
      else if(a.some(n=>n>1e15||(n&&n<1e-15)))invalid[id]='超出试算范围，请检查单位'
      else if(counts.has(id)&&(range||!Number.isSafeInteger(lo)))invalid[id]='请填单个正整数'
      else if(id==='POLES'&&lo%2)invalid[id]='请填正偶数'
      else if(id==='PFN'&&hi>1)invalid[id]='功率因数不能超过 1'
      else if(['ETAN','EDRIVE'].includes(id)&&hi>100)invalid[id]='效率不能超过 100%'
      else if(id==='ST_ANGLE'&&hi>360)invalid[id]='步距角不能超过 360°'
      else x[id]=a
    }
    return x
  }

  const pass='通过',fail='违反',maybe='有条件',need='待核实'
  const point=v=>[v,v],finite=a=>a&&Number.isFinite(a[1])
  const bounds=v=>blank(v)?null:typeof v==='object'?[number(v.lo),number(v.hi)]:point(number(v))
  const mul=(a,b)=>a&&b?[a[0]*b[0],a[1]&&b[1]?a[1]*b[1]:0]:null
  const scale=(a,k)=>mul(a,point(k))
  const div=(a,b)=>a&&b&&b[0]>0?[a[0]/b[1],a[1]/b[0]]:null
  const above=(a,b)=>a>b*(1+1e-11)
  const compare=(a,b)=>!finite(a)||!finite(b)?need:above(a[0],b[1])?fail:above(a[1],b[0])?maybe:pass
  function intersect(a,b){
    const lo=Math.max(a[0],b[0]),hi=Math.min(a[1],b[1])
    return above(lo,hi)?null:[Math.min(lo,hi),hi]
  }
  function show(a){
    if(!above(a[1],a[0]))return String(+a[0].toPrecision(6))
    const outward=(n,round)=>{
      if(!n)return 0
      const k=10**(5-Math.floor(Math.log10(Math.abs(n))))
      return +(round(+(n*k).toPrecision(14))/k).toPrecision(7)
    }
    return outward(a[0],Math.floor)+'–'+outward(a[1],Math.ceil)
  }
  const writer=rows=>(label,a,unit,note='')=>{
    if(finite(a))rows.push({label,value:show(a),unit,note})
  }

  // Hints stay in the form's storage units, never in the rounded metric units.
  // A partial overlap can narrow a tolerance band, so it is not redundant.
  function infer(out,id,bounds){
    if(finite(bounds))out.inferred[id]=bounds[0]===bounds[1]?bounds[0]:{lo:bounds[0],hi:bounds[1]}
  }
  const covers=(entered,derived)=>finite(entered)&&finite(derived)&&
    !above(entered[0],derived[0])&&!above(derived[1],entered[1])
  function checked(out,entered,derived,text){
    if(covers(entered,derived))out.redundant.push(text)
  }
  function conflict(out,message,id){
    out.conflicts.push(message)
    out.issues.push(message)
    if(id)out.invalid[id]=message
  }
  // The rated supply and open-circuit test each describe one positive triple.
  // No Kv conversion or working shaft speed is substituted for measured data.
  function catalogProduct(x,out,[a,b,p],factor,note){
    const left=x[a.id],right=x[b.id],power=x[p.id]
    if([left,right,power].filter(Boolean).length<2){
      if(left||right||power)out.tips.push(a.label+'、'+b.label+'、'+p.label+'任选两项即可换算。')
      return
    }
    const add=writer(out.metrics)
    if(left&&right){
      const calc=scale(mul(left,right),factor)
      const result=power?intersect(power,calc):calc
      if(!result){
        const message=p.label+'应为 '+show(calc)+' '+p.unit+'，与填写的 '+show(power)+' '+p.unit+' 无交集。请核对'+a.label+'、'+b.label+'。'
        conflict(out,message,p.id)
        return
      }
      if(power)checked(out,power,calc,p.label+'可由'+a.label+'、'+b.label+'推算，已核对。')
      else infer(out,p.id,result)
      add(p.label,result,p.unit,note)
    }else{
      const field=left?b:a,value=div(power,scale(left||right,factor))
      infer(out,field.id,value)
      add(field.label,value,field.unit,note)
    }
  }
  function ratedSupply(x,out){
    if(x.BIR_KIND==='bus'){
      catalogProduct(x,out,[ratings[0],ratings[1],ratings[3]],1,'额定输入功率 = 额定母线电压 × 额定母线电流，仅核对厂家额定点。')
    }else if(x.INOM||x.PIN_N){
      if(!x.BIR_KIND)out.tips.push('确认额定电流类型后，可用同一额定点的母线电压和母线电流换算直流输入功率。')
      else out.notes.push('额定电流为电机侧电流，不能直接与母线电压相乘。')
    }
  }

  // Larger air-gap diameter A = smaller diameter B + 2g. Project the three
  // intervals together so the midpoint uses the same feasible gap as A and B.
  function radialGap(x,rotor,out){
    const outer=rotor==='outer'
    const [stator,moving,delta]=airGap[rotor]
    const a=outer?moving:stator,b=outer?stator:moving
    const A=x[a.id],B=x[b.id],g=x.GAP
    const n=[A,B,g].filter(Boolean).length
    if(n<2){
      if(n)out.tips.push(a.label+'、'+b.label+'和单边机械气隙任选两项，可反算另一项。')
      return {diameter:x[moving.id],stator:x[stator.id]}
    }
    const error=(id,msg)=>conflict(out,msg,id)
    if(A&&B&&A[1]<=B[0])return error(a.id,a.label+'须大于'+b.label+'，否则没有正气隙。')
    if(A&&g&&A[1]<=2*g[0])return error('GAP','两倍单边机械气隙须小于'+a.label+'。')
    const big=A||[0,Infinity],little=B||[0,Infinity],gap=g||[0,Infinity]
    const sum=[little[0]+2*gap[0],little[1]+2*gap[1]]
    const ax=intersect(big,sum)
    if(!ax)return error('GAP',a.label+'与'+b.label+'的差和两倍单边机械气隙不相容。')
    const project=(base,lo,hi)=>{
      const clamp=n=>Math.min(base[1],Math.max(base[0],n))
      return [clamp(lo),clamp(hi)]
    }
    const bx=project(little,ax[0]-2*gap[1],ax[1]-2*gap[0])
    const gx=project(gap,(ax[0]-little[1])/2,(ax[1]-little[0])/2)
    const narrowed=(v,w)=>v&&(above(w[0],v[0])||above(v[1],w[1]))
    const msg=rotor==='outer'?'外转子':'内转子'
    const gapFormula=msg+'，δ = ('+a.label+' − '+b.label+') / 2。'
    const add=(f,value,note)=>{
      const text=value[0]===0?'0 < '+(f.id==='GAP'?'δ':'D')+' ≤ '+show(point(value[1])):show(value)
      out.metrics.push({label:f.label,value:text,unit:'mm',note})
    }
    if(!A||narrowed(A,ax))add(a,ax,a.label+' = '+b.label+' + 2δ。')
    if(!B||narrowed(B,bx))add(b,bx,b.label+' = '+a.label+' − 2δ。')
    if(!A)infer(out,a.id,ax)
    if(!B&&bx[0]>0)infer(out,b.id,bx)
    if(!g&&gx[0]>0)infer(out,'GAP',gx)
    if(A&&B&&g)checked(out,g,[(A[0]-B[1])/2,(A[1]-B[0])/2],'单边机械气隙可由'+a.label+'与'+b.label+'反算，已核对。')
    add(delta,gx,gapFormula)
    writer(out.metrics)('气隙中径',[(ax[0]+bx[0])/2,(ax[1]+bx[1])/2],'mm','取同一截面两工作圆直径的平均值。')
    if(A&&B&&A[0]<=B[1])out.tips.push('两工作圆的直径范围重叠，部分组合可能发生干涉。结果只包含正气隙组合。')
    else if(bx[0]===0||narrowed(A,ax)||narrowed(B,bx)||narrowed(g,gx))
      out.tips.push('已按正直径和单边气隙关系收窄范围，请核对尺寸公差。')
    return {diameter:outer?ax:bx,stator:outer?bx:ax}
  }

  function phaseWinding(x,out){
    const {RPH:r,LPH:l,TAUE:t}=x
    if(!r&&!l&&!t)return
    const add=writer(out.metrics)
    if(r&&l){
      const tau=div(l,r)
      if(t&&!intersect(tau,t)){
        conflict(out,'相电感与相电阻之比和所填电气时间常数无交集，请核对单位与绕组。')
        return
      }
      if(t)checked(out,t,tau,'电气时间常数可由相电感和相电阻推算，已核对。')
      else infer(out,'TAUE',tau)
      add('电气时间常数',scale(t?intersect(tau,t):tau,1000),'ms','τ = L相 / R相，按同一绕组的等效串联 RL 模型估算。')
    }else if(r&&t){
      const calculated=mul(r,t)
      infer(out,'LPH',calculated)
      add('相电感',scale(calculated,1000),'mH','L相 = R相 × τ')
    }else if(l&&t){
      const calculated=div(l,t)
      infer(out,'RPH',calculated)
      add('相电阻',calculated,'Ω','R相 = L相 / τ')
    }
    else out.tips.push('相电阻、相电感、电气时间常数任选两项即可换算。')
  }

  // No-load AC measurements are total apparent power and RMS terminal values.
  // A brushed machine uses only the DC armature port, excluding field power.
  function terminalTest(kind,x,out){
    const dc=kind==='dc',three=!dc&&kind!=='im1'
    const u=dc?x.DC_U0:x.AC_U0,i=x.I0,p=dc?x.DC_P0:x.AC_S0
    if(!u&&!i&&!p)return
    const add=writer(out.metrics),factor=three?Math.sqrt(3):1
    const label=dc?'空载电枢输入功率':'空载视在功率'
    const formula=dc?'P₀ = U₀ × I₀，限电枢端稳态直流。':three?
      'S₀ = √3 × U₀ × I₀，平衡三相线电压和线电流有效值。':'S₀ = U₀ × I₀，单相端电压和电流有效值。'
    if(u&&i){
      const calc=scale(mul(u,i),factor),value=p?intersect(p,calc):calc
      if(value){
        if(p)checked(out,p,calc,label+'可由空载电压和空载电流推算，已核对。')
        else infer(out,dc?'DC_P0':'AC_S0',value)
        add(label,value,dc?'W':'VA',formula)
      }
      else conflict(out,label+'与空载电压、电流不相容，请核对端口和试验工况。')
    }else if(p&&u){
      const value=div(p,scale(u,factor))
      infer(out,'I0',value)
      add('空载电流',value,'A',formula)
    }
    else if(p&&i){
      if(p[0]>0&&i[1]===0||p[1]===0&&i[0]>0)conflict(out,label+'与空载电流不相容，空载电压须为正。')
      else if(p[0]>0&&i[0]>0){
        const value=div(p,scale(i,factor))
        infer(out,dc?'DC_U0':'AC_U0',value)
        add('空载电压',value,'V',formula)
      }
      else out.tips.push('空载电流或功率含零，无法反算有限的正电压范围。可直接填写空载电压。')
    }else out.tips.push('空载电压、空载电流和'+label+'任选两项，除数非零时可换算。')
  }

  // Both measured relationships share the same no-load DC test voltage.
  // Keep their observed speed constant separate from the ideal catalog Kv.
  function noLoad(x,out){
    const {U0:u,I0:i,P0DC:p,N0:n,KV0:k}=x
    if(!u&&!i&&!p&&!n&&!k)return
    const add=writer(out.metrics)
    let volts=u||[0,Infinity]
    if(n&&k)volts=intersect(volts,div(n,k))
    if(volts&&p&&i){
      // When current and power both include zero, zero current imposes no voltage bound.
      if(i[1]===0&&p[0]>0||p[1]===0&&i[0]>0)volts=null
      else if(i[0]>0||p[0]>0)volts=intersect(volts,[p[0]/i[1],i[0]>0?p[1]/i[0]:Infinity])
    }
    if(!volts){
      conflict(out,'空载试验数据不相容，请核对电压、电流和功率，以及空载转速与表观常数是否对应同一工况。')
      return
    }
    if(!finite(volts)||volts[0]<=0){
      out.tips.push('补充空载电压，或用同次试验的功率与非零电流、转速与表观常数反算。')
      return
    }
    if(!u){
      infer(out,'U0',volts)
      const paths=[]
      if(n&&k)paths.push('空载转速 / 表观常数')
      if(p&&i&&i[0]>0)paths.push('空载输入功率 / 空载电流')
      if(paths.length===2)checked(out,div(n,k),div(p,i),'空载母线电压可由两组试验数据分别推算，已核对。')
      add('空载母线电压',volts,'V',paths.join(' 与 ') + (paths.length===2?' 的交集':''))
    }
    if(!p)infer(out,'P0DC',mul(volts,i))
    if(!i)infer(out,'I0',div(p,volts))
    if(!k)infer(out,'KV0',div(n,volts))
    if(!n)infer(out,'N0',mul(k,volts))
    if(u&&i&&p)checked(out,p,mul(u,i),'空载输入功率可由同次试验的母线电压和电流推算，已核对。')
    if(u&&k&&n)checked(out,k,div(n,u),'表观空载转速常数可由同次试验的转速和电压推算，已核对。')
    if(i)add('空载直流输入功率',p?intersect(p,mul(volts,i)):mul(volts,i),'W','P₀ = U₀ × I₀，按稳态直流估算，包含驱动器损耗。')
    else if(p)add('空载母线电流',div(p,volts),'A','I₀ = P₀ / U₀')
    if(n)add('表观空载转速常数',k?intersect(k,div(n,volts)):div(n,volts),'r/min/V','同次试验 n₀ / U₀，包含驱动和空载损耗的影响。')
    else if(k)add('空载试验转速',mul(k,volts),'r/min','用同次试验表观常数 × 空载电压反算。')
    return volts
  }

  const hasMaxima=x=>!!(x.BIMAX||x.BPMAX)
  function brushlessDrive(x,n,u0,out,view){
    const {KV:kv,UDC:u,BV_RATED:rated,BV_MAX:max}=x
    const {m,limit,check,tips,notes}=view
    const speeds=[],add=writer(speeds)
    const sources=[
      ['UDC','母线电压','理想空载转速'],
      ['BV_RATED','额定母线电压','额定电压下理想空载转速'],
      ['BV_MAX','最高母线电压','最高电压下理想空载转速'],
      ['U0','空载试验电压','试验电压下理想空载转速']
    ]
    for(const [id,label,title] of sources){
      const volts=id==='U0'?u0:x[id]
      if(!volts)continue
      if(id!=='BV_MAX'&&max){
        const state=compare(volts,max)
        if(state!==pass)check(state,label+' '+show(volts)+' V '+(state===fail?'超过':'可能超过')+'最高母线电压 '+show(max)+' V。')
      }
      // Avoid predicting an ideal test speed from the same speed used to infer U0.
      if(id==='U0'&&!x.U0&&!(x.P0DC&&x.I0?.[0]>0))continue
      const ideal=mul(kv,volts)
      add(title,ideal,'r/min','Kv × '+label+'，按全电压可用估算。')
      if(ideal&&x.NMAX&&above(ideal[1],x.NMAX[0]))
        check(maybe,title+'可能超过机械限速 '+show(x.NMAX)+' r/min，需复核限速措施。')
    }
    out.metrics.unshift(...speeds)
    m('理想所需电压',div(n,kv),'V','按带载需求转速 / Kv 估算下限，未计绕组压降和驱动损耗。')
    limit('无弱磁转速',n,mul(kv,u||max),'r/min')
    if(speeds.length){
      notes.push('按无弱磁、无升压初选。带载转速受压降和调制限制，理想空载转速仅作参考，不参与带载功率换算。')
    }else if(!hasMaxima(x)){
      if(max&&!kv)tips.push('可选填 Kv，估算最高电压下的理想空载转速。')
      else if(kv||u||rated||n)tips.push('填写 Kv 和任一母线电压即可估算理想空载转速，连续转速可留空。')
    }
    if(!hasMaxima(x)){
      if(x.KT||x.IMAX)notes.push('Kv 和 Kt 独立输入，须核对厂家换相与电流定义。')
      else if(x.TN)tips.push('补充厂家给出的 Kt 可估算所需电机电流。')
    }
  }

  // Manufacturer maxima constrain a separately established work point. They
  // never supply a missing operating voltage, current, or continuous rating.
  function checkManufacturer(x,{a:t,b:n,p},amps,dcPower,out,card){
    const raw={}
    const put=(id,v)=>{
      if(typeof v==='string')raw[id]=v
      else if(finite(v))raw[id]=v[0]===v[1]?v[0]:{lo:v[0],hi:v[1]}
    }
    for(const [id,v] of Object.entries(x))put(id,v)
    // Only the projected shaft work point supplies speed and torque. Nameplate
    // voltage and inferred no-load speeds are not loaded shaft measurements.
    put('N',n)
    put('T',t)
    if(x.EDRIVE)put('ETASYS',scale(x.EDRIVE,0.01))
    put('POUT',p)
    put('IKT',amps)
    if(x.EDRIVE&&p?.[1]>0){
      put('PDC',dcPower)
      put('IDC',div(dcPower,x.UDC))
    }
    const result=limits.evaluate(raw)
    if(result.torque)out.torque=result.torque
    if(result.active){
      out.metrics.push(...result.metrics)
      card.checks.push(...result.checks)
      out.notes.push(...result.notes)
    }
    return result.active
  }

  // Project a non-negative P = k * effort * speed relation without dividing by
  // an interval containing zero. An unbounded end never becomes a displayed value.
  function workPoint(x,linear,out,brushless){
    const any=[0,Infinity],k=linear?1:Math.PI/30
    let effort=(linear?x.LN_FORCE:x.TN)||any
    const speed=(linear?x.LN_V:x.NN)||any
    let power=(linear?x.LN_POWER:x.PN)||any
    const add=writer(out.metrics)
    if(linear){
      const inertia=x.LN_ACC?.[1]===0?point(0):mul(x.LN_MASS,x.LN_ACC)
      add('加速惯性力',inertia,'N','F = ma，质量包括动子。')
      if(inertia||x.LN_LOAD){
        const a=inertia||any,b=x.LN_LOAD||any
        effort=intersect(effort,[a[0]+b[0],a[1]+b[1]])
        if(!effort){conflict(out,'所需推力与惯性力及外部阻力之和不相容。');return}
        if(inertia&&x.LN_LOAD)checked(out,x.LN_FORCE,[a[0]+b[0],a[1]+b[1]],'所需推力可由惯性力和外部阻力推算，已核对。')
        if(!inertia||!x.LN_LOAD)out.tips.push('补齐移动质量、加速度及外部阻力后可核算总推力。确认无阻力时填 0。')
      }
    }
    const calculated=scale(mul(effort,speed),k)
    if(calculated[0]===calculated[1]&&power[0]===power[1]&&
       Math.abs(calculated[0]-power[0])<=0.005*Math.max(calculated[0],power[0])){
      if(calculated[0]!==power[0])out.notes.push('机械功率在 0.5% 录入容差内，按'+(linear?'推力与速度':'转矩与转速')+'换算。')
      power=calculated
    }
    const p=intersect(power,calculated)
    if(!p){
      const expected=finite(calculated)?'应为 '+show(calculated)+' W':'与所填条件不相容'
      conflict(out,(linear?'按推力与速度计算，机械功率':'按转矩和转速换算，轴功率')+expected+'，与所填机械功率 '+show(power)+' W 无交集。')
      return
    }
    const back=b=>b[1]===0?any:[p[0]/(k*b[1]),b[0]>0?p[1]/(k*b[0]):Infinity]
    const a=intersect(effort,back(speed)),b=intersect(speed,back(effort))
    if(!a||!b){conflict(out,'负载工作点的三项条件无法同时满足。');return}
    const [effortId,speedId,powerId]=linear?['LN_FORCE','LN_V','LN_POWER']:['TN','NN','PN']
    if(!x[effortId])infer(out,effortId,a)
    if(!x[speedId])infer(out,speedId,b)
    if(!x[powerId])infer(out,powerId,p)
    else checked(out,power,calculated,linear?'机械功率可由推力和运动速度推算，已核对。':'连续机械功率可由连续转矩和转速推算，已核对。')
    add(linear?'所需推力':'负载轴连续转矩',a,linear?'N':'N·m',linear?'F = ma + 外部阻力，或按 P / v 反算。':'T = 30P / (πn)')
    add(linear?'运动速度':'负载轴连续转速',b,linear?'m/s':'r/min')
    add(linear?'机械功率':'负载轴连续功率',p,'W',linear?'P = Fv':'P = πnT / 30')
    if(!finite(a)||!finite(b)){
      if(linear)out.tips.push('填写同一时刻的推力与速度，或用机械功率和非零速度反算推力。')
      else if(!brushless||(!hasMaxima(x)&&(x.PN||x.TN||x.NN)))out.tips.push('连续转矩、转速、机械功率三项任选两项，除数非零时自动换算。')
    }
    if(!b[0]&&a[1]>0&&finite(b))out.tips.push('速度含零，'+(linear?'保持力':'保持转矩')+'仍需单独校核供电与温升。')
    return {a:finite(a)?a:null,b:finite(b)?b:null,p:finite(p)?p:null}
  }

  function axial(x,config,t,n,view){
    const {m,check,limit,tips,notes}=view
    const [,faces,detail]=config
    const {AX_RO:ro,AX_RI:ri,AX_SIG:stress,AX_G:gap}=x
    m('工作气隙面数',point(faces),'面',detail)
    m('单侧轴向气隙',gap,'mm','校核装配公差、热变形与轴向挠度。')
    // dT = r · shear · 2πr dr. Radii are stored in mm and stress in Pa.
    const k=2*Math.PI*faces/3e9
    if(t&&ri&&stress){
      const d=div(t,stress)
      m('所需有效外半径',[Math.cbrt(ri[0]**3+d[0]/k),Math.cbrt(ri[1]**3+d[1]/k)],'mm','按给定内半径和允许应力反算，未留机械损耗余量。')
    }
    if(ro&&ri){
      const low=Math.max(ro[0],ri[0]),high=Math.min(ri[1],ro[1])
      const overlap=ro[0]<=ri[1]
      if(overlap)check(maybe,'半径区间有重叠，仅考虑外半径大于内半径的部分。工作面积可能接近零，建议缩小区间。')
      const annulus=(r,s)=>Math.max(0,r-s)*(r+s)
      const moment=(r,s)=>Math.max(0,r-s)*(r*r+r*s+s*s)
      const lever=(r,s)=>2*(r*r+r*s+s*s)/(3*(r+s))
      const area=scale([annulus(ro[0],ri[1]),annulus(ro[1],ri[0])],Math.PI/1e6)
      const capacity=scale([moment(ro[0],ri[1]),moment(ro[1],ri[0])],k)
      m('单面环带面积',area,'m²','A = π(Ro² − Ri²)')
      m('等效作用半径',[lever(low,ri[0]),lever(ro[1],high)],'mm','均匀应力下按面积加权。')
      m('所需平均切向应力',scale(div(t,capacity),0.001),'kPa','按各工作面均分负荷试算。')
      const torque=mul(capacity,stress)
      m('盘面估算电磁转矩',torque,'N·m','假设所有工作面尺寸与允许应力均相同。')
      limit('盘面转矩',t,torque,'N·m')
      m('有效外缘线速度',scale(mul(ro,n),Math.PI/30000),'m/s')
    }else tips.push('填入有效外半径与内半径可计算盘面面积，再给出允许切向应力即可试算转矩。')
    if(!stress)tips.push('请按相似结构及冷却能力给出每个工作面的允许平均切向应力。')
    const f=scale(mul(n,x.POLES),1/120)
    m('电气基波频率',f,'Hz','f = n × 总极数 / 120')
    limit('基波频率',f,x.FMAX,'Hz')
    notes.push('按均匀切向应力积分，T ≈ 工作面数 × 2πσ(Ro³ − Ri³)/3，半径代入 m、应力代入 Pa。气隙作为结构要求记录，未从气隙推算磁密或应力。双面估算不保证实际转矩翻倍。')
  }

  function linear(x,force,v,view){
    const {m,check,limit,tips,notes}=view
    const current=div(force,x.LN_KF)
    m('所需电机电流',current,'A','I = F / Kf，按推力常数对应的电流定义。')
    limit('电机电流',current,x.IMAX,'A')
    limit('运动速度',v,x.LN_VMAX,'m/s')
    if(force&&x.LN_CONT){
      const state=compare(force,x.LN_CONT)
      check(state===pass?pass:maybe,'所需推力 '+show(force)+' N，连续能力 '+show(x.LN_CONT)+' N。'+
        (state===pass?'未超过给定连续推力。':'存在超出连续推力的工况，只有满足峰值能力和工作周期才可短时运行。'))
    }
    limit('峰值推力',force,x.LN_PEAK,'N')
    if(x.LN_CONT&&x.LN_PEAK&&x.LN_CONT[1]>x.LN_PEAK[0])check(maybe,'连续与峰值能力范围有重叠，请核实同一候选电机的峰值不低于连续值。')
    m('等速行程时间',scale(div(x.LN_STROKE,v),0.001),'s','按全程以所填速度匀速换算，实际节拍需计加减速和停留。')
    m('法向工作气隙',x.LN_GAP,'mm','需结合导轨平面度和法向磁吸力校核。')
    if(!x.LN_KF)tips.push('给出推力常数 Kf，可计算电机电流需求。')
    notes.push('按正向驱动的单一瞬时工作点初选。加速段推力不代表周期均方根推力，尚需按完整轨迹校核峰值持续时间、温升与制动。')
  }

  function acDrive(kind,x,t,n,p,view){
    const {m,check,limit,tips,notes}=view
    const single=kind==='im1',sync=kind==='syn'
    const ns=scale(div(x.FN,x.POLES),120)
    m('同步转速',ns,'r/min','ns = 120f / 总极数')
    if(sync){
      const f=scale(mul(n,x.POLES),1/120)
      m('所需基波频率',f,'Hz')
      if(f&&x.FN)check(!intersect(f,x.FN)?fail:f[0]===x.FN[0]&&f[1]===x.FN[1]?pass:maybe,
        '同步运行要求基波频率 '+show(f)+' Hz，给定 '+show(x.FN)+' Hz。'+(!intersect(f,x.FN)?'两者没有交集。':'请按同一转速选定频率。'))
    }else if(ns&&n){
      const loaded=t&&t[0]>0
      const impossible=above(n[0],ns[1])||(loaded&&n[0]>=ns[1])
      check(impossible?fail:n[1]>=ns[0]?maybe:pass,'正向带载异步运行时，转速应低于同步转速 '+show(ns)+' r/min。')
      if(!impossible)m('所需转差率',[Math.max(0,100*(1-n[1]/ns[0])),100*(1-n[0]/ns[1])],'%','仅列正向电动区间，另查转矩曲线。')
    }
    const volts=scale(x.UN,single?1:Math.sqrt(3))
    const actual=x.PFN&&x.ETAN
    const perAmp=mul(volts,scale(mul(x.PFN||point(1),x.ETAN||point(100)),0.01))
    const current=p&&p[1]>0?div(p,perAmp):null
    m(actual?'估计电机电流':'理想电流下限',current,'A',actual?
      (single?'I = P / (U × 功率因数 × 效率)':'I = P / (√3 U × 功率因数 × 效率)'):'未填的功率因数或效率暂取 1。')
    limit('电机端电流',current,x.INOM,'A')
    if((x.UN?.[1]===0||x.INOM?.[1]===0)&&(p?.[0]>0||t?.[0]>0))check(fail,'电机端无供电能力，无法主动持续驱动。')
    if(!actual)tips.push('请补齐电机效率和功率因数，按同一工况核对电流。')
    notes.push((single?'按单相正弦交流试算。':'按平衡三相正弦交流和线量有效值试算。')+'工作点电流不能替代启动和过载电流校核。')
  }

  // The shaft range is per route and precedes any motor/drive efficiency
  // adjustment. Adding copper to an efficiency-adjusted demand counts it twice.
  function copperCheck(input,winding,tips){
    if(!winding||winding.conflicts.length)return
    const copper=bounds(winding.params.PCU)
    if(!finite(copper))return
    return (card,shaft,capacity)=>{
      if(!finite(shaft)||!finite(capacity))return
      if(input.SAME_WORK!=='yes'){
        const hint='请确认绕组铜耗与连续工作点属于同一工况，确认前未将铜耗计入母线校核。'
        if(!tips.includes(hint))tips.push(hint)
        return
      }
      const required=[shaft[0]+copper[0],shaft[1]+copper[1]]
      const status=compare(required,capacity)
      writer(card.metrics)('连续输入功率下界',required,'W','同工况电机轴功率 + 绕组铜耗，未计铁耗、机械及驱动损耗。')
      card.checks.push({status,text:'同工况电机轴功率 '+show(shaft)+' W 加铜耗 '+show(copper)+
        ' W，合计 '+show(required)+' W，母线上限 '+show(capacity)+' W。'+
        (status===fail?'最低需求已超过供电上限。':status===maybe?'部分组合可能超限。':'仅通过这一必要条件，仍需核实其他损耗。')})
    }
  }

  function screen(kind,input,topology,rotor,context){
    const out={issues:[],tips:[],metrics:[],plans:[],notes:[],invalid:{},inferred:{},redundant:[],conflicts:[]}
    const {issues,tips,notes,invalid}=out
    if(!Object.hasOwn(profiles,kind)){issues.push('请选择可用的设计机型。');return out}
    if(isRadial(kind)&&!Object.hasOwn(airGap,rotor)){issues.push('请选择内转子或外转子。');return out}
    const x=parse(kind,input,invalid,rotor)
    for(const f of fields(kind,rotor))if(invalid[f.id])issues.push(f.label+' · '+invalid[f.id])
    if(kind==='axial'&&!Object.hasOwn(configurations,topology))issues.push('请选择有效的轴向磁通电机结构。')
    if(x.AX_RO&&x.AX_RI&&x.AX_RO[1]<=x.AX_RI[0])conflict(out,'有效外半径须大于内半径','AX_RO')
    if(x.LN_CONT&&x.LN_PEAK&&x.LN_CONT[0]>x.LN_PEAK[1])conflict(out,'峰值推力低于连续推力','LN_PEAK')
    if(issues.length)return out
    if(isRadial(kind))context.gap=radialGap(x,rotor,out)
    if(issues.length)return out
    if(kind==='bldc')ratedSupply(x,out)
    if(['bldc','pmsm','axial'].includes(kind))
      catalogProduct(x,out,backEmf,0.001,'开路线间基波有效值 = Ke × 测试转速 / 1000。Ke 以 V/(kr/min) 计，测试转速以 r/min 计。')
    phaseWinding(x,out)
    if(kind==='dc'||acTest.includes(kind))terminalTest(kind,x,out)
    if(issues.length)return out
    // A fixed pole count determines electrical frequency even without a
    // slot count, or when an automatic trial layout is still unconfirmed.
    const data=out.inferred.RPH?{...input,RPH:out.inferred.RPH}:input
    const w=context.winding=W.solve(kind,data,rotor,topology)
    const checkCopper=copperCheck(input,w,tips)
    if(kind==='pmsm'){
      // Derive shaft hints before considering either gear route or limit.
      // The sizing module still supplies all displayed load metrics.
      workPoint(x,false,{...out,metrics:[],tips:[],notes:[]},false)
      if(issues.length)return out
      const poles=number(w?.params.POLES)
      const selected=w?.layout?.ok?{Q:w.layout.Q,POLES:w.layout.POLES}:
        Number.isSafeInteger(poles)&&poles>0&&poles%2===0?{POLES:poles}:null
      const s=radialRange.solve(input,{outer:rotor==='outer',diameter:context.gap.diameter,selected,checkCopper})
      s.metrics.push(...out.metrics)
      s.tips.push(...tips)
      s.inferred=out.inferred
      s.redundant=out.redundant
      s.conflicts=out.conflicts
      return s
    }
    const line=kind==='linear',config=kind==='axial'?configurations[topology]:null
    const brushless=kind==='bldc',u0=brushless&&noLoad(x,out)
    if(issues.length)return out
    const work=workPoint(x,line,out,brushless)
    if(!work||!Object.keys(x).length)return out
    const {a,b,p}=work
    const card={title:names[kind]+'直驱',subtitle:config?config[0]+' · 永磁同步驱动':line?'直线工作点 · 正向驱动':'电机与负载同轴 · 直驱',
      status:need,metrics:[],checks:[],options:[]}
    out.plans.push(card)
    const m=writer(card.metrics)
    const check=(status,text)=>card.checks.push({status,text})
    function limit(name,demand,capacity,unit){
      const state=compare(demand,capacity)
      if(state!==need)check(state,name+'需求 '+show(demand)+' '+unit+'，可用上限 '+show(capacity)+' '+unit+'。'+
        (state===fail?'全部超限。':state===maybe?'仅部分组合满足。':'覆盖所填工作点。'))
    }
    const view={m,check,limit,tips,notes}
    if(!line)limit('机械转速',b,x.NMAX,'r/min')
    if(brushless)brushlessDrive(x,b,u0,out,view)
    const ac=['im1','im3','syn'].includes(kind)
    const dc=kind==='dc'
    const demand=x.EDRIVE?scale(div(p,x.EDRIVE),100):p
    let manufacturerActive=false
    if(!ac&&kind!=='unknown'){
      const u=dc?x.DC_UA:x.UDC,i=dc?x.DC_IA:x.ILIM,source=dc?'电枢':'母线'
      const capacity=mul(u,i)
      m(source+'供电功率上限',capacity,'W','电压 × 电流限值')
      if(p&&p[1]>0){
        m(x.EDRIVE?'估计母线电流':'理想'+source+'电流下限',div(demand,u),'A',x.EDRIVE?'机械功率 ÷ 电驱合计效率 ÷ 母线电压':'未计损耗。')
        limit((x.EDRIVE?'':'理想')+source+'功率',demand,capacity,'W')
      }
      if(brushless)checkCopper?.(card,p,capacity)
      if((u?.[1]===0||i?.[1]===0)&&(a?.[0]>0||p?.[0]>0))check(fail,source+'无供电能力，无法主动持续驱动。')
      if(!capacity&&(!brushless||i||(p&&!hasMaxima(x))))tips.push(brushless?
        '可选填带载母线电压和母线连续限流，核对持续供电能力。':'补齐'+source+'电压和限流可筛查供电能力。')
    }
    if(brushless||dc||config){
      const torqueConstant=dc?x.DC_KT:x.KT,amps=div(a,torqueConstant)
      m(dc?'所需电枢电流':'所需电机电流',amps,'A','I ≈ T / Kt，忽略机械损耗。')
      limit(dc?'电枢电流':'电机电流',amps,dc?x.DC_IA:x.IMAX,'A')
      if(brushless)manufacturerActive=checkManufacturer(x,work,amps,demand,out,card)
      if(dc){
        const ideal=mul(x.DC_KN,x.DC_UA)
        m('理想空载转速',ideal,'r/min','Kn × 电枢电压，按恒励磁估计。')
        m('理想所需电压',div(b,x.DC_KN),'V','未计绕组压降和驱动损耗。')
        limit('无弱磁转速',b,ideal,'r/min')
        if(!x.DC_KN||!torqueConstant)tips.push('补充厂家给出的转速常数和转矩常数，分别检查电压与电流需求。')
        notes.push('仅适用于恒励磁的线性区。独立励磁功耗、刷压降和电枢电阻另计。')
      }
    }
    if(config)axial(x,config,a,b,view)
    if(line)linear(x,a,b,view)
    if(ac)acDrive(kind,x,a,b,p,view)
    if(kind==='step'){
      const revs=scale(div(x.MICRO,x.ST_ANGLE),360)
      const f=scale(mul(revs,b),1/60)
      m('每转指令脉冲数',revs,'脉冲','360° × 细分数 / 整步步距角')
      m('所需脉冲频率',f,'Hz','每转指令脉冲数 × 转速 / 60')
      limit('指令脉冲频率',f,x.PULSE_MAX,'Hz')
      limit('工作点转矩',a,x.T_DYNAMIC,'N·m')
      notes.push('按每个脉冲推进一个细分步试算。需另校核矩频曲线、加速斜率、共振和失步裕量。')
    }
    if(kind==='unknown')tips.push('选择电机类型后可核对供电与驱动约束。')
    if(x.UDC)notes.push('母线电流用于供电预算，电机电流用于校核'+(line?'推力':'转矩')+'，二者不可混用。')
    if(Object.values(x).some(v=>Array.isArray(v)&&v[0]!==v[1]))notes.push('区间按输入边界试算。单项满足不保证所有条件可同时满足。')
    if(manufacturerActive&&!a&&!b&&!p){
      card.title='无刷直流电机 · 厂家上限'
      card.subtitle='各上限按对应的测试条件分别核对。'
    }
    if(isRadial(kind))card.subtitle=(rotor==='outer'?'外转子':'内转子')+' · '+card.subtitle
    if(!card.checks.length){
      if(manufacturerActive)check(need,'按厂家标注的电流、功率口径和允许时长核对上限，另需确认散热条件。')
      else if(brushless&&!b&&out.metrics.some(m=>m.label.endsWith('理想空载转速')))
        check(need,'已估算理想空载转速。可选填机械限速核对超速风险。')
      else if(brushless&&x.BV_MAX)check(need,'已记录最高母线电压，可与电池满电电压核对。')
      else check(need,'请补充与工作点对应的候选电机参数和允许上限。')
    }
    const assessments=card.checks.concat(out.torque?.checks||[])
    card.status=assessments.some(c=>c.status===fail)?fail:a&&b&&a[1]>0&&b[0]>0&&assessments.some(c=>c.status!==need)?maybe:need
    return out
  }
  // Current wire only. A suggested size is a preview, and failure of one of
  // the finite packing patterns is not proof of geometric impossibility.
  function slotChecks(input,out,stator){
    const {slot}=out,checks=slot.checks=[]
    const check=(status,text)=>checks.push({status,text})
    const slots=number(out.winding?.params.Q)
    const opening=input.SLOT_OPEN
    if(Number.isSafeInteger(slots)&&slots>0&&finite(stator)&&opening>0&&!slot.invalid.SLOT_OPEN){
      const pitch=scale(stator,Math.PI/slots)
      const status=!above(pitch[1],opening)?fail:!above(pitch[0],opening)?maybe:pass
      check(status,'定子槽距 '+show(pitch)+' mm，槽口净宽 '+show(point(opening))+' mm。'+
        (status===fail?'槽口不小于槽距，无法留出齿顶。':status===maybe?'部分直径无法留出齿顶。':'尚需核对实际齿宽及槽壁尺寸。'))
    }
    const z=slot.current
    if(z){
      if(z.mechanical>slot.limit+1e-9)
        check(fail,'当前导线机械槽满率 '+show(point(z.mechanical))+'%，超过'+(blank(input.SLOT_LIMIT)?'默认试算':'设定')+'上限 '+slot.limit+'%。')
      const width=z.wire.d??Math.min(z.wire.w,z.wire.h)
      if(opening>0&&width>opening*(1+1e-12))
        check(fail,'含漆导线最小尺寸 '+show(point(width))+' mm 超过槽口净宽 '+show(point(opening))+' mm，不能按穿口要求嵌线。')
      else if(!z.packing.ok)
        check(need,'当前导线试排未通过，需复核其他排布及嵌线工艺。'+z.packing.reason)
    }
    const density=bounds(out.winding?.params.JCU)
    if(finite(density)&&slot.jMax&&density[1]>slot.jMax+1e-9){
      const status=density[0]>slot.jMax+1e-9?fail:maybe
      check(status,'导体电流密度 '+show(density)+' A/mm²，'+(status===fail?'全部':'部分')+'超过设定上限 '+slot.jMax+' A/mm²。')
    }
    if(Object.keys(slot.invalid).length)check(need,'槽型或导线输入有误，请在槽满率与选线中核对。')
    for(const card of out.plans){
      card.checks.push(...checks)
      if(checks.some(c=>c.status===fail))card.status=fail
      else if(card.status!==fail&&checks.some(c=>c.status===need))card.status=need
    }
    if(!out.plans.length)for(const c of checks)if(c.status!==pass)out.tips.push(c.status+' · '+c.text)
  }

  function solve(kind,input={},topology='1s1r',rotor='inner'){
    const context={}
    const out=screen(kind,input,topology,rotor,context)
    const w=context.winding
    if(w&&!out.issues.length){
      out.winding=w
      out.invalid={...out.invalid,...w.invalid}
      out.conflicts.push(...w.conflicts)
      out.issues.push(...w.conflicts)
      out.redundant.push(...w.redundant)
      if(w.inferred.RPH&&(input.LPH||input.TAUE)){
        out.tips=out.tips.filter(t=>!t.includes('相电阻、相电感、电气时间常数'))
        phaseWinding({RPH:bounds(w.inferred.RPH),LPH:bounds(input.LPH),TAUE:bounds(input.TAUE)},out)
      }
      Object.assign(out.inferred,w.inferred)
    }
    if(out.issues.length){
      out.inferred={}
      out.redundant=[]
    }else if(S.ids.some(id=>input[id]!=null&&input[id]!==''&&S.active(input,id))){
      out.slot=S.solve(kind,input,out.inferred)
      Object.assign(out.invalid,out.slot.invalid)
      slotChecks(input,out,context.gap?.stator)
    }
    return out
  }
  root.MMDriveDesign={fields,defaults,example,ranges,solve}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMDriveDesign
})(globalThis)
