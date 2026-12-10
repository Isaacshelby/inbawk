import { useEffect, useRef, useState } from 'react';
import { useGameSocket } from './hooks/useGameSocket';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { GameOverModal } from './components/GameOverModal';
import { RulesModal } from './components/RulesModal';
import { soundFX } from './utils/sound';

export default function App() {
  const { connected, reconnecting, gameState, errorMessage, clearError, sendMessage } =
    useGameSocket();

  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(false);

  const [initialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase();
  });

  // Track previous state for audio cues
  const prevTrickLenRef = useRef<number>(0);
  const prevPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    if (!gameState) {
      prevTrickLenRef.current = 0;
      prevPhaseRef.current = null;
      return;
    }

    const prevLen = prevTrickLenRef.current;
    const prevPhase = prevPhaseRef.current;

    if (gameState.currentTrick.length > prevLen) {
      if (prevPhase === 'ACE_OF_SPADES_START' && gameState.phase === 'PLAYING') {
        soundFX.playAceStart();
      } else {
        soundFX.playCardSnap();
      }
    }

    if (prevPhase !== 'TRICK_RESOLVED' && gameState.phase === 'TRICK_RESOLVED') {
      if (gameState.lastResolution?.outcome === 'PICKUP') {
        soundFX.playVanish();
      } else if (gameState.lastResolution?.outcome === 'CLEARED') {
        soundFX.playTrickWon();
      }
    }

    if (prevPhase !== 'GAME_OVER' && gameState.phase === 'GAME_OVER') {
      soundFX.playGameOver();
    }

    prevTrickLenRef.current = gameState.currentTrick.length;
    prevPhaseRef.current = gameState.phase;
  }, [gameState]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFX.setMuted(next);
  };

  const inActiveGame = gameState && gameState.phase !== 'LOBBY';

  return (
    <>
      {inActiveGame ? (
        <GameTable
          gameState={gameState}
          muted={muted}
          errorMessage={errorMessage}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          sendMessage={sendMessage}
        />
      ) : (
        <LobbyScreen
          connected={connected}
          reconnecting={reconnecting}
          gameState={gameState}
          initialRoomCode={initialRoomCode}
          errorMessage={errorMessage}
          onClearError={clearError}
          onOpenRules={() => setRulesOpen(true)}
          sendMessage={sendMessage}
        />
      )}

      {gameState && gameState.phase === 'GAME_OVER' && (
        <GameOverModal
          gameState={gameState}
          onPlayAgain={() => sendMessage({ type: 'game:play_again' })}
          onMainMenu={() => sendMessage({ type: 'room:leave' })}
        />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}
