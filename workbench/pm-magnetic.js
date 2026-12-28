// SPDX-License-Identifier: GPL-3.0-only
// Open-circuit, radial surface-PM screening model. One pole represents half
// the loop between adjacent N/S poles. Uniform axial lengths cancel from all
// flux-density ratios. No armature reaction or load-dependent flux map.
(function(root){
  'use strict'
  const pi=Math.PI,mu0=4e-7*pi,stacking=.95,leakage=.86,gapFactor=1.15
  const positive=x=>Number.isFinite(x)&&x>0
  const fail=error=>({ok:false,error})

  function validCurve(bh){
    if(!Array.isArray(bh)||bh.length<2)return false
    for(let i=0;i<bh.length;i++){
      const row=bh[i]
      if(!Array.isArray(row)||row.length!==2||!row.every(Number.isFinite))return false
      const [b,h]=row
      if(i===0?b!==0||h!==0:!(b>bh[i-1][0]&&h>bh[i-1][1]))return false
    }
    return true
  }

  // Domain is established by the root bracket. Search by B, interpolate H.
  function field(bh,b){
    let lo=0,hi=bh.length-1
    while(hi-lo>1){
      const mid=Math.floor((lo+hi)/2)
      if(b<bh[mid][0])hi=mid
      else lo=mid
    }
    const [b0,h0]=bh[lo],[b1,h1]=bh[hi]
    return h0+(h1-h0)*((b-b0)/(b1-b0))
  }

  function solve(input){
    const {g,br,muR,bh,tooth,usefulY}=input||{}
    if(g?.structure!=='spm'||!['inner','outer'].includes(g.rotor))
      return fail('开路磁路仅适用于内转子或外转子的径向表贴式永磁机。')
    const {bore,gap,magnet,back,slotDepth,arc,Q,poles}=g
    if(!Number.isSafeInteger(Q)||Q<3||Q%3||!Number.isSafeInteger(poles)||poles<2||poles%2)
      return fail('三相磁路的槽数须为正的 3 的倍数，总极数须为正偶数。')
    if(![bore,gap,magnet,back,slotDepth,tooth,usefulY,arc].every(positive)||arc>1)
      return fail('气隙圆、气隙、磁钢、齿和轭尺寸须为正数，极弧覆盖率须在 0 至 1 之间。')
    if(!positive(br)||!positive(muR))return fail('工作温度下剩磁和磁体回复相对磁导率须为正数。')
    if(!validCurve(bh))return fail('铁心 B-H 曲线至少需两组 [B(T), H(A/m)]，从原点起两列均须严格递增。')

    const outer=g.rotor==='outer',D=bore+(outer?gap:-gap)
    if((outer?slotDepth+usefulY:gap+magnet+back)>=bore/2)
      return fail('气隙圆内的齿轭或磁钢与背铁径向尺寸相冲突。')
    // The rectangular under-pole field loads a local tooth at full strength.
    // Each yoke carries half the pole flux, including the pole arc fraction.
    const halfPitch=pi*D/(2*poles)
    const kt=pi*D/(Q*tooth*stacking),ks=arc*halfPitch/(usefulY*stacking),kr=arc*halfPitch/(back*stacking)
    // Lengths enter in mm. H is in A/m, MMFs are in ampere-turns per pole.
    const lt=slotDepth*1e-3,ly=halfPitch*1e-3
    const magnetPerT=magnet*1e-3/(mu0*muR),gapPerT=gapFactor*gap*1e-3/mu0
    const effectiveBr=leakage*br,sourceMMF=effectiveBr*magnetPerT
    const freeB=sourceMMF/(magnetPerT+gapPerT)
    const bMax=bh[bh.length-1][0],curveB=bMax/Math.max(kt,ks,kr)
    const errorRange='开路磁路计算超出数值范围，请核对长度、磁性参数和单位。'
    if(![D,kt,ks,kr,lt,ly,magnetPerT,gapPerT,sourceMMF,freeB,curveB].every(positive))
      return fail(errorRange)

    // Both caps apply before any H lookup. The min at each lookup removes
    // only the last-bit rounding error in (bMax/k)*k at the upper endpoint.
    let lo=0,hi=Math.min(freeB,curveB)
    for(let iterations=1;iterations<=64;iterations++){
      const Bg=iterations===1?hi:lo+(hi-lo)/2
      if(iterations>1&&(Bg===lo||Bg===hi))break
      const toothB=Math.min(bMax,Bg*kt),statorB=Math.min(bMax,Bg*ks),rotorB=Math.min(bMax,Bg*kr)
      const toothMMF=field(bh,toothB)*lt,statorMMF=field(bh,statorB)*ly,rotorMMF=field(bh,rotorB)*ly
      const ironMMF=toothMMF+statorMMF+rotorMMF
      const magnetMMF=(effectiveBr-Bg)*magnetPerT,gapMMF=Bg*gapPerT
      const residual=magnetMMF-gapMMF-ironMMF
      if(!Number.isFinite(residual))return fail(errorRange)
      // H(B) increases strictly, so residual decreases from +sourceMMF.
      // A positive residual at the curve boundary requires unknown data.
      if(iterations===1&&curveB<freeB&&residual>16*Number.EPSILON*sourceMMF)
        return fail('开路磁路所需的齿或轭磁密超出铁心 B-H 曲线范围，未作外推。')
      if(Math.abs(residual)<=1e-12*sourceMMF){
        if(![Bg,toothB,statorB,rotorB,gapMMF,magnetMMF].every(positive))return fail(errorRange)
        return {ok:true,D,Bg,toothB,statorB,rotorB,yokeB:Math.max(statorB,rotorB),
          sourceMMF,magnetMMF,gapMMF,ironMMF,toothMMF,statorMMF,rotorMMF,residual,iterations}
      }
      if(residual>0)lo=Bg
      else hi=Bg
    }
    return fail('开路磁路的磁势平衡未收敛，请核对 B-H 曲线斜率和单位。')
  }
  // Path sections normal to the tooth bisector. Preserve the physical
  // minimum for screening, but integrate the MMF along the varying width.
  function toothPath(g,minWidth){
    const {bore,Q,opening,slotWidth:w,slotDepth:depth,slotShape}=g
    if(slotShape==='u'&&Number((depth-.8).toPrecision(14))<w/2)return null
    const body=slotShape==='u'?Math.max(.8,depth-w/2):depth
    const base=slotShape==='trap'?g.slotBottom:w
    if(!(w>0&&body>=.8&&base>0&&opening<=w))return null
    const s=g.rotor==='outer'?-1:1,sin=Math.sin(pi/Q),cos=Math.cos(pi/Q)
    const path=[]
    function range(a,b,count,width){
      const h=(b-a)/count
      if(h<=0)return
      for(let i=0;i<count;i++)for(const u of [-1,1]){
        const z=a+h*(i+.5+u/Math.sqrt(12))
        const t=(bore+2*s*z)*sin-width(z)*cos
        path.push([h*.0005,positive(t)&&minWidth<=t+1e-10?Math.min(1,minWidth/t):NaN])
      }
    }
    range(0,.8,4,()=>opening)
    range(.8,body,24,z=>w+(base-w)*(z-.8)/(body-.8))
    range(body,depth,12,z=>2*Math.sqrt(Math.max(0,(w/2)**2-(z-body)**2)))
    return path.every(p=>positive(p[1]))?path:null
  }
  // Smooth annulus, periodic radial or parallel magnetisation. Use axial vector potential
  // A_n(r) sin(k theta), k=n*p. With t=|log(r/r_back)|, A''-k²A=-(k*Mr_n+Mt_n)*r(t).
  // Impose zero tangential H on both iron faces and match A and tangential H at
  // the magnet surface. Integrated exponentials avoid r^k overflow and
  // include the k=1 logarithmic limit without subtracting nearly equal powers.
  function annulus(input,magneticMouth){
    const {g,br,muR=1.05,bh,tooth,usefulY,magnetization='radial'}=input||{}
    const invalid='极坐标磁场所需的槽极、半径、磁钢或齿轭尺寸无效。'
    if(g?.structure!=='spm'||!['inner','outer'].includes(g.rotor)||!['parallel','radial'].includes(magnetization))return fail(invalid)
    const {bore,gap,magnet,back,slotDepth,arc,Q,poles,opening}=g
    if(!Number.isSafeInteger(Q)||Q<3||Q%3||!Number.isSafeInteger(poles)||poles<2||poles%2||
      ![bore,gap,magnet,back,slotDepth,tooth,usefulY,arc,br,muR].every(positive)||
      !Number.isFinite(opening)||opening<0||arc>1)return fail(invalid)
    if(bh!=null&&!validCurve(bh))return fail('铁心 B-H 曲线至少需两组 [B(T), H(A/m)]，从原点起两列均须严格递增。')
    const p=poles/2,R=bore/2,s=g.rotor==='inner'?1:-1
    const rm=R-s*gap,rb=rm-s*magnet
    const aperture=magneticMouth??opening
    const tau=2*pi*R/Q,d=gap+magnet/muR,z=aperture/(2*d)
    const gamma=4/pi*(z*Math.atan(z)-.5*Math.log1p(z*z))
    const carter=tau/(tau-d*gamma),extra=(carter-1)*d,rs=R+s*extra
    if(!(rb>0&&rs>0&&opening<tau&&aperture<tau&&carter>=1&&
      (s===1?rb>back:R>slotDepth+usefulY)))return fail(invalid)
    const m=Math.abs(Math.log1p(s*magnet/rb)),l=Math.abs(Math.log1p(s*(gap+extra)/rm))
    const integral=q=>q===0?m:-Math.expm1(-q*m)/q
    const angle=arc*pi/(2*p)
    const moment=j=>j===0?angle:Math.sin(j*angle)/j
    const parallel=magnetization==='parallel'
    let toothFlux=0,ys=0,yr=0,B1=0,B3=0,B5=0,center=0
    for(let n=1;n<=127;n+=2){
      const k=n*p
      // A block magnetized along its centerline has both radial and
      // circumferential remanence. The latter enters the Poisson source
      // and both interface conditions on tangential H. The j=0 integral
      // handles a parallel two-pole fundamental without cancellation.
      const radial=parallel?2*p*br/pi*(moment(k-1)+moment(k+1)):4*br*Math.sin(n*arc*pi/2)/(n*pi)
      const tangent=parallel?-2*p*br/pi*(moment(k-1)-moment(k+1)):0
      const mag=radial+tangent/k
      const u=Math.exp(-2*k*m),v=Math.exp(-(k+s)*m)
      const a=integral(k+s),b=integral(k-s)
      const I=rm*(a+v*b)/(1+u)
      const Am=(mag*I+s*tangent/k*(rb/Math.cosh(k*m)-rm))/(Math.tanh(k*m)+muR*Math.tanh(k*l))
      const As=Am/Math.cosh(k*l)
      const Ar=Am/Math.cosh(k*m)+s*rb*tangent/k*Math.tanh(k*m)+mag*rb*(b-Math.exp(-(k-s)*m)*a)/(1+u)
      // Conserve flux when mapping the Carter boundary back to the steel.
      const B=k*As/R
      if(n===1)B1=B
      if(n===3)B3=B
      if(n===5)B5=B
      center+=B
      toothFlux+=2*As*Math.sin(k*pi/Q)
      const edge=n%4===1?1:-1
      ys+=As*edge
      yr+=Ar*edge
    }
    const bt=Math.abs(toothFlux)/(tooth*stacking)
    const bs=Math.abs(ys)/(usefulY*stacking),brt=Math.abs(yr)/(back*stacking)
    if(![bt,bs,brt,B1,center,carter].every(positive)||p>=Q)return fail(invalid)
    const sourceMMF=br*magnet*1e-3/(mu0*muR)
    // The shape of the spatial field is fixed. Project the MMF consumed by
    // the three iron paths onto a single equivalent magnet excitation.
    const path=bh&&input.fieldModel==='loaded'?toothPath(g,tooth):null
    if(bh&&input.fieldModel==='loaded'&&!path)return fail(invalid)
    const sy=pi*(R+s*(slotDepth+usefulY/2))/poles*1e-3
    const ry=pi*(rb-s*back/2)/poles*1e-3
    const maxB=bh?bh[bh.length-1][0]:Infinity
    let lo=0,hi=Math.min(1,maxB/Math.max(bt,bs,brt))
    for(let i=1;i<=64;i++){
      const scale=i===1?hi:(lo+hi)/2
      const toothB=Math.min(maxB,bt*scale),statorB=Math.min(maxB,bs*scale),rotorB=Math.min(maxB,brt*scale)
      let toothMMF=0
      if(path){
        for(const [length,ratio] of path)toothMMF+=length*field(bh,toothB*ratio)
      }else if(bh)toothMMF=field(bh,toothB)*slotDepth*1e-3
      const statorMMF=bh?field(bh,statorB)*sy:0,rotorMMF=bh?field(bh,rotorB)*ry:0
      const ironMMF=toothMMF+statorMMF+rotorMMF
      const residual=sourceMMF*(1-scale)-ironMMF
      if(!Number.isFinite(residual))return fail(invalid)
      if(i===1&&residual>1e-12*sourceMMF)return fail('开路磁路所需的齿或轭磁密超出铁心 B-H 曲线范围，未作外推。')
      if(Math.abs(residual)<=1e-12*sourceMMF){
        return {ok:true,polar:true,muR,magnetization,...(path?{toothPath:path}:{}),D:bore-s*gap,Bg:center*scale,B1:B1*scale,B3:B3*scale,B5:B5*scale,
          carter,extraGap:extra,scale,toothB,statorB,rotorB,yokeB:Math.max(statorB,rotorB),
          toothMMF,statorMMF,rotorMMF,sourceMMF,ironMMF,residual,iterations:bh?i:0}
      }
      if(residual>0)lo=scale
      else hi=scale
    }
    return fail('开路磁路的磁势平衡未收敛，请核对 B-H 曲线斜率和单位。')
  }
  // A tooth shoe carries a normal component and turns flux from each
  // overhang into the tooth. Apply the screening boundary only to the
  // air-gap permeance. The actual steel path and copper cavity stay fixed.
  // See pm-emf.md for assumptions, limits and the independent checks.
  function solvePolar(input){
    const open=annulus(input)
    if(!open.ok||input.emfModel!=='slot'||input.fieldModel!=='loaded')return open
    const {g,bh}=input,{opening,slotWidth:w}=g
    const invalid='极坐标磁场所需的槽极、半径、磁钢或齿轭尺寸无效。'
    if(!positive(w)||opening>w||!(g.slotDepth>=.8))return fail(invalid)
    const demand=(b,c)=>c.B1/stacking*Math.hypot(1,(w-b)/(2*.8))
    const slotDemand=demand(opening,open)
    const i=bh?.findIndex(row=>row[1]>=10000)??-1
    let slotLimit=null
    if(i>0){
      const [b0,h0]=bh[i-1],[b1,h1]=bh[i]
      const j=b0+(b1-b0)*(10000-h0)/(h1-h0)-mu0*10000
      if(positive(j))slotLimit=j
    }
    function done(slotAperture,c,slotIterations){
      return {...c,emfModel:'slot',slotAperture,slotDemand,slotLimit,slotIterations,
        slotRatio:c.B1/open.B1,slotResidual:slotLimit==null?null:demand(slotAperture,c)-slotLimit}
    }
    if(slotLimit==null||slotDemand<=slotLimit||opening===w)return done(opening,open,0)
    // Bracket by the physical opening and the full slot width, without
    // exceeding the pitch where the annular Carter approximation breaks down.
    let lo=opening,hi=Math.min(w,pi*g.bore/g.Q*(1-1e-12))
    if(!(hi>lo))return fail(invalid)
    const end=annulus(input,hi)
    if(!end.ok)return end
    let yl=slotDemand-slotLimit,yh=demand(hi,end)-slotLimit
    if(yh>=0)return hi===w?done(hi,end,1):fail(invalid)
    for(let n=2;n<=64;n++){
      // Safeguarded false position with bisection fallback.
      const t=yl/(yl-yh)
      const b=lo+(hi-lo)*(n%4===0?.5:t)
      const c=annulus(input,b)
      if(!c.ok)return c
      const y=demand(b,c)-slotLimit
      if(Math.abs(y)<=1e-10*slotLimit||hi-lo<=1e-11*w)return done(b,c,n)
      if(y>0){lo=b;yl=y}else{hi=b;yh=y}
    }
    return fail('开路磁路的磁势平衡未收敛，请核对 B-H 曲线斜率和单位。')
  }
  function operating(input){
    return input.fieldModel==='polar'||input.fieldModel==='loaded'?solvePolar(input):solve(input)
  }
  const api={solve,solvePolar,operating}
  root.MMPMMagnetic=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
