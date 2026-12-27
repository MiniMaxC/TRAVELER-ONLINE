import {useState} from 'react';

let ctx:AudioContext|undefined, level=.3;
export function sound(kind:string){
  if(!level||!window.AudioContext)return;
  const c=ctx??=new AudioContext();
  const notes=kind==='dice'?[360,220,410,235,310,175]:kind==='coin'?[1140,1720]:[470];
  notes.forEach((hz,i)=>{
    const o=c.createOscillator(),g=c.createGain(),t=c.currentTime+i*i*.023;
    o.frequency.value=hz;o.type='triangle';
    g.gain.setValueAtTime(level*.38,t);
    g.gain.exponentialRampToValueAtTime(.0001,t+(kind==='coin'?.45:.1));
    o.connect(g).connect(c.destination);o.start(t);o.stop(t+.5)
  })
}

const guide=[
 ['Departure','Start in London with £400. Roll to move your outer piece clockwise. Resolve the space, use available actions and end your turn.'],
 ['Tickets','A ticket office offers routes by transport type. Buy in local currency. Tap any city on the atlas to inspect fares and exchange rates.'],
 ['Travel','Roll to move along your booked route. Red markers can trigger Risk cards. You need an exact roll to arrive.'],
 ['Souvenirs','At a principal city, buy one souvenir per visit for £60 in local currency while supplies last. Collect your target and land exactly back in London.'],
 ['Money and trading','Exchange at a bank or bureau. Passing the bank earns a £200 cheque. Trade with other travellers or pawn a souvenir for £30 and redeem it for £40.'],
 ['Camera','Use + and − to zoom. Drag the zoomed atlas to pan and press Reset for the full board.']
];

export function Lounge({speed,pace,privacy,shield,busy}:{speed:number;pace:(n:number)=>void;privacy:boolean;shield:(b:boolean)=>void;busy:boolean}){
 const [panel,open]=useState(''),[query,search]=useState(''),[track,music]=useState('');
 return <div className="tools" onClick={()=>sound('tick')}>
  <button disabled={busy} onClick={()=>open('Travel guide')}>How to play</button>
  <button disabled={busy} onClick={()=>open('Settings')}>Settings</button>
  {document.fullscreenEnabled&&<button title="Fullscreen" onClick={()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}>⛶</button>}
  <audio hidden={!track||panel!=='Settings'} controls autoPlay loop src={track||undefined}/>
  {panel&&<div className="modal-backdrop"><div className="modal-card">
   <div className="row-between"><h2>{panel}</h2><button onClick={()=>{open('');search('')}}>Close</button></div>
   {panel==='Settings'?<div className="options">
    <label>Animation speed <select value={speed} onChange={e=>pace(+e.target.value)}><option value={1}>Normal</option><option value={.45}>Fast</option><option value={0}>Instant</option></select></label>
    <label><input type="checkbox" checked={privacy} onChange={e=>shield(e.target.checked)}/> Hide board between turns</label>
    <label>Effects <input type="range" defaultValue={level} min="0" max="1" step=".05" onChange={e=>level=+e.target.value}/></label>
    <label>Background music · choose a local track <input type="file" accept="audio/*" onChange={e=>{const file=e.target.files?.[0];if(file){URL.revokeObjectURL(track);music(URL.createObjectURL(file))}}}/></label>
   </div>:<><input placeholder="Search the guide" value={query} onChange={e=>search(e.target.value)}/>{guide.filter(a=>a.join(' ').toLowerCase().includes(query.toLowerCase())).map(([h,t])=><p key={h}><strong>{h}</strong><br/>{t}</p>)}</>}
  </div></div>}
 </div>
}

export function Die({value}:{value:number}){
 const turns=['','rotateY(0deg)','rotateY(90deg)','rotateX(90deg)','rotateX(-90deg)','rotateY(-90deg)','rotateY(180deg)'];
 return <div className="veil" aria-label={'Rolled '+value}><div className="bounce"><div className="cube" style={{transform:turns[value].replace('(','(-').replace('--','')}}>
 {turns.slice(1).map((rotation,i)=><div key={i} style={{transform:rotation+' translateZ(38px)'}}>{'⚀⚁⚂⚃⚄⚅'[i]}</div>)}
 </div></div></div>
}