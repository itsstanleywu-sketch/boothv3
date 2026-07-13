const socket = io();
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const state = { mode: 'create', room: null, role: null, localStream: null, pc: null, local: [], remote: [], shots: 4, filter: 'none', bg: '#f4a7bc', sticker: '', mirror: true };
const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

function page(id){ $$('.page').forEach(p=>p.classList.remove('active')); $('#'+id).classList.add('active'); }
function toast(msg){ const t=$('#toast'); t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),1800); }
function setLobby(mode){ state.mode=mode; $('#codeWrap').classList.toggle('hidden',mode==='create'); $('#lobbyEyebrow').textContent=mode==='create'?'OPEN A PRIVATE ROOM':'JOIN YOUR PERSON'; $('#lobbyTitle').textContent=mode==='create'?'What should we call you?':'Enter their room code.'; $('#lobbyAction').textContent=mode==='create'?'Create room':'Join room'; $('#lobbyError').textContent=''; page('lobby'); setTimeout(()=>$('#nameInput').focus(),50); }
$('#createBtn').onclick=()=>setLobby('create'); $('#joinBtn').onclick=()=>setLobby('join'); $('#backHome').onclick=()=>page('home');

$('#lobbyAction').onclick=async()=>{
  const name=$('#nameInput').value.trim()||'Me'; $('#lobbyError').textContent='';
  if(state.mode==='create') socket.emit('create-room',{name},async r=>r.ok?enterRoom(r,name):showError(r.error));
  else { const code=$('#codeInput').value.trim().toUpperCase(); if(code.length!==5)return showError('Enter the five-character code.'); socket.emit('join-room',{code,name},async r=>r.ok?enterRoom(r,name):showError(r.error)); }
};
function showError(x){$('#lobbyError').textContent=x||'Something went wrong.'}
async function enterRoom(r,name){ state.room=r.code;state.role=r.role;$('#copyCode').textContent=r.code;$('#localLabel').textContent=name;$('#leaveBtn').classList.remove('hidden'); page('booth'); buildMini(); try{await startCamera();socket.emit('ready',{ready:true});}catch(e){toast('Camera access is required');} if(r.role==='guest') setTimeout(()=>createPeer(false),400); }

async function startCamera(facingMode='user'){
  state.localStream?.getTracks().forEach(t=>t.stop());
  state.localStream=await navigator.mediaDevices.getUserMedia({video:{facingMode,width:{ideal:1280},height:{ideal:960}},audio:true});
  $('#localVideo').srcObject=state.localStream;
  if(state.pc) state.localStream.getTracks().forEach(track=>{const sender=state.pc.getSenders().find(s=>s.track?.kind===track.kind);sender?sender.replaceTrack(track):state.pc.addTrack(track,state.localStream)});
}
function createPeer(offerer){
  if(state.pc) state.pc.close();
  const pc=state.pc=new RTCPeerConnection(rtcConfig);
  state.localStream?.getTracks().forEach(t=>pc.addTrack(t,state.localStream));
  pc.ontrack=e=>{ $('#remoteVideo').srcObject=e.streams[0];$('#remotePlaceholder').classList.add('hidden'); };
  pc.onicecandidate=e=>{if(e.candidate){const peer=getPeer();if(peer)socket.emit('signal',{target:peer,data:{candidate:e.candidate}})}};
  if(offerer) pc.createOffer().then(o=>pc.setLocalDescription(o)).then(()=>socket.emit('signal',{target:getPeer(),data:{description:pc.localDescription}}));
}
function getPeer(){return state.members?.find(m=>m.id!==socket.id)?.id}
socket.on('room-state',room=>{state.members=room.members;const peer=room.members.find(m=>m.id!==socket.id);$('#partnerStatus').textContent=peer?`${peer.name} is here`:'Waiting for your person…';$('#partnerDot').classList.toggle('online',!!peer);if(peer)$('#remoteLabel').textContent=peer.name;$('#shootBtn').disabled=!peer;$('#helper').textContent=peer?'Both cameras are ready. Start when you are.':'Share the room code so your person can join.';});
socket.on('peer-joined',()=>createPeer(true));
socket.on('signal',async({from,data})=>{if(!state.pc)createPeer(false);if(data.description){await state.pc.setRemoteDescription(data.description);if(data.description.type==='offer'){const ans=await state.pc.createAnswer();await state.pc.setLocalDescription(ans);socket.emit('signal',{target:from,data:{description:state.pc.localDescription}})}}else if(data.candidate){try{await state.pc.addIceCandidate(data.candidate)}catch{}}});
socket.on('peer-left',()=>{$('#remoteVideo').srcObject=null;$('#remotePlaceholder').classList.remove('hidden');$('#shootBtn').disabled=true;toast('Your person left the room');});

$('#copyCode').onclick=async()=>{await navigator.clipboard.writeText(state.room);toast('Room code copied');};
$('#leaveBtn').onclick=()=>{socket.emit('leave-room');state.localStream?.getTracks().forEach(t=>t.stop());state.pc?.close();state.room=null;state.local=[];state.remote=[];$('#leaveBtn').classList.add('hidden');page('home');};
let facing='user';$('#flipBtn').onclick=async()=>{facing=facing==='user'?'environment':'user';try{await startCamera(facing)}catch{toast('Could not switch camera')}};
$('#mirrorBtn').onclick=()=>{state.mirror=!state.mirror;$('#localVideo').style.transform=state.mirror?'scaleX(-1)':'none'};
$('#shotsSelect').onchange=()=>{state.shots=Number($('#shotsSelect').value);state.local=[];state.remote=[];buildMini()};
$('#shootBtn').onclick=()=>socket.emit('start-session',{shots:Number($('#shotsSelect').value),countdown:Number($('#countdownSelect').value)});
socket.on('session-started',({shots,countdown,startsAt})=>{state.shots=shots;state.local=[];state.remote=[];buildMini();runSession(shots,countdown,startsAt)});
async function runSession(shots,countdown,startsAt){$('#shootBtn').disabled=true;await sleep(Math.max(0,startsAt-Date.now()));for(let i=0;i<shots;i++){for(let n=countdown;n>0;n--){$('#countdown').textContent=n;$('#countdown').classList.remove('hidden');await sleep(1000)}$('#countdown').textContent='♡';await sleep(250);capture(i);$('#flash').classList.add('go');setTimeout(()=>$('#flash').classList.remove('go'),350);$('#countdown').classList.add('hidden');await sleep(900)}setTimeout(finishCheck,1000)}
function capture(index){const image=grab($('#localVideo'),state.mirror);state.local[index]=image;socket.emit('capture-frame',{index,image});renderMini(index)}
function grab(video,mirror=false){const c=document.createElement('canvas');c.width=960;c.height=720;const x=c.getContext('2d');if(mirror){x.translate(c.width,0);x.scale(-1,1)}x.drawImage(video,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.86)}
socket.on('partner-frame',({index,image})=>{state.remote[index]=image;renderMini(index);finishCheck()});
function buildMini(){const el=$('#miniStrip');el.innerHTML='';for(let i=0;i<state.shots;i++){const d=document.createElement('div');d.className='mini-shot';d.dataset.i=i;d.innerHTML='<span></span><span></span>';el.appendChild(d)}$('#shotCounter').textContent=`0 / ${state.shots}`;$('#editBtn').classList.add('hidden')}
function renderMini(i){const d=$(`.mini-shot[data-i="${i}"]`);if(!d)return;d.innerHTML='';[state.local[i],state.remote[i]].forEach(src=>{if(src){const im=new Image();im.src=src;d.appendChild(im)}else d.appendChild(document.createElement('span'))});const done=Array.from({length:state.shots},(_,k)=>state.local[k]&&state.remote[k]).filter(Boolean).length;$('#shotCounter').textContent=`${done} / ${state.shots}`}
function finishCheck(){const ready=Array.from({length:state.shots},(_,i)=>state.local[i]&&state.remote[i]).every(Boolean);if(ready){$('#editBtn').classList.remove('hidden');$('#shootBtn').disabled=false;toast('Your strip is ready ♡')}}

$('#editBtn').onclick=()=>{page('editor');drawStrip()};$('#backBooth').onclick=()=>page('booth');
const colors=['#f4a7bc','#171717','#f5efe7','#88a8dd','#e8c65a','#9abf9a'];const sw=$('#swatches');colors.forEach(c=>{const b=document.createElement('button');b.className='swatch';b.style.background=c;b.onclick=()=>{state.bg=c;drawStrip()};sw.appendChild(b)});
$('#filterSelect').onchange=e=>{state.filter=e.target.value;drawStrip()};$('#captionInput').oninput=drawStrip;$$('.stickers button').forEach(b=>b.onclick=()=>{state.sticker=b.textContent;drawStrip()});
async function drawStrip(){const c=$('#stripCanvas'),x=c.getContext('2d');x.fillStyle=state.bg;x.fillRect(0,0,c.width,c.height);const pad=58,gap=34,head=115,foot=190,fh=(c.height-head-foot-pad*2-gap*(state.shots-1))/state.shots;for(let i=0;i<state.shots;i++){const y=pad+head+i*(fh+gap);x.fillStyle='#fff';x.fillRect(pad,y,c.width-pad*2,fh);const a=await load(state.local[i]),b=await load(state.remote[i]);x.save();x.filter=state.filter;crop(x,a,pad,y,(c.width-pad*2)/2,fh);crop(x,b,c.width/2,y,(c.width-pad*2)/2,fh);x.restore();x.fillStyle='#fff';x.font='700 28px DM Sans';x.fillText(String(i+1).padStart(2,'0'),pad+14,y+38)}x.fillStyle=contrast(state.bg);x.textAlign='center';x.font='600 33px DM Sans';x.fillText($('#captionInput').value||'togetherbooth · ♡ us',c.width/2,c.height-95);x.font='56px serif';if(state.sticker)x.fillText(state.sticker,c.width-105,92);x.textAlign='left'}
function crop(x,img,dx,dy,dw,dh){const r=Math.max(dw/img.width,dh/img.height),sw=dw/r,sh=dh/r,sx=(img.width-sw)/2,sy=(img.height-sh)/2;x.drawImage(img,sx,sy,sw,sh,dx,dy,dw,dh)}
function load(src){return new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.src=src})}function contrast(hex){const v=parseInt(hex.slice(1),16),r=v>>16,g=v>>8&255,b=v&255;return .299*r+.587*g+.114*b>150?'#171717':'#fff'}
$('#downloadBtn').onclick=()=>{$('#stripCanvas').toBlob(blob=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`togetherbooth-${new Date().toISOString().slice(0,10)}.png`;a.click();URL.revokeObjectURL(a.href)},'image/png');};
$('#saveBtn').onclick=()=>{const data=$('#stripCanvas').toDataURL('image/jpeg',.78);const mem=JSON.parse(localStorage.getItem('togetherbooth-memories')||'[]');mem.unshift({id:crypto.randomUUID(),date:new Date().toISOString(),data});try{localStorage.setItem('togetherbooth-memories',JSON.stringify(mem.slice(0,12)));toast('Saved to memories')}catch{toast('Storage is full — download instead')}};

$('#galleryBtn').onclick=()=>{renderGallery();page('gallery')};$('#galleryBack').onclick=()=>page(state.room?'booth':'home');
function renderGallery(){const mem=JSON.parse(localStorage.getItem('togetherbooth-memories')||'[]'),grid=$('#galleryGrid');grid.innerHTML='';$('#galleryEmpty').classList.toggle('hidden',mem.length>0);mem.forEach(m=>{const card=document.createElement('article');card.className='memory';card.innerHTML=`<img src="${m.data}" alt="Saved photo strip"><footer><span>${new Date(m.date).toLocaleDateString()}</span><button>Delete</button></footer>`;card.querySelector('button').onclick=()=>{localStorage.setItem('togetherbooth-memories',JSON.stringify(mem.filter(x=>x.id!==m.id)));renderGallery()};grid.appendChild(card)})}
function sleep(ms){return new Promise(r=>setTimeout(r,ms))}

window.addEventListener('beforeunload',()=>socket.emit('leave-room'));
