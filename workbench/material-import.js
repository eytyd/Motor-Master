// SPDX-License-Identifier: GPL-3.0-only
// Local text interchange only. No file access, database lookup, evaluation or persistence.
// Motor-CAD User's Guide 2025 R2: File Format (Solids Database).
// Maxwell Scripting Guide 2025 R2: AddMaterial (Maxwell), nonlinear coordinates.
// API units: H in A/m then B in T (reverse the pair for pm-materials.js),
// Br in T at tempC, Hc / HcJ in A/m, alphaBr in %/°C, kg/m³, mm, Hz/T/W/kg.
(function(root){
  'use strict'
  const maxBytes=16*1024*1024, maxRecords=4096, maxBH=2048, maxPoints=16384
  const fail=message=>{throw new Error(message)}
  const checkSize=n=>{if(n>maxBytes)fail('单个文件不能超过 16 MiB。')}
  function checkText(s){
    if(typeof s!=='string'||!s.trim())fail('请提供非空文本材料文件。')
    checkSize(s.length)
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/.test(s))
      fail('发现二进制数据或无效字符。请导入非加密的文本材料文件。')
    return s.replace(/^\ufeff/,'')
  }
  function decode(input){
    const b=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength)
      :input instanceof ArrayBuffer?new Uint8Array(input):null
    if(!b)fail('需要材料文件的原始字节。')
    checkSize(b.length)
    const bom=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':
      b[0]===239&&b[1]===187&&b[2]===191?'utf-8':''
    let s
    for(const enc of bom?[bom]:['utf-8','gb18030']){
      try{s=new TextDecoder(enc,{fatal:true}).decode(b);break}catch{}
    }
    if(s===undefined)fail('编码无法识别。请使用 UTF-8、带 BOM 的 UTF-16 或 GB18030 文本。')
    return checkText(s)
  }
  const unquote=s=>{
    const t=s.trim()
    return t.length>=2&&/['"]/.test(t[0])&&t.at(-1)===t[0]?t.slice(1,-1).trim():t
  }
  const key=s=>s.toLowerCase().replace(/[\s_]/g,'')
  const label=s=>s.trim().replace(/[\u202a-\u202e\u2066-\u2069]/g,'')
  const note=s=>label(unquote(s||'')).replace(/\t+/g,' ').slice(0,500)
  const node=name=>({name,p:Object.create(null),children:[]})
  const duplicate=o=>o.duplicate||o.children.some(duplicate)
  const children=(o,k)=>o.children.filter(c=>key(c.name)===k)
  const single=(o,k)=>{
    const found=children(o,k)
    if(found.length>1)fail('属性组重复：'+k)
    return found[0]
  }
  const compressed=s=>s.trim().replace(/\s/g,'').replace(/[µμ]/g,'u').replace(/³/g,'3')
  const factors={
    h:{'A/m':1,A_per_meter:1,'kA/m':1000,kA_per_meter:1000,Oe:1000/(4*Math.PI),kOe:1e6/(4*Math.PI)},
    b:{T:1,tesla:1,Tesla:1,mT:1e-3,mTesla:1e-3,kTesla:1e3,kT:1e3,uT:1e-6,G:1e-4,gauss:1e-4,Gauss:1e-4,kG:0.1,kGauss:0.1,uGauss:1e-10},
    temp:{C:1,degC:1,cel:1,'°C':1,'℃':1},alpha:{'%/°C':1,'%/C':1,'%/℃':1,'%/K':1},
    freq:{Hz:1,kHz:1000},loss:{'W/kg':1,'W_per_kg':1},
    rho:{'kg/m3':1,'kg/m^3':1,'kg_per_meter3':1,'kg_per_m3':1,'g/cm3':1000},
    thick:{mm:1,m:1e3,um:1e-3},sigma:{'S/m':1,S_per_meter:1,siemens_per_meter:1,'MS/m':1e6},
    resist:{'Ohm.m':1,'ohm.m':1,'Ω·m':1,'Ωm':1,ohm_meter:1},
    thermal:{'W/m/K':1,'W/(m·K)':1,'W/m/°C':1,W_per_mK:1,W_per_meter_kelvin:1},
    heat:{'J/kg/K':1,'J/(kg·K)':1,'J/kg/°C':1,J_per_kgK:1,J_per_kg_kelvin:1}
  }
  function factor(dim,u){
    const unit=compressed(unquote(u||''))
    if(!unit)return 1
    const group=factors[dim]
    if(!group||!Object.hasOwn(group,unit))fail('单位不支持，未转换数值。')
    return group[unit]
  }
  function value(raw,dim='',unit=''){
    if(typeof raw!=='string'||raw.length>128)fail('缺少数值或字段过长。')
    const m=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/.exec(unquote(raw))
    if(!m)fail('缺少可直接读取的数值，不执行公式或变量。')
    const suffix=m[2].trim(),scale=factor(dim,suffix||unit)
    if(suffix&&unit&&factor(dim,unit)!==scale)fail('字段和数据点单位冲突。')
    const n=Number(m[1])*scale
    if(!Number.isFinite(n)||n===0&&/[1-9]/.test(m[1].split(/[eE]/)[0]))fail('数值超出范围。')
    return n||0
  }
  function fields(record,p,defs,warn){
    for(const [k,out,dim,min=-Infinity,max=Infinity] of defs){
      if(!Object.hasOwn(p,k))continue
      try{
        const n=value(p[k],dim)
        if(n<min||n>max)fail('数值超出范围。')
        record[out]=n
      }catch(e){warn('忽略字段 '+out+'，'+e.message)}
    }
  }
  function coefficients(record,p,keys,warn){
    const values={}
    for(const k of keys)if(Object.hasOwn(p,key(k))){
      try{values[k]=value(p[key(k)])}catch(e){warn('忽略系数 '+k+'，'+e.message)}
    }
    if(Object.keys(values).length)record.lossCoefficients=values
  }
  function validateBH(points){
    if(points.length<2||points.length>maxBH)fail('单条钢片 B–H 曲线应有 2～2048 个点。')
    for(let i=0;i<points.length;i++){
      const [h,b]=points[i]
      if(i===0&&(h!==0||b!==0))fail('钢片 B–H 曲线必须从原点开始。')
      if(h<0||h>1e7||b<0||b>3)fail('钢片 B–H 数据超出支持范围。')
      if(i&&(h<=points[i-1][0]||b<=points[i-1][1]))fail('钢片 B、H 均须严格递增。')
    }
    return points
  }
  function curveBounds(points){
    if(points.length<2||points.length>maxPoints||points.some(([h,b])=>Math.abs(h)>1e8||Math.abs(b)>10))
      fail('磁性曲线的点数或数值超出支持范围。')
    return points
  }
  function series(p,cols){
    const ids=new Set()
    for(const k of Object.keys(p)){
      const m=/^([a-z]+)\[(\d+)\]$/.exec(k)
      if(!m||!cols.some(c=>c[0]===m[1]))continue
      if(m[2].length>5||String(Number(m[2]))!==m[2])fail('数据点序号无效。')
      ids.add(Number(m[2]))
    }
    if(!ids.size)return
    if(ids.size>maxPoints)fail('数据点过多。')
    const start=ids.has(0)?0:1
    return Array.from({length:ids.size},(_,i)=>cols.map(([k,dim])=>{
      const id=k+'['+(i+start)+']'
      if(!Object.hasOwn(p,id))fail('数据点不连续或缺列：'+id)
      return value(p[id],dim)
    }))
  }
  function motorCAD(o,r,warn){
    const p=o.p,kind=key(unquote(p.solidtype||''))
    fields(r,p,[
      ['density','density','rho',0],['laminationthickness','thickness','thick',0],
      ['electricalresistivity','resistivity','resist',0],['thermalconductivity','thermalConductivity','thermal',0],
      ['specificheat','specificHeat','heat',0]
    ],warn)
    const bh=series(p,[['hvalue','h'],['bvalue','b']])
    const demag=Object.keys(p).some(k=>/^[bh]valuemagnet\[/.test(k))?
      series(p,[['temperature','temp'],['hvaluemagnet','h'],['bvaluemagnet','b']]):undefined
    const loss=series(p,[['frequency','freq'],['fluxdensity','b'],['lossdensity','loss']])
    if(kind==='magnet'||demag||(!bh&&kind!=='steel'&&(p.magnetbrvalue||p.magnethcjvalue))){
      r.kind='magnet'
      fields(r,p,[
        ['magnetbrvalue','br','b',0,10],['magnethcjvalue','hcJ','h',0,1e8],
        ['magnetreftemp','tempC','temp',-273.15],['magneturvalue','muR','',0],
        ['magnettempcoefbr','alphaBr','alpha'],['magnettempcoefhcj','alphaHcJ','alpha']
      ],warn)
      if(p.tempcoeffmethod&&unquote(p.tempcoeffmethod)!=='0'){
        delete r.alphaBr;delete r.alphaHcJ
        warn('温度系数模型未支持，未采用线性温度系数。')
      }
      const lo=p.validmagnettemperaturemin,hi=p.validmagnettemperaturemax
      if(lo!==undefined||hi!==undefined){
        const a=value(lo,'temp'),b=value(hi,'temp')
        if(a< -273.15||a>=b)fail('有效温区不完整或无效。')
        r.alphaRange=[a,b]
      }
      if(demag){
        const byTemp=new Map()
        for(const [t,h,b] of demag){
          if(t< -273.15)fail('温度低于绝对零度。')
          if(!byTemp.has(t))byTemp.set(t,[])
          byTemp.get(t).push([h,b])
        }
        r.demag=Array.from(byTemp,([tempC,points])=>({tempC,points:curveBounds(points)}))
      }
      if(bh)warn('磁体中的非专用 B–H 字段未作为软磁曲线导入。')
    }else if(kind==='steel'||bh||loss){
      r.kind='steel'
      if(bh)r.bh=validateBH(bh)
      if(loss){
        if(loss.length>4096||loss.some(([f,b,l])=>f<=0||b<0||l<0))fail('铁损表频率、磁密、损耗或点数无效。')
        r.lossTable=loss
      }
      coefficients(r,p,['KhValue_Steinmetz','KeddyValue_Steinmetz','alphaValue_Steinmetz','betavalue_Steinmetz',
        'KhValue_Bertotti','KhValue_Bertotti_Maxwell','KexcValue','KexcValue_Maxwell','alphaValue_Bertotti',
        'alphaValue_Bertotti_Maxwell','KcValue'],warn)
    }
  }

  // AEDT supports both counted arrays and one Coordinate group for each point.
  function vector(text,limit){
    const m=/^\[(\d+):([\s\S]*)\]$/.exec(text)
    if(!m||Number(m[1])>limit)fail('数组长度无效。')
    const list=m[2].trim()?m[2].split(',',limit+1).map(unquote):[]
    if(list.length!==Number(m[1]))fail('数组长度声明与实际数据不一致。')
    return list
  }
  function coordinates(group,parent,warn){
    const p=group.p
    const units=p.dimunits?vector(p.dimunits,2):['','']
    if(units.length!==2)fail('B–H 曲线应提供两个轴单位。')
    const [hu,bu]=['h','b'].map((d,i)=>{
      const raw=[units[i],p[d+'unit'],parent[d+'unit']].filter(v=>v&&unquote(v))
      if(new Set(raw.map(u=>factor(d,u))).size>1)fail('B–H 坐标轴单位冲突。')
      return raw[0]||''
    })
    const nested=children(group,'coordinate')
    let raw
    if(p.points!==undefined){
      if(nested.length)fail('同一曲线中存在多种点集定义。')
      const a=vector(p.points,maxPoints*2)
      if(a.length%2)fail('B–H 曲线缺少配对数据。')
      raw=Array.from({length:a.length/2},(_,i)=>[a[i*2],a[i*2+1]])
    }else raw=nested.map(c=>[c.p.x,c.p.y])
    if(!hu||!bu)warn('未声明完整的 B–H 轴单位。无单位数值按 A/m 和 T 读取，使用前请核对。')
    return curveBounds(raw.map(([h,b])=>[value(h,'h',hu),value(b,'b',bu)]))
  }
  function temperatures(perm,count){
    const temp=single(perm,'temperatures')
    const p=temp?.p||{}
    const encoded=p.temperatures||p.temperature||p.temps||p.points||perm.p.temperatures
    if(!encoded)return []
    let list
    if(encoded.startsWith('['))list=vector(encoded,maxPoints)
    else if(encoded.startsWith('(')&&encoded.endsWith(')')){
      const body=encoded.slice(1,-1).trim()
      list=body?body.split(',',maxPoints+1):[]
    }else list=[encoded]
    if(list.length&&list.length!==count)fail('温度值与 B–H 曲线数量不一致。')
    return list.map(v=>value(v,'temp'))
  }
  function maxwell(o,r,warn){
    const p=o.p
    fields(r,p,[
      ['massdensity','density','rho',0],['conductivity','conductivity','sigma',0],
      ['thermalconductivity','thermalConductivity','thermal',0],['specificheat','specificHeat','heat',0],
      ['permeability','muR','',0],['recoilpermeability','muR','',0],
      ['permittivity','epsilonR','',0],['stackingfactor','stackingFactor','',0,1]
    ],warn)
    coefficients(r,p,['core_loss_kh','core_loss_kc','core_loss_ke','core_loss_kdc','core_loss_cm','core_loss_x','core_loss_y'],warn)
    const hc=single(o,'magneticcoercivity')?.p.magnitude??p.magneticcoercivity
    if(hc!==undefined){
      const mag=value(hc,'h')
      if(mag){
        r.hc=Math.abs(mag)
        r.kind='magnet'
      }
    }
    if(p.recoilpermeability)r.kind='magnet'
    const perm=single(o,'permeability')
    if(!perm){
      if(r.kind!=='magnet'&&r.lossCoefficients)r.kind='steel'
      return
    }
    const groups=children(perm,'bhcoordinates')
    if(!groups.length){
      warn('未识别到受支持的 B–H 点集。')
      return
    }
    const type=key(unquote(perm.p.btypeforsinglecurve||'normal'))
    if(!['normal','intrinsic'].includes(type))fail('未支持此磁曲线类型。')
    const temps=temperatures(perm,groups.length)
    const curves=groups.map((group,i)=>{
      const t=group.p.temperature===undefined?temps[i]:value(group.p.temperature,'temp')
      if(t!==undefined&&(t< -273.15||temps[i]!==undefined&&t!==temps[i]))fail('磁曲线温度标记无效。')
      const points=coordinates(group,perm.p,warn)
      return {...(t===undefined?{}:{tempC:t}),points,...(type==='intrinsic'?{intrinsic:true}:{})}
    })
    const thermal=key(unquote(perm.p.istemperaturedependent||''))==='true'
    if((thermal||curves.length>1)&&curves.some(c=>c.tempC===undefined))
      warn('温度与曲线的对应关系未标明，仅保留原始点列。')
    const demag=curves.some(({points})=>points.some(([h,b])=>h<0||h===0&&b>0))
    if(r.kind==='magnet'||type==='intrinsic'||demag){
      r.kind='magnet'
      r.demag=curves
      if(type==='intrinsic')warn('内禀曲线仅供查看，请勿当作普通 B–H 曲线。')
      if(demag&&!r.hc)warn('存在负 H 或非零截距，仅保留原始曲线，材料类别请复核。')
    }else{
      r.kind='steel'
      for(const c of curves)validateBH(c.points)
      if(curves.length===1&&!thermal&&curves[0].tempC===undefined)r.bh=curves[0].points
      else{
        r.curves=curves
        warn('温度相关钢材曲线仅供查看，未自动选择工作温度。')
      }
    }
  }
  function assignment(o,line,amat){
    let k,v
    const i=line.indexOf('=')
    if(i>0){
      if(i>128)return
      k=key(line.slice(0,i));v=line.slice(i+1).trim()
    }else if(amat){
      const m=/^(Points|DimUnits|Temperature[s]?|Temps)\s*(\[.*\]|\(.*\))$/i.exec(line)
      if(!m)return
      k=key(m[1]);v=m[2]
    }else return
    if(!k)return
    if(Object.hasOwn(o.p,k))o.duplicate=true
    else o.p[k]=v
  }
  function* lines(text){
    let start=0,n=0
    for(let i=0;i<=text.length;i++){
      const c=text.charCodeAt(i)
      if(i!==text.length&&c!==10&&c!==13)continue
      if(++n>500000||i-start>1048576)fail('文件行数或单行长度超限。')
      const line=text.slice(start,i).trim()
      if(c===13&&text.charCodeAt(i+1)===10)i++
      start=i+1
      if(line&&!/^(?:[#;]|\/\/)/.test(line))yield line
    }
  }
  function readIni(text,accept){
    let current
    for(const line of lines(text)){
      if(line.startsWith('[')){
        if(!/^\[[^\]]+\]$/.test(line))fail('Motor-CAD 材料节名称格式有误。')
        if(current)accept(current)
        const name=line.slice(1,-1).trim()
        current=key(name)==='header'?null:node(name)
      }else if(current)assignment(current,line,false)
    }
    if(current)accept(current)
  }
  function readAmat(text,accept){
    const stack=[]
    let skipped=false,groups=0
    for(const line of lines(text.replace(/\\\r?\n[ \t]*/g,''))){
      if(/^\$(?:begin|end)\b/i.test(line)){
        const m=/^\$(begin|end)\s+(['"])(.*)\2$/i.exec(line)
        if(!m||m[3].length>512)fail('Maxwell 材料节名称格式有误。')
        const name=m[3]
        if(m[1].toLowerCase()==='begin'){
          if(stack.length>=32||++groups>100000)fail('材料文件嵌套过深或分组过多。')
          if(!stack.length)skipped=/^\$(?:base_)?index\$$/i.test(name)
          const item=node(name)
          if(stack.length&&!skipped)stack.at(-1).children.push(item)
          stack.push(item)
        }else{
          const item=stack.pop()
          if(!item||item.name!==name)fail('Maxwell 文件中材料分组不匹配。')
          if(!stack.length&&!skipped)accept(item)
        }
      }else if(stack.length&&!skipped)assignment(stack.at(-1),line,true)
    }
    if(stack.length)fail('Maxwell 材料文件不完整。')
  }
  function parse(fileName,text){
    if(typeof fileName!=='string'||!/\.(?:mdb|amat)$/i.test(fileName))
      fail('仅支持普通 Motor-CAD .mdb 和 Maxwell .amat 文本材料文件。')
    text=checkText(text)
    if(/granta/i.test(fileName)||/\bgranta\b|^\s*(?:is)?encrypted\s*=\s*['"]?(?:true|1)\b/im.test(text))
      fail('不导入 Granta 或受保护的数据包。')
    const amat=/\.amat$/i.test(fileName)
    const source=amat?'Maxwell':'Motor-CAD'
    const records=[],warnings=[],names=new Set()
    let seen=0,extra=0
    function message(s){
      if(warnings.length<80)warnings.push(s)
      else extra++
    }
    const read=amat?readAmat:readIni
    read(text,o=>{
      if(++seen>maxRecords)fail('每个文件最多支持 '+maxRecords+' 条记录。')
      const name=label(o.name)
      if(name!==o.name||!name||name.length>160||/[\t<>]/.test(name)){
        message('第 '+seen+' 条名称为空、过长或有特殊字符，已跳过。')
        return
      }
      try{
        const id=name.normalize('NFKC').trim().toLowerCase()
        if(names.has(id))fail('文件内有重复名称。')
        if(duplicate(o))fail('属性重复。')
        const r={name,kind:'other',source,notes:note(o.p.notes)}
        const messages=new Set()
        const convert=amat?maxwell:motorCAD
        convert(o,r,m=>messages.add(m))
        if(Object.keys(r).length===4)fail([...messages][0]||'没有可识别的材料数据。')
        for(const m of messages)message(name+'：'+m)
        // Keep conversion caveats visible after the import preview has been dismissed.
        if(messages.size)r.notes=[...messages,r.notes].filter(Boolean).join(' ').slice(0,1000)
        names.add(id)
        records.push(r)
      }catch(e){message('已跳过 '+name+'：'+e.message)}
    })
    if(!seen)fail('未找到 '+source+' 文本材料记录，请检查格式及编码。')
    if(extra)warnings.push('另有 '+extra+' 条提示未列出。')
    return {records,warnings}
  }
  const api=Object.freeze({parse,decode,maxBytes})
  root.MMImport=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
