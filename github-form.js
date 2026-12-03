'use strict';
const paperRepo = 'sangwon97/G5AICT-PaperReg';
const jobsBranch = 'paper-jobs';
const isLocalDesk = ['localhost', '127.0.0.1'].includes(location.hostname);
const codec = new TextEncoder();
const byId = id => document.getElementById(id);

function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 16384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(text);
}
async function connection(requireWrite = true) {
  const token = byId('githubToken').value.trim();
  if (requireWrite && !token) throw new Error('새 작업을 접수하려면 이 저장소의 Contents 읽기·쓰기 토큰을 입력하세요.');
  let key;
  try {
    const bytes = Uint8Array.from(atob(byId('pairKey').value.trim()), char => char.charCodeAt(0));
    if (bytes.length !== 32) throw new Error();
    key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } catch { throw new Error('PC 연결 키를 확인하세요.'); }
  return {token, key};
}
const githubUrl = path => 'https://api.github.com/repos/' + paperRepo + '/contents/' + path;
async function ghError(response, stage) {
  const details = await response.json().catch(()=>({}));
  const reason = typeof details?.message === 'string' ? details.message.slice(0,320) : '';
  const remaining = response.headers.get('x-ratelimit-remaining');
  const after = response.headers.get('retry-after');
  const reset = response.headers.get('x-ratelimit-reset');
  let action = '';
  if (response.status === 429 || (response.status === 403 &&
      (remaining === '0' || after !== null || /rate limit|abuse detection/i.test(reason)))) {
    const until = after && /^\d+$/.test(after) ? Date.now()+Number(after)*1000 :
      remaining === '0' && reset ? Number(reset)*1000 : NaN;
    action = 'GitHub 요청 한도에 도달했습니다. ' + (Number.isFinite(until)
      ? new Date(until).toLocaleString('ko-KR')+' 이후 다시 시도하세요.' : '잠시 후 다시 시도하세요.');
  } else if (response.status === 401) {
    action = 'GitHub가 토큰을 인증하지 못했습니다. 토큰 값과 만료일을 확인하세요.';
  } else if (stage === '작업 접수' && response.status === 403 &&
      /resource not accessible|write access|permission to .* denied/i.test(reason)) {
    action = '토큰의 Repository access에서 G5AICT-PaperReg를 선택하고 Contents를 Read and write로 설정하세요. 발급 계정에도 저장소 쓰기 권한이 필요합니다.';
  }
  return new Error([stage+' 실패 (HTTP '+response.status+')',action,reason].filter(Boolean).join('\n'));
}
async function submitPaper(id, payload, {token, key}) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    {name:'AES-GCM', iv:nonce, additionalData:codec.encode(id+'/request')}, key, codec.encode(JSON.stringify(payload))));
  const blob = new Uint8Array(12+cipher.length);
  blob.set(nonce); blob.set(cipher,12);
  const response = await fetch(githubUrl('pending/'+id+'.bin'), {
    method:'PUT', headers:{Authorization:'Bearer '+token, 'Content-Type':'application/json'},
    body:JSON.stringify({branch:jobsBranch, message:'Submit '+id, content:btoa(toBase64(blob))})
  });
  if (!response.ok) throw await ghError(response, '작업 접수');
}
async function getPaper(id, {token, key}, update) {
  update('접수된 작업 '+id+' · PC의 분석 결과를 기다리는 중');
  const url = githubUrl('results/'+id+'.bin')+'?ref='+jobsBranch;
  const headers = {Accept:'application/vnd.github.raw+json'};
  if (token) headers.Authorization = 'Bearer '+token;
  const interval = token ? 10000 : 30000;
  for (let attempt=0; attempt*interval<600000; attempt++) {
    const res = await fetch(url,{cache:'no-store',headers});
    if (res.ok) {
      let result;
      try {
        const blob = Uint8Array.from(atob(await res.text()), char=>char.charCodeAt(0));
        const data = await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(0,12),
          additionalData:codec.encode(id+'/result')},key,blob.slice(12));
        result = JSON.parse(new TextDecoder().decode(data));
      } catch { throw new Error('결과를 열 수 없습니다. 제출할 때 사용한 PC 연결 키를 확인하세요.'); }
      if (result.error) throw new Error(result.error);
      return result.paper;
    }
    if (res.status !== 404) throw await ghError(res, '결과 조회');
    await new Promise(resolve=>setTimeout(resolve,interval));
  }
  throw new Error('PC의 처리 결과를 기다리고 있습니다. 같은 작업을 다시 조회할 수 있습니다.');
}
if (isLocalDesk) {
  byId('localPairing').hidden=false;
  byId('copyPairing').onclick=async()=>{
    try {
      const response=await fetch('/api/pairing-key',{headers:{'X-PaperDesk':'local'}});
      if(!response.ok) throw new Error();
      const {key}=await response.json();
      await navigator.clipboard.writeText(key);
      byId('status').textContent='PC 연결 키를 복사했습니다.';
    } catch { byId('status').textContent='로컬 서버 연결 또는 클립보드 권한을 확인하세요.'; }
  };
} else if(location.protocol==='https:') {
  byId('remoteConnection').hidden=false;
  byId('resumeJob').disabled=!/^[a-f0-9]{32}$/.test(location.hash.slice(1));
}
