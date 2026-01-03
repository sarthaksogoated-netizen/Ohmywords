
import React, { useState, useEffect, useRef } from 'react';
import { GameState, GameMode, Difficulty, Player, RoundRecord, AudioSettings } from './types';
import { INITIAL_HP, MAX_LIFELINES, BOT_NAMES } from './constants';
import { analyzeWord, getAiMove, getHint, getWordOptions } from './services/geminiService';
import { audio } from './services/audioService';

// UI Components
import Lobby from './components/Lobby';
import Setup from './components/Setup';
import Arena from './components/Arena';
import BattleReveal from './components/BattleReveal';
import GameOver from './components/GameOver';

const App: React.FC = () => {
  const [audioSettings, setAudioSettings] = useState<AudioSettings>({
    bgmEnabled: true,
    sfxEnabled: true
  });

  const [gameState, setGameState] = useState<GameState>({
    status: 'LOBBY',
    mode: GameMode.AI,
    difficulty: Difficulty.MEDIUM,
    players: [],
    currentPlayerIndex: 0,
    round: 1,
    turnWords: {},
    usedWords: [],
    history: [],
  });

  const [isLoading, setIsLoading] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [options, setOptions] = useState<string[] | null>(null);
  const resolutionInProgress = useRef(false);

  useEffect(() => {
    audio.toggleBGM(audioSettings.bgmEnabled);
    audio.toggleSFX(audioSettings.sfxEnabled);
    if (audioSettings.bgmEnabled && gameState.status === 'PLAYING') {
      audio.playBGM('low');
    } else if (audioSettings.bgmEnabled && gameState.status === 'REVEALING') {
      audio.playBGM('high');
    }
  }, [audioSettings, gameState.status]);

  useEffect(() => {
    const isBotTurn = gameState.mode === GameMode.AI && gameState.currentPlayerIndex === 1;
    if (gameState.status === 'PLAYING' && isBotTurn && !gameState.turnWords['p2'] && !isLoading) {
      const timer = setTimeout(() => { handleAiSubmission(); }, 1500);
      return () => clearTimeout(timer);
    }
  }, [gameState.status, gameState.currentPlayerIndex, gameState.turnWords, gameState.mode, isLoading]);

  const handleRoundResolution = async (finalWords: Record<string, string>) => {
    if (resolutionInProgress.current) return;
    resolutionInProgress.current = true;
    setIsLoading(true);
    setGameState(prev => ({ ...prev, status: 'REVEALING' }));
    
    try {
      const [res1, res2] = await Promise.all([analyzeWord(finalWords['p1']), analyzeWord(finalWords['p2'])]);
      let winnerId: string | undefined = undefined;
      let damage = 0;
      const r1 = res1.valid ? res1.rarity : -1;
      const r2 = res2.valid ? res2.rarity : -1;

      if (r1 > r2) {
        winnerId = 'p1';
        damage = r1 === -1 ? 0 : Math.floor((r1 - Math.max(0, r2)) / 1.5) + 10;
      } else if (r2 > r1) {
        winnerId = 'p2';
        damage = r2 === -1 ? 0 : Math.floor((r2 - Math.max(0, r1)) / 1.5) + 10;
      }

      const newRecord: RoundRecord = { round: gameState.round, p1Word: finalWords['p1'], p2Word: finalWords['p2'], winnerId, damage };
      setGameState(prev => {
        const updatedPlayers = prev.players.map(p => (winnerId && p.id !== winnerId) ? { ...p, hp: Math.max(0, p.hp - damage) } : p);
        return { ...prev, players: updatedPlayers, history: [...prev.history, newRecord], lastResult: { player1: res1, player2: res2, winnerId, damage } };
      });
    } catch (err) {
      setGameState(prev => ({ ...prev, status: 'PLAYING', turnWords: {}, currentPlayerIndex: Math.random() < 0.5 ? 0 : 1 }));
    } finally {
      setIsLoading(false);
      resolutionInProgress.current = false;
    }
  };

  const handleAiSubmission = async () => {
    setIsLoading(true);
    try {
      let aiWord = "";
      let attempts = 0;
      do {
        aiWord = await getAiMove(gameState.difficulty);
        attempts++;
      } while (gameState.usedWords.includes(aiWord.toLowerCase()) && attempts < 5);

      const normalizedWord = aiWord.toLowerCase().trim();
      const updatedWords = { ...gameState.turnWords, p2: normalizedWord };
      setGameState(prev => ({ ...prev, turnWords: updatedWords, usedWords: [...prev.usedWords, normalizedWord], currentPlayerIndex: 0 }));
      if (Object.keys(updatedWords).length === 2) handleRoundResolution(updatedWords);
    } catch (err) {
      const fallback = 'lexicon';
      const updatedWords = { ...gameState.turnWords, p2: fallback };
      setGameState(prev => ({ ...prev, turnWords: updatedWords, usedWords: [...prev.usedWords, fallback], currentPlayerIndex: 0 }));
      if (Object.keys(updatedWords).length === 2) handleRoundResolution(updatedWords);
    } finally {
      setIsLoading(false);
    }
  };

  const submitWord = async (word: string) => {
    const normalizedWord = word.toLowerCase().trim();
    if (gameState.usedWords.includes(normalizedWord)) {
      audio.playSFX('invalid');
      return;
    }
    audio.playSFX('submit');
    setHintText(null);
    setOptions(null);
    const currentPlayerId = gameState.players[gameState.currentPlayerIndex].id;
    const updatedWords = { ...gameState.turnWords, [currentPlayerId]: normalizedWord };
    const nextIndex = (gameState.currentPlayerIndex + 1) % 2;
    setGameState(prev => ({ ...prev, turnWords: updatedWords, usedWords: [...prev.usedWords, normalizedWord], currentPlayerIndex: nextIndex }));
    if (Object.keys(updatedWords).length === 2) handleRoundResolution(updatedWords);
  };

  const startGame = (mode: GameMode, p1Name: string, difficulty: Difficulty, p2Name?: string) => {
    resolutionInProgress.current = false;
    const p1: Player = { id: 'p1', name: p1Name || 'P1', hp: INITIAL_HP, maxHp: INITIAL_HP, lifeLines: { ...MAX_LIFELINES } };
    const p2: Player = { id: 'p2', name: mode === GameMode.AI ? BOT_NAMES[difficulty] : (p2Name || 'P2'), hp: INITIAL_HP, maxHp: INITIAL_HP, lifeLines: { ...MAX_LIFELINES } };
    setGameState({ status: 'PLAYING', mode, difficulty, players: [p1, p2], currentPlayerIndex: Math.random() < 0.5 ? 0 : 1, round: 1, turnWords: {}, usedWords: [], history: [] });
  };

  const nextRound = () => {
    resolutionInProgress.current = false;
    setGameState(prev => {
      if (prev.players.some(p => p.hp <= 0)) return { ...prev, status: 'FINISHED' };
      return { ...prev, status: 'PLAYING', round: prev.round + 1, currentPlayerIndex: Math.random() < 0.5 ? 0 : 1, turnWords: {}, lastResult: undefined };
    });
  };

  return (
    <div className="min-h-screen text-white flex flex-col items-center justify-center relative overflow-hidden transition-colors duration-1000">
      <div className="absolute inset-0 z-0 bg-gradient-to-br from-[#0f172a] via-[#1e1b4b] to-[#0f172a]"></div>
      <main className="relative z-10 w-full flex flex-col items-center min-h-screen">
        {gameState.status === 'LOBBY' && <Lobby onNext={(mode) => setGameState(prev => ({ ...prev, status: 'SETUP', mode }))} audioSettings={audioSettings} setAudioSettings={setAudioSettings} />}
        {gameState.status === 'SETUP' && <Setup mode={gameState.mode} onBack={() => setGameState(prev => ({ ...prev, status: 'LOBBY' }))} onStart={startGame} />}
        {gameState.status === 'PLAYING' && <Arena state={gameState} onSubmit={submitWord} onExit={() => setGameState(prev => ({ ...prev, status: 'LOBBY' }))} isLoading={isLoading} hint={hintText} options={options} onUseHint={async () => { setIsLoading(true); const hint = await getHint(); setHintText(hint); setGameState(prev => ({ ...prev, players: prev.players.map((p, idx) => idx === prev.currentPlayerIndex ? { ...p, lifeLines: { ...p.lifeLines, hint: p.lifeLines.hint - 1 } } : p) })); setIsLoading(false); }} onUseOptions={async () => { setIsLoading(true); const wordOptions = await getWordOptions(); setOptions(wordOptions); setGameState(prev => ({ ...prev, players: prev.players.map((p, idx) => idx === prev.currentPlayerIndex ? { ...p, lifeLines: { ...p.lifeLines, options: p.lifeLines.options - 1 } } : p) })); setIsLoading(false); }} audioSettings={audioSettings} setAudioSettings={setAudioSettings} />}
        {gameState.status === 'REVEALING' && gameState.lastResult && <BattleReveal key={gameState.round} result={gameState.lastResult} players={gameState.players} onNext={nextRound} onExit={() => setGameState(prev => ({ ...prev, status: 'LOBBY' }))} />}
        {gameState.status === 'FINISHED' && <GameOver players={gameState.players} mode={gameState.mode} difficulty={gameState.difficulty} onReset={() => setGameState(prev => ({ ...prev, status: 'LOBBY' }))} />}
      </main>
    </div>
  );
};

export default App;
