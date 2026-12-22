const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export type SignalingStatus = 'connecting' | 'waiting' | 'connected' | 'disconnected' | 'error';

function getSignalingUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function createRoomId(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export interface StageConnection {
  close: () => void;
}

/**
 * PC (Stage) receives the video stream sent by the phone over WebRTC P2P.
 */
export function connectAsStage(
  room: string,
  callbacks: {
    onStatus: (status: SignalingStatus) => void;
    onStream: (stream: MediaStream) => void;
    onPeerLeft: () => void;
    onMeta?: (meta: { facingMode?: 'user' | 'environment' }) => void;
  },
): StageConnection {
  let ws: WebSocket | null = null;
  let pc: RTCPeerConnection | null = null;
  let closed = false;

  const cleanupPeer = () => {
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pc = null;
    }
  };

  const ensurePeer = () => {
    cleanupPeer();
    pc = new RTCPeerConnection(RTC_CONFIG);

    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream) {
        callbacks.onStream(stream);
        callbacks.onStatus('connected');
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ice', candidate: event.candidate }));
      }
    };

    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === 'connected') {
        callbacks.onStatus('connected');
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        callbacks.onStatus('waiting');
        callbacks.onPeerLeft();
      }
    };

    return pc;
  };

  callbacks.onStatus('connecting');
  ws = new WebSocket(getSignalingUrl());

  ws.onopen = () => {
    callbacks.onStatus('waiting');
    ws?.send(JSON.stringify({ type: 'join', room, role: 'stage' }));
  };

  ws.onmessage = async (event) => {
    if (closed) return;
    let msg: {
      type: string;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
      facingMode?: 'user' | 'environment';
    };
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'meta') {
      callbacks.onMeta?.({ facingMode: msg.facingMode });
      return;
    }

    if (msg.type === 'peer-joined') {
      callbacks.onStatus('connecting');
      return;
    }

    if (msg.type === 'peer-left') {
      cleanupPeer();
      callbacks.onStatus('waiting');
      callbacks.onPeerLeft();
      return;
    }

    if (msg.type === 'offer' && msg.sdp) {
      const peer = ensurePeer();
      await peer.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      ws?.send(JSON.stringify({ type: 'answer', sdp: answer }));
      return;
    }

    if (msg.type === 'ice' && msg.candidate && pc) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  };

  ws.onerror = () => {
    if (!closed) callbacks.onStatus('error');
  };

  ws.onclose = () => {
    if (!closed) callbacks.onStatus('disconnected');
  };

  return {
    close: () => {
      closed = true;
      cleanupPeer();
      ws?.close();
    },
  };
}

export interface PhoneConnection {
  sendOffer: (stream: MediaStream) => Promise<void>;
  replaceVideoTrack: (track: MediaStreamTrack) => Promise<boolean>;
  sendMeta: (meta: { facingMode: 'user' | 'environment' }) => void;
  close: () => void;
}

/**
 * Phone (Sender) captures camera video and initiates the WebRTC offer to the PC stage.
 */
export function connectAsPhone(
  room: string,
  callbacks: {
    onStatus: (status: SignalingStatus) => void;
    onReadyForOffer: () => void;
  },
): PhoneConnection {
  let ws: WebSocket | null = null;
  let pc: RTCPeerConnection | null = null;
  let activeStream: MediaStream | null = null;
  let peerPresent = false;
  let closed = false;

  const cleanupPeer = () => {
    if (pc) {
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pc = null;
    }
  };

  const sendOffer = async (stream: MediaStream) => {
    activeStream = stream;
    if (!peerPresent || ws?.readyState !== WebSocket.OPEN) {
      callbacks.onStatus('waiting');
      return;
    }

    cleanupPeer();
    pc = new RTCPeerConnection(RTC_CONFIG);

    stream.getTracks().forEach((track) => {
      pc?.addTrack(track, stream);
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ice', candidate: event.candidate }));
      }
    };

    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === 'connected') {
        callbacks.onStatus('connected');
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        callbacks.onStatus('waiting');
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: 'offer', sdp: offer }));
  };

  const replaceVideoTrack = async (track: MediaStreamTrack): Promise<boolean> => {
    if (!pc || pc.connectionState === 'closed') return false;
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(track);
      return true;
    }
    return false;
  };

  callbacks.onStatus('connecting');
  ws = new WebSocket(getSignalingUrl());

  ws.onopen = () => {
    callbacks.onStatus('waiting');
    ws?.send(JSON.stringify({ type: 'join', room, role: 'phone' }));
  };

  ws.onmessage = async (event) => {
    if (closed) return;
    let msg: {
      type: string;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    };
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'peer-joined') {
      peerPresent = true;
      callbacks.onReadyForOffer();
      if (activeStream) {
        await sendOffer(activeStream);
      }
      return;
    }

    if (msg.type === 'peer-left') {
      peerPresent = false;
      cleanupPeer();
      callbacks.onStatus('waiting');
      return;
    }

    if (msg.type === 'answer' && msg.sdp && pc) {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      callbacks.onStatus('connected');
      return;
    }

    if (msg.type === 'ice' && msg.candidate && pc) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  };

  ws.onerror = () => {
    if (!closed) callbacks.onStatus('error');
  };

  ws.onclose = () => {
    if (!closed) callbacks.onStatus('disconnected');
  };

  const sendMeta = (meta: { facingMode: 'user' | 'environment' }) => {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'meta', ...meta }));
    }
  };

  return {
    sendOffer,
    replaceVideoTrack,
    sendMeta,
    close: () => {
      closed = true;
      cleanupPeer();
      ws?.close();
    },
  };
}
