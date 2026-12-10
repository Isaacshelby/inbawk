import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientGameState, ClientMessage, ServerMessage } from '../shared/types';

const SESSION_ROOM_KEY = 'royal_spades_room';
const SESSION_TOKEN_KEY = 'royal_spades_token';

export interface SocketConnectionState {
  connected: boolean;
  reconnecting: boolean;
  gameState: ClientGameState | null;
  errorMessage: string | null;
  clearError: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

export function useGameSocket(): SocketConnectionState {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);

  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) {
        ws.close();
        return;
      }
      setConnected(true);
      setReconnecting(false);
      reconnectAttemptRef.current = 0;

      // Attempt session restoration if this tab was in a room
      const savedRoom = sessionStorage.getItem(SESSION_ROOM_KEY);
      const savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
      if (savedRoom && savedToken) {
        ws.send(
          JSON.stringify({
            type: 'room:reconnect',
            roomCode: savedRoom,
            playerToken: savedToken,
          } satisfies ClientMessage)
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerMessage;
        switch (msg.type) {
          case 'session:assigned':
            sessionStorage.setItem(SESSION_ROOM_KEY, msg.roomCode);
            sessionStorage.setItem(SESSION_TOKEN_KEY, msg.playerToken);
            break;
          case 'state:sync':
            setGameState(msg.state);
            setErrorMessage(null);
            break;
          case 'room:left':
            sessionStorage.removeItem(SESSION_ROOM_KEY);
            sessionStorage.removeItem(SESSION_TOKEN_KEY);
            setGameState(null);
            break;
          case 'error':
            setErrorMessage(msg.message);
            break;
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      setConnected(false);
      if (unmountedRef.current) return;

      setReconnecting(true);
      const delay = Math.min(4000, 500 * Math.pow(2, reconnectAttemptRef.current));
      reconnectAttemptRef.current += 1;

      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorMessage('Connection lost — reconnecting to table...');
      return;
    }

    if (msg.type === 'room:join') {
      const savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY) ?? undefined;
      const savedRoom = sessionStorage.getItem(SESSION_ROOM_KEY);
      const payload: ClientMessage =
        savedRoom === msg.roomCode.toUpperCase() && savedToken
          ? { ...msg, playerToken: savedToken }
          : msg;
      ws.send(JSON.stringify(payload));
      return;
    }

    ws.send(JSON.stringify(msg));
  }, []);

  return {
    connected,
    reconnecting,
    gameState,
    errorMessage,
    clearError,
    sendMessage,
  };
}
