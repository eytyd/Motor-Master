// SPDX-License-Identifier: GPL-3.0-only
// Reversible constraints on one balanced, equal-turn winding. Values are in
// storage units (mm, mm², V, A, Ω, W). No rating or controller limit is used.
(function (root) {
  'use strict'
  const words=s=>s.split(' ')
  const ringKinds=new Set(words('im3 pmsm syn bldc axial'))
  const counts=new Set(words('Q POLES M LAYERS PITCH COILS BRANCH CSER NT NC ZS NWIRE'))
  const nonnegative=new Set(words('UL UP IL IP IP_WIRE PCU JCU WIRE_R'))
  const fixedSize=new Set(words('WIRE_W WIRE_H WIRE_R'))
  const blank=v=>v==null||typeof v==='string'&&!v.trim()
  const number=v=>!blank(v)&&['number','string'].includes(typeof v)?Number(v):NaN
  const span=v=>Array.isArray(v)?[number(v[0]),number(v[1])]:typeof v==='object'?[number(v.lo),number(v.hi)]:[number(v),number(v)]
  const point=n=>[n,n]
  const pack=([a,b])=>a===b?a:{lo:a,hi:b}
  const above=(a,b)=>a>b*(1+1e-10)
  const product=(a,b)=>[a[0]*b[0],a[1]*b[1]]
  const finite=a=>a.every(Number.isFinite)
  const coefficient=4-Math.PI
  const sym={Q:'定子槽数',POLES:'总极数',M:'相数',LAYERS:'槽内层数',PITCH:'线圈跨距',COILS:'总线圈数',
    BRANCH:'每相并联支路数',CSER:'每支路串联线圈数',NT:'每支路串联匝数',NC:'每线圈匝数',ZS:'每槽有效导体数',NWIRE:'并绕股数'}

  function solve(kind,values={}){
    const out={inferred:{},invalid:{},conflicts:[],redundant:[],notes:[],proofs:{}}
    const ring=ringKinds.has(kind),wound=ring||['im1','step','linear'].includes(kind)
    if(!values||!wound&&kind!=='dc')return out
    const rect=values.WIRE_FORM==='rect'
    const keys=words('ACOND NWIRE IP_WIRE JCU '+(rect?'WIRE_W WIRE_H WIRE_R':'DWIRE'))
    if(wound)keys.push(...words('M NC CSER NT BRANCH IP RPH PCU'))
    if(ring)keys.push(...words('Q POLES LAYERS PITCH COILS ZS QSLOT RLL IL UL UP'))
    const x={},entered=new Set()
    function fail(id,message){
      if(id&&!out.invalid[id])out.invalid[id]=message
      if(!out.conflicts.includes(message))out.conflicts.push(message)
    }
    function finish(){
      if(out.conflicts.length){
        out.inferred={}
        out.proofs={}
        out.redundant=[]
      }
      return out
    }
    for(const id of keys){
      const raw=values[id]
      if(blank(raw))continue
      const a=span(raw),[lo,hi]=a
      if(!finite(a)||lo>hi)fail(id,'请补齐绕组参数范围并核对顺序。')
      else if(lo<0||lo===0&&!nonnegative.has(id))fail(id,(sym[id]||'该绕组参数')+'须为'+(nonnegative.has(id)?'非负值':'正值')+'。')
      else if(counts.has(id)&&(lo!==hi||!Number.isSafeInteger(lo)))fail(id,sym[id]+'须填单个正整数。')
      else if(fixedSize.has(id)&&lo!==hi)fail(id,'扁线尺寸和圆角半径请填单值。')
      else if(id==='LAYERS'&&lo>2)fail(id,'仅支持单层和双层满槽绕组。')
      else if(id==='POLES'&&lo%2)fail(id,'总极数须为正偶数。')
      else if(id==='M'&&kind==='im3'&&lo!==3)fail(id,'三相异步电机的相数应为 3。')
      else{x[id]=a;entered.add(id)}
    }
    if(out.conflicts.length||!entered.size)return finish()
    function infer(id,a,formula){
      x[id]=a
      out.inferred[id]=pack(a)
      out.proofs[id]=formula
    }
    if(kind==='im3'&&!x.M)infer('M',point(3),'所选机型为三相异步电机，相数为 3。')
    // Each equation compares two non-negative products. A repeated key is a
    // square. Isolating that key uses the non-negative square root.
    const rules=[]
    function equation(formula,left,right,k=1,locked=[]){
      const a=words(left),b=words(right)
      rules.push({formula,a,b,k,ids:[...new Set([...a,...b])],locked})
    }
    if(rect){
      const w=x.WIRE_W?.[0],h=x.WIRE_H?.[0],r=x.WIRE_R?.[0]
      if(w<h)fail('WIRE_W','扁线裸宽应不小于裸厚。')
      if(2*r>h||2*r>w)fail('WIRE_R','扁线圆角半径不能超过短边的一半。')
      if(out.conflicts.length)return finish()
      if(w&&h&&r!=null){
        const area=w*h-coefficient*r*r
        if(!(area>0&&Number.isFinite(area)))fail('WIRE_W','扁线截面积超出试算范围，请核对尺寸。')
        else equation('导体总截面积 = 并绕股数 × [裸宽 × 裸厚 − (4 − π) × 圆角半径²]，截面积用 mm²。','ACOND','NWIRE',area)
      }else if(w||h||r!=null||x.NWIRE)
        out.notes.push('扁线截面需要裸宽、裸厚和圆角半径。直角请明确填 0。')
    }else equation('导体总截面积 = π × 裸线直径² × 并绕股数 / 4，直径用 mm。','ACOND','DWIRE DWIRE NWIRE',Math.PI/4)
    equation('支路电流 = 导体总截面积 × 电流密度，按每匝全部并绕裸导体计算。','IP_WIRE','ACOND JCU')
    if(wound){
      equation('每支路串联匝数 = 每线圈匝数 × 每支路串联线圈数，假设线圈等匝。','NT','NC CSER')
      equation('相电流 = 每相并联支路数 × 支路电流，各支路均流，电流用有效值。','IP','BRANCH IP_WIRE')
      equation('铜耗 = 相数 × 相电阻 × 相电流²，假设各相电流有效值和热态电阻相同，忽略附加交流损耗。','PCU','M RPH IP IP',1,['M'])
    }
    if(ring){
      equation('定子槽数 × 槽内层数 = 2 × 总线圈数，按满槽、槽内层数相同计算。','Q LAYERS','COILS',2)
      equation('总线圈数 = 相数 × 每相并联支路数 × 每支路串联线圈数，各支路等分。','COILS','M BRANCH CSER')
      equation('每槽有效导体数 = 槽内层数 × 每线圈匝数，并绕股数不计入匝数。','ZS','LAYERS NC')
      equation('每极每相槽数 = 定子槽数 / (总极数 × 相数)。','Q','QSLOT POLES M')
    }
    let connectionChecked=false
    function addConnection(){
      if(connectionChecked||!ring||!['Y','Δ'].includes(values.CONN)||!x.M)return
      connectionChecked=true
      if(x.M[0]!==3){
        out.notes.push('线相换算仅在确认三相且接法为 Y 或 Δ 时启用。')
        return
      }
      const star=values.CONN==='Y'
      const ac=(star?'Y':'Δ')+' 接，平衡三相正弦有效值。'
      equation(ac+(star?'线电压 = √3 × 相电压。':'线电压 = 相电压。'),'UL','UP',star?Math.sqrt(3):1)
      equation(ac+(star?'线电流 = 相电流。':'线电流 = √3 × 相电流。'),'IL','IP',star?1:Math.sqrt(3))
      equation((star?'Y 接，端间电阻 = 2 × 相电阻。':'Δ 接，端间电阻 = 2 × 相电阻 / 3。')+
        '按同温、各相电阻相同、第三端开路的直流测量值换算。','RLL','RPH',star?2:2/3)
    }
    const mul=(ids,k,omit)=>ids.reduce((v,id)=>id===omit?v:product(v,x[id]),point(k))
    function project(r,id,mark){
      const {a,b,k,formula}=r
      if(r.locked.includes(id))return false
      const left=a.includes(id),side=left?a:b
      const top=left?mul(b,k):mul(a,1),bottom=left?mul(a,1,id):mul(b,k,id)
      if(!finite(top)||!finite(bottom)){fail(mark,'绕组计算超出数值范围，请核对单位。');return false}
      if(bottom[0]===0){
        if(bottom[1]===0&&top[0]>0)fail(mark,'正值与零乘数不相容。'+formula)
        return false
      }
      let v=[top[0]/bottom[1],top[1]/bottom[0]]
      if(side.indexOf(id)!==side.lastIndexOf(id))v=v.map(Math.sqrt)
      if(!finite(v)){fail(mark,'绕组计算超出数值范围，请核对单位。');return false}
      if(counts.has(id)){
        const step=id==='POLES'?2:1
        const low=Math.max(1,Math.ceil(v[0]/step-1e-9))*step
        const high=Math.min(id==='LAYERS'?2:Infinity,Math.floor(v[1]/step+1e-9)*step)
        if(low>high||!Number.isSafeInteger(high))fail(mark,sym[id]+'没有可行的'+(id==='POLES'?'正偶数':id==='LAYERS'?'单层或双层取值':'正整数')+'。'+formula)
        if(low!==high||out.conflicts.length)return false
        v=point(low)
      }else if(!nonnegative.has(id)&&v[0]===0){
        if(v[1]===0)fail(mark,'推算结果应为正值。'+formula)
        return false
      }
      if(x[id]){
        const old=x[id]
        if(!above(v[0],old[0])&&!above(old[1],v[1]))return false
        const range=[Math.max(old[0],v[0]),Math.min(old[1],v[1])]
        if(above(range[0],range[1])){fail(mark,'输入不相容。'+formula);return false}
        range[1]=Math.max(range[0],range[1])
        if(entered.has(id))x[id]=range
        else infer(id,range,formula+' 结合其他已知条件收窄。')
        return true
      }
      infer(id,v,formula)
      r.used=true
      return true
    }
    function apply(r){
      const {a,b,k,ids,formula}=r
      const absent=ids.filter(id=>!x[id])
      if(absent.length>1)return false
      const mark=ids.find(key=>entered.has(key))||ids[0]
      if(absent.length)return project(r,absent[0],mark)
      const l=mul(a,1),v=mul(b,k)
      if(!finite(l)||!finite(v)){fail(mark,'绕组计算超出数值范围，请核对单位。');return false}
      if(above(l[0],v[1])||above(v[0],l[1])){fail(mark,'输入不相容。'+formula);return false}
      if(!r.used&&!r.checked&&(!above(l[0],v[0])&&!above(v[1],l[1])||!above(v[0],l[0])&&!above(l[1],v[1])))
        out.redundant.push('已核对。'+formula)
      r.checked=true
      let changed=false
      for(const id of ids)if(x[id][0]!==x[id][1]&&project(r,id,mark))changed=true
      return changed
    }
    // Constrain the local working copy so e.g. a known line current can
    // tighten a broad phase current before evaluating the loss range.
    let changed
    do {
      changed=false
      addConnection()
      for(const rule of rules)if(apply(rule))changed=true
    }while(changed&&!out.conflicts.length)
    if(ring&&x.COILS){
      const divisor=(x.M?.[0]||1)*(x.BRANCH?.[0]||1)*(x.CSER?.[0]||1)
      if(x.COILS[0]%divisor&&!out.conflicts.length)
        fail(['COILS','BRANCH','CSER','Q','M'].find(id=>entered.has(id)),'总线圈数不能按已知相数、并联支路和串联线圈数整分。')
    }
    if(ring&&x.PITCH&&x.Q&&2*x.PITCH[0]>x.Q[0])fail('PITCH','线圈跨距不能超过总槽数的一半。')
    if(ring&&!x.M&&['Y','Δ'].includes(values.CONN))out.notes.push('请核实并填写相数。线相换算按三相对称绕组计算。')
    return finish()
  }
  root.MMWindingParameters={solve}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMWindingParameters
})(globalThis)
