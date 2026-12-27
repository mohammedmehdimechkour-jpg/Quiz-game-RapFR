import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import {
  buildPeerId,
  buildRoomShareUrl,
  ClientToHostMessage,
  generateRoomCode,
  HostToClientMessage,
  normalizeRoomCode,
  SalonAvatarIconId,
} from '../game/salonProtocol';

export type HostPeerStatus = 'initializing' | 'open' | 'disconnected' | 'error';

export interface SalonPeerConnection {
  readonly open: boolean;
  send: (msg: HostToClientMessage) => void;
  close: () => void;
}

const PEER_OPTIONS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
    ],
  },
};

function wrapPeerDataConnection(conn: DataConnection): SalonPeerConnection {
  return {
    get open() {
      return conn.open;
    },
    send(msg: HostToClientMessage) {
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // Ignore send errors on closing channel
        }
        return;
      }
      conn.once('open', () => {
        try {
          conn.send(msg);
        } catch {
          // Ignore
        }
      });
    },
    close() {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    },
  };
}

type LocalEnvelope =
  | {
      direction: 'c2h';
      clientId: string;
      payload: ClientToHostMessage | { type: '__leave__' };
    }
  | {
      direction: 'h2c';
      targetClientId: string;
      payload: HostToClientMessage;
    };

interface UseSalonHostPeerOptions {
  onMessage: (
    conn: SalonPeerConnection,
    msg: ClientToHostMessage,
    bindPlayer: (playerId: string) => void
  ) => void;
  onPlayerDisconnected: (playerId: string) => void;
}

export function useSalonHostPeer({
  onMessage,
  onPlayerDisconnected,
}: UseSalonHostPeerOptions) {
  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode());
  const [status, setStatus] = useState<HostPeerStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attemptNonce, setAttemptNonce] = useState(0);

  const peerRef = useRef<Peer | null>(null);
  const playerConnsRef = useRef<Map<string, SalonPeerConnection>>(new Map());
  const connToPlayerRef = useRef<Map<SalonPeerConnection, string>>(new Map());

  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onDiscRef = useRef(onPlayerDisconnected);
  onDiscRef.current = onPlayerDisconnected;

  useEffect(() => {
    let cancelled = false;
    setStatus('initializing');
    setErrorMessage(null);

    const peerId = buildPeerId(roomCode);
    const peer = new Peer(peerId, PEER_OPTIONS);
    peerRef.current = peer;

    // Helper to bind a playerId to a connection (WebRTC or same-browser BroadcastChannel)
    const createBindHelper = (wrappedConn: SalonPeerConnection) => {
      return (playerId: string) => {
        const previous = playerConnsRef.current.get(playerId);
        if (previous && previous !== wrappedConn) {
          connToPlayerRef.current.delete(previous);
          previous.close();
        }
        playerConnsRef.current.set(playerId, wrappedConn);
        connToPlayerRef.current.set(wrappedConn, playerId);
      };
    };

    const handleConnectionDrop = (wrappedConn: SalonPeerConnection) => {
      const boundPlayerId = connToPlayerRef.current.get(wrappedConn);
      if (!boundPlayerId) return;
      connToPlayerRef.current.delete(wrappedConn);
      if (playerConnsRef.current.get(boundPlayerId) === wrappedConn) {
        playerConnsRef.current.delete(boundPlayerId);
        onDiscRef.current(boundPlayerId);
      }
    };

    // 1. Primary Cross-Device Transport: PeerJS WebRTC
    peer.on('open', () => {
      if (cancelled) return;
      setStatus('open');
      setErrorMessage(null);
    });

    peer.on('connection', (conn) => {
      if (cancelled) return;
      const wrapped = wrapPeerDataConnection(conn);
      const bindPlayer = createBindHelper(wrapped);

      conn.on('data', (raw) => {
        if (cancelled) return;
        if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
        const msg = raw as ClientToHostMessage;
        if (msg.type === 'player:ping') return;
        onMessageRef.current(wrapped, msg, bindPlayer);
      });

      const onDrop = () => handleConnectionDrop(wrapped);
      conn.on('close', onDrop);
      conn.on('error', onDrop);
    });

    peer.on('disconnected', () => {
      if (cancelled) return;
      setStatus('disconnected');
      try {
        peer.reconnect();
      } catch {
        // User can also retry manually
      }
    });

    peer.on('error', (err) => {
      if (cancelled) return;
      const errType = (err as { type?: string })?.type;
      if (errType === 'unavailable-id') {
        setRoomCode(generateRoomCode());
        return;
      }
      setStatus('error');
      setErrorMessage(
        errType === 'network' || errType === 'server-error'
          ? 'Connexion au serveur de signalisation interrompue. Clique sur Reconnecter.'
          : 'Impossible d’ouvrir le salon réseau. Vérifie ta connexion.'
      );
    });

    // 2. Same-Browser Local Tab Bridge (BroadcastChannel) for seamless 2-tab preview/testing
    let localChannel: BroadcastChannel | null = null;
    const localClientConns = new Map<string, SalonPeerConnection>();
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        localChannel = new BroadcastChannel(peerId);
        localChannel.onmessage = (event: MessageEvent<LocalEnvelope>) => {
          if (cancelled || !localChannel) return;
          const env = event.data;
          if (!env || env.direction !== 'c2h' || !env.clientId) return;

          let localConn = localClientConns.get(env.clientId);
          if (!localConn) {
            let isOpen = true;
            const channelRef = localChannel;
            const targetId = env.clientId;
            localConn = {
              get open() {
                return isOpen;
              },
              send(msg: HostToClientMessage) {
                if (!isOpen) return;
                try {
                  channelRef.postMessage({
                    direction: 'h2c',
                    targetClientId: targetId,
                    payload: msg,
                  } satisfies LocalEnvelope);
                } catch {
                  // Ignore closed channel
                }
              },
              close() {
                isOpen = false;
              },
            };
            localClientConns.set(env.clientId, localConn);
          }

          if (env.payload.type === '__leave__') {
            localClientConns.delete(env.clientId);
            handleConnectionDrop(localConn);
            return;
          }

          if (env.payload.type === 'player:ping') return;

          onMessageRef.current(
            localConn,
            env.payload,
            createBindHelper(localConn)
          );
        };
      } catch {
        localChannel = null;
      }
    }

    return () => {
      cancelled = true;
      for (const conn of playerConnsRef.current.values()) {
        conn.close();
      }
      playerConnsRef.current.clear();
      connToPlayerRef.current.clear();
      localClientConns.clear();
      if (localChannel) {
        try {
          localChannel.close();
        } catch {
          // Ignore
        }
      }
      try {
        peer.destroy();
      } catch {
        // Ignore cleanup errors
      }
      peerRef.current = null;
    };
  }, [roomCode, attemptNonce]);

  const sendToConnection = useCallback(
    (conn: SalonPeerConnection, msg: HostToClientMessage) => {
      conn.send(msg);
    },
    []
  );

  const sendToPlayer = useCallback(
    (playerId: string, msg: HostToClientMessage) => {
      const conn = playerConnsRef.current.get(playerId);
      if (conn) {
        conn.send(msg);
      }
    },
    []
  );

  const broadcast = useCallback((msg: HostToClientMessage) => {
    for (const conn of playerConnsRef.current.values()) {
      conn.send(msg);
    }
  }, []);

  const reconnectHost = useCallback(() => {
    const peer = peerRef.current;
    if (peer && !peer.destroyed && peer.disconnected) {
      setStatus('initializing');
      peer.reconnect();
    } else {
      setAttemptNonce((n) => n + 1);
    }
  }, []);

  const regenerateRoom = useCallback(() => {
    setRoomCode(generateRoomCode());
  }, []);

  return {
    roomCode,
    shareUrl: buildRoomShareUrl(roomCode),
    status,
    errorMessage,
    sendToConnection,
    sendToPlayer,
    broadcast,
    reconnectHost,
    regenerateRoom,
  };
}

export type ClientPeerStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

const PLAYER_ID_STORAGE_KEY = 'quiz_game_salon_player_id_v1';

export function getOrCreateClientPlayerId(): string {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return `p_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  }
  try {
    const existing = window.sessionStorage.getItem(PLAYER_ID_STORAGE_KEY);
    if (existing) return existing;
    const created = `p_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    window.sessionStorage.setItem(PLAYER_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `p_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  }
}

export interface ClientJoinProfile {
  roomCode: string;
  name: string;
  colorId: string;
  avatarId: SalonAvatarIconId;
}

export function useSalonClientPeer(
  onMessage: (msg: HostToClientMessage) => void
) {
  const [status, setStatus] = useState<ClientPeerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [playerId] = useState<string>(() => getOrCreateClientPlayerId());

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const localChannelRef = useRef<BroadcastChannel | null>(null);
  const activeTransportRef = useRef<'none' | 'webrtc' | 'local'>('none');
  const pingIntervalRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const lastProfileRef = useRef<ClientJoinProfile | null>(null);

  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const cleanup = useCallback(() => {
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
    if (localChannelRef.current) {
      try {
        if (activeTransportRef.current === 'local') {
          localChannelRef.current.postMessage({
            direction: 'c2h',
            clientId: playerId,
            payload: { type: '__leave__' },
          } satisfies LocalEnvelope);
        }
        localChannelRef.current.close();
      } catch {
        // Ignore
      }
      localChannelRef.current = null;
    }
    if (connRef.current) {
      try {
        connRef.current.close();
      } catch {
        // Ignore
      }
      connRef.current = null;
    }
    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // Ignore
      }
      peerRef.current = null;
    }
    activeTransportRef.current = 'none';
  }, [playerId]);

  useEffect(() => {
    const onUnload = () => {
      if (localChannelRef.current && activeTransportRef.current === 'local') {
        try {
          localChannelRef.current.postMessage({
            direction: 'c2h',
            clientId: playerId,
            payload: { type: '__leave__' },
          } satisfies LocalEnvelope);
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      cleanup();
    };
  }, [cleanup, playerId]);

  const send = useCallback(
    (msg: ClientToHostMessage) => {
      if (activeTransportRef.current === 'local' && localChannelRef.current) {
        try {
          localChannelRef.current.postMessage({
            direction: 'c2h',
            clientId: playerId,
            payload: msg,
          } satisfies LocalEnvelope);
        } catch {
          // Ignore
        }
        return;
      }

      const conn = connRef.current;
      if (conn && conn.open) {
        try {
          conn.send(msg);
        } catch {
          // Ignore
        }
      }
    },
    [playerId]
  );

  const connect = useCallback(
    (profile: ClientJoinProfile) => {
      cleanup();
      const normalizedCode = normalizeRoomCode(profile.roomCode);
      if (normalizedCode.length !== 4) {
        setStatus('error');
        setErrorMessage('Entre un code de salle valide à 4 caractères.');
        return;
      }

      lastProfileRef.current = { ...profile, roomCode: normalizedCode };
      setStatus('connecting');
      setErrorMessage(null);

      const hostId = buildPeerId(normalizedCode);
      const joinPayload: ClientToHostMessage = {
        type: 'player:join',
        playerId,
        name: profile.name,
        colorId: profile.colorId,
        avatarId: profile.avatarId,
      };

      const clearConnectTimeout = () => {
        if (connectTimeoutRef.current !== null) {
          window.clearTimeout(connectTimeoutRef.current);
          connectTimeoutRef.current = null;
        }
      };

      const handleIncomingHostMsg = (
        msg: HostToClientMessage,
        source: 'webrtc' | 'local'
      ) => {
        if (
          activeTransportRef.current !== 'none' &&
          activeTransportRef.current !== source
        ) {
          return;
        }
        if (activeTransportRef.current === 'none') {
          activeTransportRef.current = source;
          clearConnectTimeout();
          setStatus('connected');
          setErrorMessage(null);

          // Close the unused alternate transport cleanly
          if (source === 'local') {
            if (connRef.current) {
              try {
                connRef.current.close();
              } catch {
                // Ignore
              }
              connRef.current = null;
            }
            if (peerRef.current) {
              try {
                peerRef.current.destroy();
              } catch {
                // Ignore
              }
              peerRef.current = null;
            }
          } else if (source === 'webrtc' && localChannelRef.current) {
            try {
              localChannelRef.current.close();
            } catch {
              // Ignore
            }
            localChannelRef.current = null;
          }
        }

        if (msg.type === 'host:error') {
          setStatus('error');
          setErrorMessage(msg.message);
          return;
        }
        if (msg.type === 'host:room_closed') {
          setStatus('disconnected');
          setErrorMessage(msg.reason);
          return;
        }
        onMessageRef.current(msg);
      };

      connectTimeoutRef.current = window.setTimeout(() => {
        if (activeTransportRef.current !== 'none') return;
        cleanup();
        setStatus('error');
        setErrorMessage(
          `Salon « ${normalizedCode} » introuvable ou hors ligne. Vérifie le code sur l’écran principal.`
        );
      }, 15000);

      // 1. Same-Browser Local Tab Bridge (instant if Host is open in another tab of this browser)
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel(hostId);
          localChannelRef.current = channel;
          channel.onmessage = (event: MessageEvent<LocalEnvelope>) => {
            const env = event.data;
            if (
              !env ||
              env.direction !== 'h2c' ||
              env.targetClientId !== playerId
            ) {
              return;
            }
            handleIncomingHostMsg(env.payload, 'local');
          };
          channel.postMessage({
            direction: 'c2h',
            clientId: playerId,
            payload: joinPayload,
          } satisfies LocalEnvelope);
        } catch {
          localChannelRef.current = null;
        }
      }

      // 2. Primary Cross-Device WebRTC (PeerJS)
      const peer = new Peer(PEER_OPTIONS);
      peerRef.current = peer;

      peer.on('open', () => {
        if (activeTransportRef.current === 'local') return;
        const conn = peer.connect(hostId, {
          reliable: true,
          serialization: 'json',
        });
        connRef.current = conn;

        let welcomed = false;

        const sendJoin = () => {
          if (!conn.open || activeTransportRef.current === 'local') return;
          try {
            conn.send(joinPayload);
          } catch {
            // Ignore
          }
        };

        conn.on('open', () => {
          if (activeTransportRef.current === 'local') {
            conn.close();
            return;
          }
          clearConnectTimeout();
          setStatus('connected');
          setErrorMessage(null);
          sendJoin();

          window.setTimeout(() => {
            if (!welcomed && conn.open && activeTransportRef.current !== 'local') {
              sendJoin();
            }
          }, 1200);

          pingIntervalRef.current = window.setInterval(() => {
            if (conn.open && activeTransportRef.current === 'webrtc') {
              try {
                conn.send({ type: 'player:ping' } satisfies ClientToHostMessage);
              } catch {
                // Ignore
              }
            }
          }, 5000);
        });

        conn.on('data', (raw) => {
          if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
          const msg = raw as HostToClientMessage;
          if (msg.type === 'host:welcome' || msg.type === 'host:error' || msg.type === 'host:room_closed') {
            welcomed = true;
          }
          handleIncomingHostMsg(msg, 'webrtc');
        });

        conn.on('close', () => {
          if (activeTransportRef.current !== 'webrtc') return;
          if (pingIntervalRef.current !== null) {
            window.clearInterval(pingIntervalRef.current);
            pingIntervalRef.current = null;
          }
          setStatus((prev) =>
            prev === 'error' || prev === 'idle' ? prev : 'disconnected'
          );
          setErrorMessage(
            (prev) =>
              prev ||
              'Connexion perdue avec l’écran principal. Tu peux te reconnecter.'
          );
        });

        conn.on('error', () => {
          if (activeTransportRef.current !== 'webrtc') return;
          setStatus('error');
          setErrorMessage('Erreur de connexion WebRTC avec le salon.');
        });
      });

      peer.on('error', (err) => {
        if (activeTransportRef.current === 'local') return;
        clearConnectTimeout();
        const errType = (err as { type?: string })?.type;
        setStatus('error');
        if (errType === 'peer-unavailable') {
          setErrorMessage(
            `Aucun salon trouvé pour le code « ${normalizedCode} ». Vérifie les 4 caractères.`
          );
        } else {
          setErrorMessage(
            'Impossible de joindre le salon. Vérifie ta connexion Internet.'
          );
        }
      });
    },
    [cleanup, playerId]
  );

  const reconnect = useCallback(() => {
    if (lastProfileRef.current) {
      connect(lastProfileRef.current);
    }
  }, [connect]);

  const disconnect = useCallback(() => {
    cleanup();
    setStatus('idle');
    setErrorMessage(null);
  }, [cleanup]);

  return {
    playerId,
    status,
    errorMessage,
    connect,
    reconnect,
    disconnect,
    send,
  };
}
