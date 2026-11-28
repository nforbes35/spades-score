import { useEffect, useRef, useState } from 'react';
import { Icon } from './components.jsx';
import { unlockSound } from './lib/fx.js';
import { tr } from './lib/i18n.js';

export const ROLE_LABEL = { host: 'Table', player: 'Player', guest: 'Video', tv: 'TV' };

/** One video with a name label. Remote audio plays unless `muted`; browsers may need one tap first. */
export function VideoTile({ stream, muted, mirrored, label, note, micOff, className = '', fit = 'cover' }) {
  const ref = useRef(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream;
    v.play?.().then(() => setBlocked(false)).catch(() => setBlocked(!muted));
  }, [stream, muted]);
  return (
    <div className={`vtile ${className}`}>
      <video ref={ref} autoPlay playsInline muted={muted} style={{ objectFit: fit }} className={mirrored ? 'mirrored' : ''} />
      {(label || micOff) && (
        <span className="vtile-label">
          {micOff && <Icon name="micOff" size={14} />}
          {label}
        </span>
      )}
      {note && <span className="vtile-note">{note}</span>}
      {blocked && (
        <button type="button" className="tap-sound" onClick={() => ref.current?.play().then(() => setBlocked(false)).catch(() => {})}>
          {tr('Tap for sound')}
        </button>
      )}
    </div>
  );
}

/** Mic, speaker, camera, flip and leave buttons, plus who handles sound in this room. */
export function CallButtons({ call, showFlip = true, size = 20 }) {
  return (
    <div className="call-buttons">
      {call.local && (
        <button type="button" className={call.micOn ? '' : 'off'} onClick={call.toggleMic}
          aria-label={call.micOn ? tr('Mute microphone') : tr('Unmute microphone')}>
          <Icon name={call.micOn ? 'mic' : 'micOff'} size={size} />
        </button>
      )}
      <button type="button" className={call.speakerOn ? '' : 'off'} onClick={call.toggleSpeaker}
        aria-label={call.speakerOn ? tr('Turn sound off') : tr('Turn sound on')}>
        <Icon name={call.speakerOn ? 'speaker' : 'speakerOff'} size={size} />
      </button>
      {call.local && (
        <button type="button" className={call.camOn ? '' : 'off'} onClick={call.toggleCam}
          aria-label={call.camOn ? tr('Turn camera off') : tr('Turn camera on')}>
          <Icon name={call.camOn ? 'video' : 'videoOff'} size={size} />
        </button>
      )}
      {call.local && showFlip && (
        <button type="button" onClick={call.flip} aria-label={tr('Switch camera')}><Icon name="flip" size={size} /></button>
      )}
      <button type="button" className="end" onClick={call.leave} aria-label={tr('Leave video')}><Icon name="close" size={size} /></button>
    </div>
  );
}

/** A small note on a person's tile when their video isn't getting through (connecting for a while, or failed). */
export function LinkNote({ call, id }) {
  const note = call?.linkNote?.(id);
  return note ? <span className="link-note">{note}</span> : null;
}

/**
 * Who's in the video chat and whether each one gets your video: so when someone can't see you, it shows who,
 * and whether it's the link between you (can't connect) or your camera.
 */
export function CallStatus({ call }) {
  if (!call.joined || !call.inCall.length) return null;
  const sending = Boolean(call.local?.getVideoTracks().length) && call.camOn;
  return (
    <div className="card group call-status">
      <div className="call-status-title">{tr('Who can see you')}</div>
      {call.inCall.map((p) => {
        const link = call.links[p.id]?.state;
        const sees = (p.sees ?? []).includes(call.meId);
        const role = p.role === 'otv' || p.role === 'tv' ? ` (${tr('TV')})` : '';
        const [icon, text] = link === 'failed' ? ['⚠️', tr('Can’t connect')]
          : link !== 'connected' ? ['⏳', tr('Connecting…')]
          : !sending ? ['📷', tr('Your camera is off')]
          : sees ? ['✅', tr('Sees you')]
          : ['⚠️', tr('Connected, but your video isn’t arriving')];
        return (
          <div key={p.id} className="call-status-row">
            <span className="cs-name">{p.name || tr('Someone')}{role}</span>
            <span className="cs-state">{icon} {text}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SoundNote({ call }) {
  if (!call.soundBy) return null;
  if (call.soundBy.role === 'otv') {
    return <p className="sound-note"><Icon name="tv" size={15} /> {tr('Everyone’s sound plays on the TV. Your camera and microphone still go out from this phone.')}</p>;
  }
  return (
    <p className="sound-note">
      <Icon name="speakerOff" size={15} /> {tr('{name} handles sound here, so this one starts muted (no squealing). Tap the buttons to change it.', { name: call.soundBy.name || tr('Another device') })}
    </p>
  );
}

const CORNERS = ['br', 'bl', 'tl', 'tr'];

/**
 * Floating video window for a phone. Shows `videos` (the people this phone should see) with this
 * phone's own camera small in the corner. Drag it to any corner; shrink it to a bubble.
 */
export function CallBox({ call, videos, emptyText = 'Waiting for others to turn on video…' }) {
  const [corner, setCorner] = useState('br');
  const [small, setSmall] = useState(false);
  const drag = useRef(null);
  const box = useRef(null);
  if (!call.joined) return null;

  const onDown = (e) => {
    if (e.target.closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
    box.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    box.current.style.transform = '';
    if (!d) return;
    if (!d.moved) { if (small) setSmall(false); return; }
    setCorner(`${e.clientY > innerHeight / 2 ? 'b' : 't'}${e.clientX > innerWidth / 2 ? 'r' : 'l'}`);
  };

  const [first, ...rest] = videos;
  return (
    <div ref={box} className={`video-corner ${CORNERS.includes(corner) ? corner : 'br'}${small ? ' small' : ''}`}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {first
        ? <VideoTile stream={first.stream} muted={!call.speakerOn} label={small ? '' : first.peer.name} micOff={!first.peer.mic} className="vc-main" />
        : <div className="vc-waiting">{tr(emptyText)}</div>}
      {!small && rest.length > 0 && (
        <div className="vc-more">
          {rest.map((v) => <VideoTile key={v.peer.id} stream={v.stream} muted={!call.speakerOn} className="vc-more-tile" />)}
        </div>
      )}
      {call.local && !small && <VideoTile stream={call.local} muted mirrored={call.mirrored} className="vc-self" />}
      {!small && (
        <div className="vc-controls">
          <CallButtons call={call} size={18} />
          <button type="button" onClick={() => setSmall(true)} aria-label={tr('Make smaller')}><Icon name="shrink" size={18} /></button>
        </div>
      )}
    </div>
  );
}

/**
 * A TV joins the call straight away. Browsers only play sound once something on the page has been pressed
 * (typing the game code counts); until then a small note asks for a press, and the first one anywhere turns
 * the sound on. Returns whether that note should show.
 */
export function useTvStart(call) {
  const [needsPress, setNeedsPress] = useState(() => !(navigator.userActivation?.hasBeenActive ?? false));
  useEffect(() => { call.join(); }, []);
  useEffect(() => {
    if (!needsPress) { unlockSound(); return undefined; }
    const go = () => {
      setNeedsPress(false);
      unlockSound();
      document.querySelectorAll('video').forEach((v) => v.play().catch(() => {}));
    };
    addEventListener('pointerdown', go);
    addEventListener('keydown', go);
    return () => { removeEventListener('pointerdown', go); removeEventListener('keydown', go); };
  }, [needsPress]);
  return needsPress;
}

export const SoundPrompt = () => <div className="tv-sound-prompt"><Icon name="speaker" size={18} /> {tr('Press OK or click for sound')}</div>;
