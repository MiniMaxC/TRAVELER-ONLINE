import {useState,useRef,useLayoutEffect} from 'react';
import { CITIES, CURRENCIES, PERIMETER, ROUTES, findRoute, getOrderedMarkers } from '../engine';
import type { GameState, PlayerState } from '../engine';

interface BoardViewProps {
  route:string|null;
  speed:number;
  state: GameState;
  selectedCityId: string | null;
  onSelectCity: (cityId: string) => void;
}

/**
 * Computes (x, y, width, height) for each of the 32 perimeter spaces arranged clockwise
 * around a 1200x760 SVG frame:
 * - 10 columns across top/bottom (indices 7..16 top, 23..31 + 0 bottom)
 * - 8 rows tall (indices 0..7 left column going UP, 16..23 right column going DOWN)
 */
function getPerimeterRect(index: number): { x: number; y: number; w: number; h: number } {
  const cellW = 120;
  const cellH = 95;
  // Left edge bottom-to-top: 0 (bottom-left) -> 7 (top-left)
  if (index >= 0 && index <= 7) {
    return { x: 0, y: (7 - index) * cellH, w: cellW, h: cellH };
  }
  // Top edge left-to-right: 8..16 (16 = top-right)
  if (index >= 8 && index <= 16) {
    return { x: (index - 7) * cellW, y: 0, w: cellW, h: cellH };
  }
  // Right edge top-to-bottom: 17..23 (23 = bottom-right)
  if (index >= 17 && index <= 23) {
    return { x: 9 * cellW, y: (index - 16) * cellH, w: cellW, h: cellH };
  }
  // Bottom edge right-to-left: 24..31
  const col = 8 - (index - 24);
  return { x: col * cellW, y: 7 * cellH, w: cellW, h: cellH };
}

function getSpaceColor(type: string): string {
  switch (type) {
    case 'BANK':
      return '#f8d7da';
    case 'THOMAS_COOK':
      return '#fde2c4';
    case 'BUREAU_DE_CHANGE':
      return '#d6eaf8';
    case 'TICKET_OFFICE':
      return '#e8f5e9';
    case 'LUCK':
      return '#fff3b0';
    case 'CASINO':
      return '#d5f5e3';
    case 'CUSTOMS_DUTY':
    case 'CUSTOMS_CONFISCATE':
    case 'HOTEL_BILL':
      return '#fadbd8';
    case 'QUARANTINE':
    case 'HOSPITAL':
    case 'PAPERS_NOT_IN_ORDER':
      return '#f5cba7';
    case 'SHORTCUT':
      return '#e8daef';
    default:
      return '#f4f1ea';
  }
}

// Hand-aligned pins in atlas coordinates, independent of the rules data.
const atlas:Record<string,number[]> = {
 "archangel": [
  314,
  155
 ],
 "arica": [
  179,
  287
 ],
 "ascension_island": [
  246,
  274
 ],
 "bahamas": [
  179,
  226
 ],
 "berlin": [
  282,
  182
 ],
 "bombay": [
  354,
  232
 ],
 "buenos_aires": [
  199,
  310
 ],
 "cairo": [
  300,
  217
 ],
 "cape_town": [
  294,
  305
 ],
 "casablanca": [
  252,
  211
 ],
 "christmas_island": [
  475,
  254
 ],
 "falkland_islands": [
  199,
  341
 ],
 "heard_island": [
  361,
  345
 ],
 "hong_kong": [
  403,
  231
 ],
 "honolulu": [
  96,
  230
 ],
 "la_paz": [
  188,
  281
 ],
 "london": [
  260,
  178
 ],
 "los_angeles": [
  134,
  217
 ],
 "madagascar": [
  333,
  285
 ],
 "mexico_city": [
  152,
  236
 ],
 "mombasa": [
  316,
  263
 ],
 "moscow": [
  311,
  177
 ],
 "new_york": [
  187,
  199
 ],
 "paris": [
  266,
  189
 ],
 "perth": [
  409,
  312
 ],
 "rio_de_janeiro": [
  217,
  285
 ],
 "rome": [
  284,
  200
 ],
 "san_francisco": [
  125,
  201
 ],
 "sydney": [
  464,
  313
 ],
 "tokyo": [
  440,
  210
 ],
 "vladivostok": [
  431,
  191
 ],
 "wellington": [
  481,
  345
 ]
};
const pins=new Map(Object.values(CITIES).map(c=>[c.x+','+c.y,atlas[c.id]]));
/** Projects a city's 0..1000 x 0..520 coordinate into the inner map viewport (x: 125..1075, y: 100..660). */
function projectMapPoint(x: number, y: number): { mx: number; my: number } {
  const pin=pins.get(x+','+y);
  if(pin)return {mx:120+(pin[0]-72)*960/417,my:95+(pin[1]-120)*570/249};
  const mx = 128 + (x / 1000) * 944;
  const my = 104 + (y / 520) * 552;
  return { mx, my };
}

type Point = {mx:number; my:number};
const west=120, east=1080, width=east-west;
function delta(a:Point,b:Point) {
  const d=b.mx-a.mx;
  return Math.abs(d)>width/2 ? d-Math.sign(d)*width : d;
}
function routePoint(a:Point,b:Point,t:number) {
  const x=a.mx+delta(a,b)*t;
  return {mx:x<west?x+width:x>east?x-width:x, my:a.my+(b.my-a.my)*t};
}
function routePath(a:Point,b:Point) {
  const dx=delta(a,b);
  const start=`M${a.mx} ${a.my}`, end=`L${b.mx} ${b.my}`;
  if(dx===b.mx-a.mx)return start+end;
  const edge=dx>0?east:west;
  const y=a.my+(b.my-a.my)*(edge-a.mx)/dx;
  return `${start}L${edge} ${y}M${dx>0?west:east} ${y}${end}`;
}

function getInnerTokenPosition(player: PlayerState): { mx: number; my: number } {
  if (player.activeTicket && player.activeTicket.stepIndex > 0) {
    const fromCity = CITIES[player.activeTicket.fromCityId];
    const toCity = CITIES[player.activeTicket.toCityId];
    if (fromCity && toCity) {
      const t = player.activeTicket.stepIndex / player.activeTicket.totalSteps;
      const a = projectMapPoint(fromCity.x, fromCity.y);
      const b = projectMapPoint(toCity.x, toCity.y);
      return routePoint(a,b,t);
    }
  }
  const city = CITIES[player.currentCityId];
  return projectMapPoint(city.x, city.y);
}

export function BoardView({ route,speed,state, selectedCityId, onSelectCity }: BoardViewProps) {
  const activePlayerId = state.turnOrder[state.activePlayerIndex];
  const activePlayer = state.players[activePlayerId];
  const activeTicket = activePlayer?.activeTicket;

  const activeRouteLookup = activeTicket
    ? findRoute(activeTicket.fromCityId, activeTicket.toCityId, activeTicket.mode)
    : null;

  const activeMarkers = activeRouteLookup
    ? getOrderedMarkers(activeRouteLookup.route, activeRouteLookup.reversed)
    : [];

  const [zoom,setZoom]=useState(1);
  const [pan,move]=useState([0,0]);
  const surface=useRef<SVGSVGElement>(null);
  const marker=state.activeCardModal?.markerTicket;
  const displayPlayer=marker ? {...activePlayer,activeTicket:marker} : activePlayer;
  const last=useRef(state.players);
  const drag=useRef(false);
  useLayoutEffect(()=>{
    const old=last.current[activePlayerId];
    last.current=marker?{...state.players,[activePlayerId]:displayPlayer}:state.players;
    const svg=surface.current;
    if(old?.activeTicket && !marker && !activeTicket && zoom>1)scale(1);
    if(!old||!svg||!speed)return;
    const count=(activePlayer.outerTokenIndex-old.outerTokenIndex+32)%32;
    const a=getInnerTokenPosition(old),b=getInnerTokenPosition(displayPlayer);
    const duration=950*speed;
    if(count){
      const frames:Keyframe[]=[];
      for(let i=0;i<=(state.lastDiceRoll||count);i++){
        const r=getPerimeterRect((old.outerTokenIndex+i)%32);
        frames.push({transform:'translate('+r.x+'px,'+r.y+'px)'});
      }
      const final=getPerimeterRect(activePlayer.outerTokenIndex);
      if(count!==state.lastDiceRoll)frames.push({transform:'translate('+final.x+'px,'+final.y+'px)'});
      svg.querySelector('.moving')?.animate(frames,{duration});
    }else if(a.mx!==b.mx||a.my!==b.my){
      svg.querySelector('.travelling')?.animate([{transform:'translate('+(a.mx-b.mx)+'px,'+(a.my-b.my)+'px)'},{transform:'translate(0px,0px)'}],{duration});
    }else return;
    const dest=getPerimeterRect(activePlayer.outerTokenIndex);
    if(zoom===1||old.currentCityId!==activePlayer.currentCityId)svg.animate([{transform:'scale(1)'},{transform:'scale(1.32)',offset:.4},{transform:'scale(1)'}],{duration:1100*speed,easing:'ease-in-out'});
    svg.style.transformOrigin=(count?dest.x+60:b.mx)/12+'% '+(count?dest.y+47:b.my)/7.6+'%';
  },[state,speed,zoom,activePlayer,activePlayerId]);
  function scale(z:number){setZoom(Math.max(1,Math.min(3,z)));move([0,0]);if(surface.current)surface.current.style.transformOrigin='center'}
  return (<>
    <div className="board-container" onPointerDown={e=>{drag.current=false;if(zoom>1&&e.target instanceof Element)e.target.setPointerCapture(e.pointerId)}}
    onPointerMove={e=>{if(zoom===1||!e.buttons)return;
      drag.current=true;
      const bound=(v:number,w:number)=>Math.sign(v)*Math.min(Math.abs(v),w*(zoom-1)/2);
      const {clientWidth:w,clientHeight:h}=e.currentTarget;
      move(([x,y])=>[bound(x+e.movementX,w),bound(y+e.movementY,h)])
    }} style={{touchAction:zoom>1?'none':'auto'}}>
      <div style={{transform:'translate('+pan[0]+'px,'+pan[1]+'px) scale('+zoom+')'}}>
      <svg ref={surface} viewBox="0 0 1200 760" className="game-board-svg" role="img" aria-label="Traveler atlas">
        {/* Inner Ocean Background */}
        <rect x={120} y={95} width={960} height={570} fill="#509599" stroke="#1d3557" strokeWidth={2} />

        <image href={import.meta.env.BASE_URL+'atlas.png'} x="120" y="95" width="960" height="570" preserveAspectRatio="none"/>
        {/* 32 Perimeter Spaces */}
        {PERIMETER.map((space) => {
          const rect = getPerimeterRect(space.index);
          const isCurrentActive = activePlayer?.outerTokenIndex === space.index;
          const shortTitle = space.label
            .replace('Start / Bank / Bureau de Change', 'START / BANK')
            .replace('Thomas Cook & Sons', 'THOS. COOK')
            .replace('Bureau de Change', 'BUREAU DE CHANGE')
            .replace('Overseas Shipping Agency', 'SHIPPING')
            .replace('Overland Car Hire Co.', 'CAR HIRE')
            .replace('International Railways', 'RAILWAYS')
            .replace('Quarantined! Suspected Smallpox', 'QUARANTINE')
            .replace('Your Papers Are Not in Order', 'PAPERS ISSUE')
            .replace('Customs (Pay Duty)', 'CUSTOMS £100')
            .replace('Customs (Souvenir Confiscated)', 'CONFISCATE')
            .replace('Currency Speculation', 'SPECULATION');

          return (
            <g key={space.index}>
              <rect
                x={rect.x}
                y={rect.y}
                width={rect.w}
                height={rect.h}
                fill={getSpaceColor(space.type)}
                stroke={isCurrentActive ? '#e63946' : '#334e68'}
                strokeWidth={isCurrentActive ? 3.5 : 1.2}
              />
              <text x={rect.x + 6} y={rect.y + 15} fontSize={10} fill="#486581" fontWeight={700}>
                #{space.index}
              </text>
              <text
                x={rect.x + rect.w / 2}
                y={rect.y + 42}
                textAnchor="middle"
                fontSize={12}
                fontWeight={700}
                fill="#102a43"
              >
                {shortTitle.length > 16 ? shortTitle.slice(0, 16) : shortTitle}
              </text>
              {space.modes && (
                <text
                  x={rect.x + rect.w / 2}
                  y={rect.y + 56}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#334e68"
                >
                  {space.modes.length>3?'ALL ROUTES':space.modes.join(' · ').toUpperCase()}
                </text>
              )}

              <text x={rect.x+60} y={rect.y+81} textAnchor="middle" fontSize="22" fill="#80542d">{space.modes?.includes('air')?'✈':space.modes?.includes('sea')?'⚓':space.type==='BANK'?'£':space.type==='LUCK'?'♣':'✦'}</text>
            </g>
          );
        })}
        {state.turnOrder.map((id,i)=>{
          const p=state.players[id],r=getPerimeterRect(p.outerTokenIndex);
          return p.mode==='BANKRUPT'?null:<g key={id} className={id===activePlayerId?'moving':''} style={{transform:'translate('+r.x+'px,'+r.y+'px)'}}>
            <g transform={'translate('+(14+i*18)+' 80)'} stroke="#39251a" fill={p.color}>
            <ellipse rx="10" ry="4" fill="#26150888"/><path d="M-8 0 Q0 -12 -5 -18 H5 Q0 -12 8 0Z"/><circle cy="-20" r="7"/><circle cy="-23" cx="-2" r="2" fill="white" stroke="none"/>
            </g></g>
        })}
        {/* World Map Routes */}
        {ROUTES.map((rt) => {
          const aCity = CITIES[rt.from];
          const bCity = CITIES[rt.to];
          if (!aCity || !bCity) return null;

          const a = projectMapPoint(aCity.x, aCity.y);
          const b = projectMapPoint(bCity.x, bCity.y);

          const isActiveRoute = activeTicket?.routeId === rt.id || !!(route&&[rt.from,rt.to].includes(route)&&[rt.from,rt.to].includes(activePlayer.currentCityId));
          const isConnectedToSelected =
            selectedCityId !== null && (rt.from === selectedCityId || rt.to === selectedCityId);

          const stroke = isActiveRoute
            ? '#ffda40'
            : rt.mode === 'air'
            ? '#1f2933'
            : rt.mode === 'sea'
            ? '#104a73'
            : rt.mode === 'rail'
            ? '#5c3d2e'
            : rt.mode === 'rail_sea'
            ? '#6b21a8'
            : '#1b6e44';

          return (
            <path
              key={rt.id}
              d={routePath(a,b)}
              fill="none" 
              stroke={stroke}
              strokeWidth={isActiveRoute ? 4.2 : isConnectedToSelected ? 2.2 : 1.1}
              strokeOpacity={isActiveRoute ? 1 : isConnectedToSelected ? 0.88 : 0.42}
              strokeDasharray={rt.mode === 'sea' ? '5 4' : rt.mode === 'rail' ? '2 2' : undefined}
            />
          );
        })}

        {/* Render exact W/R markers along the active player's current transit route */}
        {activeTicket && activeMarkers.length > 0 && (() => {
          const fromC = CITIES[activeTicket.fromCityId];
          const toC = CITIES[activeTicket.toCityId];
          if (!fromC || !toC) return null;
          const a = projectMapPoint(fromC.x, fromC.y);
          const b = projectMapPoint(toC.x, toC.y);
          return activeMarkers.map((m, idx) => {
            const t = (idx + 1) / activeTicket.totalSteps;
            const {mx:cx,my:cy}=routePoint(a,b,t);
            return (
              <circle
                key={`active-marker-${idx}`}
                cx={cx}
                cy={cy}
                r={5.5}
                fill={m === 'R' ? '#e63946' : '#ffffff'}
                stroke="#102a43"
                strokeWidth={1.6}
              />
            );
          });
        })()}

        {/* World Map Cities */}
        {Object.values(CITIES).map((city) => {
          const { mx, my } = projectMapPoint(city.x, city.y);
          const stock = state.citySouvenirStock[city.id] ?? 0;
          const isSelected = route===city.id||selectedCityId === city.id;
          const isCurrentCity = !activeTicket && activePlayer.currentCityId === city.id;
          const curColor = CURRENCIES.currencies[city.currency]?.boardColor ?? '#fff';
          const fill = curColor === 'striped-red-white' ? '#f8d7da' : curColor;

          return (
            <g
              key={city.id}
              style={{ cursor: 'pointer' }}
              onClick={() => !drag.current&&onSelectCity(city.id)}
            >
              <circle
                cx={mx}
                cy={my}
                r={city.isPrincipal ? (isCurrentCity ? 12 : 9.5) : 5}
                fill={city.isPrincipal ? '#ffffff' : fill}
                stroke={isCurrentCity ? '#e63946' : isSelected ? '#f4a261' : '#102a43'}
                strokeWidth={isCurrentCity || isSelected ? 3 : 1.5}
              />
              {city.isPrincipal && (
                <circle
                  cx={mx}
                  cy={my}
                  r={4.2}
                  fill={city.isStartHub ? '#1d3557' : '#d62828'}
                />
              )}
              <text
                x={mx+(city.id==='paris'?-16:0)}
                y={city.id==='paris'?my+6:my + (["arica","rome","los_angeles","cairo","mexico_city","cape_town","buenos_aires","sydney","wellington"].includes(city.id)?21:-15)}
                textAnchor={['la_paz','moscow'].includes(city.id)?'start':['arica','london','paris','wellington'].includes(city.id)?'end':'middle'}
                stroke="#ffefd3" strokeWidth={3} paintOrder="stroke" fontSize={city.isPrincipal ? 14 : 12}
                fontWeight={city.isPrincipal ? 700 : 600}
                fill="#0b1f33"
              >
                {city.name.split(' (')[0]}
                {city.isPrincipal && !city.isStartHub ? ` (${stock})` : ''}
              </text>
            </g>
          );
        })}

        {/* Inner Tokens (Map Positions) */}
        {Object.values(state.players)
          .filter((p) => p.mode !== 'BANKRUPT')
          .map((p, idx) => {
            const { mx, my } = getInnerTokenPosition(p.id===activePlayerId?displayPlayer:p);
            const offsetAngle = (idx * Math.PI * 2) / Math.max(1, state.turnOrder.length);
            const dx = Math.cos(offsetAngle) * 10;
            const dy = Math.sin(offsetAngle) * 10;
            const isActive = p.id === activePlayerId;
            return (
              <g key={`inner-${p.id}`} pointerEvents="none" className={isActive?'travelling':''}>
                <circle
                  cx={mx + dx}
                  cy={my + dy}
                  r={p.activeTicket?15:isActive ? 8.5 : 6.5}
                  fill={p.color}
                  stroke="#ffffff"
                  strokeWidth={isActive ? 2.5 : 1.5}
                />
                <text
                  x={mx + dx}
                  y={my + dy + (p.activeTicket?6:3)}
                  textAnchor="middle"
                  fontSize={p.activeTicket?18:8.5}
                  fontWeight={800}
                  fill="#ffffff"
                >
                  {p.activeTicket?({air:'✈',sea:'⚓',road:'◆',rail:'▣',rail_sea:'⚓'} as Record<string,string>)[p.activeTicket.mode]:p.name.slice(0,1).toUpperCase()}
                </text>
              </g>
            );
          })}
      </svg></div>
    </div><div className="camera"><small>Select a city for fares</small><button onClick={()=>scale(zoom-.5)}>−</button><button onClick={()=>scale(1)}>Reset</button><button onClick={()=>scale(zoom+.5)}>+</button></div></>
  );
}
