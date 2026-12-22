import { level, buildWorld, botPath } from '../js/level.js';
import { Game, clockText } from '../js/game.js';
import { Bot } from '../js/bot.js';
const choice = JSON.parse(process.argv[2] || '{}'), from = +(process.argv[3] || 0), full = process.argv[4];
const g = new Game(level, buildWorld(), null), b = new Bot(botPath(choice)), DT = 1/120; let st='';
for (let t = 0; t < 240 && !g.finished && !g.falls; t += DT) {
  const i0=b.i; g.step(DT, b.input(g.player, DT)); const p = g.player, P=`e${p.pos.x.toFixed(1)} n${(-p.pos.z).toFixed(1)} y${p.pos.y.toFixed(1)} s${p.speed.toFixed(1)} vy${p.vel.y.toFixed(1)}`;
  if (t>=from) { if (b.i!==i0) console.log('   ',t.toFixed(2),'wp',i0,JSON.stringify(b.path[i0]),P);
    for (const e of g.events) if (e.type !== 'step') console.log(t.toFixed(2), e.type, e.kind||e.name||e.how||(e.drop??''), P); }
  g.events.length = 0;
}
console.log(g.finished?'FINISHED '+clockText(g.clock):'STOPPED', 'wp', b.i, g.splits.map(s=>s?.toFixed(1)).join(' '));
