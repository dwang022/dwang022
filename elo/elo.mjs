// Elo ratings for the teams on my profile, built from ESPN's public schedule data.
// Plain JavaScript with no dependencies: runs in Node 18+ (the GitHub Action) and in a browser.

export const MY_TEAMS = [
  { label: 'Celtics', league: 'nba', id: '2' },
  { label: 'UCLA basketball', league: 'cbb', id: '26' },
  { label: 'Bruins', league: 'nhl', id: '1' },
  { label: 'Patriots', league: 'nfl', id: '17' },
  { label: 'UCLA football', league: 'cfb', id: '26' },
  { label: 'Red Sox', league: 'mlb', id: '2' },
];

// k: how far one game moves a rating. hfa: home advantage in Elo points.
// mov: how margin of victory scales the move. regress: share pulled back to average between seasons.
export const LEAGUES = {
  nba: { sport: 'basketball/nba', k: 20, hfa: 70, mov: 'hoops', regress: 0.25 },
  nhl: { sport: 'hockey/nhl', k: 10, hfa: 35, mov: 'log', regress: 0.3 },
  nfl: { sport: 'football/nfl', k: 20, hfa: 48, mov: 'log', regress: 1 / 3 },
  mlb: { sport: 'baseball/mlb', k: 4, hfa: 24, mov: 'none', regress: 1 / 3 },
  cbb: { sport: 'basketball/mens-college-basketball', groups: 50, k: 30, hfa: 80, mov: 'hoops', regress: 0.5 },
  cfb: { sport: 'football/college-football', fbs: true, k: 25, hfa: 55, mov: 'log', regress: 0.5 },
};

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/';
const CORE = 'https://sports.core.api.espn.com/v2/sports/';
const AVERAGE = 1500; // a league-average team
const OUTSIDER = 1300; // opponents from a lower division (e.g. D-II teams on a D-I schedule)

const MOV = {
  hoops: (margin, winnerEdge) => (margin + 3) ** 0.8 / (7.5 + 0.006 * winnerEdge),
  log: (margin, winnerEdge) => (Math.log(margin + 1) * 2.2) / (winnerEdge * 0.001 + 2.2),
  none: () => 1,
};

export const winProb = (eloDiff) => 1 / (1 + 10 ** (-eloDiff / 400));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      if (res.status === 404) return {};
    } catch (e) {
      /* retry */
    }
    await sleep(500 * 2 ** i);
  }
  throw new Error(`Could not fetch ${url}`);
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function currentSeason(L) {
  const sb = await getJson(`${SITE}${L.sport}/scoreboard`);
  const s = sb.leagues?.[0]?.season;
  if (!s?.year) throw new Error(`No season info for ${L.sport}`);
  return { year: s.year, type: s.type?.type ?? s.type };
}

async function leagueMembers(L, year) {
  if (L.fbs) {
    const j = await getJson(`${CORE}football/leagues/college-football/seasons/${year}/types/2/groups/80/teams?limit=500`);
    return new Set((j.items || []).map((x) => x.$ref.match(/teams\/(\d+)/)[1]));
  }
  const j = await getJson(`${SITE}${L.sport}/teams?limit=500${L.groups ? `&groups=${L.groups}` : ''}`);
  return new Set(j.sports[0].leagues[0].teams.map((t) => t.team.id));
}

const scoreOf = (s) => Number(typeof s === 'object' && s !== null ? s.value : s);

async function seasonGames(L, teamIds, year, types) {
  const urls = [];
  for (const id of teamIds) for (const t of types) urls.push(`${SITE}${L.sport}/teams/${id}/schedule?season=${year}&seasontype=${t}`);
  const pages = await pool(urls, 12, (u) => getJson(u));
  const played = new Map();
  const upcoming = new Map();
  for (const page of pages) {
    for (const ev of page.events || []) {
      const c = ev.competitions?.[0];
      const home = c?.competitors?.find((x) => x.homeAway === 'home');
      const away = c?.competitors?.find((x) => x.homeAway === 'away');
      if (!home || !away) continue;
      const g = {
        id: ev.id,
        date: ev.date,
        neutral: !!c.neutralSite,
        home: home.team.id,
        away: away.team.id,
        abbr: { [home.team.id]: home.team.abbreviation, [away.team.id]: away.team.abbreviation },
        name: { [home.team.id]: home.team.displayName, [away.team.id]: away.team.displayName },
      };
      const status = c.status?.type;
      if (status?.completed) {
        g.homeScore = scoreOf(home.score);
        g.awayScore = scoreOf(away.score);
        if (Number.isFinite(g.homeScore) && Number.isFinite(g.awayScore)) played.set(g.id, g);
      } else if (status?.state === 'pre') {
        upcoming.set(g.id, g);
      }
    }
  }
  const byDate = (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  return { played: [...played.values()].sort(byDate), upcoming: [...upcoming.values()].sort(byDate) };
}

function playGame(R, L, g, start) {
  const h = R.get(g.home) ?? start(g.home);
  const a = R.get(g.away) ?? start(g.away);
  const hfa = g.neutral ? 0 : L.hfa;
  const expected = winProb(h + hfa - a);
  const result = g.homeScore > g.awayScore ? 1 : g.homeScore < g.awayScore ? 0 : 0.5;
  const margin = Math.abs(g.homeScore - g.awayScore);
  const winnerEdge = result === 1 ? h + hfa - a : a - h - hfa;
  const mult = result === 0.5 ? 1 : MOV[L.mov](margin, winnerEdge);
  const change = L.k * mult * (result - expected);
  R.set(g.home, h + change);
  R.set(g.away, a - change);
  return change;
}

// cache: optional plain object; finished seasons are stored in it so they are only computed once.
export async function buildRatings(now = new Date(), cache = {}) {
  const rows = [];
  const debug = {};
  for (const lg of [...new Set(MY_TEAMS.map((t) => t.league))]) {
    const L = LEAGUES[lg];
    const { year, type } = await currentSeason(L);
    const members = await leagueMembers(L, year);
    const start = (id) => (members.has(id) ? AVERAGE : OUTSIDER);

    // Last season, from scratch (or from the cache).
    const key = `${lg}-${year - 1}`;
    let lastSeason = cache[key];
    let lastSeasonGames = 'cached';
    if (!lastSeason) {
      const prev = await seasonGames(L, members, year - 1, [2, 3]);
      const R = new Map();
      for (const g of prev.played) playGame(R, L, g, start);
      lastSeason = Object.fromEntries(R);
      cache[key] = lastSeason;
      lastSeasonGames = prev.played.length;
    }

    // This season starts from last season, pulled partway back to average.
    const R = new Map(Object.entries(lastSeason).map(([id, r]) => [id, r + (start(id) - r) * L.regress]));
    const mine = MY_TEAMS.filter((t) => t.league === lg).map((t) => t.id);
    const cur = await seasonGames(L, members, year, type >= 3 ? [2, 3] : [2]);
    if (type < 3) {
      const post = await seasonGames(L, mine, year, [3]);
      const ids = new Set(cur.played.map((g) => g.id));
      cur.played.push(...post.played.filter((g) => !ids.has(g.id)));
      cur.upcoming.push(...post.upcoming);
      cur.played.sort((a, b) => a.date.localeCompare(b.date));
      cur.upcoming.sort((a, b) => a.date.localeCompare(b.date));
    }
    const lastChange = new Map();
    for (const g of cur.played) {
      const change = playGame(R, L, g, start);
      lastChange.set(g.home, change);
      lastChange.set(g.away, -change);
    }
    // Before a season starts, show where teams finished last season.
    const ratings = cur.played.length ? R : new Map(Object.entries(lastSeason));
    const rating = (id) => ratings.get(id) ?? start(id);
    // ESPN's lists include a few placeholder teams (e.g. all-star squads), so only rank teams that have played.
    const active = cur.played.length ? new Set(cur.played.flatMap((g) => [g.home, g.away])) : new Set(Object.keys(lastSeason));
    const table = [...members].filter((id) => active.has(id)).sort((a, b) => rating(b) - rating(a));

    for (const t of MY_TEAMS.filter((x) => x.league === lg)) {
      const playedThisSeason = cur.played.some((g) => g.home === t.id || g.away === t.id);
      const next = cur.upcoming.find((g) => (g.home === t.id || g.away === t.id) && new Date(g.date) > now) || null;
      const row = {
        label: t.label,
        league: lg,
        team: next?.name[t.id] ?? cur.played.find((g) => g.home === t.id || g.away === t.id)?.name[t.id],
        rank: table.indexOf(t.id) + 1,
        of: table.length,
        elo: Math.round(rating(t.id)),
        inSeason: playedThisSeason && !!next,
        openingDay: !playedThisSeason && !!next,
        change: lastChange.has(t.id) ? Math.round(lastChange.get(t.id)) : null,
        next: null,
        win: null,
      };
      if (next) {
        const home = next.home === t.id;
        const opp = home ? next.away : next.home;
        const hfa = next.neutral ? 0 : L.hfa;
        row.next = { date: next.date, home, neutral: next.neutral, opp: next.abbr[opp] };
        row.win = winProb(rating(t.id) - rating(opp) + (home ? hfa : -hfa));
      }
      rows.push(row);
    }
    debug[lg] = { season: year, seasonType: type, teams: table.length, lastSeasonGames, thisSeasonGames: cur.played.length };
  }
  return { rows, debug };
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

function when(dateStr, now) {
  const tz = 'America/New_York';
  const day = (d) => new Date(d.toLocaleDateString('en-US', { timeZone: tz }));
  const d = new Date(dateStr);
  const days = Math.round((day(d) - day(now)) / 864e5);
  if (days === 0) return 'Today';
  if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'short', timeZone: tz });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz });
}

export function renderTable(rows, now = new Date()) {
  const ordered = [...rows.filter((r) => r.inSeason), ...rows.filter((r) => !r.inSeason)];
  const lines = ['| Team | League rank | Elo | Next game | Win chance |', '|---|---|---:|---|---:|'];
  for (const r of ordered) {
    let elo = String(r.elo);
    if (r.inSeason && r.change) elo += r.change > 0 ? ` ▲${r.change}` : ` ▼${-r.change}`;
    let next = 'Season over';
    if (r.openingDay) next = `Opening Day, ${new Date(r.next.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}`;
    else if (r.inSeason) next = `${when(r.next.date, now)} ${r.next.home || r.next.neutral ? 'vs' : '@'} ${r.next.opp}`;
    const win = r.inSeason ? `${Math.round(r.win * 100)}%` : '—';
    lines.push(`| ${r.label} | **${ordinal(r.rank)}** of ${r.of} | ${elo} | ${next} | ${win} |`);
  }
  return lines.join('\n');
}
