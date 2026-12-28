// SPDX-License-Identifier: GPL-3.0-only
// Bare conductor geometry for preliminary sizing. Generate combinations and
// areas locally. No insulation builds, resistance or tolerance tables.
(function(root){
  'use strict'
  const series=[],rows=[]
  // These are the dimensionless preferred-number mantissas over one decade
  // (ISO 3 / GB/T 321), scaled by 100. R40 here means only its extra steps.
  const R20=[100,112,125,140,160,180,200,224,250,280,315,355,400,450,500,560,630,710,800,900]
  const R40=[106,118,132,150,170,190,212,236,265,300,335,375,425,475,530,600,670,750,850,950]
  function dimensions(mantissas,min,max){
    const microns=[]
    for(const scale of [1,10,100,1000])
      for(const m of mantissas){
        const u=Math.round(m*scale/10)
        if(u>=min&&u<=max)microns.push(u)
      }
    return microns
  }
  function circle(series,key,label,d){
    rows.push({series,key:series+'_'+key,label,d,area:Math.PI*d*d/4})
  }
  function roundMetric(prefix,standard,url){
    for(const [suffix,mantissas,name] of [['20',R20,'优先'],['40',R40,'补充']]){
      const id=prefix+suffix
      const label=standard+' · R'+suffix+' '+name
      const range=suffix==='20'?'0.018～5 mm':'0.019～4.75 mm，仅列优先系列以外的中间尺寸'
      series.push({id,label,form:'round',url,note:'标称裸铜直径 '+range+'。按第 4.1 条优先数系生成，含漆外径及公差另查产品资料。'})
      for(const u of dimensions(mantissas,18,5000))circle(id,u,(u/1000)+' mm',u/1000)
    }
  }
  roundMetric('gb','GB/T 6109.1-2008','https://www.bzxz.net/bzxz/131653.html')
  roundMetric('iec','IEC 60317-0-1:2013','https://standards.iteh.ai/catalog/standards/iec/fb1c42ed-45aa-4c16-84ed-5787a8272211/iec-60317-0-1-2013')

  series.push({id:'awg',label:'美制 AWG',form:'round',url:'https://web.physics.ucsb.edu/~phys13CH/awg.pdf',
    note:'4～50 号。理论裸线直径 d = 0.127 × 92^((36 − 线号) / 39) mm，计算截面时保留原精度。'})
  for(let g=4;g<=50;g++)circle('awg',g,'AWG '+g,.127*92**((36-g)/39))

  series.push({id:'swg',label:'英制 SWG',form:'round',url:'https://en.wikipedia.org/wiki/Standard_wire_gauge#Standard',
    note:'0～50 号。按旧英制线规的分段步长和 25.4 mm/英寸换算，适用于旧图纸核对。相同线号与 AWG 直径不同。'})
  // SWG was defined with piecewise constant decrements in 1/10000 inch.
  let gauge=0,tenths=3240
  circle('swg',0,'SWG 0',tenths*254/100000)
  for(const [end,step] of [[3,240],[6,200],[10,160],[14,120],[19,80],[23,40],[26,20],
                           [28,16],[30,12],[39,8],[49,4],[50,2]]){
    while(gauge<end){
      gauge++
      tenths-=step
      circle('swg',gauge,'SWG '+gauge,tenths*254/100000)
    }
  }

  // Nominal radii from Table 3 in the indicated editions of 60317-0-2.
  // 2005 edition, also adopted as GB/T 7095.1-2008, up to 5.60 mm here:
  // https://law.resource.org/pub/in/bis/S05/is.13730.0.2.2011.pdf#page=11
  // 2020 edition, up to 10 mm, see the link provided for iecFlat.
  function nominalRadius(h){
    if(h<=1)return h/2
    if(h<=1.6)return .5
    if(h<=2.24)return .65
    if(h<=3.55)return .8
    if(h<=5.6)return 1
    return 1.25
  }
  function rectangle(id,standard,url,wMax,hMax){
    const label=standard+' · R20'
    const note='裸铜宽 2～'+wMax/1000+' mm，厚 0.8～'+hMax/1000+' mm。宽厚比 1.4～8，取表 3 名义圆角，特殊半径按实物核对。截面按宽 × 厚 − (4 − π) × 圆角半径² 计算。'
    series.push({id,label,form:'rect',url,note})
    const heights=dimensions(R20,800,hMax)
    for(const width of dimensions(R20,2000,wMax)){
      for(const height of heights){
        // Integer comparisons preserve nominal boundary combinations.
        if(width*10<height*14||width>height*8)continue
        const w=width/1000,h=height/1000,r=nominalRadius(h)
        rows.push({series:id,key:id+'_'+width+'_'+height,label:w+' × '+h+' mm',
          w,h,r,area:w*h-(4-Math.PI)*r*r})
      }
    }
  }
  rectangle('gbFlat','GB/T 7095.1-2008','https://www.gb-gbt.com/PDF/Chinese.aspx/GBT7095.1-2008',16000,5600)
  rectangle('iecFlat','IEC 60317-0-2:2020','https://standards.iteh.ai/catalog/standards/iec/5e45dfa5-355c-464c-ad8d-c870fc63c172/iec-60317-0-2-2020',31500,10000)
  root.MMWireSizes={series,rows}
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MMWireSizes
})(globalThis)
