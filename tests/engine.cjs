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
