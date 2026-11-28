// Group video chat for everyone in the game room, over WebRTC. Each pair of devices in the call gets
// its own direct connection (fine for the handful of people at a card table); the game room carries
// the connection details ("perfect negotiation", the device with the larger id being polite).
import { useCallback, useEffect, useRef, useState } from 'react';
import { soundDevice } from './place.js';
import { tr } from './i18n.js';

let ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
// Optional relay for networks that block direct connections (many cellular carriers, other countries).
if (import.meta.env.VITE_TURN_URL) {
  ICE.push({
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USERNAME,
    credential: import.meta.env.VITE_TURN_CREDENTIAL,
  });
}
// Or a relay from /api/turn (Cloudflare's, set up in Vercel): asked for once, when someone first joins video.
let iceAsked;
function loadIce() {
  iceAsked ??= fetch('/api/turn', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (Array.isArray(d?.iceServers) && d.iceServers.length) ICE = [...ICE, ...d.iceServers]; })
    .catch(() => {});
  return Promise.race([iceAsked, new Promise((r) => setTimeout(r, 2500))]);
}

// Faces don't need to be sharp, and with a direct link to every other phone each one sends its video several
// times over: kept small, video leaves room for the game itself on a slow connection (the cards arrived late).
// The table camera (the TV's big picture) gets more.
const videoConstraints = (facing) => (facing === 'user'
  ? { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { max: 24 } }
  : { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { max: 24 } });
const MAX_KBPS = { user: 450, environment: 1000 };

/** Cap how much video goes to one phone (several are sent at once, one per person). */
async function capVideo(pc, facing) {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      params.encodings[0].maxBitrate = (MAX_KBPS[facing] ?? 450) * 1000;
      params.encodings[0].maxFramerate = 24;
      await sender.setParameters(params);
    } catch { /* not supported here: the browser picks */ }
  }
}

/**
 * Keep the face centred, like Apple's Center Stage, where the browser lets a page ask for it (auto framing on
 * cameras that support it). A page can't switch Center Stage itself on: on iPhone, iPad and Mac it's turned on
 * from Control Center → Video Effects while the camera is on, and it stays on. Only for faces, not the table camera.
 */
async function frameFaces(track, facing) {
  if (!track || facing !== 'user') return;
  try {
    const caps = track.getCapabilities?.() ?? {};
    if (Array.isArray(caps.faceFraming) && caps.faceFraming.includes(true)) await track.applyConstraints({ faceFraming: true });
  } catch { /* not supported here */ }
}

/**
 * `room` is useRoom's result, `me`/`setMe` this device's room identity (the call sets me.call and
 * me.mic). `facing` is the camera to start with: 'environment' (rear) for the table, 'user' for faces.
 * TV screens join with `receiveOnly`. `watch`: this device sees (but doesn't hear) the video of anyone in the call
 * without joining it itself; it says so in the room (me.watch) so those in the call connect to it.
 */
export function useCall({ room, me, setMe, facing = 'user', receiveOnly = false, watch = false }) {
  const [local, setLocal] = useState(null);
  const [remotes, setRemotes] = useState({});
  // How each direct video link is doing: id → { state: 'connecting' | 'connected' | 'failed', since }.
  const [links, setLinks] = useState({});
  const setLink = (id, state) => setLinks((l) => (l[id]?.state === state ? l : { ...l, [id]: { state, since: Date.now() } }));
  const [micOn, setMicOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const pcs = useRef(new Map());
  const localRef = useRef(null);
  const facingRef = useRef(facing);
  const watchRef = useRef(watch);
  watchRef.current = watch;
  useEffect(() => { if (watch && !me.watch) setMe((m) => ({ ...m, watch: true })); }, [watch, me.watch]);
  const sendRef = useRef(room.send);
  sendRef.current = room.send;
  const meRef = useRef(me);
  meRef.current = me;

  const close = useCallback((id) => {
    const s = pcs.current.get(id);
    if (!s) return;
    s.pc.close();
    pcs.current.delete(id);
    setLinks((l) => { const next = { ...l }; delete next[id]; return next; });
    setRemotes((r) => {
      const next = { ...r };
      delete next[id];
      return next;
    });
  }, []);

  const connect = useCallback((id) => {
    let s = pcs.current.get(id);
    if (s) return s;
    const pc = new RTCPeerConnection({ iceServers: ICE });
    s = { pc, makingOffer: false, ignoreOffer: false, polite: meRef.current.id > id };
    pcs.current.set(id, s);
    const rtc = (m) => sendRef.current({ type: 'rtc', ...m }, id);
    // A fresh stream object each time, so a camera turned on later (after Audio only) shows up straight away.
    pc.ontrack = (e) => setRemotes((r) => ({ ...r, [id]: new MediaStream(e.streams[0]?.getTracks() ?? [e.track]) }));
    pc.onicecandidate = (e) => { if (e.candidate) rtc({ candidate: e.candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => {
      try {
        s.makingOffer = true;
        await pc.setLocalDescription();
        rtc({ description: pc.localDescription.toJSON() });
      } catch (err) {
        console.warn('video offer failed', err);
      } finally {
        s.makingOffer = false;
      }
    };
    setLink(id, 'connecting');
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      setLink(id, st === 'connected' ? 'connected' : st === 'failed' ? 'failed' : 'connecting');
      if (st === 'failed') pc.restartIce();
      if (pc.connectionState === 'connected') capVideo(pc, facingRef.current);
    };
    const stream = localRef.current;
    if (stream) stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    else {
      // Only watching: ask for their video and sound (that also starts the connection).
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    capVideo(pc, facingRef.current);
    return s;
  }, []);

  // In the call: one connection to every other device in it, and to everyone just watching. Only watching:
  // one to each device in the call. (Before, video only went to those who had joined too: a lone person in the
  // video chat was seen by nobody.)
  const inCall = me.call;
  const peerKey = room.peers.filter((p) => p.call || (inCall && p.watch)).map((p) => p.id).sort().join(',');
  useEffect(() => {
    if (!inCall && !watch) { for (const id of [...pcs.current.keys()]) close(id); return; }
    const wanted = new Set(peerKey ? peerKey.split(',') : []);
    for (const id of wanted) connect(id);
    for (const id of [...pcs.current.keys()]) if (!wanted.has(id)) close(id);
  }, [inCall, watch, peerKey, connect, close]);

  /** Messages of type "rtc" from the room come here. */
  const handle = useCallback(async (m) => {
    if (m.kind === 'leave') { close(m.from); return; }
    if (!meRef.current.call && !watchRef.current) return;
    const s = connect(m.from);
    const { pc } = s;
    try {
      if (m.description) {
        const collision = m.description.type === 'offer' && (s.makingOffer || pc.signalingState !== 'stable');
        s.ignoreOffer = !s.polite && collision;
        if (s.ignoreOffer) return;
        await pc.setRemoteDescription(m.description);
        if (m.description.type === 'offer') {
          await pc.setLocalDescription();
          sendRef.current({ type: 'rtc', description: pc.localDescription.toJSON() }, m.from);
        }
      } else if (m.candidate) {
        await pc.addIceCandidate(m.candidate);
      }
    } catch (err) {
      if (!s.ignoreOffer) console.warn('video signal failed', err);
    }
  }, [connect, close]);

  /** Turn on the camera (unless this is a TV) and join the call. `audioOnly` joins with just the mic. */
  const join = useCallback(async ({ audioOnly = false } = {}) => {
    setError('');
    await loadIce();
    if (!receiveOnly) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: audioOnly ? false : videoConstraints(facingRef.current),
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localRef.current = stream;
        // Connections made while only watching: start sending on them too.
        for (const { pc } of pcs.current.values()) { stream.getTracks().forEach((t) => pc.addTrack(t, stream)); capVideo(pc, facingRef.current); }
        frameFaces(stream.getVideoTracks()[0], facingRef.current);
        setLocal(stream);
        setCamOn(!audioOnly);
      } catch {
        setError(tr('The camera or microphone was blocked. Allow them in this browser’s settings, then try again.'));
        return;
      }
    }
    setMe((m) => ({ ...m, call: true, since: m.since ?? Date.now() }));
  }, [receiveOnly, setMe]);

  const leave = useCallback(() => {
    sendRef.current({ type: 'rtc', kind: 'leave' });
    for (const id of [...pcs.current.keys()]) close(id);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    setLocal(null);
    setTouched(false);
    setMe((m) => ({ ...m, call: false, mic: false, sees: [] }));
  }, [close, setMe]);

  // One device per place handles sound (see place.js). Until someone changes it by hand, follow that.
  const leader = me.call ? soundDevice(me, room.peers) : null;
  const handlesSound = !leader || leader.id === me.id;
  // Online games: a TV in the same home plays everyone's sound, and the phone beside it keeps its
  // camera and microphone on but its speaker off.
  const isTv = me.role === 'otv';
  const tvHere = me.call && me.place && !isTv ? room.peers.find((p) => p.call && p.role === 'otv' && p.place === me.place) : null;
  useEffect(() => {
    if (touched) return;
    if (!me.call) { setSpeakerOn(false); return; } // only watching: the video, without sound (join to hear)
    if (isTv) { setMicOn(false); setSpeakerOn(true); return; }
    setMicOn(handlesSound && !receiveOnly);
    setSpeakerOn(handlesSound && !tvHere);
  }, [handlesSound, touched, me.call, receiveOnly, isTv, Boolean(tvHere)]);

  useEffect(() => {
    localRef.current?.getAudioTracks().forEach((t) => { t.enabled = micOn; });
    if (me.call && me.mic !== (micOn && !receiveOnly)) setMe((m) => ({ ...m, mic: micOn && !receiveOnly }));
  }, [micOn, local, me.call, me.mic, receiveOnly, setMe]);

  const toggleMic = () => { setTouched(true); setMicOn((v) => !v); };
  const toggleSpeaker = () => { setTouched(true); setSpeakerOn((v) => !v); };
  const toggleCam = async () => {
    const stream = localRef.current;
    if (!stream) return;
    const t = stream.getVideoTracks()[0];
    if (t) { t.enabled = !t.enabled; setCamOn(t.enabled); return; }
    // Joined with Audio only: turn the camera on now and send it to everyone in the call.
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(facingRef.current) });
      const track = fresh.getVideoTracks()[0];
      frameFaces(track, facingRef.current);
      stream.addTrack(track);
      for (const { pc } of pcs.current.values()) { pc.addTrack(track, stream); capVideo(pc, facingRef.current); }
      setCamOn(true);
      setLocal(new MediaStream(stream.getTracks()));
    } catch {
      setError(tr('The camera or microphone was blocked. Allow them in this browser’s settings, then try again.'));
    }
  };
  /** Switch between the rear camera (the table) and the front one (faces). */
  const flip = async () => {
    const stream = localRef.current;
    if (!stream) return;
    const next = facingRef.current === 'user' ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({ video: videoConstraints(next) });
      const track = fresh.getVideoTracks()[0];
      frameFaces(track, next);
      const old = stream.getVideoTracks()[0];
      await Promise.all([...pcs.current.values()].map(({ pc }) =>
        pc.getSenders().find((x) => x.track?.kind === 'video')?.replaceTrack(track)));
      stream.removeTrack(old);
      old.stop();
      stream.addTrack(track);
      track.enabled = camOn;
      facingRef.current = next;
      for (const { pc } of pcs.current.values()) capVideo(pc, next);
      setLocal(new MediaStream(stream.getTracks()));
    } catch { /* that camera isn't available */ }
  };

  useEffect(() => () => {
    for (const { pc } of pcs.current.values()) pc.close();
    localRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  // The other devices' videos, with who they are.
  // Tell the others whose video arrives here, so each phone can show who can (and can't) see it.
  const seeing = me.call || watch ? Object.keys(remotes).filter((id) => links[id]?.state === 'connected' && remotes[id].getVideoTracks().some((t) => t.readyState === 'live')).sort().join(',') : '';
  useEffect(() => {
    if (!me.call && !watch) return;
    if ((me.sees ?? []).join(',') !== seeing) setMe((m) => ({ ...m, sees: seeing ? seeing.split(',') : [] }));
  }, [seeing, me.call, watch]);
  // A slow link only counts as a problem after a few seconds (they normally connect in one or two).
  const [, tick] = useState(0);
  useEffect(() => {
    if (!Object.values(links).some((l) => l.state === 'connecting')) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 2000);
    return () => clearInterval(t);
  }, [links]);
  /** Trouble with this person's video, in words (null: fine, or not in the call). */
  const linkNote = (id) => {
    const peer = room.peers.find((p) => p.id === id);
    if ((!me.call && !watch) || !peer?.call) return null;
    const l = links[id];
    if (l?.state === 'failed') return tr('Video can’t connect');
    if ((!l || l.state === 'connecting') && Date.now() - (l?.since ?? Date.now()) > 6000) return tr('Video connecting…');
    return null;
  };

  const videos = room.peers
    .filter((p) => remotes[p.id])
    .map((p) => ({ peer: p, stream: remotes[p.id] }));

  return {
    joined: Boolean(me.call), local, videos, micOn, speakerOn, camOn, error, links, linkNote,
    inCall: room.peers.filter((p) => p.call || p.watch), meId: me.id,
    mirrored: facingRef.current === 'user',
    soundBy: tvHere ?? (handlesSound || isTv ? null : leader),
    join, leave, handle, toggleMic, toggleSpeaker, toggleCam, flip,
  };
}
