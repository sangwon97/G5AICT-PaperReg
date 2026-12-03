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
async function connection() {
  const token = byId('githubToken').value.trim();
  if (!token) throw new Error('이 저장소의 Contents 읽기·쓰기 토큰을 입력하세요.');
  let key;
  try {
    const bytes = Uint8Array.from(atob(byId('pairKey').value.trim()), char => char.charCodeAt(0));
    if (bytes.length !== 32) throw new Error();
    key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } catch { throw new Error('PC 연결 키를 확인하세요.'); }
  return {token, key};
}
const githubUrl = path => 'https://api.github.com/repos/' + paperRepo + '/contents/' + path;
async function ghError(response) {
  if (response.status === 401 || response.status === 403)
    return new Error('GitHub 인증, 토큰 권한 또는 요청 한도를 확인하세요. HTTP ' + response.status);
  return new Error('GitHub 요청 실패 · HTTP ' + response.status);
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
  if (!response.ok) throw await ghError(response);
}
async function getPaper(id, {token, key}, update) {
  update('접수된 작업 '+id+' · PC의 분석 결과를 기다리는 중');
  const url = githubUrl('results/'+id+'.bin')+'?ref='+jobsBranch;
  for (let attempt=0; attempt<120; attempt++) {
    const res = await fetch(url,{cache:'no-store',headers:{Authorization:'Bearer '+token, Accept:'application/vnd.github.raw+json'}});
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
    if (res.status !== 404) throw await ghError(res);
    await new Promise(resolve=>setTimeout(resolve,5000));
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
