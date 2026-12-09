# How the ratings work

The table on my profile is an Elo rating for each team, rebuilt every morning by a GitHub Action from ESPN's public schedule data.

### Elo in one paragraph

Every team starts at 1500, which is league average. After each game the winner takes points from the loser. How many depends on how surprising the result was: beating a much better team earns a lot, beating a much worse one earns very little. Over a season, good teams drift up and bad teams drift down.

### The details

- **Home advantage.** The home team gets a bonus when the expected result is calculated (70 points in the NBA, 48 in the NFL, 24 in MLB, for example). Neutral-site games get none.
- **Margin of victory.** Blowouts move ratings more than close games, with a correction so heavy favorites don't get extra credit for running up the score.
- **How fast ratings move.** Each league has its own step size. A single NFL game moves ratings a lot, and a single baseball game barely moves them, because baseball has 162 games and much more randomness.
- **Between seasons.** Ratings are pulled partway back toward 1500 each offseason: a quarter of the way in the NBA, a third in the NFL and MLB, and halfway in college, where rosters turn over most.
- **Who counts.** The rank is among Division I teams for college basketball and FBS teams for college football. Lower-division opponents start at 1300.

### Win chance

The win chance for the next game comes from the gap between the two ratings, plus home advantage:

```
win chance = 1 / (1 + 10 ^ (−rating gap / 400))
```

A 100-point edge works out to about 64%.

### The code

- [`elo.mjs`](./elo.mjs) has the ratings logic.
- [`update.mjs`](./update.mjs) writes the table into the profile README.
- [`ratings.yml`](../.github/workflows/ratings.yml) runs it on a schedule.

Last season's final ratings are saved in `cache.json` so they only have to be computed once.
