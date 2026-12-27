// Run the supplied engine in memory using the same TypeScript dependency as Vite.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
require.extensions['.ts'] = (module, path) => {
  const {outputText}=ts.transpileModule(fs.readFileSync(path,'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
  });
  module._compile(outputText,path);
};
const {createInitialGameState,applyAction,computePerimeterMove}=require('../src/engine/index.ts');
for(let size=2;size<=6;size++){
  const game=createInitialGameState(Array.from({length:size},(_,i)=>'Guest '+i),5);
  assert.equal(game.turnOrder.length,size);
  const first=game.turnOrder[0];
  assert.equal(game.players[first].wallet.GBP,400);
  for(let roll=1;roll<=6;roll++){
    const next=applyAction(game,{type:'ROLL_PERIMETER',roll});
    assert.equal(next.players[first].outerTokenIndex,roll);
    assert.equal(game.players[first].outerTokenIndex,0);
    assert.deepEqual(applyAction(next,{type:'ROLL_PERIMETER',roll}),next);
  }
  const moved=applyAction(game,{type:'ROLL_PERIMETER',roll:2});
  const resumed=JSON.parse(JSON.stringify(moved));
  assert.equal(applyAction(resumed,{type:'END_TURN'}).activePlayerIndex,1);
}
assert.equal(computePerimeterMove(31,2).passedOrLandedBank,true);
console.log('Engine checks passed');

const {RISK_CARDS,ROUTES,riskAppliesToMode}=require('../src/engine/index.ts');
for(const card of RISK_CARDS.filter(c=>c.effect.type==='DIVERT_TO_CITY')){
  for(const mode of new Set(ROUTES.map(r=>r.mode))){
    const route=ROUTES.find(r=>r.mode===mode&&r.markers.includes('R')&&r.from!==card.effect.targetCityId);
    if(!route)continue;
    const s=createInitialGameState(['A','B']);
    const id=s.turnOrder[0], step=route.markers.indexOf('R')+1;
    s.phase='TRANSIT_TURN';
    Object.assign(s.players[id],{mode:'IN_TRANSIT',currentCityId:route.from,activeTicket:{
      routeId:route.id,fromCityId:route.from,toCityId:route.to,mode,totalSteps:route.steps,stepIndex:step-1
    }});
    s.decks.riskDraw=[card.id];
    const drawn=applyAction(s,{type:'ROLL_TRANSIT',roll:1});
    assert.equal(drawn.activeCardModal.cardId,card.id);
    const dismissed=applyAction(JSON.parse(JSON.stringify(drawn)),{type:'DISMISS_CARD_MODAL'});
    const player=dismissed.players[id];
    if(riskAppliesToMode(card,mode)){
      assert.equal(drawn.players[id].activeTicket.stepIndex,step);
      assert.equal(applyAction(drawn,{type:'END_TURN'}),drawn);
      assert.equal(player.currentCityId,card.effect.targetCityId);
      assert.equal(dismissed.phase,'PERIMETER_TURN');
      const afterRound=applyAction(applyAction(dismissed,{type:'END_TURN'}),{type:'END_TURN'});
      assert.equal(afterRound.players[id].currentCityId,card.effect.targetCityId);
      assert.equal(afterRound.players[id].activeTicket,null);
      assert.equal(player.activeTicket,null);
      assert.equal(player.mode,'IN_CITY');
      assert.equal(drawn.activeCardModal.markerTicket.stepIndex,step);
      assert.equal(applyAction(dismissed,{type:'END_TURN'}).players[id].currentCityId,card.effect.targetCityId);
    }else{
      assert.ok(drawn.activeCardModal.ignoredReason);
      assert.equal(player.activeTicket.stepIndex,step);
      assert.ok(!drawn.activeCardModal.text.includes(card.text));
    }
  }
}
console.log('Risk diversion checks passed');
