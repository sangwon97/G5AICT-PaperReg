'use strict';
const $=id=>document.getElementById(id);let paper=null,selectedFile=null;
const labels={edtRlngThesNm:'논문명 · 주언어',edtEngThesNm:'논문명 · 타언어',edtPublStrPgNo:'게재 시작 페이지',edtPublEndPgNo:'게재 종료 페이지',edtJourNm:'학술지명',edtPublVolNo:'권(호)',edtIssnNo:'ISSN',rdoSciThesYn:'SCIE 구분',maeJourIf:'임팩트팩터 · 게재 당시',cboJourSe:'학술지 구분',cboIssuNatSe:'발행국가',calPublDe:'게재일자 · YYYYMMDD',calJourPrssDe:'출판일자 · YYYYMMDD',edtDoiNo:'DOI',txtThesAbstCn:'초록'};
const choices={rdoSciThesYn:['','SCIE','비SCIE'],cboJourSe:['','국외전문학술지','국내전문학술지'],cboIssuNatSe:['','미국','영국','네덜란드','대한민국']};
function setFile(file){if($('analyze').disabled)return;selectedFile=file;$('titleOverride').value='';$('filename').textContent=file?file.name+' · '+(file.size/1048576).toFixed(1)+' MB':'파일을 선택하세요.';if(file&&isLocalDesk&&$('analyze').onclick)$('analyze').onclick();}
$('pdf').onchange=()=>setFile($('pdf').files[0]);
$('drop').ondragover=e=>e.preventDefault();$('drop').ondrop=e=>{e.preventDefault();setFile(e.dataTransfer.files[0]);};
function base64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(new Error('파일을 읽을 수 없습니다.'));r.readAsDataURL(file);});}
function render(p){$('reviewFields').replaceChildren();for(const [id,label]of Object.entries(labels)){const lab=document.createElement('label');lab.className='field';lab.htmlFor='review-'+id;lab.textContent='* '+label;lab.style.color='#b3374a';const el=document.createElement(choices[id]?'select':id==='txtThesAbstCn'?'textarea':'input');el.id='review-'+id;if(choices[id])for(const text of choices[id]){const option=document.createElement('option');option.value=text;option.textContent=text||'확인 후 선택';el.append(option);}el.value=p.fields[id]||'';$('reviewFields').append(lab,el);el.classList.toggle('missing',!el.value);el.oninput=()=>el.classList.toggle('missing',!el.value.trim());const proof=p.evidence?.[id];if(proof){const line=document.createElement('small');line.className='evidence';line.textContent=proof.source+(proof.note?' · '+proof.note:'');if(/^https?:\/\//.test(proof.url||'')){const link=document.createElement('a');link.href=proof.url;link.target='_blank';link.rel='noopener';link.textContent=' 출처 ↗';line.append(link);}$('reviewFields').append(line);}}
 for(const key of ['publisher'])$(key).value=p[key]||'';for(const key of ['keywords','grants'])$(key).value=(p[key]||[]).join('\n');$('warnings').textContent=p.warnings.join('\n');$('pageInfo').textContent=(p.pageCount?'PDF '+p.pageCount+'쪽 · ':'')+p.pageSource;$('pdfExcerpt').textContent=p.pdfExcerpt||'PDF 보완 자료 없음';if(p.extractedTitle)$('titleOverride').value=p.extractedTitle;$('excerpt').textContent=p.excerpt||'논문 페이지 본문을 수집하지 못했습니다.';$('source').hidden=!p.source;if(p.source)$('source').href=p.source;$('review').hidden=false;renderResearch(p);}
async function analyzePaper(resume=false) {
 if ($('analyze').disabled) return;
 const file=selectedFile, title=$('titleOverride').value.trim(), doi=$('doi').value.trim();
 if (!resume && !file && !title && !doi) { $('status').textContent='PDF, 제목 또는 DOI를 입력하세요.'; return; }
 if(file?.size>25*1024*1024){$('status').textContent='25MB 이하 PDF를 선택하세요.';return;}
 $('analyze').disabled=true; $('apply').disabled=true; $('resumeJob').disabled=true;
 $('pdf').disabled=true; $('status').textContent='논문 분석 중…';
 try {
   let data;
   if (isLocalDesk) {
     const response=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({title,doi,pdf:file?await base64(file):null})});
     data=await response.json();
     if(!response.ok)throw new Error(data.error||'분석 실패');
   } else {
     const auth=await connection(!resume);
     let id=location.hash.slice(1);
     if(!resume) {
       id=crypto.randomUUID().replaceAll('-','');
       await submitPaper(id,{title,doi,pdf:file?await base64(file):null},auth);
       history.replaceState(null,'','#'+id);
     }
     if(!/^[a-f0-9]{32}$/.test(id))throw new Error('작업 번호를 확인하세요.');
     data=await getPaper(id,auth,msg=>{$('status').textContent=msg;});
   }
   paper=data; render(data); console.log('주저자명 (복사 후 직접 붙여넣기):',data.author||'미확인');
   $('status').textContent='분석 완료. 필수항목을 검토한 뒤 오른쪽 폼에 반영하세요.';
   $('apply').disabled=false;
 } catch(e) { $('status').textContent='분석 실패: '+e.message; }
 finally { $('analyze').disabled=false; $('pdf').disabled=false;
   $('resumeJob').disabled=!/^[a-f0-9]{32}$/.test(location.hash.slice(1)); }
}
$('analyze').onclick=()=>analyzePaper();
$('resumeJob').onclick=()=>analyzePaper(true);
$('apply').onclick=()=>{if(!paper)return;const next=JSON.parse(JSON.stringify(paper));for(const id of Object.keys(labels))next.fields[id]=$('review-'+id).value.trim();for(const key of ['publisher'])next[key]=$(key).value.trim();for(const key of ['keywords','grants'])next[key]=[...new Set($(key).value.split('\n').map(x=>x.trim()).filter(Boolean))];next.fields.maeFrutSrvePt=next.grants.length?String(Number((100/next.grants.length).toFixed(5))):'';
 const missing=Object.entries(labels).filter(([id])=>!next.fields[id]).map(([,label])=>label);if(!next.publisher)missing.push('발행기관명');if(!next.keywords.length)missing.push('키워드');if(!next.grants.length)missing.push('사사 지원번호 (기여율 계산)');if(missing.length){$('status').textContent='필수항목 미확인으로 반영을 보류합니다: '+missing.join(', ');return;}
 const start=next.fields.edtPublStrPgNo,end=next.fields.edtPublEndPgNo;
 if(!/^\d+$/.test(start)||!/^\d+$/.test(end)||Number(start)<1||Number(end)<Number(start)){$('status').textContent='시작·종료 페이지를 확인하세요. 웹 자료에서 쪽수를 확인하지 못하면 종료 페이지를 직접 입력하세요.';return;}
 for(const key of ['calPublDe','calJourPrssDe']){const v=next.fields[key];if(v&&!/^\d{8}$/.test(v)){$('status').textContent='날짜는 YYYYMMDD 8자리로 입력하세요.';return;}}
 console.log('주저자명 (복사 후 직접 붙여넣기):');console.log(next.author);
 $('status').textContent='오른쪽 폼에 반영 중…';$('form').contentWindow.postMessage({type:'iris-paper',paper:next},location.origin);
};
window.addEventListener('message',e=>{if(e.source===$('form').contentWindow&&e.origin===location.origin&&e.data?.type==='iris-applied')$('status').textContent='폼 반영 완료. 오른쪽 검사 결과를 확인하세요. 주저자명은 콘솔 로그에서 복사할 수 있습니다.';});
if(location.protocol==='file:'){$('status').textContent='PDF·DOI 분석은 로컬 서버가 필요합니다. 같은 폴더의 논문등록-실행.cmd를 실행한 뒤 http://127.0.0.1:8765 에 접속하세요.';$('analyze').disabled=true;}

function renderResearch(p){
 const root=$('researchReport');root.replaceChildren();
 const summary=document.createElement('p');summary.textContent='필수항목 미확인 '+(p.missingRequired?.length||0)+'개 · 검색 및 본문 조회 '+(p.searchLog?.length||0)+'회';root.append(summary);
 function section(title){const details=document.createElement('details'),head=document.createElement('summary');head.textContent=title;details.append(head);root.append(details);return details;}
 if(p.missingRequired?.length){const box=section('미확인 필수항목');box.open=true;const list=document.createElement('ul');for(const item of p.missingRequired){const li=document.createElement('li');li.textContent=item.label;list.append(li);}box.append(list);}
 if(p.candidates?.length){const box=section('추가 확인이 필요한 검색 후보');box.open=true;for(const item of p.candidates){const line=document.createElement('p');line.textContent='임팩트팩터 후보 '+item.value+' · '+item.note;const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener';link.textContent=' 원문 확인 ↗';line.append(link);box.append(line);}}
 const box=section('검색 내역 및 실패 원인');for(const item of p.searchLog||[]){const line=document.createElement('p');line.textContent=item.query+' — '+item.status;box.append(line);}
}
