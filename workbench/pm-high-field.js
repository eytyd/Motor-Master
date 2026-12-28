// SPDX-License-Identifier: GPL-3.0-only AND Apache-2.0 AND BSD-3-Clause AND CC-BY-4.0
// Original program code under GPL-3.0-only. For field data see third-party/field-data-notices.txt.
// Magnetic-only records for field studies. No commercial project tables here.
// See pm-high-field.md for data provenance and the bundled notices below.
(function(root){
 'use strict'
 const db=root.MMPMGradeDB||require('./pm-grade-db.js')
 const mu0=4e-7*Math.PI
 const fail=error=>({ok:false,error})
 function valid(bh){
   if(!Array.isArray(bh)||bh.length<2||bh.length>2048)return false
   for(let i=0;i<bh.length;i++){
     const row=bh[i]
     if(!Array.isArray(row)||row.length!==2||!Number.isFinite(row[0])||!Number.isFinite(row[1]))return false
     const [b,h]=row
     if(b>3||h>1e7||(i?b<=bh[i-1][0]||h<=bh[i-1][1]:b!==0||h!==0))return false
   }
   return true
 }
 function limits(bh){
   const [maxB,maxH]=bh[bh.length-1]
   const j=bh.map(([b,h])=>b-mu0*h)
   return {maxB,maxH,maxJ:Math.max(...j),samples:bh.length,
     minDeltaJ:Math.min(...j.slice(1).map((x,i)=>x-j[i]))}
 }
 function entry(profile,bh){
   if(!valid(bh))throw Error('Invalid B-H record '+profile.id)
   const table=Object.freeze(bh.map(([b,h])=>Object.freeze([b,h])))
   // Published bounds on the raw measurements are unknown for the model fits
   // and for the simulation reference. Keep these apart from the table limits.
   return Object.freeze({...profile,bh:table,effective:false,...limits(table),
     measuredMaxB:null,measuredMaxH:null})
 }

 // Pyleecan 1.4.1, pyleecan/Data/Material/M235-35A.json, mag.BH_curve.
 // Apache-2.0. Extract the field pairs only and reorder H,B into B,H.
 const hb=[[0,0],
   [21.008,0.0987],
   [28.933,0.1965],
   [34.675,0.2966],
   [39.793,0.3897],
   [45.186,0.4883],
   [51.014,0.5894],
   [56.64,0.6876],
   [65.663,0.8002],
   [76.435,0.9013],
   [90.548,0.9973],
   [110.963,1.0872],
   [149.396,1.1979],
   [233.102,1.2965],
   [509.854,1.3984],
   [1479.576,1.5],
   [2371.853,1.5513],
   [3511.752,1.6026],
   [4961.121,1.6547],
   [5000.001,1.6574],
   [7999.996,1.7406],
   [10000,1.7881],
   [15000,1.8712],
   [19999.99,1.9261],
   [25000,1.9606],
   [29999.99,1.9808],
   [34999.99,1.9943],
   [40000,2.0052],
   [120000,2.1052],
   [199000,2.2052]]
 const pyleecan=entry({id:'pyleecan-m235-35a',name:'Pyleecan M235-35A',kind:'reference',
   source:'Pyleecan 1.4.1 · M235-35A.json · B-H reference · test conditions unspecified',
   url:'https://pypi.org/project/pyleecan/1.4.1/',license:'Apache-2.0',frequency:null},
   hb.map(([h,b])=>[b,h]))

 // Modelica Standard Library 4.0.0, ElectricSheet.M350_50A. BSD-3-Clause.
 // Use our own B grid. Stop before J(B) of the approximation turns downward.
 function m350(){
   const rows=[]
   for(let i=0;i<=208;i++){
     const b=i/100,x=b/1.16,mu=1+(1209+24630*x)/(1+2.44*x+x**14)
     rows.push([b,b/(mu*mu0)])
   }
   return entry({id:'fit-m350-50a',name:'Modelica M350-50A',kind:'fitted',
     source:'Modelica Standard Library 4.0.0 · M350-50A · 50 Hz Epstein fit · sampled to 2.08 T',
     url:'https://github.com/modelica/ModelicaStandardLibrary/blob/v4.0.0/Modelica/Magnetic/FluxTubes/Material/SoftMagnetic/ElectricSheet/M350_50A.mo',
     license:'BSD-3-Clause',frequency:50},rows)
 }

 // Steentjes et al. (2017), CC BY 4.0. Evaluate the quasi-static fit.
 // Small-argument expansion keeps the first difference well conditioned.
 function langevin(x){
   return x<.01?x*(1/3-x*x*(1/45-2*x*x/945)):1/Math.tanh(x)-1/x
 }
 function quasi(code,table,a,h1,b,h2){
   const rows=[[0,0]]
   for(let i=0;i<=192;i++){
     const h=10**(i/32-1)
     rows.push([a*langevin(h/h1)+b*langevin(h/h2)+mu0*h,h])
   }
   return entry({id:'fit-'+code.toLowerCase(),name:'Steentjes '+code,kind:'fitted',
     source:'Steentjes et al. 2017 · '+code+' · Table '+table+' · quasi-static fit · sampled to 100 kA/m',
     url:'https://doi.org/10.1063/1.4975135',license:'CC-BY-4.0',frequency:null},rows)
 }
 const grades=Object.freeze([
   pyleecan,m350(),
   ...db.grades.map(({id,name,bh,source,url,license,kind})=>entry({
     id,name:name+' · 工程估算 / Estimate',kind,frequency:null,source,url,license},bh)),
   quasi('M235-35A','I',1.38791,17.7596,.592095,3205.88),
   quasi('M400-50A','II',1.35749,22.0601,.652514,2016.98)
 ])
 function identify(material){
   const bh=material?.bh
   if(!valid(bh))return null
   const same=(x,y)=>Math.abs(x-y)<=2e-13*Math.max(1,Math.abs(x),Math.abs(y))
   return grades.find(g=>g.bh.length===bh.length&&g.bh.every(([b,h],i)=>
     same(b,bh[i][0])&&same(h,bh[i][1])))||null
 }
 // No implicit substitution by grade name. A user-selected curve replaces
 // the complete magnetic table for field studies without changing the project.
 function prepare(material,options={}){
   if(!material||!options||typeof material!=='object'||typeof options!=='object'||
      Array.isArray(material)||Array.isArray(options))return fail('input')
   const {id,tail='constantJ',stackingFactor=1}=options
   const use=id!==undefined&&id!==null&&id!==''
   const selected=use?grades.find(g=>g.id===id):null
   if(use&&!selected)return fail('grade')
   const bh=selected?.bh??material.bh
   if(!valid(bh))return fail('bh')
   if(!Number.isFinite(stackingFactor)||stackingFactor<=0||stackingFactor>1)return fail('stacking')
   if(!['constantJ','legacy','graded'].includes(tail))return fail('tail')
   const effective=options.effective??(use?false:material.effective??false)
   if(typeof effective!=='boolean'||(use&&effective))return fail('effective')
   const fill=effective?1:stackingFactor
   const matched=selected||(!effective&&identify(material))
   const {maxB,maxH,maxJ,minDeltaJ,samples}=limits(bh)
   const resolved=tail==='graded'?(matched?.id==='sura-m350-50a'?'legacy':'constantJ'):tail
   const info={id:matched?.id??null,name:matched?.name??material.name??'Custom',
      kind:matched?.kind??'custom',source:matched?.source??material.source??'',
      url:matched?.url??'',frequency:matched?.frequency??null,license:matched?.license??null,
      effective,stackingFactor:fill,maxB,maxH,maxJ,samples,minDeltaJ,
      measuredMaxB:null,measuredMaxH:null,effectiveMaxB:fill*maxB+(1-fill)*mu0*maxH,
      requestedTail:tail,tail:resolved}
   const next={...material,bh:bh.map(([b,h])=>[b,h])}
   if(selected){
     next.name=selected.name
     next.source=selected.source+' · '+selected.url+' · magnet from current project'
     delete next.lossTable
   }
   if(effective)next.effective=true
   else delete next.effective
   return {ok:true,material:next,stackingFactor:fill,tail:resolved,info}
 }
 const license=`Pyleecan 1.4.1 • M235-35A
Adapted by Motor Master. Only the magnetic B-H reference values are retained, with columns reordered. No loss or magnet parameters were imported.
https://pypi.org/project/pyleecan/1.4.1/

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2018 EOMYS ENGINEERING, 2019-2020 Pyleecan developers

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

Modelica Standard Library 4.0.0 • M350-50A
Adapted by Motor Master. Evaluated the published fitted parameters on a new B grid limited to 2.08 T.
https://github.com/modelica/ModelicaStandardLibrary/tree/v4.0.0/Modelica/Magnetic/FluxTubes/Material/SoftMagnetic

BSD 3-Clause License

Copyright (c) 1998-2020, Modelica Association and contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

S. Steentjes et al. (2017), Suitability of the double Langevin function for description of anhysteretic magnetization curves in NO and GO electrical steel grades. AIP Advances 7, 056013.
https://doi.org/10.1063/1.4975135
© 2017 Authors. CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
Adapted by Motor Master. Calculated single-valued B-H samples from the anhysteretic fits in Tables I and II.`
 const api=Object.freeze({grades,identify,prepare,license})
 root.PMHighField=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
