# How the ratings work

The table on my profile uses Elo, the same system chess uses to rank players. Every morning a script pulls the latest scores from ESPN and updates everything.

**The basics.** Every team starts at 1500, which is about average. When two teams play, the winner takes some points from the loser. Upsets swing more points than expected results, so beating a top team is worth a lot more than beating a bad one.

**League rank** is where a team's Elo falls compared to every other team in its league. For college, that means all D-I teams in basketball and all FBS teams in football.

**Win chance** comes from the Elo gap between the two teams, plus a small bump for the home team. A 100-point edge works out to about a 64% chance to win.

**A few tweaks:**
- Bigger wins move ratings more, but heavy favorites don't get much extra credit for running up the score.
- Each sport moves at its own speed. One NFL game counts a lot more than one baseball game, since MLB plays 162 of them.
- Between seasons, every team gets pulled partway back toward average because rosters change. College teams get pulled back the most.
- Home teams get a small boost, except at neutral sites.

If you want to look at the code, [`elo.mjs`](./elo.mjs) does the math, [`update.mjs`](./update.mjs) writes the table, and [`ratings.yml`](../.github/workflows/ratings.yml) runs it every morning.
