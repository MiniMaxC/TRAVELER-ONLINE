import { useState } from 'react';
import {
  CITIES,
  applyAction,
  createInitialGameState,
  getPlayerLiquidSterling,
} from './engine';
import type { GameAction, GameState } from './engine';
import { ActionPanel } from './components/ActionPanel';
import { BoardView } from './components/BoardView';
import { CardModal } from './components/CardModal';
import { ReferenceModal } from './components/ReferenceModal';
import { SetupScreen } from './components/SetupScreen';
import { TradeModal } from './components/TradeModal';

import { Lounge, Die, sound } from './Lounge';

const key='traveler.save.v1';
function restore():GameState|null{
  try {
    const data=JSON.parse(localStorage.getItem(key)||'null');
    return data?.players?.[data.turnOrder[data.activePlayerIndex]] ? data : null;
  } catch { return null }
}
export default function App() {
  const [saved,save]=useState(restore);
  const [state,set]=useState<GameState|null>(null);
  const [setup,prepare]=useState(false);
  const [speed,pace]=useState(matchMedia('(prefers-reduced-motion: reduce)').matches?0:1);
  const [privacy,shield]=useState(false);
  const [route,preview]=useState<string|null>(null);
  const [pass,handoff]=useState(false);
  const [roll,show]=useState(0);
  const [warning,warn]=useState(false);
  const [busy,lock]=useState(false);
  function commit(next:GameState){
    save(next); set(next);
    try{localStorage.setItem(key,JSON.stringify(next))}catch{warn(true)}
  }
  function dispatch(a:GameAction){
    if(!state||busy)return;
    if((a.type==='BUY_TICKET'||a.type==='BUY_SOUVENIR')&&!confirm(a.type==='BUY_TICKET'?'Purchase a ticket to '+CITIES[a.toCityId].name+'?':'Buy this souvenir for £60 equivalent?'))return;
    const next=applyAction(state,a);
    if(a.type==='DISMISS_CARD_MODAL'&&state.activeCardModal?.markerTicket){
      setSelectedCityId(next.players[next.turnOrder[next.activePlayerIndex]].currentCityId);
      if(speed){lock(true);setTimeout(()=>lock(false),1100*speed)}
    }
    preview(null);
    if(a.type==='ROLL_PERIMETER'||a.type==='ROLL_TRANSIT'){
      sound('dice');
      if(speed){
        lock(true);show(a.roll);
        setTimeout(()=>{show(0);commit(next);setTimeout(()=>lock(false),1100*speed)},950*speed);
        return
      }
    }
    if(next.activePlayerIndex!==state.activePlayerIndex){
      handoff(privacy&&!next.winnerId);setSelectedCityId(null);
    }
    if(a.type.startsWith('BUY'))sound('coin');
    commit(next)
  }
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [showTrade, setShowTrade] = useState(false);
  const [showReference, setShowReference] = useState(false);

  const tools=<Lounge {...{speed,pace,privacy,shield,busy}}/>;
  if(!state)return <main className="lobby">{tools}
    {setup?<><button className="back" onClick={()=>prepare(false)}>← Menu</button>
    <SetupScreen onStart={(names,target)=>{
      if(saved&&!saved.winnerId&&!confirm('Replace your saved journey?'))return;
      commit(createInitialGameState(names,target));prepare(false);setSelectedCityId('london');
    }}/></>:<section className="title">
      <div className="wings">━━ ✦ ━━</div>
      <h1>TRAVELER</h1><b>ONLINE</b>
      <p>Collect souvenirs around the world.<br/>Race home to London.</p>
      {saved&&<button className="gold" onClick={()=>{setSelectedCityId(null);set(saved)}}>Resume · Turn {saved.turnNumber}</button>}
      <button className={saved?'':'gold'} onClick={()=>prepare(true)}>New journey　 →</button>
      <small>LOCAL PLAY　 /　 2–6 TRAVELLERS</small>
    </section>}
  </main>;
  const activeId = state.turnOrder[state.activePlayerIndex];
  const winner = state.winnerId ? state.players[state.winnerId] : null;

  return (
    <div className="app-shell" style={{'--pace':speed+'s'} as React.CSSProperties}>
    {tools}
    {warning&&<div role="alert">Browser storage unavailable. This game is in memory only.</div>}
    {roll>0&&<Die value={roll}/>}
    {pass&&<div className="veil"><button className="gold" onClick={()=>handoff(false)}>Pass to {state.players[activeId].name} · Reveal turn</button></div>}
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1>TRAVELER · ONLINE</h1>
          <span className="badge">
            Turn {state.turnNumber} · Goal: {state.requiredSouvenirsToWin} Souvenirs → London
          </span>
        </div>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy} onClick={()=>{preview(null);set(null);setShowTrade(false);setShowReference(false)}}>Menu
        </button>
      </header>

      {winner && (
        <div className="winner-banner">
          ✦ <strong>{winner.name} wins!</strong> · {winner.souvenirs.length} souvenirs · £{getPlayerLiquidSterling(winner)} · {state.turnNumber} turns
        </div>
      )}

      {/* Scoreboard Strip */}
      <div className="scoreboard">
        {state.turnOrder.map((pid) => {
          const p = state.players[pid];
          const isActive = pid === activeId && !winner;
          return (
            <div
              key={pid}
              className={`score-pill ${isActive ? 'score-pill-active' : ''} ${
                p.mode === 'BANKRUPT' ? 'score-pill-bankrupt' : ''
              }`}
            >
              <span className="player-dot" style={{ background: p.color }} />
              <div>
                <strong>{p.name}</strong>
                <div className="hint">
                  {p.mode === 'BANKRUPT'
                    ? 'BANKRUPT'
                    : `${CITIES[p.currentCityId]?.name.split(' (')[0]} · ◆ ${p.souvenirs.length}/${
                        state.requiredSouvenirsToWin
                      } · £${getPlayerLiquidSterling(p)}`}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Two-Column Table Layout */}
      <div className="table-layout" style={{pointerEvents:busy?"none":"auto"}}>
        <div className="board-column">
          <BoardView route={route} speed={speed}
            state={state}
            selectedCityId={selectedCityId}
            onSelectCity={(cid) => {setSelectedCityId(cid);setShowReference(true)}}
          />

          <div className="card log-card">
            <details open><summary>Travel journal · Turn {state.turnNumber}</summary>
            <div className="log-list">
              {[...state.log].reverse().slice(0, 18).map((entry, idx) => (
                <div key={idx} className="log-entry">
                  {entry}
                </div>
              ))}
            </div></details>
          </div>
        </div>

        <div className="controls-column">
          {!winner&&<ActionPanel preview={preview} key={activeId}
            state={state}
            dispatch={(a) => dispatch(a)}
            onOpenTrade={() => setShowTrade(true)}
            onOpenReference={() => {setSelectedCityId(null);setShowReference(true)}}
          />}
        </div>
      </div>

      {!busy && state.activeCardModal && (
        <CardModal
          modal={state.activeCardModal}
          onDismiss={() => dispatch({ type: 'DISMISS_CARD_MODAL' })}
        />
      )}

      {showTrade && (
        <TradeModal
          state={state}
          onClose={() => setShowTrade(false)}
          onExecuteTrade={(offer) => dispatch({ type: 'EXECUTE_TRADE', offer })}
        />
      )}

      {showReference && (
        <ReferenceModal
          initialCityId={selectedCityId ?? state.players[activeId].currentCityId}
          onClose={() => setShowReference(false)}
        />
      )}
    </div>
  );
}
