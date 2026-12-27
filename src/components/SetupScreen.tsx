import { useState } from 'react';
import { CURRENCIES } from '../engine';

interface SetupScreenProps {
  onStart: (playerNames: string[], souvenirTarget: number) => void;
}

export function SetupScreen({ onStart }: SetupScreenProps) {
  const [names, setNames] = useState<string[]>(['Player 1', 'Player 2']);
  const [target, setTarget] = useState<number>(6);

  const recommendedTarget = (count: number) =>
    CURRENCIES.suggestedSouvenirsToWin[String(count)] ?? (count <= 2 ? 6 : count <= 4 ? 4 : 3);

  const handleAddPlayer = () => {
    if (names.length >= 6) return;
    const next = [...names, `Player ${names.length + 1}`];
    setNames(next);
    setTarget(recommendedTarget(next.length));
  };

  const handleRemovePlayer = (idx: number) => {
    if (names.length <= 2) return;
    const next = names.filter((_, i) => i !== idx);
    setNames(next);
    setTarget(recommendedTarget(next.length));
  };

  return (
    <div className="setup-wrapper">
      <div className="card setup-card">
        <h1>Passenger list</h1>
        <p className="subtitle">
          London departures · 2–6 players on one device
        </p>

        <div className="setup-section">
          <div className="row-between">
            <strong>Travellers ({names.length}/6)</strong>
            <button
              type="button"
              className="btn-secondary"
              disabled={names.length >= 6}
              onClick={handleAddPlayer}
            >
              + Add Player
            </button>
          </div>

          <div className="player-inputs">
            {names.map((name, idx) => (
              <div key={idx} className="player-input-row">
                <span className="player-dot" style={{background: ["#c93b3b","#2b6cb0","#2f855a","#d69e2e","#6b46c1","#dd6b20"][idx]}}/><input aria-label={`Traveller ${idx+1}`}
                  type="text"
                  value={name}
                  maxLength={20}
                  onChange={(e) => {
                    const copy = [...names];
                    copy[idx] = e.target.value;
                    setNames(copy);
                  }}
                />
                {names.length > 2 && (
                  <button
                    type="button"
                    className="btn-danger-ghost"
                    onClick={() => handleRemovePlayer(idx)}
                    title="Remove player"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="setup-section">
          <label className="row-between">
            <strong>Souvenirs Required to Win</strong>
            <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} Souvenirs {n === recommendedTarget(names.length) ? '(Recommended)' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            Each player starts in London with £400 Sterling. Collect {target} souvenirs from
            principal cities and land exactly back in London to win.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary btn-lg"
          onClick={() => onStart(names.map((n,i)=>n.trim()||`Player ${i+1}`), target)}
        >
          Start Journey
        </button>
      </div>
    </div>
  );
}
