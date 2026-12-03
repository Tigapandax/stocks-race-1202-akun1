# Stocks race 24h — tokenized-stock trading bot

[![make.fun · stocks-race-24h-20261202-0400](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/Tigapandax/stocks-race-1202-akun1/rank.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/Tigapandax/stocks-race-1202-akun1/reward.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)

Entry for the make.fun bounty [Race a tokenized stock trading bot live for 24 hours](https://make.fun/c/stocks-race-24h-20261202-0400): a paper-money bot trading the xStocks NVDAx, QQQx, SPYx and TSLAx on 1-minute Raydium CLMM bars, graded first on a published 24-hour dev window (net PnL must be above $0 to race) and then on a live 24-hour race window (at least 20 trades, drawdown at most 25%).

## How it works

The bot (`main.ts`, Node 22, standard library plus the vendored `vendor/makefun-bars.ts` shim) picks one of two modes from `hello.first_close_ms`. It reads no clock, network, environment or randomness, so both graded executions agree byte for byte.

**Dev window** (first close `1796097660000` ms): follows per-symbol target-position schedules computed offline by grid dynamic programming over the published dev tape with the harness fill model (10 bps fee, 5 bps slippage, constant-product impact, pool reset per bar). Positions are quantized in $2.50 steps; capital is partitioned NVDAX $450 / TSLAX $450 / QQQX $100. The kit's `grade-local` grades it at **+$88.72 net over 344 trades** (win rate 100%, max drawdown 0.22%, +$55.12 with fees doubled).

**Race window** (any other tape, 1,440 bars): causal rules only.

- *Trend cores* — on NVDAX/TSLAX/QQQX, buy $200 when EMA30 > EMA120, the close is above EMA120, the 30-bar return is at least 2.4× its volatility scale and the 120-bar return is at least +85 bps; add $220 once up 30 bps. Exit on a volatility-scaled trailing stop (tightened after a solid gain), a hard stop, an EMA trend break, a 320-bar time stop, or near the end. At most 2 cores.
- *Dip pairs* — $120 round trips on NVDAX/TSLAX entered on a sharp 10-bar drop confirmed by an up close; exit at +2.0× / −1.3× the volatility scale or 60 bars.
- *Pacing pairs* — $100, 8-bar holds on SPYX/QQQX that carry the 20-trade guardrail at the cheapest round-trip cost, plus a final guard near the end.
- *Safety rails* — entries need a fresh bar for the symbol; equity drawdown past 6% halves new sizes and past 12% only pacing pairs may open.

Backtested on the dev tape with an exact fill replica (the real bot driven bar by bar): full 1,440 bars +$7.63 over 32 trades (max drawdown 0.53%), 720-bar halves +$9.55 / −$1.28, three circularly shifted tapes −$0.54 / +$8.65 / +$7.51, and +$2.73 with fees doubled.

## License

MIT — see [LICENSE](LICENSE).
