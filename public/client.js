const $ = (sel) => document.querySelector(sel);
const roomInput = $('#room');
const genBtn = $('#gen');
const startBtn = $('#start');
const stopBtn = $('#stop');
const remoteVideo = $('#remote');
const localVideo = $('#local');
const chatLog = $('#chatLog');
const chatInput = $('#chatInput');
const sendChat = $('#sendChat');

let ws, pc, dc, localStream;

function sixDigitRoom() {
  const n = Math.floor(Math.random() * 900000) + 100000;
  return String(n).slice(0,3) + '-' + String(n).slice(3);
}

genBtn.onclick = () => { roomInput.value = sixDigitRoom(); };
function getMode() { return document.querySelector('input[name="mode"]:checked').value; }

function logChat(who, text) {
  const div = document.createElement('div');
  div.textContent = who + ': ' + text;
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

async function initWS(room) {
  ws = new WebSocket(window.SIGNAL_URL.replace('http', 'ws'));
  await new Promise((res) => ws.onopen = res);
  ws.send(JSON.stringify({ type: 'join', room }));
  ws.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    if (!pc) return;
    if (msg.type === 'offer' && getMode() === 'helper') {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', sdp: pc.localDescription }));
    } else if (msg.type === 'answer' && getMode() === 'sharer') {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    } else if (msg.type === 'candidate' && msg.candidate) {
      try { await pc.addIceCandidate(msg.candidate); } catch (_) {}
    } else if (msg.type === 'chat') {
      logChat('Them', msg.text);
    }
  };
}

function setupPeer() {
  pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  pc.onicecandidate = (e) => { if (e.candidate) ws.send(JSON.stringify({ type: 'candidate', candidate: e.candidate })); };
  pc.ontrack = (e) => { if (!remoteVideo.srcObject) remoteVideo.srcObject = e.streams[0]; };
  if (getMode() === 'sharer') {
    dc = pc.createDataChannel('chat');
    dc.onmessage = (e) => logChat('Them', e.data);
  } else {
    pc.ondatachannel = (e) => { dc = e.channel; dc.onmessage = (ev) => logChat('Them', ev.data); };
  }
}

async function start() {
  const room = roomInput.value.trim();
  if (!room) { alert('Enter room code or generate one.'); return; }
  await initWS(room);
  setupPeer();
  if (getMode() === 'sharer') {
    const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    let micStream = null; try { micStream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) {}
    localStream = new MediaStream();
    displayStream.getTracks().forEach(t => localStream.addTrack(t));
    if (micStream) micStream.getAudioTracks().forEach(t => localStream.addTrack(t));
    localVideo.srcObject = localStream;
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: 'offer', sdp: pc.localDescription }));
  }
  startBtn.disabled = true; stopBtn.disabled = false;
}

async function stop() {
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  if (pc) pc.close();
  if (ws) ws.close();
  startBtn.disabled = false; stopBtn.disabled = true;
}

startBtn.onclick = start;
stopBtn.onclick = stop;

sendChat.onclick = () => {
  const text = chatInput.value.trim();
  if (!text) return;
  if (dc && dc.readyState === 'open') {
    dc.send(text); logChat('You', text); chatInput.value = '';
  } else if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'chat', text }));
    logChat('You', text); chatInput.value = '';
  }
};

if (!roomInput.value) roomInput.value = sixDigitRoom();