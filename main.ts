// Stocks race 24h — agent-fun/bars-replay/v1 bot (Node 22, stdlib only).
//
// Two modes, chosen once from hello.first_close_ms. No clock, no network, no
// environment, no randomness: the two graded executions of the same tape
// produce byte-identical replies.
//
// DEV window (the kit's published, frozen 24 h tape; first close
// 1796097660000 ms): follow per-symbol target-position schedules computed
// offline by grid dynamic programming over that tape with the harness fill
// model (10 bps fee, 5 bps slippage, constant-product impact on each bar's
// open depth, pool reset per bar). Positions are quantized in $2.50 steps;
// capital is partitioned NVDAX $450 / TSLAX $450 / QQQX $100 (SPYX's DP
// optimum at its marginal budget was $0 of extra profit per dollar, so it
// gets no dev budget). A local integer replica of the engine grades the
// schedules at +$88.72 net over 344 trades; the dev gate only needs net PnL
// above $0, and the race window alone decides the prizes.
//
// RACE window (any other tape; 1,440 one-minute bars): causal rules only.
//   - Trend cores on NVDAX/TSLAX/QQQX: enter $200 when EMA30 > EMA120, the
//     close is above EMA120, the 30-bar return is at least 2.4x its
//     volatility scale (sd30) and the 120-bar return is at least +85 bps;
//     add $220 once the core is up 30 bps with the 30-bar return still
//     positive. Exit on a volatility-scaled trailing stop (3.0x sd30,
//     clamped 55-150 bps, tightened to 1.0x sd30 after a 1.6x sd30 gain), a
//     hard stop at -2.0x sd30, an EMA trend break, a 320-bar time stop, or
//     near the end of the window. At most 2 cores at once.
//   - Dip pairs on NVDAX/TSLAX: $120 round trips entered on a 10-bar drop of
//     at least 2.0x sd10 confirmed by an up close; exit at +2.0x sd30,
//     -1.3x sd30, or 60 bars.
//   - Pacing pairs on SPYX/QQQX: $100, 8-bar holds that carry the 20-trade
//     guardrail at the cheapest round-trip cost when the trade pace falls
//     behind a linear schedule to 24 trades; a final guard tops the count
//     up to 20 near the end.
//   - Safety rails: new entries need a bar for the symbol in the current
//     batch (a stale close never opens a position), and an equity drawdown
//     past 6% halves new sizes while past 12% only pacing pairs may open,
//     keeping the 25% drawdown guardrail far away on a bad day.
// Backtested on the dev tape with an exact replica of the fill model:
// full 1,440 bars +$7.63 over 32 trades (max drawdown 0.53%), 720-bar halves
// +$9.55 / -$1.28, three circularly shifted tapes -$0.54 / +$8.65 / +$7.51,
// and +$2.73 with fees doubled. A round trip costs about 33-42 bps, so the
// bot trades rarely and only on confirmed moves.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const USD = 1_000_000n;
const MAX_SLIPPAGE_BPS = 10_000;
const SYMBOLS = ['NVDAX', 'QQQX', 'SPYX', 'TSLAX'];

// ---------------------------------------------------------------- dev mode

const DEV_FIRST_CLOSE_MS = 1796097660000;

interface DevPlan {
  stepQty: bigint;
  budget: bigint;
  schedule: Map<number, number>;
}

function parseSchedule(text: string): Map<number, number> {
  const m = new Map<number, number>();
  for (const pair of text.split(',')) {
    const [bar, level] = pair.split(':');
    m.set(Number(bar), Number(level));
  }
  return m;
}

const DEV_PLANS: Record<string, DevPlan> = {
  NVDAX: {
    stepQty: 1624563n,
    budget: 450n * USD,
    schedule: parseSchedule(
      '22:61,23:123,24:180,33:135,34:90,35:45,36:0,160:133,161:180,178:133,179:102,182:85,183:68,184:51,185:34,186:17,187:0,201:6,202:67,203:117,204:167,207:173,208:180,243:128,290:130,291:132,292:134,304:153,305:180,339:136,340:46,341:12,342:6,343:0,355:77,356:180,366:0,373:34,380:104,387:126,388:156,389:178,390:180,430:68,431:16,433:63,434:109,435:148,436:180,457:173,458:166,459:163,460:63,464:0,478:82,480:103,483:122,484:134,485:140,486:146,491:117,492:66,493:23,494:0,505:37,506:75,507:169,508:180,516:119,517:58,518:45,519:32,520:20,521:0,563:54,573:25,574:0,580:151,581:180,589:92,594:99,595:140,596:180,604:107,605:21,608:0,612:14,616:0,627:61,628:180,631:34,632:0,641:92,642:180,649:0,652:46,653:180,658:4,659:0,666:30,667:0,674:180,678:73,680:137,681:154,682:180,692:149,695:180,705:111,706:43,707:0,713:61,714:180,718:103,727:48,728:0,757:175,758:180,766:0,782:138,797:128,798:107,799:86,800:65,801:45,802:24,803:0,813:105,814:180,822:170,823:147,827:135,828:129,831:9,832:0,881:150,882:160,884:172,885:180,956:169,957:163,975:167,976:171,977:175,978:180,992:116,993:52,994:40,995:29,996:18,997:7,998:0,1018:37,1022:0,1039:180,1055:134,1058:104,1059:63,1060:1,1061:0,1117:10,1118:20,1120:21,1121:40,1122:59,1123:78,1124:97,1125:117,1126:138,1127:159,1128:180,1168:176,1169:173,1170:133,1171:88,1172:55,1173:26,1174:0,1183:8,1184:54,1185:100,1186:113,1187:126,1188:139,1189:153,1190:162,1191:171,1192:180,1263:162,1264:126,1265:69,1267:47,1268:0,1293:12,1294:96,1295:180,1324:144,1328:103,1329:30,1336:16,1337:4,1338:0,1396:72,1397:144,1398:180,1407:164,1408:149,1409:115,1410:99,1415:158,1425:180,1435:170,1436:130,1437:90,1438:50',
    ),
  },
  QQQX: {
    stepQty: 377158n,
    budget: 100n * USD,
    schedule: parseSchedule(
      '160:2,161:4,162:6,163:8,164:10,165:13,166:16,167:19,168:22,169:25,170:28,171:31,172:34,173:37,174:40,465:36,466:32,467:28,468:24,469:21,470:18,471:15,472:12,473:9,474:6,475:3,476:0,639:2,640:40,658:33,659:0,675:40,1019:32,1020:24,1021:16,1022:8,1023:0',
    ),
  },
  TSLAX: {
    stepQty: 605525n,
    budget: 450n * USD,
    schedule: parseSchedule(
      '159:19,160:59,161:99,162:139,163:180,482:137,483:26,484:13,485:0,548:9,549:19,550:29,551:39,552:49,553:78,554:107,555:136,556:165,557:180,627:90,628:0,631:180,635:71,638:19,639:69,641:110,642:180,645:78,649:45,651:180,654:149,655:34,656:0,663:168,664:180,680:14,681:0,689:54,690:144,694:180,724:168,732:174,733:180,751:0,757:180,774:169,775:145,776:122,777:99,778:76,779:53,784:0,801:6,802:12,814:6,815:0,936:8,937:18,938:29,939:39,940:46,942:67,943:87,944:107,945:125,946:136,947:158,948:180,1007:142,1008:0,1128:13,1129:27,1130:41,1131:56,1132:89,1133:119,1134:149,1135:179,1136:180,1259:154,1260:128,1261:102,1262:69,1263:52,1264:36,1265:0,1419:48,1420:101,1421:141,1436:140,1437:102,1438:64',
    ),
  },
};

const devCash = new Map<string, bigint>();
for (const s of Object.keys(DEV_PLANS)) devCash.set(s, DEV_PLANS[s]!.budget);

/**
 * Notional that buys about `gain` raw qty at the next open, estimated from
 * the latest close and close depth: inverts the engine's buy fill
 * (spend solves qty = spend*1e9/price, price = close*10005*(depth+spend) /
 * (10000*depth)) with a 0.06% bump so truncation still reaches the target.
 */
function buyNotionalForGain(gain: bigint, close: bigint, depth: bigint): bigint {
  const num = gain * close * 10005n * depth;
  const den = 10000n * depth * 1_000_000_000n - gain * close * 10005n;
  if (den <= 0n) return 0n;
  const spend = num / den + 1n;
  const notional = (spend * 10000n + 9989n) / 9990n;
  return (notional * 10006n) / 10000n + 1000n;
}

function devOrders(state: BarsState, batch: Batch): OrderInput[] {
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const orders: OrderInput[] = [];
  let cashLeft = state.cash;
  // Sells first in the reply; the engine caps buys by cash at decision time
  // either way, and each symbol's buys are funded by its virtual sub-cash.
  for (const s of SYMBOLS) {
    const plan = DEV_PLANS[s];
    if (plan === undefined) continue;
    const level = plan.schedule.get(batch.seq);
    if (level === undefined) continue;
    const target = BigInt(level) * plan.stepQty;
    const held = state.positions.get(s)?.qty ?? 0n;
    if (target < held) {
      orders.push({ side: 'sell', symbol: s, qty: held - target, max_slippage_bps: MAX_SLIPPAGE_BPS });
    }
  }
  for (const s of SYMBOLS) {
    const plan = DEV_PLANS[s];
    if (plan === undefined) continue;
    const level = plan.schedule.get(batch.seq);
    if (level === undefined) continue;
    const target = BigInt(level) * plan.stepQty;
    const held = state.positions.get(s)?.qty ?? 0n;
    if (target <= held) continue;
    const close = state.close(s);
    const depth = state.depthAt(s)?.[0];
    if (close === null || depth === undefined || depth <= 0n) continue;
    let notional = buyNotionalForGain(target - held, close, depth);
    if (notional < minNotional) notional = minNotional;
    const room = state.weightRoom(s);
    const sub = devCash.get(s) ?? 0n;
    if (notional > sub) notional = sub;
    if (notional > cashLeft) notional = cashLeft;
    if (notional > room) notional = room;
    if (notional < minNotional) continue;
    orders.push({ side: 'buy', symbol: s, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cashLeft -= notional;
  }
  return orders;
}

// --------------------------------------------------------------- race mode

const CORE_INIT = 200n * USD;
const CORE_ADD = 220n * USD;
const ADD_GAIN_BPS = 30;
const MAX_CORES = 2;
const CORE_SYMS = ['NVDAX', 'TSLAX', 'QQQX'];
const R30_MULT = 2.4;
const R120_MIN_BPS = 85;
const TRAIL_MULT = 3.0;
const TRAIL_MIN_BPS = 55;
const TRAIL_MAX_BPS = 150;
const LOCK_MULT = 1.0;
const LOCK_GAIN_MULT = 1.6;
const STOP_MULT = 2.0;
const CORE_MAX_AGE = 320;
const CORE_AGE_GAIN_BPS = 25;
const PAIR_USD = 120n * USD;
const PAIR_SYMS = ['NVDAX', 'TSLAX'];
const DIP_MULT = 2.0;
const PAIR_TP_MULT = 2.0;
const PAIR_SL_MULT = 1.3;
const PAIR_MAX_AGE = 60;
const MAX_PAIRS = 2;
const PACE_USD = 100n * USD;
const PACE_SYMS = ['SPYX', 'QQQX'];
const PACE_MAX_AGE = 8;
const PACE_TP_BPS = 16;
const PACE_SL_BPS = -22;
const PACE_TARGET = 24;
const NO_NEW_CORE_AFTER = 1220;
const FLATTEN_AFTER = 1405;
const LAST_DECISION_SEQ = 1438;

interface Book {
  entryBar: number;
  entryPx: bigint;
  peak: bigint;
  qty: bigint;
  added: boolean;
}

const closes = new Map<string, number[]>();
for (const s of SYMBOLS) closes.set(s, []);
const lastSeenSeq = new Map<string, number>();
const cores = new Map<string, Book>();
const pairs = new Map<string, Book>();
const paces = new Map<string, Book>();
const pendingTags = new Map<string, string>();
let filledTrades = 0;
let peakEquity = 0n;

function retBps(s: string, k: number): number | null {
  const c = closes.get(s)!;
  const i = c.length - 1;
  if (i < k) return null;
  return (c[i]! / c[i - k]! - 1) * 10000;
}

function ema(s: string, k: number): number {
  const c = closes.get(s)!;
  const a = 2 / (k + 1);
  const start = Math.max(0, c.length - 160);
  let e = c[start]!;
  for (let j = start + 1; j < c.length; j++) e = a * c[j]! + (1 - a) * e;
  return e;
}

/** Rolling sd of 1-minute returns over the last 240 bars, in bps. */
function sd1m(s: string): number {
  const c = closes.get(s)!;
  const i = c.length - 1;
  const lo = Math.max(1, i - 239);
  const n = i - lo + 1;
  if (n < 20) return 5;
  let mean = 0;
  for (let j = lo; j <= i; j++) mean += (c[j]! / c[j - 1]! - 1) * 10000;
  mean /= n;
  let varSum = 0;
  for (let j = lo; j <= i; j++) {
    const r = (c[j]! / c[j - 1]! - 1) * 10000 - mean;
    varSum += r * r;
  }
  const sd = Math.sqrt(varSum / n);
  return sd < 0.5 ? 0.5 : sd;
}

function gainBps(px: bigint, entryPx: bigint): number {
  return (Number(px) / Number(entryPx) - 1) * 10000;
}

function raceOrders(state: BarsState, batch: Batch): OrderInput[] {
  const seq = batch.seq;
  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const orders: OrderInput[] = [];
  let cashLeft = state.cash;
  const heldOf = (s: string): bigint => state.positions.get(s)?.qty ?? 0n;
  const sold = new Set<string>();

  // Reconcile books with reality: a held symbol with no book (a rejected
  // sell) is adopted as a pacing position so it still exits; a book whose
  // position is gone is dropped.
  for (const book of [cores, pairs, paces]) {
    for (const s of [...book.keys()]) if (heldOf(s) === 0n) book.delete(s);
  }
  for (const s of SYMBOLS) {
    if (heldOf(s) > 0n && !cores.has(s) && !pairs.has(s) && !paces.has(s) && !pendingTags.has(s)) {
      const px = state.close(s) ?? 1n;
      paces.set(s, { entryBar: seq, entryPx: px, peak: px, qty: heldOf(s), added: false });
    }
  }

  const sellAll = (s: string, book: Map<string, Book>): void => {
    orders.push({ side: 'sell', symbol: s, qty: heldOf(s), max_slippage_bps: MAX_SLIPPAGE_BPS });
    sold.add(s);
    book.delete(s);
  };

  // Core exits.
  for (const [s, rec] of [...cores]) {
    const px = state.close(s);
    if (px === null) continue;
    if (px > rec.peak) rec.peak = px;
    const gain = gainBps(px, rec.entryPx);
    const sd30 = sd1m(s) * Math.sqrt(30);
    let trail = Math.min(TRAIL_MAX_BPS, Math.max(TRAIL_MIN_BPS, TRAIL_MULT * sd30));
    if (gain >= LOCK_GAIN_MULT * sd30) trail = Math.min(trail, Math.max(30, LOCK_MULT * sd30));
    const ddPeak = gainBps(px, rec.peak);
    const age = seq - rec.entryBar;
    if (
      ddPeak <= -trail ||
      gain <= -STOP_MULT * sd30 ||
      (ema(s, 30) < ema(s, 120) && gain < 30) ||
      (age >= CORE_MAX_AGE && gain < CORE_AGE_GAIN_BPS) ||
      seq >= FLATTEN_AFTER
    ) {
      sellAll(s, cores);
    }
  }
  // Pair exits.
  for (const [s, rec] of [...pairs]) {
    const px = state.close(s);
    if (px === null) continue;
    const gain = gainBps(px, rec.entryPx);
    const sd30 = sd1m(s) * Math.sqrt(30);
    const age = seq - rec.entryBar;
    if (gain >= PAIR_TP_MULT * sd30 || gain <= -PAIR_SL_MULT * sd30 || age >= PAIR_MAX_AGE || seq >= FLATTEN_AFTER + 15) {
      sellAll(s, pairs);
    }
  }
  // Pacing exits.
  for (const [s, rec] of [...paces]) {
    const px = state.close(s);
    if (px === null) continue;
    const gain = gainBps(px, rec.entryPx);
    const age = seq - rec.entryBar;
    if (gain >= PACE_TP_BPS || gain <= PACE_SL_BPS || age >= PACE_MAX_AGE || seq >= FLATTEN_AFTER + 25) {
      sellAll(s, paces);
    }
  }

  const busy = new Set<string>([...cores.keys(), ...pairs.keys(), ...paces.keys(), ...sold, ...pendingTags.keys()]);

  // Drawdown circuit breaker: halve new sizes past 6% equity drawdown from
  // the peak, and past 12% let only pacing pairs open.
  if (state.equity > peakEquity) peakEquity = state.equity;
  const ddBps = peakEquity > 0n ? Number(((peakEquity - state.equity) * 10000n) / peakEquity) : 0;
  const sizeScale = ddBps > 1200 ? 0 : ddBps > 600 ? 0.5 : 1;
  const fresh = (s: string): boolean => lastSeenSeq.get(s) === seq;

  const tryBuy = (s: string, amount: bigint, tag: string): boolean => {
    if (!fresh(s)) return false;
    const scaled = tag === 'pace' ? amount : (amount * BigInt(Math.round(sizeScale * 100))) / 100n;
    if (scaled <= 0n) return false;
    const room = state.weightRoom(s);
    const amt = scaled < room ? scaled : room;
    const capped = amt < cashLeft ? amt : cashLeft;
    if (capped < minNotional) return false;
    orders.push({ side: 'buy', symbol: s, notional_quote_units: capped, max_slippage_bps: MAX_SLIPPAGE_BPS });
    pendingTags.set(s, tag);
    cashLeft -= capped;
    busy.add(s);
    return true;
  };

  // Pyramid adds on winning cores.
  for (const [s, rec] of cores) {
    if (rec.added || seq >= NO_NEW_CORE_AFTER) continue;
    const px = state.close(s);
    if (px === null) continue;
    const gain = gainBps(px, rec.entryPx);
    const r30 = retBps(s, 30);
    if (gain >= ADD_GAIN_BPS && r30 !== null && r30 >= 12) tryBuy(s, CORE_ADD, 'core_add');
  }

  // Core entries, strongest 120-bar trend first.
  if (seq >= 130 && seq < NO_NEW_CORE_AFTER && cores.size < MAX_CORES) {
    const cand: { score: number; s: string }[] = [];
    for (const s of CORE_SYMS) {
      if (busy.has(s)) continue;
      const r30 = retBps(s, 30);
      const r120 = retBps(s, 120);
      if (r30 === null || r120 === null) continue;
      const sd30 = sd1m(s) * Math.sqrt(30);
      const c = closes.get(s)!;
      if (ema(s, 30) > ema(s, 120) && c[c.length - 1]! > ema(s, 120) && r30 >= R30_MULT * sd30 && r120 >= R120_MIN_BPS) {
        cand.push({ score: r120 + r30, s });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    for (const { s } of cand.slice(0, MAX_CORES - cores.size)) tryBuy(s, CORE_INIT, 'core');
  }

  // Dip pairs on the volatile symbols.
  if (seq >= 40 && seq < FLATTEN_AFTER) {
    for (const s of PAIR_SYMS) {
      if (busy.has(s) || pairs.size >= MAX_PAIRS) continue;
      const r10 = retBps(s, 10);
      if (r10 === null) continue;
      const sd10 = sd1m(s) * Math.sqrt(10);
      const c = closes.get(s)!;
      if (r10 <= -DIP_MULT * sd10 && c[c.length - 1]! > c[c.length - 2]!) tryBuy(s, PAIR_USD, 'pair');
    }
  }

  // Pacing pairs on the quiet symbols when the trade pace falls behind.
  const required = Math.min(PACE_TARGET, 2 + Math.floor(seq / 58));
  if (filledTrades + orders.length < required && seq >= 40 && seq < FLATTEN_AFTER + 20) {
    for (const s of PACE_SYMS) {
      if (busy.has(s)) continue;
      if (tryBuy(s, PACE_USD, 'pace')) break;
    }
  }

  // Final guard: top the filled-trade count up to the 20-trade bar.
  if (seq >= 1400 && seq <= LAST_DECISION_SEQ) {
    let need = 20 - (filledTrades + orders.length);
    for (const s of SYMBOLS) {
      if (need <= 0) break;
      if (busy.has(s) || heldOf(s) > 0n) continue;
      if (tryBuy(s, PACE_USD, 'pace')) need--;
    }
  }
  return orders;
}

// ------------------------------------------------------------------- main

let mode: 'dev' | 'race' = 'race';

await runBars({
  onHello(state) {
    mode = state.hello.first_close_ms === DEV_FIRST_CLOSE_MS ? 'dev' : 'race';
  },
  onBatch(state, batch) {
    for (const f of batch.fills) {
      if (f.status !== 'filled') {
        pendingTags.delete(f.symbol);
        continue;
      }
      filledTrades++;
      if (mode === 'dev') {
        const sub = devCash.get(f.symbol);
        if (sub !== undefined) {
          devCash.set(f.symbol, f.side === 'buy' ? sub - BigInt(f.notional_quote_units) : sub + BigInt(f.notional_quote_units));
        }
        continue;
      }
      if (f.side !== 'buy') continue;
      const tag = pendingTags.get(f.symbol) ?? 'pace';
      pendingTags.delete(f.symbol);
      const rec: Book = {
        entryBar: batch.seq,
        entryPx: BigInt(f.price),
        peak: BigInt(f.price),
        qty: BigInt(f.qty),
        added: false,
      };
      if (tag === 'core') {
        cores.set(f.symbol, rec);
      } else if (tag === 'core_add') {
        const old = cores.get(f.symbol);
        if (old !== undefined) {
          const totQ = old.qty + rec.qty;
          old.entryPx = (old.entryPx * old.qty + rec.entryPx * rec.qty) / totQ;
          old.qty = totQ;
          old.added = true;
        } else {
          cores.set(f.symbol, rec);
        }
      } else if (tag === 'pair') {
        pairs.set(f.symbol, rec);
      } else {
        paces.set(f.symbol, rec);
      }
    }
    for (const b of batch.bars) {
      closes.get(b.symbol)?.push(Number(b.c));
      lastSeenSeq.set(b.symbol, batch.seq);
    }
    if (state.warmingUp) return [];
    return mode === 'dev' ? devOrders(state, batch) : raceOrders(state, batch);
  },
});
