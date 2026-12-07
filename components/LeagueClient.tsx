"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import StoreTab from "./StoreTab";
import RecapBody from "./site/RecapBody";
import PhotoThumb from "./site/PhotoThumb";
import ShareMenu from "./site/ShareButton";
import SavePhotoButton from "./site/SavePhotoButton";
import { recapPath } from "../lib/recapPath";
import StaggerIn from "./site/StaggerIn";
import { thumbUrl } from "../lib/imageUrl";

type Data = {
  lastUpdated?: string;
  seasons: string[];
  players: string[];
  standings: any[];
  weekly: any[];
  eventStats?: any[];
  stats: any[];
  weekScores?: any[];
};

type Tab = "dashboard" | "overall" | "standings" | "weeks" | "photos" | "stats" | "alltime" | "badges" | "players" | "scenarios" | "compare" | "store";
const TAB_IDS: Tab[] = ["dashboard", "overall", "standings", "weeks", "photos", "stats", "alltime", "badges", "players", "scenarios", "compare", "store"];

// The twelve views are grouped into six sections so the top-level choice stays
// short; a section with more than one view gets a second row of sub-tabs.
// Tab ids are unchanged, so old shared links (?tab=alltime, ?tab=players&player=...) still land.
const TAB_GROUPS: { id: string; label: string; tabs: { id: Tab; label: string }[] }[] = [
  { id: "overview", label: "Overview", tabs: [{ id: "dashboard", label: "Overview" }, { id: "overall", label: "Week by week" }] },
  { id: "results", label: "Results", tabs: [{ id: "weeks", label: "Weekly results" }, { id: "photos", label: "Photos" }] },
  { id: "players", label: "Players", tabs: [{ id: "stats", label: "Season stats" }, { id: "players", label: "Profile" }, { id: "compare", label: "Compare" }] },
  { id: "records", label: "Records", tabs: [{ id: "alltime", label: "All-time" }, { id: "badges", label: "Badges" }] },
  { id: "scenarios", label: "Scenarios", tabs: [{ id: "scenarios", label: "Scenarios" }] },
  { id: "store", label: "Store", tabs: [{ id: "store", label: "Store" }] },
];

// Which of the shared filters each view actually uses. Anything not listed
// here is hidden on that view instead of sitting there doing nothing.
const TAB_FILTERS: Record<Tab, { season?: boolean; player?: boolean; week?: boolean }> = {
  dashboard: { season: true, week: true },
  overall: { season: true, player: true },
  standings: { season: true, week: true },
  weeks: { season: true, player: true },
  photos: { season: true, week: true },
  stats: { season: true },
  alltime: {},
  badges: { season: true },
  players: { player: true },
  scenarios: { season: true, player: true },
  compare: { season: true },
  store: {},
};
type EventFilter = "All" | "Blind" | "Swap";
type SortDirection = "asc" | "desc";

function clean(value: any) {
  return String(value ?? "").trim();
}

function compact(value: any) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// URL-friendly player slug for shareable links, e.g. "Jim Mateunas" -> "jim-mateunas".
// Matching an incoming slug back to a player uses compact() instead (see findPlayerBySlug),
// since compact() already strips hyphens and is insensitive to spacing/punctuation either way.
function slugify(value: any) {
  return clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "");
}

function findPlayerBySlug(players: string[], slug: string) {
  const target = compact(slug);
  if (!target) return "";
  return players.find((p) => compact(p) === target) || "";
}

function isValidPlayerName(value: any) {
  const name = clean(value);
  const id = compact(name);

  if (!name) return false;
  if (/^\d+$/.test(name)) return false;
  // Spreadsheet error tokens (e.g. "#REF!", "#N/A", "#DIV/0!") that can leak
  // in from a broken upstream formula reference -- these aren't real
  // players and shouldn't be selectable anywhere on the site.
  if (/^#[A-Z0-9/]+!?\??$/i.test(name)) return false;

  return ![
    "standings",
    "overall",
    "grandtotal",
    "totalplayers",
    "ghostplayer",
    "player",
    "players",
    "playername",
    "name",
  ].includes(id);
}

function getSeason(row: any, fallback = "") {
  return clean(row.Season || row.season || row.SEASON || fallback);
}

function getPlayer(row: any) {
  return clean(
    row.Player ||
      row.playerName ||
      row["Row Labels"] ||
      row["Player Name"] ||
      row["PLAYER NAME"] ||
      row.Name ||
      row.name
  );
}

function getWeek(row: any) {
  return clean(row.Week || row.week || row.WEEK);
}

function getType(row: any) {
  return clean(row.Type || row.type || row.TYPE);
}

function numberVal(value: any) {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(String(value).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function getValue(row: any, keys: string[]) {
  for (const key of keys) {
    if (row?.[key] !== undefined && row?.[key] !== "" && row?.[key] !== null) return row[key];
  }

  const wanted = keys.map(compact);
  const found = Object.keys(row || {}).find((key) => wanted.includes(compact(key)));
  return found ? row[found] : "";
}

function getStatValue(row: any, keys: string[]) {
  return getValue(row || {}, keys);
}

function pointValue(row: any) {
  return numberVal(
    getValue(row, [
      "Overall",
      "Standing Points",
      "standing_points",
      "Points",
      "Total Points",
      "Total Pts",
    ])
  );
}

function formatValue(value: any, decimals = 2) {
  if (value === "" || value === null || value === undefined) return "-";
  const n = numberVal(value);
  if (!Number.isFinite(n)) return String(value);
  if (String(value).includes("%")) return `${n.toFixed(2)}%`;
  if (Number.isInteger(n) || decimals === 0) return String(Math.round(n));
  return n.toFixed(decimals).replace(/\.00$/, "");
}

function weekSort(a: string, b: string) {
  const an = Number(clean(a).replace(/[^0-9]/g, ""));
  const bn = Number(clean(b).replace(/[^0-9]/g, ""));
  return an - bn;
}

const seasonOrder: Record<string, number> = {
  spring: 1,
  summer: 2,
  fall: 3,
  winter: 4,
};

function seasonSort(a: string, b: string) {
  const parse = (season: string) => {
    const value = clean(season).toLowerCase();
    const yearMatch = value.match(/(\d{2,4})/);
    const year = yearMatch ? Number(yearMatch[1].slice(-2)) : 0;
    const label = Object.keys(seasonOrder).find((word) => value.includes(word)) || "spring";
    return { year, order: seasonOrder[label] || 99 };
  };

  const av = parse(a);
  const bv = parse(b);
  if (av.year !== bv.year) return av.year - bv.year;
  return av.order - bv.order;
}

type StatColumn = { label: string; keys: string[]; decimals: number; hideWhenEmpty?: boolean };

const statColumns: StatColumn[] = [
  { label: "Finish", keys: ["Finish", "Rank"], decimals: 0, hideWhenEmpty: true },
  { label: "Total Rounds", keys: ["Total Rounds"], decimals: 0 },
  { label: "Total Pts", keys: ["Total Pts", "Total Points"], decimals: 0 },
  { label: "Average PPR", keys: ["Average PPR", "PPR"], decimals: 2 },
  { label: "Opp Avg PPR", keys: ["Opponents Avg PPR", "OPPR", "Opp Avg PPR"], decimals: 2 },
  { label: "Average DPR", keys: ["Average DPR", "DPR"], decimals: 2 },
  { label: "Opp Pts", keys: ["Opponents Pts", "Opp Pts"], decimals: 0 },
  { label: "Avg Bags In", keys: ["Avg Bags In"], decimals: 2, hideWhenEmpty: true },
  { label: "Total Bags In", keys: ["Total Bags In"], decimals: 0 },
  { label: "Avg Bags In/Rd", keys: ["Avg Bags In per Rd", "Avg Bags In/Rd"], decimals: 2 },
  { label: "Bags On %", keys: ["Bags On %"], decimals: 2 },
  { label: "Bags Off %", keys: ["Bags Off %"], decimals: 2 },
  { label: "Total Bags", keys: ["Total Bags Thrown", "Total Bags"], decimals: 0 },
  { label: "Avg 4-Bagger %", keys: ["Avg 4-Bagger %"], decimals: 2 },
  { label: "Total 4-Baggers", keys: ["Total 4-Baggers", "4 Baggers"], decimals: 0 },
  { label: "1st in Stats", keys: ["1st in Stats"], decimals: 0 },
  { label: "Avg Rounds/Switch", keys: ["Avg Rounds/Swap Game", "Avg Rounds/Swap"], decimals: 2, hideWhenEmpty: true },
];

// Columns flagged hideWhenEmpty (Avg Bags In: retired with the Scoreholio
// import) only show when at least one row being displayed has a value, so
// older seasons keep the column and newer ones don't.
function visibleStatColumns(rows: any[]) {
  return statColumns.filter(
    (col) => !col.hideWhenEmpty || rows.some((row) => row && getStatValue(row, col.keys) !== "" && getStatValue(row, col.keys) !== null)
  );
}

const weeklyStatColumns = [
  { label: "PPR", keys: ["PPR"], decimals: 2 },
  { label: "Rounds", keys: ["Rounds"], decimals: 0 },
  { label: "Points", keys: ["Points"], decimals: 0 },
  { label: "OPPR", keys: ["OPPR"], decimals: 2 },
  { label: "Opp Pts", keys: ["Opp Pts"], decimals: 0 },
  { label: "DPR", keys: ["DPR"], decimals: 2 },
  { label: "4 Baggers", keys: ["4 Baggers"], decimals: 0 },
];

function eventIdentity(row: any) {
  return `${compact(getSeason(row))}|${compact(getWeek(row))}|${compact(getType(row))}|${compact(getPlayer(row))}`;
}

function mergeWeeklyRows(weeklyRows: any[], eventStatsRows: any[]) {
  const statMap = new Map<string, any>();
  for (const stat of eventStatsRows || []) {
    if (!isValidPlayerName(getPlayer(stat))) continue;
    statMap.set(eventIdentity(stat), stat);
  }

  return (weeklyRows || [])
    .filter((row) => isValidPlayerName(getPlayer(row)))
    .map((row) => {
      const stat = statMap.get(eventIdentity(row)) || {};
      return {
        ...row,
        PPR: getValue(stat, ["PPR"]),
        Rounds: getValue(stat, ["Rounds"]),
        StatPoints: getValue(stat, ["Points"]),
        OPPR: getValue(stat, ["OPPR"]),
        "Opp Pts": getValue(stat, ["Opp Pts"]),
        DPR: getValue(stat, ["DPR"]),
        "4 Baggers": getValue(stat, ["4 Baggers"]),
      };
    });
}

function summarizeSeasonStats(rows: any[]) {
  const valid = rows.filter((row) => isValidPlayerName(getPlayer(row)));
  const avg = (keys: string[], decimals = 2) => {
    const values = valid.map((row) => numberVal(getStatValue(row, keys))).filter((n) => Number.isFinite(n));
    if (!values.length) return "-";
    return formatValue(values.reduce((a, b) => a + b, 0) / values.length, decimals);
  };
  const sum = (keys: string[], decimals = 0) => {
    const total = valid.reduce((acc, row) => acc + numberVal(getStatValue(row, keys)), 0);
    return total ? formatValue(total, decimals) : "-";
  };

  return [
    { label: "Players", value: valid.length },
    { label: "Total Rounds", value: sum(["Total Rounds"], 0) },
    { label: "Total Points", value: sum(["Total Pts", "Total Points"], 0) },
    { label: "Avg PPR", value: avg(["Average PPR", "PPR"], 2) },
    { label: "Avg OPPR", value: avg(["Opponents Avg PPR", "OPPR"], 2) },
    { label: "Avg DPR", value: avg(["Average DPR", "DPR"], 2) },
    { label: "Total 4-Baggers", value: sum(["Total 4-Baggers", "4 Baggers"], 0) },
    { label: "Avg Bags On %", value: avg(["Bags On %"], 2) },
  ];
}

function summarizeEvent(rows: any[]) {
  const valid = rows.filter((row) => isValidPlayerName(getPlayer(row)));
  const avg = (key: string) => {
    const values = valid.map((row) => numberVal(row[key])).filter((n) => n !== 0);
    if (!values.length) return "-";
    return formatValue(values.reduce((a, b) => a + b, 0) / values.length, 2);
  };
  const sum = (key: string) => {
    const total = valid.reduce((acc, row) => acc + numberVal(row[key]), 0);
    return total ? formatValue(total, 0) : "-";
  };

  return [
    { label: "Players", value: valid.length },
    { label: "Total Rounds", value: sum("Rounds") },
    { label: "Total Points", value: sum("StatPoints") },
    { label: "Avg PPR", value: avg("PPR") },
    { label: "Avg OPPR", value: avg("OPPR") },
    { label: "Avg DPR", value: avg("DPR") },
    { label: "Opp Points", value: sum("Opp Pts") },
    { label: "4 Baggers", value: sum("4 Baggers") },
  ];
}

type EventView = "Overall" | "Blind" | "Swap";
const EVENT_VIEW_OPTIONS: { value: EventView; label: string }[] = [
  { value: "Overall", label: "Overall (Blind Draw + Switch)" },
  { value: "Blind", label: "Blind Draw only" },
  { value: "Swap", label: "Switch only" },
];

// Season stat rows (same shape as the stored season stats) built from one
// event type's per-week stats, so the Stats and All-Time tabs can show Blind
// Draw or Switch on its own. Totals are sums; averages come from those totals.
function buildTypeSeasonStats(eventStatsRows: any[], weeklyRows: any[], type: "Blind" | "Swap") {
  const rows = eventStatsRows.filter((r) => getType(r) === type && isValidPlayerName(getPlayer(r)));

  // "1st in Stats": top PPR of each week's import for this event type.
  const topPpr = new Map<string, { player: string; ppr: number }>();
  for (const r of rows) {
    const key = `${getSeason(r)}|${getWeek(r)}`;
    const ppr = numberVal(r.PPR);
    const best = topPpr.get(key);
    if (!best || ppr > best.ppr) topPpr.set(key, { player: getPlayer(r), ppr });
  }

  // Switch games played, for Avg Rounds/Switch.
  const games = new Map<string, number>();
  for (const w of weeklyRows) {
    if (getType(w) !== type) continue;
    games.set(`${getSeason(w)}|${getWeek(w)}|${getPlayer(w)}`, numberVal(w.Wins) + numberVal(w.Losses));
  }

  const byKey = new Map<string, any>();
  for (const r of rows) {
    const season = getSeason(r);
    const name = getPlayer(r);
    const key = `${season}|${name}`;
    let a = byKey.get(key);
    if (!a) {
      a = { season, name, rounds: 0, pts: 0, oppPts: 0, fours: 0, bagsIn: 0, bagsOn: 0, bagsOff: 0, bags: 0, hasBags: false, firsts: 0, games: 0 };
      byKey.set(key, a);
    }
    a.rounds += numberVal(r.Rounds);
    a.pts += numberVal(r.Points);
    a.oppPts += numberVal(r["Opp Pts"]);
    a.fours += numberVal(r["4 Baggers"]);
    if (r.TotalBags !== null && r.TotalBags !== undefined) {
      a.hasBags = true;
      a.bags += numberVal(r.TotalBags);
      a.bagsIn += numberVal(r.BagsIn);
      a.bagsOn += numberVal(r.BagsOn);
      a.bagsOff += numberVal(r.BagsOff);
    }
    if (topPpr.get(`${season}|${getWeek(r)}`)?.player === name) a.firsts += 1;
    a.games += games.get(`${season}|${getWeek(r)}|${name}`) || 0;
  }

  const round2 = (v: number) => Math.round(v * 100) / 100;
  return Array.from(byKey.values()).map((a) => ({
    Season: a.season,
    Player: a.name,
    playerName: a.name,
    "Total Rounds": a.rounds,
    "Total Pts": a.pts,
    "Average PPR": a.rounds ? round2(a.pts / a.rounds) : "",
    "Opponents Avg PPR": a.rounds ? round2(a.oppPts / a.rounds) : "",
    "Average DPR": a.rounds ? round2((a.pts - a.oppPts) / a.rounds) : "",
    "Opponents Pts": a.oppPts,
    "Total Bags In": a.hasBags ? a.bagsIn : "",
    "Avg Bags In per Rd": a.hasBags && a.rounds ? round2(a.bagsIn / a.rounds) : "",
    "Bags On %": a.hasBags && a.bags ? round2((a.bagsOn / a.bags) * 100) : "",
    "Bags Off %": a.hasBags && a.bags ? round2((a.bagsOff / a.bags) * 100) : "",
    "Total Bags Thrown": a.hasBags ? a.bags : "",
    "Avg 4-Bagger %": a.rounds ? round2((a.fours / a.rounds) * 100) : "",
    "Total 4-Baggers": a.fours,
    "1st in Stats": a.firsts,
    "Avg Rounds/Swap Game": type === "Swap" && a.games ? round2(a.rounds / a.games) : "",
  }));
}

// Career (all-time, cross-season) totals per player, built from the same
// per-season Stats rows the Season Stats tab uses. Counting stats (rounds,
// points, bags, 4-baggers) are straight sums across every season on record.
// Rate stats are recomputed from those sums where the underlying formula is
// known (PPR/OPPR/DPR, Bags On %, Avg Bags In/Rd) rather than averaged, so a
// 3-round cameo season can't skew a rate the way a naive average would; the
// couple of rate stats without a documented sum-based formula (4-Bagger %,
// Bags Off %, Rounds/Swap) fall back to a rounds-weighted average instead of
// a guessed formula.
function aggregateCareerStats(rows: any[]) {
  const byPlayer = new Map<string, any[]>();
  for (const row of rows) {
    const name = getPlayer(row);
    if (!isValidPlayerName(name)) continue;
    if (!byPlayer.has(name)) byPlayer.set(name, []);
    byPlayer.get(name)!.push(row);
  }

  const sumKeys = (playerRows: any[], keys: string[]) =>
    playerRows.reduce((acc, row) => acc + numberVal(getStatValue(row, keys)), 0);

  const roundsWeightedAvg = (playerRows: any[], keys: string[]) => {
    let weightedTotal = 0;
    let weightTotal = 0;
    for (const row of playerRows) {
      const weight = numberVal(getStatValue(row, ["Total Rounds"]));
      weightedTotal += numberVal(getStatValue(row, keys)) * weight;
      weightTotal += weight;
    }
    return weightTotal ? weightedTotal / weightTotal : 0;
  };

  return Array.from(byPlayer.entries()).map(([name, playerRows]) => {
    const totalRounds = sumKeys(playerRows, ["Total Rounds"]);
    const totalPts = sumKeys(playerRows, ["Total Pts", "Total Points"]);
    const totalOppPts = sumKeys(playerRows, ["Opponents Pts", "Opp Pts"]);
    const totalBagsIn = sumKeys(playerRows, ["Total Bags In"]);
    const totalBags = sumKeys(playerRows, ["Total Bags Thrown", "Total Bags"]);
    const total4Baggers = sumKeys(playerRows, ["Total 4-Baggers", "4 Baggers"]);
    const totalFirsts = sumKeys(playerRows, ["1st in Stats"]);
    const avgPPR = totalRounds ? totalPts / totalRounds : 0;
    const avgOPPR = totalRounds ? totalOppPts / totalRounds : 0;

    return {
      name,
      seasonsPlayed: playerRows.length,
      totalRounds,
      totalPts,
      totalOppPts,
      avgPPR,
      avgOPPR,
      avgDPR: avgPPR - avgOPPR,
      bagsOnPct: totalBags ? (totalBagsIn / totalBags) * 100 : 0,
      avgBagsInPerRd: totalRounds ? totalBagsIn / totalRounds : 0,
      totalBagsIn,
      totalBags,
      avgBaggerPct: roundsWeightedAvg(playerRows, ["Avg 4-Bagger %"]),
      total4Baggers,
      avgBagsOffPct: roundsWeightedAvg(playerRows, ["Bags Off %"]),
      avgRoundsPerSwap: roundsWeightedAvg(playerRows, ["Avg Rounds/Swap Game", "Avg Rounds/Swap"]),
      totalFirsts,
    };
  });
}

function standardDeviation(values: number[]) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

// Picks the best value out of a list of {name, value} entries and returns
// every name tied for it -- ties are common with small league sizes, and a
// badge that silently picked one of several tied players would look wrong
// to everyone else who actually earned it too.
function pickLeaders(entries: { name: string; value: number }[], lowerIsBetter = false) {
  const valid = entries.filter((e) => e.name && Number.isFinite(e.value));
  if (!valid.length) return { winners: [] as string[], value: null as number | null };

  const best = valid.reduce(
    (acc, e) => (lowerIsBetter ? Math.min(acc, e.value) : Math.max(acc, e.value)),
    lowerIsBetter ? Infinity : -Infinity
  );

  const winners = Array.from(new Set(valid.filter((e) => e.value === best).map((e) => e.name)));
  return { winners, value: best };
}

const MIN_SEASON_ROUNDS_FOR_RATE_BADGES = 30;
const MIN_WEEKS_FOR_CONSISTENCY_BADGE = 4;

// Season-long badges, recomputed live from whatever weeks have been uploaded
// so far -- they can change hands week to week right up until the season
// ends, which is the point (it gives people a reason to check back).
function computeSeasonBadges(seasonRows: any[], weeklyRows: any[], priorSeasonRows: any[], careerByName: Map<string, any>) {
  const valid = seasonRows.filter((row) => isValidPlayerName(getPlayer(row)));
  const badges: any[] = [];

  const roundsByPlayer = new Map<string, number>();
  for (const row of valid) roundsByPlayer.set(getPlayer(row), numberVal(getStatValue(row, ["Total Rounds"])));

  const finishEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Finish", "Rank"])) }))
    .filter((e) => e.value > 0);
  if (finishEntries.length) {
    const { winners, value } = pickLeaders(finishEntries, true);
    badges.push({
      id: "points-champion",
      icon: "🏆",
      title: "Points Champion",
      description: "Best final standing this season.",
      winners,
      display: value ? `Finished #${value}` : "",
    });
  }

  const weeksByPlayer = new Map<string, Set<string>>();
  for (const row of weeklyRows) {
    const name = getPlayer(row);
    if (!isValidPlayerName(name)) continue;
    if (!weeksByPlayer.has(name)) weeksByPlayer.set(name, new Set());
    weeksByPlayer.get(name)!.add(getWeek(row));
  }
  const totalWeeksInSeason = new Set(weeklyRows.map(getWeek).filter(Boolean)).size;
  const attendanceEntries = Array.from(weeksByPlayer.entries()).map(([name, weeks]) => ({ name, value: weeks.size }));

  {
    const { winners, value } = pickLeaders(attendanceEntries);
    badges.push({
      id: "iron-man",
      icon: "🦾",
      title: "Iron Man",
      description: "Played in the most weeks this season.",
      winners,
      display: value ? `${value} week${value === 1 ? "" : "s"} played` : "",
    });
  }

  if (totalWeeksInSeason > 0) {
    const perfect = attendanceEntries.filter((e) => e.value === totalWeeksInSeason).map((e) => e.name);
    if (perfect.length) {
      badges.push({
        id: "perfect-attendance",
        icon: "📅",
        title: "Perfect Attendance",
        description: `Played every one of the ${totalWeeksInSeason} weeks so far.`,
        winners: perfect,
        display: `${totalWeeksInSeason}/${totalWeeksInSeason} weeks`,
      });
    }
  }

  const pprEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Average PPR", "PPR"])) }))
    .filter((e) => (roundsByPlayer.get(e.name) || 0) >= MIN_SEASON_ROUNDS_FOR_RATE_BADGES);
  {
    const { winners, value } = pickLeaders(pprEntries);
    badges.push({
      id: "offensive-machine",
      icon: "🔥",
      title: "Offensive Machine",
      description: `Highest scoring average (min ${MIN_SEASON_ROUNDS_FOR_RATE_BADGES} rounds played).`,
      winners,
      display: value !== null ? `${value.toFixed(2)} PPR` : "",
    });
  }

  const opprEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Opponents Avg PPR", "OPPR"])) }))
    .filter((e) => (roundsByPlayer.get(e.name) || 0) >= MIN_SEASON_ROUNDS_FOR_RATE_BADGES);
  {
    const { winners, value } = pickLeaders(opprEntries, true);
    badges.push({
      id: "defensive-wall",
      icon: "🧱",
      title: "Defensive Wall",
      description: `Held opponents to the fewest points per round (min ${MIN_SEASON_ROUNDS_FOR_RATE_BADGES} rounds played).`,
      winners,
      display: value !== null ? `${value.toFixed(2)} OPPR allowed` : "",
    });
  }

  const baggerPctEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Avg 4-Bagger %"])) }))
    .filter((e) => (roundsByPlayer.get(e.name) || 0) >= MIN_SEASON_ROUNDS_FOR_RATE_BADGES);
  {
    const { winners, value } = pickLeaders(baggerPctEntries);
    badges.push({
      id: "sharpshooter",
      icon: "🎯",
      title: "Sharpshooter",
      description: `Highest 4-bagger rate (min ${MIN_SEASON_ROUNDS_FOR_RATE_BADGES} rounds played).`,
      winners,
      display: value !== null ? `${value.toFixed(2)}%` : "",
    });
  }

  const totalBaggerEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Total 4-Baggers", "4 Baggers"])) }))
    .filter((e) => e.value > 0);
  {
    const { winners, value } = pickLeaders(totalBaggerEntries);
    badges.push({
      id: "bag-assassin",
      icon: "💥",
      title: "Bag Assassin",
      description: "Most 4-baggers thrown this season.",
      winners,
      display: value !== null ? `${Math.round(value)} 4-baggers` : "",
    });
  }

  const bagsOnEntries = valid
    .map((row) => ({ name: getPlayer(row), value: numberVal(getStatValue(row, ["Bags On %"])) }))
    .filter((e) => e.value > 0);
  {
    const { winners, value } = pickLeaders(bagsOnEntries);
    badges.push({
      id: "bullseye",
      icon: "🏹",
      title: "Bullseye",
      description: "Highest percentage of bags landing on the board this season.",
      winners,
      display: value !== null ? `${value.toFixed(2)}%` : "",
    });
  }

  const pointsByPlayer = new Map<string, number[]>();
  for (const row of weeklyRows) {
    const name = getPlayer(row);
    if (!isValidPlayerName(name)) continue;
    const pts = numberVal(row.Points);
    if (!pts) continue;
    if (!pointsByPlayer.has(name)) pointsByPlayer.set(name, []);
    pointsByPlayer.get(name)!.push(pts);
  }
  const consistencyEntries = Array.from(pointsByPlayer.entries())
    .filter(([, pts]) => pts.length >= MIN_WEEKS_FOR_CONSISTENCY_BADGE)
    .map(([name, pts]) => ({ name, value: standardDeviation(pts) }));
  {
    const { winners, value } = pickLeaders(consistencyEntries, true);
    badges.push({
      id: "iceman",
      icon: "🧊",
      title: "Iceman",
      description: `Most consistent week-to-week finishes (min ${MIN_WEEKS_FOR_CONSISTENCY_BADGE} weeks played).`,
      winners,
      display: value !== null ? `±${value.toFixed(1)} pts` : "",
    });
  }

  if (priorSeasonRows.length) {
    const priorFinishByName = new Map<string, number>();
    for (const row of priorSeasonRows) {
      const name = getPlayer(row);
      const finish = numberVal(getStatValue(row, ["Finish", "Rank"]));
      if (isValidPlayerName(name) && finish > 0) priorFinishByName.set(name, finish);
    }

    const improvedEntries = valid
      .map((row) => {
        const name = getPlayer(row);
        const currentFinish = numberVal(getStatValue(row, ["Finish", "Rank"]));
        const priorFinish = priorFinishByName.get(name);
        if (!currentFinish || !priorFinish) return null;
        return { name, value: priorFinish - currentFinish };
      })
      .filter((e): e is { name: string; value: number } => !!e && e.value > 0);

    if (improvedEntries.length) {
      const { winners, value } = pickLeaders(improvedEntries);
      badges.push({
        id: "most-improved",
        icon: "🚀",
        title: "Most Improved",
        description: "Biggest jump in final standing vs. last season.",
        winners,
        display: value !== null ? `Up ${value} spot${value === 1 ? "" : "s"}` : "",
      });
    }
  }

  const rookieEntries = valid
    .map((row) => {
      const name = getPlayer(row);
      const career = careerByName.get(name);
      if (!career || career.seasonsPlayed !== 1) return null;
      const finish = numberVal(getStatValue(row, ["Finish", "Rank"]));
      if (!finish) return null;
      return { name, value: finish };
    })
    .filter((e): e is { name: string; value: number } => !!e);

  if (rookieEntries.length) {
    const { winners, value } = pickLeaders(rookieEntries, true);
    badges.push({
      id: "rookie-standout",
      icon: "🌱",
      title: "Rookie Standout",
      description: "Best finish this season among first-timers.",
      winners,
      display: value !== null ? `Finished #${value}` : "",
    });
  }

  return badges;
}

// Week-specific badges. Rewards more than just "who won the week" -- offense,
// defense, volume, and a personal-best callout so players who aren't
// contending for the top spot still have something to check for.
function computeWeeklyBadges(weekRows: any[], seasonWeekScores: any[], weekNumber: number, allWeeklyForSeason: any[]) {
  if (!weekNumber) return [];

  const badges: any[] = [];
  const validWeekRows = weekRows.filter((row) => isValidPlayerName(getPlayer(row)));

  const scoreEntries = seasonWeekScores
    .filter((row) => isValidPlayerName(getPlayer(row)) && numberVal(row.WeekNumber) === weekNumber)
    .map((row) => ({ name: getPlayer(row), value: numberVal(row.Score) }))
    .filter((e) => e.value > 0);

  if (scoreEntries.length) {
    const { winners, value } = pickLeaders(scoreEntries);
    badges.push({
      id: "weekly-champ",
      icon: "👑",
      title: "Weekly Champ",
      description: "Highest scoring week.",
      winners,
      display: value !== null ? `${formatValue(value, 0)} pts` : "",
    });
  }

  const prevWeekScores = new Map(
    seasonWeekScores
      .filter((row) => isValidPlayerName(getPlayer(row)) && numberVal(row.WeekNumber) === weekNumber - 1)
      .map((row) => [getPlayer(row), numberVal(row.Score)])
  );
  // Someone who sat out last week and is just showing up this week isn't a
  // "riser" -- that's not an improvement over anything. Requiring an actual
  // played row for the prior week (rather than just a non-null score) also
  // guards against a sheet that zero-fills a bye week's score instead of
  // leaving the cell blank, which would otherwise look like a huge jump
  // from 0.
  const playedPrevWeek = new Set(
    allWeeklyForSeason
      .filter((row) => isValidPlayerName(getPlayer(row)) && numberVal(getWeek(row)) === weekNumber - 1)
      .map((row) => getPlayer(row))
  );
  const riserEntries = scoreEntries
    .map((entry) => {
      if (!playedPrevWeek.has(entry.name)) return null;
      const prev = prevWeekScores.get(entry.name);
      if (prev === undefined) return null;
      return { name: entry.name, value: entry.value - prev };
    })
    .filter((e): e is { name: string; value: number } => !!e && e.value > 0);

  if (riserEntries.length) {
    const { winners, value } = pickLeaders(riserEntries);
    badges.push({
      id: "biggest-riser",
      icon: "📈",
      title: "Biggest Riser",
      description: "Biggest jump in weekly score vs. last week (must have played both weeks).",
      winners,
      display: value !== null ? `+${formatValue(value, 0)} pts` : "",
    });
  }

  const byPlayer = new Map<string, { ppr: number[]; oppr: number[]; fourBaggers: number; rounds: number }>();
  for (const row of validWeekRows) {
    const name = getPlayer(row);
    if (!byPlayer.has(name)) byPlayer.set(name, { ppr: [], oppr: [], fourBaggers: 0, rounds: 0 });
    const bucket = byPlayer.get(name)!;
    const ppr = numberVal(getStatValue(row, ["PPR"]));
    const oppr = numberVal(getStatValue(row, ["OPPR"]));
    if (ppr) bucket.ppr.push(ppr);
    if (oppr) bucket.oppr.push(oppr);
    bucket.fourBaggers += numberVal(getStatValue(row, ["4 Baggers"]));
    bucket.rounds += numberVal(getStatValue(row, ["Rounds"]));
  }

  const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN);

  const pprWeekEntries = Array.from(byPlayer.entries())
    .map(([name, b]) => ({ name, value: avg(b.ppr) }))
    .filter((e) => Number.isFinite(e.value));
  {
    const { winners, value } = pickLeaders(pprWeekEntries);
    badges.push({
      id: "sharpshooter-week",
      icon: "🎯",
      title: "Sharpshooter of the Week",
      description: "Highest scoring average this week.",
      winners,
      display: value !== null ? `${value.toFixed(2)} PPR` : "",
    });
  }

  const opprWeekEntries = Array.from(byPlayer.entries())
    .map(([name, b]) => ({ name, value: avg(b.oppr) }))
    .filter((e) => Number.isFinite(e.value));
  {
    const { winners, value } = pickLeaders(opprWeekEntries, true);
    badges.push({
      id: "lockdown-week",
      icon: "🧱",
      title: "Lockdown Defense",
      description: "Held opponents to the fewest points per round this week.",
      winners,
      display: value !== null ? `${value.toFixed(2)} OPPR allowed` : "",
    });
  }

  const baggerWeekEntries = Array.from(byPlayer.entries())
    .map(([name, b]) => ({ name, value: b.fourBaggers }))
    .filter((e) => e.value > 0);
  {
    const { winners, value } = pickLeaders(baggerWeekEntries);
    badges.push({
      id: "bag-frenzy",
      icon: "💣",
      title: "4-Bagger Frenzy",
      description: "Most 4-baggers thrown this week.",
      winners,
      display: value !== null ? `${Math.round(value)} 4-baggers` : "",
    });
  }

  const grinderEntries = Array.from(byPlayer.entries())
    .map(([name, b]) => ({ name, value: b.rounds }))
    .filter((e) => e.value > 0);
  {
    const { winners, value } = pickLeaders(grinderEntries);
    badges.push({
      id: "grinder",
      icon: "🥵",
      title: "Grinder",
      description: "Most rounds played this week.",
      winners,
      display: value !== null ? `${Math.round(value)} rounds` : "",
    });
  }

  const historyByPlayer = new Map<string, { week: number; ppr: number }[]>();
  for (const row of allWeeklyForSeason) {
    const name = getPlayer(row);
    if (!isValidPlayerName(name)) continue;
    const wn = numberVal(getWeek(row));
    const ppr = numberVal(getStatValue(row, ["PPR"]));
    if (!wn || !ppr) continue;
    if (!historyByPlayer.has(name)) historyByPlayer.set(name, []);
    historyByPlayer.get(name)!.push({ week: wn, ppr });
  }

  const personalBests: string[] = [];
  for (const [name, bucket] of historyByPlayer) {
    const thisWeek = byPlayer.get(name);
    if (!thisWeek || !thisWeek.ppr.length) continue;
    const priorWeeks = bucket.filter((b) => b.week < weekNumber);
    if (!priorWeeks.length) continue;
    const thisWeekPPR = avg(thisWeek.ppr);
    const priorMax = Math.max(...priorWeeks.map((b) => b.ppr));
    if (thisWeekPPR > priorMax) personalBests.push(name);
  }

  if (personalBests.length) {
    badges.push({
      id: "personal-best",
      icon: "🌟",
      title: "Personal Best",
      description: "Set a new season-high PPR this week.",
      winners: personalBests,
      display: "New high!",
    });
  }

  return badges;
}

function sumBestScores(scores: number[], count = 9) {
  return [...scores].sort((a, b) => b - a).slice(0, count).reduce((acc, value) => acc + value, 0);
}

function highestScore(scores: number[]) {
  return scores.length ? Math.max(...scores) : 0;
}

// "lowest": the typed score is one more score for the player, so the best-9 rule
// pushes out their lowest counted one (a missed week counts as nothing). It can
// only help; a score below their lowest counted one changes nothing.
// "week": the typed score goes into that specific week. For a week that hasn't
// been played that's the same thing; for a played week it overwrites the real score.
type ScenarioMode = "lowest" | "week";

function buildPlayerWeekScores(rows: any[], playerName: string, mode: ScenarioMode, scenarioWeek: string, projectedValue?: string) {
  const byWeek = new Map<number, number>();

  for (const row of rows) {
    if (getPlayer(row) !== playerName) continue;
    const weekNumber = numberVal(row.WeekNumber || getWeek(row));
    if (!weekNumber) continue;
    byWeek.set(weekNumber, numberVal(row.Score));
  }

  if (projectedValue !== undefined && projectedValue !== "") {
    if (mode === "lowest") {
      // A week number no real week uses, so it's added alongside the real scores.
      byWeek.set(-1, numberVal(projectedValue));
    } else {
      const scenarioWeekNumber = numberVal(scenarioWeek);
      if (scenarioWeekNumber) byWeek.set(scenarioWeekNumber, numberVal(projectedValue));
    }
  }

  return Array.from(byWeek.values());
}

function getCurrentRank(standings: { name: string; points: number }[], playerName: string) {
  const key = compact(playerName);
  const index = standings.findIndex((row) => compact(row.name) === key);
  return index >= 0 ? index + 1 : null;
}

// A season is 12 league nights and each player's best 9 count toward the total.
const SEASON_WEEKS = 12;
const BEST_WEEKS_COUNTED = 9;

type OverallRow = {
  name: string;
  rank: number;
  /** Index 0 is Week 1. null = the league hasn't played that week yet; 0 = it was played and this player wasn't there. */
  scores: (number | null)[];
  /** True for a score that doesn't count toward the total (only once a player has more than 9 weeks). */
  dropped: boolean[];
  weeksPlayed: number;
  total: number;
};

// The old spreadsheet's "Overall" tab: every player's score for every week plus
// the season total. A week the league played but the player missed is a 0, and a
// week nobody has played yet is left empty so it isn't mistaken for a miss.
// Ranks follow the official standings order (rankedNames) so they always match
// the Overview leaderboard, including how ties were broken.
function buildOverallGrid(scoreRows: any[], rankedNames: string[]) {
  const byPlayer = new Map<string, { name: string; weeks: Map<number, number> }>();
  const leaguePlayed = new Set<number>();

  for (const row of scoreRows) {
    const weekNumber = numberVal(row.WeekNumber || getWeek(row));
    if (!weekNumber) continue;
    const name = getPlayer(row);
    const key = compact(name);
    if (!key) continue;
    const entry = byPlayer.get(key) || { name, weeks: new Map<number, number>() };
    const score = numberVal(row.Score);
    entry.weeks.set(weekNumber, score);
    byPlayer.set(key, entry);
    if (score > 0) leaguePlayed.add(weekNumber);
  }

  const playedWeeks = Array.from(leaguePlayed).sort((a, b) => a - b);
  const weekCount = Math.max(SEASON_WEEKS, ...playedWeeks);
  const dropCount = Math.max(0, playedWeeks.length - BEST_WEEKS_COUNTED);
  const standingIndex = new Map(rankedNames.map((name, index) => [compact(name), index]));

  const rows = Array.from(byPlayer.entries())
    .map(([key, { name, weeks }]) => {
      const scores: (number | null)[] = Array.from({ length: weekCount }, (_, i) =>
        leaguePlayed.has(i + 1) ? weeks.get(i + 1) ?? 0 : null
      );
      // The lowest scores are the ones that don't count; a missed week (0) goes first.
      const dropWeeks = new Set(
        playedWeeks
          .map((week) => ({ week, score: scores[week - 1] ?? 0 }))
          .sort((a, b) => a.score - b.score || a.week - b.week)
          .slice(0, dropCount)
          .map((entry) => entry.week)
      );
      const dropped = scores.map((_, i) => dropWeeks.has(i + 1));
      const total = scores.reduce<number>((sum, score, i) => (score !== null && !dropped[i] ? sum + score : sum), 0);
      const weeksPlayed = scores.filter((score) => score !== null && score > 0).length;
      const best = Math.max(0, ...scores.map((score) => score ?? 0));
      return { key, name, scores, dropped, weeksPlayed, total, best };
    })
    .filter((row) => row.weeksPlayed > 0)
    .sort((a, b) => {
      const ai = standingIndex.get(a.key) ?? Infinity;
      const bi = standingIndex.get(b.key) ?? Infinity;
      if (ai !== bi) return ai - bi;
      return b.total - a.total || b.best - a.best || a.name.localeCompare(b.name);
    });

  const grid: OverallRow[] = rows.map((row, index) => ({
    name: row.name,
    rank: index + 1,
    scores: row.scores,
    dropped: row.dropped,
    weeksPlayed: row.weeksPlayed,
    total: row.total,
  }));
  const attendance = Array.from({ length: weekCount }, (_, i) =>
    leaguePlayed.has(i + 1) ? grid.filter((row) => (row.scores[i] ?? 0) > 0).length : null
  );

  return { rows: grid, weekCount, playedWeeks, attendance };
}

// Gold/silver/bronze treatment for the top 3 spots on a leaderboard. Ranks
// below 3 get no special styling.
function podiumStyle(rank: number) {
  if (rank === 1) {
    return {
      medal: "🥇",
      rowClass: "bg-gradient-to-r from-brand-gold/15 via-transparent to-transparent",
      textClass: "text-brand-gold",
    };
  }
  if (rank === 2) {
    return {
      medal: "🥈",
      rowClass: "bg-gradient-to-r from-brand-silver/10 via-transparent to-transparent",
      textClass: "text-brand-silver",
    };
  }
  if (rank === 3) {
    return {
      medal: "🥉",
      rowClass: "bg-gradient-to-r from-brand-bronze/15 via-transparent to-transparent",
      textClass: "text-brand-bronze",
    };
  }
  return { medal: null, rowClass: "", textClass: "text-brand-text" };
}

// Turns a timestamp into "3 minutes ago" style text. Falls back to a plain
// date/time once it's more than a day old, since "37 hours ago" stops being
// useful.
function formatRelativeTime(dateString?: string) {
  if (!dateString) return "No upload date found";
  const then = new Date(dateString).getTime();
  if (Number.isNaN(then)) return "No upload date found";

  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 15) return "just now";
  if (seconds < 60) return `${seconds} seconds ago`;

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;

  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;

  return new Date(dateString).toLocaleString();
}

// Keeps its own tick so "X minutes ago" advances on its own without needing
// the whole page to re-render.
// Shows when results were last imported (never the page-load time) and the newest week in the
// selected season. Renders nothing if neither is known.
function LastUpdated({ value, throughWeek }: { value?: string; throughWeek?: string }) {
  const date = value ? new Date(value) : null;
  const valid = !!date && !Number.isNaN(date.getTime());
  const text = [
    valid ? `Updated ${date!.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "",
    throughWeek ? `Results through ${throughWeek}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (!text) return null;

  return (
    <div className="text-xs text-brand-textMuted md:text-sm" title={valid ? date!.toLocaleString() : undefined}>
      {text}
    </div>
  );
}

// Smoothly animates between a stat's previous and next value instead of it
// just popping to the new number whenever a filter/season/player selection
// changes. `target` is null for anything non-numeric (a name, a "-"
// placeholder) -- callers simply don't animate those.
function useCountUp(target: number | null, duration = 700) {
  const [display, setDisplay] = useState(target ?? 0);
  const fromRef = useRef(target ?? 0);

  useEffect(() => {
    if (target === null) return;
    const from = fromRef.current;
    const to = target;
    if (from === to) {
      setDisplay(to);
      return;
    }
    let frame: number;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (to - from) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        fromRef.current = to;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return display;
}

// Parses an already-formatted stat ("8.52", "4784", "37.16%") back into a
// number + decimals + suffix so it can be animated and re-rendered looking
// identical to the static version. Returns null for anything that isn't a
// plain formatted number (a player's name, a "-" placeholder), so callers
// know to just render the value as-is with no animation.
function parseAnimatable(value: any) {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(-?\d+(?:\.\d+)?)(%?)$/);
  if (!match) return null;
  const numeric = match[1];
  const dot = numeric.indexOf(".");
  const decimals = dot === -1 ? 0 : numeric.length - dot - 1;
  return { target: Number(numeric), decimals, suffix: match[2] };
}

function AnimatedNumber({ value }: { value: any }) {
  const parsed = parseAnimatable(value);
  const animated = useCountUp(parsed ? parsed.target : null);
  if (!parsed) return <>{value}</>;
  return (
    <>
      {animated.toFixed(parsed.decimals)}
      {parsed.suffix}
    </>
  );
}

// Series colors: brand orange for the headline stat, warm off-white for the
// comparison line (pure white glared against the dark panel).
const CHART_COLORS = {
  primary: "#f04a22",
  secondary: "#d6d3cd",
} as const;

// Recharts defaults to a white tooltip and mid-grey axes; match the dark
// brand surfaces instead (brand.raised / textMuted / textSecondary).
const CHART_AXIS = {
  stroke: "rgba(255,255,255,0.15)",
  tick: { fill: "#9a9a9a", fontSize: 12 },
  tickLine: false,
} as const;

const CHART_TOOLTIP = {
  contentStyle: {
    background: "#1c1a17",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 12,
    color: "#f5f5f0",
    fontSize: 13,
  },
  labelStyle: { color: "#c9c5bf", fontWeight: 700, marginBottom: 4 },
  itemStyle: { color: "#f5f5f0" },
  cursor: { stroke: "rgba(255,255,255,0.2)" },
} as const;

// initialView is the server-rendered standings shown until the season data
// arrives, so the page isn't an empty skeleton to crawlers or first paint.
export default function LeagueClient({ initialView }: { initialView?: React.ReactNode } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [season, setSeason] = useState("");
  const [eventView, setEventView] = useState<EventView>("Overall");
  const [media, setMedia] = useState<MediaFeedItem[] | null>(null);
  const [recaps, setRecaps] = useState<RecapFeedItem[] | null>(null);
  const [player, setPlayer] = useState("All Players");
  const [dashboardWeek, setDashboardWeek] = useState("All Weeks");
  const [type, setType] = useState<"Blind" | "Swap">("Swap");
  const [week, setWeek] = useState("");
  const [profileSeason, setProfileSeason] = useState("All Seasons");
  const [profileWeek, setProfileWeek] = useState("All Weeks");
  const [profileType, setProfileType] = useState<EventFilter>("All");
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [sortKey, setSortKey] = useState("Total Pts");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [selectedStatsPlayers, setSelectedStatsPlayers] = useState<string[]>([]);
  const [statsPlayerFilter, setStatsPlayerFilter] = useState("");
  const [scenarioMode, setScenarioMode] = useState<ScenarioMode>("lowest");
  const [scenarioWeek, setScenarioWeek] = useState("");
  const [scenarioInputs, setScenarioInputs] = useState<Record<string, string>>({});
  // Row order is held still while a score box is being typed in, so the row doesn't jump away mid-keystroke.
  const [scenarioFrozenOrder, setScenarioFrozenOrder] = useState<string[] | null>(null);
  const [careerSortKey, setCareerSortKey] = useState("totalPts");
  const [careerSortDirection, setCareerSortDirection] = useState<SortDirection>("desc");
  const [urlReady, setUrlReady] = useState(false);

  useEffect(() => {
    fetch("/api/data")
      .then((res) => res.json())
      .then((loaded) => {
        const seasons = loaded.seasons || [];
        const latestSeason = seasons[seasons.length - 1] || "";
        const validPlayers = (loaded.players || []).filter(isValidPlayerName);

        setData(loaded);

        // A shared/bookmarked link (?player=jim-mateunas&tab=players&season=...)
        // takes priority over the defaults so it lands exactly where it was shared from.
        const urlSeason = searchParams.get("season");
        const urlTab = searchParams.get("tab");
        const urlPlayerSlug = searchParams.get("player");
        const matchedPlayer = urlPlayerSlug ? findPlayerBySlug(validPlayers, urlPlayerSlug) : "";

        setSeason(urlSeason && seasons.includes(urlSeason) ? urlSeason : latestSeason);

        // ?week=Week 2 (used by the homepage recap links) opens that week.
        const urlWeek = searchParams.get("week");
        if (urlWeek && /^Week \d+$/.test(urlWeek)) setDashboardWeek(urlWeek);

        if (matchedPlayer) {
          setPlayer(matchedPlayer);
          setProfileSeason("All Seasons");
          setTab("players");
        } else {
          // "standings" used to be its own tab; it's the Overview leaderboard now.
          if (urlTab && (TAB_IDS as string[]).includes(urlTab)) setTab(urlTab === "standings" ? "dashboard" : (urlTab as Tab));
          setProfileSeason(latestSeason);
        }

        setUrlReady(true);
      });
    // Only ever runs once on mount to read the initial URL -- afterwards the
    // effect below is the one source of truth writing the URL back out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keeps the URL in sync with the current view so any state (season, tab, a
  // selected player) can be copied/bookmarked/shared and land back in the
  // same place. Guarded by urlReady so this doesn't fire (and clobber the
  // just-parsed URL) before the initial load above has had a chance to read it.
  useEffect(() => {
    if (!urlReady) return;
    const params = new URLSearchParams();
    params.set("tab", tab);
    if (season) params.set("season", season);
    if (player !== "All Players") params.set("player", slugify(player));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [tab, season, player, urlReady, pathname, router]);

  const seasons = useMemo(() => [...(data?.seasons || [])].sort(seasonSort), [data]);
  const players = useMemo(
    () => (data?.players || []).filter(isValidPlayerName).sort((a, b) => a.localeCompare(b)),
    [data]
  );

  const eventStats = data?.eventStats || [];
  const weekScores = data?.weekScores || [];

  const allWeeklyMerged = useMemo(
    () => mergeWeeklyRows(data?.weekly || [], eventStats),
    [data, eventStats]
  );

  const seasonStatsAll = useMemo(
    () => (data?.stats || []).filter((row) => isValidPlayerName(getPlayer(row))),
    [data]
  );

  // Stats and All-Time can be narrowed to just Blind Draw or just Switch.
  const typeSeasonStatsAll = useMemo(
    () => (eventView === "Overall" ? seasonStatsAll : buildTypeSeasonStats(eventStats, data?.weekly || [], eventView)),
    [eventView, seasonStatsAll, eventStats, data]
  );

  const selectedSeasonStats = useMemo(
    () => seasonStatsAll.filter((row) => !season || getSeason(row) === season),
    [seasonStatsAll, season]
  );

  // Players who actually appear in the selected season -- pulled from Stats,
  // Standings, and Weekly rows together (rather than just one) so a player
  // never goes missing from the picker just because one of those tabs
  // happened to sync slightly ahead of the others. Falls back to the full
  // roster if data hasn't loaded for a season yet.
  const seasonPlayers = useMemo(() => {
    if (!season) return players;
    const names = new Set<string>();
    for (const row of selectedSeasonStats) names.add(getPlayer(row));
    for (const row of data?.standings || []) {
      if (getSeason(row, season) === season) {
        const name = getPlayer(row);
        if (isValidPlayerName(name)) names.add(name);
      }
    }
    for (const row of allWeeklyMerged) {
      if (getSeason(row) === season) names.add(getPlayer(row));
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [players, selectedSeasonStats, data, season, allWeeklyMerged]);

  // Every picker follows the selected season: only players who actually played
  // it are listed. The one exception is All-Time, which is career-wide and
  // keeps the full roster.
  const playerPickerOptions = tab === "alltime" ? players : seasonPlayers;

  // If the currently selected player didn't play in whatever season you just
  // switched to, drop back to "All Players" instead of silently showing a
  // player who has nothing to do with this season. Only fires on an actual
  // season *change* (tracked via prevSeasonRef) -- never on the initial load
  // (so a shared profile link still lands correctly), and never on the
  // All-Time tab, where a player's selection is season-independent.
  const prevSeasonRef = useRef("");
  useEffect(() => {
    if (!urlReady) return;
    if (prevSeasonRef.current && prevSeasonRef.current !== season) {
      if (tab !== "alltime" && player !== "All Players" && !seasonPlayers.includes(player)) {
        setPlayer("All Players");
      }
    }
    prevSeasonRef.current = season;
  }, [season, seasonPlayers, urlReady, player, tab]);

  // Standings rows jump to that player's profile, scoped to the season being viewed.
  const openPlayerProfile = (name: string) => {
    setPlayer(name);
    setProfileSeason(season || "All Seasons");
    setProfileWeek("All Weeks");
    setTab("players");
    window.scrollTo({ top: 0 });
  };

  // The official season order (what the Overview leaderboard shows), independent
  // of whichever week is picked on the Overview.
  const seasonStandings = useMemo(
    () =>
      (data?.standings || [])
        .filter((row) => isValidPlayerName(getPlayer(row)))
        .filter((row) => !season || getSeason(row, season) === season)
        .map((row) => ({ name: getPlayer(row), points: pointValue(row), raw: row }))
        .filter((row) => row.name && row.points > 0)
        .sort((a, b) => b.points - a.points),
    [data, season]
  );

  const dashboardStandings = useMemo(() => {
    if (dashboardWeek === "All Weeks") return seasonStandings;

    const totals = new Map<string, number>();
    for (const row of allWeeklyMerged) {
      if (getSeason(row) !== season) continue;
      if (getWeek(row) !== dashboardWeek) continue;
      totals.set(getPlayer(row), (totals.get(getPlayer(row)) || 0) + numberVal(row.Points));
    }

    return Array.from(totals.entries())
      .map(([name, points]) => ({ name, points, raw: {} }))
      .filter((row) => isValidPlayerName(row.name) && row.points > 0)
      .sort((a, b) => b.points - a.points);
  }, [seasonStandings, season, dashboardWeek, allWeeklyMerged]);

  const dashboardWeeks = useMemo(() => {
    const values = Array.from(
      new Set(allWeeklyMerged.filter((row) => getSeason(row) === season).map(getWeek).filter(Boolean))
    ).sort(weekSort);
    return ["All Weeks", ...values];
  }, [allWeeklyMerged, season]);

  // Points each player scored in the newest week, shown beside the season
  // total on the leaderboard so you can see who's hot right now.
  const latestWeek = dashboardWeeks.length > 1 ? dashboardWeeks[dashboardWeeks.length - 1] : "";
  const latestWeekPoints = useMemo(() => {
    const totals = new Map<string, number>();
    if (!latestWeek) return totals;
    for (const row of allWeeklyMerged) {
      if (getSeason(row) !== season || getWeek(row) !== latestWeek) continue;
      totals.set(getPlayer(row), (totals.get(getPlayer(row)) || 0) + numberVal(row.Points));
    }
    return totals;
  }, [allWeeklyMerged, season, latestWeek]);

  const weeksRowsForType = useMemo(
    () =>
      allWeeklyMerged.filter((row) => {
        return getSeason(row) === season && getType(row) === type;
      }),
    [allWeeklyMerged, season, type]
  );

  const weeks = useMemo(
    () => Array.from(new Set(weeksRowsForType.map(getWeek).filter(Boolean))).sort(weekSort),
    [weeksRowsForType]
  );

  // Open on the newest week (weeks are sorted oldest to newest).
  useEffect(() => {
    if (!week || !weeks.includes(week)) setWeek(weeks[weeks.length - 1] || "");
  }, [weeks, week]);

  // The top Week filter and this tab's week stay in step, so there's one source of truth.
  useEffect(() => {
    if (dashboardWeek !== "All Weeks" && weeks.includes(dashboardWeek) && dashboardWeek !== week) setWeek(dashboardWeek);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardWeek, weeks]);

  const visibleWeekRows = useMemo(() => {
    const weekIndex = weeks.indexOf(week);
    const prevWeek = weekIndex > 0 ? weeks[weekIndex - 1] : null;

    const prevRankByPlayer = new Map<string, number>();
    if (prevWeek) {
      for (const row of weeksRowsForType) {
        if (getWeek(row) !== prevWeek) continue;
        const rank = numberVal(row.Rank);
        if (rank) prevRankByPlayer.set(getPlayer(row), rank);
      }
    }

    return weeksRowsForType
      .filter((row) => getWeek(row) === week)
      .filter((row) => player === "All Players" || getPlayer(row) === player)
      .map((row) => {
        const currentRank = numberVal(row.Rank);
        const prevRank = prevRankByPlayer.get(getPlayer(row));
        const rankChange = prevWeek && prevRank && currentRank ? prevRank - currentRank : null;
        return { ...row, RankChange: rankChange };
      })
      .sort((a, b) => numberVal(a.Rank) - numberVal(b.Rank) || getPlayer(a).localeCompare(getPlayer(b)));
  }, [weeksRowsForType, week, weeks, player]);

  const statsTabRows = useMemo(() => {
    const selected = selectedStatsPlayers;

    const selectedColumn = statColumns.find((col) => col.label === sortKey);

    const baseRows =
      eventView === "Overall" ? selectedSeasonStats : typeSeasonStatsAll.filter((row) => !season || getSeason(row) === season);

    return baseRows
      .filter((row) => !selected.length || selected.includes(getPlayer(row)))
      .sort((a, b) => {
        if (!selectedColumn) return getPlayer(a).localeCompare(getPlayer(b));
        const av = numberVal(getStatValue(a, selectedColumn.keys));
        const bv = numberVal(getStatValue(b, selectedColumn.keys));
        if (av === bv) return getPlayer(a).localeCompare(getPlayer(b));
        return sortDirection === "asc" ? av - bv : bv - av;
      });
  }, [selectedSeasonStats, typeSeasonStatsAll, eventView, season, selectedStatsPlayers, sortKey, sortDirection]);

  const selectedProfilePlayer = player !== "All Players" ? player : "";

  const profileSeasonStats = useMemo(() => {
    if (!selectedProfilePlayer) return [];
    return seasonStatsAll
      .filter((row) => getPlayer(row) === selectedProfilePlayer)
      .filter((row) => profileSeason === "All Seasons" || getSeason(row) === profileSeason)
      .sort((a, b) => seasonSort(getSeason(a), getSeason(b)));
  }, [seasonStatsAll, selectedProfilePlayer, profileSeason]);

  const profileWeeks = useMemo(() => {
    if (!selectedProfilePlayer) return [];
    return Array.from(
      new Set(
        allWeeklyMerged
          .filter((row) => getPlayer(row) === selectedProfilePlayer)
          .filter((row) => profileSeason === "All Seasons" || getSeason(row) === profileSeason)
          .map(getWeek)
          .filter(Boolean)
      )
    ).sort(weekSort);
  }, [allWeeklyMerged, selectedProfilePlayer, profileSeason]);

  const profileWeeklyRows = useMemo(() => {
    if (!selectedProfilePlayer) return [];
    return allWeeklyMerged
      .filter((row) => getPlayer(row) === selectedProfilePlayer)
      .filter((row) => profileSeason === "All Seasons" || getSeason(row) === profileSeason)
      .filter((row) => profileWeek === "All Weeks" || getWeek(row) === profileWeek)
      .filter((row) => profileType === "All" || getType(row) === profileType)
      .sort((a, b) => seasonSort(getSeason(a), getSeason(b)) || weekSort(getWeek(a), getWeek(b)) || getType(a).localeCompare(getType(b)));
  }, [allWeeklyMerged, selectedProfilePlayer, profileSeason, profileWeek, profileType]);

  const groupedProfileWeeks = useMemo(() => {
    const groups: Record<string, any[]> = {};
    for (const row of profileWeeklyRows) {
      const key = `${getSeason(row)} - ${getWeek(row)} - ${getType(row)}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(row);
    }
    return Object.entries(groups);
  }, [profileWeeklyRows]);

  const progressData = profileSeasonStats.map((row) => ({
    label: getSeason(row),
    PPR: numberVal(getStatValue(row, ["Average PPR", "PPR"])),
    DPR: numberVal(getStatValue(row, ["Average DPR", "DPR"])),
  }));

  // Where the player sits in the season they're viewing (not shown for "All Seasons").
  const profileRank = useMemo(() => {
    if (!selectedProfilePlayer || profileSeason === "All Seasons") return null;
    const rows = (data?.standings || [])
      .filter((row) => isValidPlayerName(getPlayer(row)) && getSeason(row, profileSeason) === profileSeason)
      .map((row) => ({ name: getPlayer(row), points: pointValue(row) }))
      .filter((row) => row.points > 0)
      .sort((a, b) => b.points - a.points);
    const index = rows.findIndex((row) => row.name === selectedProfilePlayer);
    return index >= 0 ? { rank: index + 1, total: rows.length, points: rows[index].points } : null;
  }, [data, selectedProfilePlayer, profileSeason]);

  // The trend line: season by season across a career, or week by week inside one season.
  // Needs at least two points to mean anything, so a lone season shows no chart.
  const profileTrend = useMemo(() => {
    if (!selectedProfilePlayer) return null;
    if (profileSeason === "All Seasons") {
      return progressData.length >= 2 ? { title: "Season by season", data: progressData } : null;
    }
    const byWeek = new Map<string, { ppr: number[]; dpr: number[] }>();
    for (const row of allWeeklyMerged) {
      if (getPlayer(row) !== selectedProfilePlayer || getSeason(row) !== profileSeason) continue;
      const week = getWeek(row);
      if (!week) continue;
      const entry = byWeek.get(week) || { ppr: [], dpr: [] };
      if (numberVal(row.PPR) > 0) entry.ppr.push(numberVal(row.PPR));
      if (numberVal(row.DPR) !== 0) entry.dpr.push(numberVal(row.DPR));
      byWeek.set(week, entry);
    }
    const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
    const data = Array.from(byWeek.entries())
      .sort(([a], [b]) => weekSort(a, b))
      .map(([week, v]) => ({ label: `Wk ${numberVal(week)}`, PPR: mean(v.ppr), DPR: mean(v.dpr) }))
      .filter((row) => row.PPR !== null);
    return data.length >= 2 ? { title: `${profileSeason}, week by week`, data } : null;
  }, [selectedProfilePlayer, profileSeason, allWeeklyMerged, progressData]);


  const scenarioSeasonScores = useMemo(
    () => weekScores.filter((row) => getSeason(row) === season && isValidPlayerName(getPlayer(row))),
    [weekScores, season]
  );

  const overallGrid = useMemo(
    () => buildOverallGrid(scenarioSeasonScores, seasonStandings.map((row) => row.name)),
    [scenarioSeasonScores, seasonStandings]
  );

  // Every week of the season is offered, played or not: the Scoreholio import only
  // stores weeks that have happened, so the upcoming weeks wouldn't otherwise exist.
  const scenarioWeeks = useMemo(
    () =>
      Array.from({ length: overallGrid.weekCount }, (_, i) => ({
        value: `Week ${i + 1}`,
        played: overallGrid.playedWeeks.includes(i + 1),
      })),
    [overallGrid]
  );

  // Opens on the next week to be played (or the last week once the season is done).
  const defaultScenarioWeek = useMemo(() => {
    const last = overallGrid.playedWeeks[overallGrid.playedWeeks.length - 1] ?? 0;
    return `Week ${Math.min(last + 1, overallGrid.weekCount)}`;
  }, [overallGrid]);

  useEffect(() => {
    setScenarioWeek(defaultScenarioWeek);
  }, [season, defaultScenarioWeek]);

  const pprByPlayer = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of selectedSeasonStats) map.set(getPlayer(row), numberVal(getStatValue(row, ["Average PPR", "PPR"])));
    return map;
  }, [selectedSeasonStats]);

  const scenarioRows = useMemo(() => {
    return players
      .map((name) => {
        const currentScores = buildPlayerWeekScores(scenarioSeasonScores, name, scenarioMode, scenarioWeek);
        const projectedScores = buildPlayerWeekScores(scenarioSeasonScores, name, scenarioMode, scenarioWeek, scenarioInputs[name]);
        const currentTotal = sumBestScores(currentScores, 9);
        const projectedTotal = sumBestScores(projectedScores, 9);
        const projectedScore = scenarioInputs[name] ?? "";
        const ppr = pprByPlayer.get(name) || 0;
        const currentRank = getCurrentRank(seasonStandings, name);

        return {
          name,
          currentRank,
          currentTotal,
          lowestCounted: [...currentScores].sort((a, b) => b - a)[8] ?? 0,
          projectedScore,
          netGain: projectedTotal - currentTotal,
          projectedTotal,
          highestWeek: highestScore(projectedScores),
          ppr,
        };
      })
      .filter((row) => row.currentTotal > 0 || row.projectedScore !== "")
      .sort((a, b) => {
        if (b.projectedTotal !== a.projectedTotal) return b.projectedTotal - a.projectedTotal;
        if (b.highestWeek !== a.highestWeek) return b.highestWeek - a.highestWeek;
        return b.ppr - a.ppr;
      })
      .map((row, index) => ({ ...row, projectedRank: index + 1 }));
  }, [players, scenarioSeasonScores, scenarioMode, scenarioWeek, scenarioInputs, pprByPlayer, seasonStandings]);

  // While a box is being edited the rows keep the order they had; the Projected Rank column still updates.
  const scenarioDisplayRows = useMemo(() => {
    if (!scenarioFrozenOrder) return scenarioRows;
    const position = new Map(scenarioFrozenOrder.map((name, index) => [name, index]));
    return [...scenarioRows].sort(
      (a, b) => (position.get(a.name) ?? Infinity) - (position.get(b.name) ?? Infinity) || a.projectedRank - b.projectedRank
    );
  }, [scenarioRows, scenarioFrozenOrder]);

  const scenarioSelectedPlayer = player !== "All Players" ? player : scenarioRows[0]?.name || "";
  const selectedScenario = scenarioRows.find((row) => row.name === scenarioSelectedPlayer);

  const statA = seasonStatsAll.find((row) => getPlayer(row) === compareA && getSeason(row) === season);
  const statB = seasonStatsAll.find((row) => getPlayer(row) === compareB && getSeason(row) === season);

  const careerColumns = [
    { key: "seasonsPlayed", label: "Seasons", decimals: 0 },
    { key: "totalRounds", label: "Total Rounds", decimals: 0 },
    { key: "totalPts", label: "Total Pts", decimals: 0 },
    { key: "avgPPR", label: "Avg PPR", decimals: 2 },
    { key: "avgOPPR", label: "Opp Avg PPR", decimals: 2 },
    { key: "avgDPR", label: "Avg DPR", decimals: 2 },
    { key: "bagsOnPct", label: "Bags On %", decimals: 2 },
    { key: "avgBagsInPerRd", label: "Avg Bags In/Rd", decimals: 2 },
    { key: "avgBaggerPct", label: "Avg 4-Bagger %", decimals: 2 },
    { key: "total4Baggers", label: "Total 4-Baggers", decimals: 0 },
    { key: "totalBags", label: "Total Bags", decimals: 0 },
    { key: "totalFirsts", label: "1st in Stats", decimals: 0 },
  ];

  const careerRows = useMemo(() => aggregateCareerStats(seasonStatsAll), [seasonStatsAll]);

  const allTimeRows = useMemo(
    () => (eventView === "Overall" ? careerRows : aggregateCareerStats(typeSeasonStatsAll)),
    [eventView, careerRows, typeSeasonStatsAll]
  );

  const sortedCareerRows = useMemo(() => {
    return [...allTimeRows].sort((a, b) => {
      const av = Number((a as any)[careerSortKey]) || 0;
      const bv = Number((b as any)[careerSortKey]) || 0;
      if (av === bv) return a.name.localeCompare(b.name);
      return careerSortDirection === "asc" ? av - bv : bv - av;
    });
  }, [allTimeRows, careerSortKey, careerSortDirection]);

  const MIN_CAREER_ROUNDS_FOR_RATE_LEADERS = 200;
  const careerLeaders = useMemo(() => {
    const eligibleForRates = allTimeRows.filter((r) => r.totalRounds >= MIN_CAREER_ROUNDS_FOR_RATE_LEADERS);
    const top = (rows: typeof careerRows, key: keyof (typeof careerRows)[number], n = 3) =>
      [...rows].sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0)).slice(0, n);

    return {
      "Career Points": { rows: top(allTimeRows, "totalPts"), key: "totalPts" as const, decimals: 0 },
      "Career PPR": { rows: top(eligibleForRates, "avgPPR"), key: "avgPPR" as const, decimals: 2 },
      "Career 4-Baggers": { rows: top(allTimeRows, "total4Baggers"), key: "total4Baggers" as const, decimals: 0 },
    };
  }, [allTimeRows]);

  // Badges tab: season-long badges recompute from whatever's uploaded so far
  // for the selected season, and weekly badges are scoped to one week at a
  // time (defaulting to the most recent) so there's a reason to check back
  // after every week's results go up.
  const allWeeklyForSeason = useMemo(
    () => allWeeklyMerged.filter((row) => getSeason(row) === season),
    [allWeeklyMerged, season]
  );

  const priorSeason = useMemo(() => {
    const index = seasons.indexOf(season);
    return index > 0 ? seasons[index - 1] : "";
  }, [seasons, season]);

  const priorSeasonStats = useMemo(
    () => (priorSeason ? seasonStatsAll.filter((row) => getSeason(row) === priorSeason) : []),
    [seasonStatsAll, priorSeason]
  );

  const careerByName = useMemo(() => new Map(careerRows.map((row) => [row.name, row])), [careerRows]);

  const seasonBadges = useMemo(
    () => computeSeasonBadges(selectedSeasonStats, allWeeklyForSeason, priorSeasonStats, careerByName),
    [selectedSeasonStats, allWeeklyForSeason, priorSeasonStats, careerByName]
  );

  const badgeWeeks = useMemo(() => dashboardWeeks.filter((w) => w !== "All Weeks"), [dashboardWeeks]);
  const [badgeWeek, setBadgeWeek] = useState("");

  useEffect(() => {
    if (!badgeWeek || !badgeWeeks.includes(badgeWeek)) setBadgeWeek(badgeWeeks[badgeWeeks.length - 1] || "");
  }, [badgeWeeks, badgeWeek]);

  const weeklyRowsForBadgeWeek = useMemo(
    () => allWeeklyForSeason.filter((row) => getWeek(row) === badgeWeek),
    [allWeeklyForSeason, badgeWeek]
  );

  const weeklyBadges = useMemo(
    () =>
      badgeWeek ? computeWeeklyBadges(weeklyRowsForBadgeWeek, scenarioSeasonScores, numberVal(badgeWeek), allWeeklyForSeason) : [],
    [weeklyRowsForBadgeWeek, scenarioSeasonScores, badgeWeek, allWeeklyForSeason]
  );

  const shareUrl =
    typeof window !== "undefined" && selectedProfilePlayer
      ? `${window.location.origin}${pathname}?tab=players&player=${slugify(selectedProfilePlayer)}`
      : "";

  useEffect(() => {
    if ((tab !== "weeks" && tab !== "photos") || recaps !== null) return;
    let cancelled = false;
    fetch("/api/recaps")
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((json) => !cancelled && setRecaps(json.items || []))
      .catch(() => !cancelled && setRecaps([]));
    return () => {
      cancelled = true;
    };
  }, [tab, recaps]);

  useEffect(() => {
    if ((tab !== "photos" && tab !== "weeks") || media !== null) return;
    let cancelled = false;
    fetch("/api/media")
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((json) => !cancelled && setMedia(json.items || []))
      .catch(() => !cancelled && setMedia([]));
    return () => {
      cancelled = true;
    };
  }, [tab, media]);

  if (!data) {
    return <>{initialView ?? <LoadingSkeleton />}</>;
  }

  const activeGroup = TAB_GROUPS.find((g) => g.tabs.some((t) => t.id === tab)) || TAB_GROUPS[0];
  const filters = TAB_FILTERS[tab];
  const hasSubTabs = activeGroup.tabs.length > 1;
  const showFilterBar = tab !== "store";

  return (
    <main className="min-h-screen bg-brand-bg text-brand-text">
      <header className="bg-brand-panel">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 pb-5 pt-8 md:flex-row md:items-end md:justify-between md:px-6 md:pt-12">
          <div>
            <span className="eyebrow">{season || "Empire Cornhole"}</span>
            <h1 className="mt-2 font-display text-5xl uppercase leading-none text-brand-text md:text-6xl">League</h1>
          </div>

          <nav aria-label="League sections" className="hidden rounded-full bg-brand-bg p-1 md:flex">
            {TAB_GROUPS.map((group) => {
              const active = group.id === activeGroup.id;
              return (
                <button
                  key={group.id}
                  aria-current={active ? "page" : undefined}
                  onClick={() => !active && setTab(group.tabs[0].id)}
                  className={`min-h-10 rounded-full px-5 font-sans text-[0.9375rem] font-semibold transition-[transform,background-color,color] duration-200 active:scale-[0.97] ${active ? "bg-brand-orange text-brand-bg" : "text-brand-textSecondary hover:text-brand-text"}`}
                >
                  {group.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {showFilterBar && (
        <section className="border-b border-white/5 md:chrome md:chrome-edge md:sticky md:top-[var(--nav-h)] md:z-20 md:border-b-0">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-end md:gap-4 md:px-6">
            {hasSubTabs && (
              <Segmented<Tab> label={`${activeGroup.label} views`} items={activeGroup.tabs} value={tab} onChange={setTab} />
            )}

            {(filters.season || filters.player || filters.week) && (
              <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2.5 md:flex md:flex-wrap">
                {filters.season && (
                  <div className="min-w-0 md:min-w-[8rem]">
                    <label htmlFor="filter-season" className="field-label mb-1 block">Season</label>
                    <select
                      id="filter-season"
                      className="field-control block w-full md:w-auto"
                      value={season}
                      onChange={(e) => {
                        setSeason(e.target.value);
                        setDashboardWeek("All Weeks");
                      }}
                    >
                      {seasons.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                )}

                {filters.week && (
                  <div className="min-w-0 md:min-w-[8rem]">
                    <label htmlFor="filter-week" className="field-label mb-1 block">Week</label>
                    <select id="filter-week" className="field-control block w-full md:w-auto" value={dashboardWeek} onChange={(e) => setDashboardWeek(e.target.value)}>
                      {dashboardWeeks.map((w) => (
                        <option key={w}>{w}</option>
                      ))}
                    </select>
                  </div>
                )}

                {filters.player && (
                  <div className={`min-w-0 md:w-64 ${filters.week ? "col-span-2" : ""}`}>
                    <label htmlFor="filter-player" className="field-label mb-1 block">Player</label>
                    <PlayerCombobox id="filter-player" players={playerPickerOptions} value={player} onChange={setPlayer} allLabel="All Players" />
                  </div>
                )}
              </div>
            )}

            <div className="md:ml-auto md:pb-3">
              <LastUpdated value={data.lastUpdated} throughWeek={latestWeek || undefined} />
            </div>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl space-y-6 p-4">
        {/* Keying on `tab` remounts this wrapper on every switch, which
           re-triggers the fadeSlideIn animation -- a cheap way to get a
           transition between tabs without a full animation library. */}
        <div key={tab} className="tab-transition space-y-6">
        {tab === "dashboard" && (
          <>
            <Card
              title={dashboardWeek === "All Weeks" ? "Season Standings" : `${dashboardWeek} Points`}
              actions={
                <ShareMenu
                  path={`/leagues?tab=dashboard&season=${encodeURIComponent(season)}${dashboardWeek !== "All Weeks" ? `&week=${encodeURIComponent(dashboardWeek)}` : ""}`}
                  title={`${season} Standings | Empire Cornhole League`}
                  text="Live standings from Empire Cornhole League."
                  align="right"
                />
              }
            >
              <Leaderboard
                rows={dashboardStandings}
                weekPoints={dashboardWeek === "All Weeks" ? latestWeekPoints : undefined}
                weekLabel={latestWeek}
                highlight={selectedProfilePlayer}
                onSelect={openPlayerProfile}
              />
            </Card>

            <Card title={`${season} By The Numbers`}>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {summarizeSeasonStats(selectedSeasonStats).map((item) => (
                  <MiniStat key={item.label} label={item.label} value={item.value} />
                ))}
              </div>
            </Card>
          </>
        )}

        {tab === "overall" && (
          <Card
            title="Overall: Week by Week"
            actions={
              <ShareMenu
                path={`/leagues?tab=overall&season=${encodeURIComponent(season)}`}
                title={`${season} Week by Week | Empire Cornhole League`}
                text="Every player's score for every week of the season."
                align="right"
              />
            }
          >
            <OverallGrid
              grid={overallGrid}
              highlight={selectedProfilePlayer}
              onSelect={openPlayerProfile}
              onOpenScenarios={() => {
                setTab("scenarios");
                window.scrollTo({ top: 0 });
              }}
            />
          </Card>
        )}

        {tab === "weeks" && (
          <Card
            title="Weekly Results"
            actions={
              week && !(recaps || []).some((r) => r.season === season && `Week ${r.week}` === week) ? (
                <ShareMenu
                  path={`/leagues?tab=weeks&season=${encodeURIComponent(season)}&week=${encodeURIComponent(week)}`}
                  title={`${season} ${week} Results | Empire Cornhole League`}
                  text="Results from game night at Empire Cornhole League."
                  align="right"
                />
              ) : undefined
            }
          >
            <div className="mb-4 flex flex-wrap gap-3">
              <select className="field-control" value={type} onChange={(e) => { setType(e.target.value as "Blind" | "Swap"); setWeek(""); }}>
                <option value="Swap">Switch</option>
                <option value="Blind">Blind Draw</option>
              </select>

              <select
                className="field-control"
                value={week}
                onChange={(e) => {
                  setWeek(e.target.value);
                  setDashboardWeek(e.target.value);
                }}
              >
                {weeks.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </div>

            <h3 className="mb-2 font-display text-lg uppercase text-brand-textSecondary">Standings</h3>
            <WeeklyTable rows={visibleWeekRows} />
            <EventSummary rows={visibleWeekRows} />
          </Card>
        )}

        {tab === "weeks" && week && (
          <WeekRecapCard recaps={recaps} media={media} season={season} week={week} />
        )}

        {tab === "photos" && (
          <Card title={`${season} Photos & Video`}>
            <PhotosPanel items={media} season={season} week={dashboardWeek} recaps={recaps} />
          </Card>
        )}

        {tab === "stats" && (
          <Card title="Season Stats">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="min-w-0">
                <label htmlFor="stats-event" className="field-label mb-1 block">Event</label>
                <select id="stats-event" className="field-control block w-full sm:w-auto" value={eventView} onChange={(e) => setEventView(e.target.value as EventView)}>
                  {EVENT_VIEW_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 flex-1">
                <label htmlFor="stats-players" className="field-label mb-1 block">Players</label>
                <PlayerMultiPicker id="stats-players" players={seasonPlayers} selected={selectedStatsPlayers} onChange={setSelectedStatsPlayers} />
              </div>
            </div>

            <StatsTable
              highlightPlayer={selectedProfilePlayer}
              rows={statsTabRows}
              sortKey={sortKey}
              sortDirection={sortDirection}
              onSort={(key) => {
                if (sortKey === key) setSortDirection(sortDirection === "asc" ? "desc" : "asc");
                else {
                  setSortKey(key);
                  setSortDirection("desc");
                }
              }}
            />
          </Card>
        )}

        {tab === "alltime" && (
          <>
            <Card title="All-Time Leaders">
              <div className="mb-4">
                <div className="min-w-0">
                  <label htmlFor="alltime-event" className="field-label mb-1 block">Event</label>
                  <select id="alltime-event" className="field-control block w-full sm:w-auto" value={eventView} onChange={(e) => setEventView(e.target.value as EventView)}>
                    {EVENT_VIEW_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="mb-4 text-sm text-brand-textMuted">
                Career totals across every season on record. PPR leaders require at least {MIN_CAREER_ROUNDS_FOR_RATE_LEADERS} career
                rounds played so a short cameo season can&apos;t top the list.
              </p>
              <div className="grid gap-4 md:grid-cols-3">
                {Object.entries(careerLeaders).map(([label, { rows, key, decimals }]) => (
                  <div key={label} className="rounded-xl border border-white/10 bg-brand-bg p-4">
                    <div className="mb-2 eyebrow">{label}</div>
                    <div className="space-y-1">
                      {rows.length === 0 && <div className="text-sm text-brand-textFaint">Not enough data yet</div>}
                      {rows.map((row, index) => (
                        <div key={row.name} className="flex items-center justify-between text-sm">
                          <span className="font-bold">
                            {index + 1}. {row.name}
                          </span>
                          <span className="text-brand-textSecondary">{formatValue((row as any)[key], decimals)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Career Stats: All Players">
              <CareerStatsTable
                rows={sortedCareerRows}
                columns={careerColumns}
                sortKey={careerSortKey}
                sortDirection={careerSortDirection}
                highlightPlayer={selectedProfilePlayer}
                onSort={(key) => {
                  if (careerSortKey === key) setCareerSortDirection(careerSortDirection === "asc" ? "desc" : "asc");
                  else {
                    setCareerSortKey(key);
                    setCareerSortDirection("desc");
                  }
                }}
              />
            </Card>
          </>
        )}

        {tab === "badges" && (
          <>
            <Card title={`${season} Season Badges`}>
              <p className="mb-4 text-sm text-brand-textMuted">
                Awarded automatically from this season&apos;s stats so far. Badges can change hands as more weeks are added,
                until the season ends.
              </p>
              <BadgeGrid badges={seasonBadges} highlightPlayer={selectedProfilePlayer} />
            </Card>

            <Card title="Weekly Badges">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <label className="field-label">Week</label>
                <select className="field-control" value={badgeWeek} onChange={(e) => setBadgeWeek(e.target.value)}>
                  {badgeWeeks.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </div>
              <BadgeGrid badges={weeklyBadges} highlightPlayer={selectedProfilePlayer} />
            </Card>
          </>
        )}

        {tab === "players" && (
          selectedProfilePlayer ? (
            <PlayerProfile
              name={selectedProfilePlayer}
              seasons={seasons}
              profileSeason={profileSeason}
              onSeasonChange={(value) => {
                setProfileSeason(value);
                setProfileWeek("All Weeks");
              }}
              rank={profileRank}
              badges={profileSeason === season ? seasonBadges.filter((b) => b.winners.includes(selectedProfilePlayer)) : []}
              seasonRow={profileSeasonStats[profileSeasonStats.length - 1]}
              careerRow={careerRows.find((r) => r.name === selectedProfilePlayer)}
              careerColumns={careerColumns}
              seasonRows={profileSeasonStats}
              trend={profileTrend}
              weekOptions={profileWeeks}
              week={profileWeek}
              onWeekChange={setProfileWeek}
              type={profileType}
              onTypeChange={setProfileType}
              logRows={profileWeeklyRows}
              shareUrl={shareUrl}
            />
          ) : (
            <Card title="Player Profile">
              <p className="mb-5 text-brand-textSecondary">Pick a player above, or jump straight to one of the leaders.</p>
              <div className="flex flex-wrap gap-2">
                {dashboardStandings.slice(0, 12).map((row) => (
                  <button
                    key={row.name}
                    type="button"
                    onClick={() => openPlayerProfile(row.name)}
                    className="min-h-11 rounded-full bg-white/[0.07] px-4 font-sans text-[0.9375rem] font-semibold text-brand-text transition-colors duration-150 hover:bg-white/[0.12]"
                  >
                    {row.name}
                  </button>
                ))}
              </div>
            </Card>
          )
        )}

        {tab === "scenarios" && (
          <Card title="Scenarios">
            <div className="mb-4 rounded-xl border border-white/10 bg-brand-raised p-4 text-sm text-brand-textSecondary">
              Type a projected combined weekly score for any player and see where it would put them. Only each player&apos;s best {BEST_WEEKS_COUNTED} weeks count,
              so a new score pushes out their lowest one (a missed week counts as 0). Ties go to the highest single week, then season PPR.
              Click a player&apos;s score box to select them at the top.
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Segmented<ScenarioMode>
                label="How the projected score is applied"
                items={[
                  { id: "lowest", label: "Replace lowest score" },
                  { id: "week", label: "Pick a week" },
                ]}
                value={scenarioMode}
                onChange={setScenarioMode}
              />
              {scenarioMode === "week" && (
                <select className="field-control" aria-label="Week for the projected score" value={scenarioWeek} onChange={(e) => setScenarioWeek(e.target.value)}>
                  {scenarioWeeks.map((w) => (
                    <option key={w.value} value={w.value}>{w.played ? `${w.value} (already played)` : w.value}</option>
                  ))}
                </select>
              )}
              <button className="min-h-11 rounded-lg bg-brand-raisedHover px-3 text-sm font-bold" onClick={() => setScenarioInputs({})}>
                Clear projected scores
              </button>
            </div>
            {scenarioMode === "week" && scenarioWeeks.find((w) => w.value === scenarioWeek)?.played && (
              <p className="mb-4 text-sm text-brand-textMuted">
                {scenarioWeek} has already been played, so a projected score here replaces each player&apos;s real {scenarioWeek} score.
              </p>
            )}

            {selectedScenario && (
              <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <MiniStat label="Selected Player" value={selectedScenario.name} />
                <MiniStat label="Current Rank" value={selectedScenario.currentRank || "-"} />
                <MiniStat label="Current Points" value={formatValue(selectedScenario.currentTotal, 0)} />
                <MiniStat label="Projected Rank" value={selectedScenario.projectedRank} />
                <MiniStat label="Projected Points" value={formatValue(selectedScenario.projectedTotal, 0)} />
              </div>
            )}

            <ScenarioTable
              rows={scenarioDisplayRows}
              inputs={scenarioInputs}
              setInputs={setScenarioInputs}
              selectedPlayer={scenarioSelectedPlayer}
              onSelect={setPlayer}
              onEditStart={() => setScenarioFrozenOrder((current) => current ?? scenarioRows.map((row) => row.name))}
              onEditEnd={() => setScenarioFrozenOrder(null)}
              lowestLabel={scenarioMode === "lowest" ? "Score Replaced" : "Lowest Counted"}
            />
          </Card>
        )}

        {tab === "compare" && (
          <Card title="Compare Players">
            <div className="mb-4 grid gap-3 sm:grid-cols-[34%_1fr_1fr]">
              <div className="hidden sm:block" />
              <PlayerCombobox players={seasonPlayers} value={compareA} onChange={setCompareA} placeholder="Player A" />
              <PlayerCombobox players={seasonPlayers} value={compareB} onChange={setCompareB} placeholder="Player B" />
            </div>
            <CompareTable statA={statA} statB={statB} nameA={compareA} nameB={compareB} />
          </Card>
        )}

        {tab === "store" && <StoreTab />}
        </div>
      </section>

      <nav aria-label="League sections" className="chrome chrome-edge-top sticky bottom-0 z-40 pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-6 gap-0.5 px-1.5 py-2">
          {TAB_GROUPS.map((group) => {
            const active = group.id === activeGroup.id;
            return (
              <button
                key={group.id}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (active) return;
                  setTab(group.tabs[0].id);
                  window.scrollTo({ top: 0 });
                }}
                className={`min-h-11 rounded-full px-0.5 font-sans text-[0.8125rem] font-semibold transition-[transform,background-color,color] duration-200 active:scale-[0.97] ${active ? "bg-brand-orange text-brand-bg" : "text-brand-textSecondary"}`}
              >
                {group.label}
              </button>
            );
          })}
        </div>
      </nav>
    </main>
  );
}

// One player's page: who they are and where they stand, four headline numbers
// (everything else a tap away), the trend, and a single log of every event
// they played. Replaces the old stack of identical per-week cards.
const HEADLINE_STATS: { label: string; career: string; season: string[]; decimals: number }[] = [
  { label: "Points", career: "totalPts", season: ["Total Pts", "Total Points"], decimals: 0 },
  { label: "PPR", career: "avgPPR", season: ["Average PPR", "PPR"], decimals: 2 },
  { label: "DPR", career: "avgDPR", season: ["Average DPR", "DPR"], decimals: 2 },
  { label: "Rounds", career: "totalRounds", season: ["Total Rounds"], decimals: 0 },
];

function PlayerProfile({
  name,
  seasons,
  profileSeason,
  onSeasonChange,
  rank,
  badges,
  seasonRow,
  careerRow,
  careerColumns,
  seasonRows,
  trend,
  weekOptions,
  week,
  onWeekChange,
  type,
  onTypeChange,
  logRows,
  shareUrl,
}: {
  name: string;
  seasons: string[];
  profileSeason: string;
  onSeasonChange: (value: string) => void;
  rank: { rank: number; total: number; points: number } | null;
  badges: BadgeInfo[];
  seasonRow: any;
  careerRow: any;
  careerColumns: { key: string; label: string; decimals: number }[];
  seasonRows: any[];
  trend: { title: string; data: { label: string; PPR: number | null; DPR: number | null }[] } | null;
  weekOptions: string[];
  week: string;
  onWeekChange: (value: string) => void;
  type: EventFilter;
  onTypeChange: (value: EventFilter) => void;
  logRows: any[];
  shareUrl: string;
}) {
  const career = profileSeason === "All Seasons";
  const hasData = career ? !!careerRow : !!seasonRow;
  const [showAllEvents, setShowAllEvents] = useState(false);
  const EVENT_PREVIEW = 10;
  const visibleLog = showAllEvents ? logRows : logRows.slice(0, EVENT_PREVIEW);
  const allStatTiles = career
    ? careerColumns.map((col) => ({ label: col.label, value: formatValue(careerRow?.[col.key], col.decimals) }))
    : visibleStatColumns([seasonRow]).filter((col) => col.label !== "Finish").map((col) => ({ label: col.label, value: formatValue(getStatValue(seasonRow, col.keys), col.decimals) }));

  return (
    <div className="space-y-4 md:space-y-5">
      <section className="rounded-3xl bg-brand-panel p-5 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="eyebrow">{career ? "Career" : profileSeason}</span>
            <h2 className="mt-2 break-words font-display text-5xl uppercase leading-[0.95] text-brand-text md:text-7xl">{name}</h2>
          </div>
          {shareUrl && <ShareButton url={shareUrl} />}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {rank && (
            <span className="rounded-full bg-brand-orange px-3.5 py-1.5 font-sans text-sm font-bold text-brand-bg">
              {ordinal(rank.rank)} of {rank.total}
            </span>
          )}
          {rank && <span className="font-sans text-sm font-semibold text-brand-textSecondary">{formatValue(rank.points, 0)} league points</span>}
          {badges.map((badge) => (
            <span key={badge.id} title={badge.description} className="rounded-full bg-white/[0.07] px-3 py-1.5 font-sans text-sm font-semibold text-brand-text">
              <span aria-hidden>{badge.icon}</span> {badge.title}
            </span>
          ))}
        </div>

        <div className="mt-5 max-w-xs">
          <label htmlFor="profile-season" className="field-label mb-1 block">Viewing</label>
          <select id="profile-season" className="field-control block w-full" value={profileSeason} onChange={(e) => onSeasonChange(e.target.value)}>
            <option>All Seasons</option>
            {seasons.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </section>

      {!hasData ? (
        <section className="rounded-3xl bg-brand-panel p-5 md:p-8">
          <p className="text-brand-textMuted">No stats on record for {name}{career ? "" : ` in ${profileSeason}`}.</p>
        </section>
      ) : (
        <>
          <StaggerIn className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
            {HEADLINE_STATS.map((stat) => (
              <div key={stat.label} className="rounded-3xl bg-brand-panel p-5 md:p-6">
                <div className="eyebrow">{stat.label}</div>
                <div className="mt-2 font-display text-5xl leading-none tabular-nums text-brand-text md:text-6xl">
                  <AnimatedNumber value={formatValue(career ? careerRow?.[stat.career] : getStatValue(seasonRow, stat.season), stat.decimals)} />
                </div>
              </div>
            ))}
          </StaggerIn>

          <details className="group rounded-3xl bg-brand-panel p-5 md:p-6">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-display text-lg uppercase text-brand-textSecondary [&::-webkit-details-marker]:hidden">
              All stats
              <svg viewBox="0 0 20 20" className="h-4 w-4 transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
              {allStatTiles.map((tile) => (
                <div key={tile.label} className="rounded-2xl bg-brand-bg p-4">
                  <div className="text-xs font-semibold text-brand-textMuted">{tile.label}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-brand-text">{tile.value}</div>
                </div>
              ))}
            </div>
          </details>

          {trend && (
            <section className="rounded-3xl bg-brand-panel p-5 md:p-8">
              <h3 className="font-display text-2xl uppercase text-brand-text">{trend.title}</h3>
              <div className="mt-5 h-64 md:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend.data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                    <XAxis dataKey="label" {...CHART_AXIS} />
                    <YAxis {...CHART_AXIS} />
                    <Tooltip {...CHART_TOOLTIP} />
                    <Legend wrapperStyle={{ color: "#c9c5bf", fontSize: 13 }} />
                    <Line type="monotone" dataKey="DPR" stroke={CHART_COLORS.secondary} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                    <Line type="monotone" dataKey="PPR" stroke={CHART_COLORS.primary} strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {career && seasonRows.length > 0 && (
            <section className="rounded-3xl bg-brand-panel p-5 md:p-8">
              <h3 className="mb-4 font-display text-2xl uppercase text-brand-text">Seasons</h3>
              <SeasonFinishesTable rows={seasonRows} />
            </section>
          )}

          <section className="rounded-3xl bg-brand-panel p-5 md:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h3 className="font-display text-2xl uppercase text-brand-text">Every event</h3>
              <div className="flex flex-wrap items-end gap-3">
                <select aria-label="Week" className="field-control" value={week} onChange={(e) => onWeekChange(e.target.value)}>
                  <option>All Weeks</option>
                  {weekOptions.map((w) => <option key={w}>{w}</option>)}
                </select>
                <Segmented<EventFilter>
                  label="Event type"
                  items={[{ id: "All", label: "All" }, { id: "Swap", label: "Switch" }, { id: "Blind", label: "Blind" }]}
                  value={type}
                  onChange={onTypeChange}
                />
              </div>
            </div>

            {logRows.length === 0 ? (
              <p className="mt-5 text-brand-textMuted">No events match those filters.</p>
            ) : (
              <div className="scroll-shadow-x mt-5 overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 bg-brand-panel">{career ? "Season / week" : "Week"}</th>
                      <th>Event</th>
                      <th>Pts</th>
                      <th>PPR</th>
                      <th>OPPR</th>
                      <th>DPR</th>
                      <th>Rounds</th>
                      <th>4-Bag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLog.map((row, index) => (
                      <tr key={`${getSeason(row)}-${getWeek(row)}-${getType(row)}-${index}`}>
                        <td className="sticky left-0 z-10 whitespace-nowrap bg-brand-panel font-semibold text-brand-text">
                          {career ? `${getSeason(row)} · ` : ""}{getWeek(row)}
                        </td>
                        <td className="whitespace-nowrap">{getType(row) === "Swap" ? "Switch" : getType(row) === "Blind" ? "Blind draw" : getType(row)}</td>
                        <td className="font-bold text-brand-text">{formatValue(row.Points, 0)}</td>
                        <td>{formatValue(row.PPR, 2)}</td>
                        <td>{formatValue(row.OPPR, 2)}</td>
                        <td>{formatValue(row.DPR, 2)}</td>
                        <td>{formatValue(row.Rounds, 0)}</td>
                        <td>{formatValue(row["4 Baggers"], 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {logRows.length > EVENT_PREVIEW && (
              <button
                type="button"
                onClick={() => setShowAllEvents((v) => !v)}
                className="mt-4 min-h-11 w-full rounded-full border border-white/15 px-5 text-[0.9375rem] font-semibold text-brand-textSecondary transition-colors duration-150 hover:border-white/35 hover:text-brand-text"
              >
                {showAllEvents ? "Show fewer" : `Show all ${logRows.length} events`}
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function ordinal(n: number) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
}

type MediaFeedItem = { id: string; season: string; week: number; kind: "photo" | "video"; url: string; caption: string };

function PhotosPanel({
  items,
  season,
  week,
  compact = false,
  recaps = null,
}: {
  items: MediaFeedItem[] | null;
  season: string;
  week: string;
  compact?: boolean;
  recaps?: RecapFeedItem[] | null;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  const weekNumber = week === "All Weeks" ? 0 : Number((week.match(/\d+/) || [])[0]) || 0;
  const visible = useMemo(
    () => (items || []).filter((i) => i.season === season && (!weekNumber || i.week === weekNumber)),
    [items, season, weekNumber]
  );
  const weeks = useMemo(() => Array.from(new Set(visible.map((i) => i.week))).sort((a, b) => b - a), [visible]);
  const index = visible.findIndex((i) => i.id === openId);
  const current = index >= 0 ? visible[index] : null;

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
      if (e.key === "ArrowRight") setOpenId(visible[(index + 1) % visible.length].id);
      if (e.key === "ArrowLeft") setOpenId(visible[(index - 1 + visible.length) % visible.length].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, index, visible]);

  if (items === null) return compact ? null : <p className="text-brand-textMuted">Loading photos...</p>;
  if (!visible.length) {
    if (compact) return null;
    return (
      <p className="text-brand-textMuted">
        No photos or videos {weekNumber ? `for ${week}` : `for ${season}`} yet. Check back after the next league night.
      </p>
    );
  }

  return (
    <>
      <div className="space-y-8">
        {weeks.map((w) => (
          <section key={w}>
            {!compact && <h3 className="mb-3 font-display text-lg uppercase text-brand-textSecondary">Week {w}</h3>}
            <StaggerIn className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" each={0.04}>
              {visible
                .filter((i) => i.week === w)
                .map((item, photoIndex) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOpenId(item.id)}
                    aria-label={`${item.kind === "video" ? "Play video" : "View photo"}${item.caption ? `: ${item.caption}` : ""}`}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-brand-bg"
                  >
                    {item.kind === "video" ? (
                      <>
                        <video src={`${item.url}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-4xl text-white" aria-hidden="true">
                          &#9654;
                        </span>
                      </>
                    ) : (
                      <PhotoThumb src={item.url} alt={item.caption || `Empire Cornhole League ${item.season} Week ${w} game night in New Berlin, NY, photo ${photoIndex + 1}`} width={384} />
                    )}
                  </button>
                ))}
            </StaggerIn>
          </section>
        ))}
      </div>

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
          onClick={() => setOpenId(null)}
        >
          <button
            type="button"
            onClick={() => setOpenId(null)}
            aria-label="Close viewer"
            className="absolute right-4 top-4 rounded-full bg-white/10 px-4 py-2 text-sm font-bold uppercase text-white hover:bg-white/20"
          >
            Close
          </button>
          <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
            {current.kind === "photo" && (
              <SavePhotoButton
                tone="overlay"
                url={current.url}
                fileName={`empire-cornhole-${current.season.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-week-${current.week}-photo-${index + 1}`}
              />
            )}
            <ShareMenu
              tone="overlay"
              path={
                (recaps || []).some((r) => r.season === current.season && r.week === current.week)
                  ? recapPath(current.season, current.week)
                  : `/leagues?tab=photos&season=${encodeURIComponent(current.season)}&week=${encodeURIComponent(`Week ${current.week}`)}`
              }
              title={`${current.season} Week ${current.week} | Empire Cornhole League`}
              text="Photos from game night at Empire Cornhole League."
            />
          </div>
          <div className="flex max-h-[80vh] w-full max-w-5xl items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {current.kind === "video" ? (
              <video key={current.id} src={current.url} controls autoPlay playsInline className="max-h-[80vh] max-w-full rounded-lg" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={current.id}
                src={thumbUrl(current.url, 1920)}
                alt={current.caption || `Empire Cornhole League ${current.season} Week ${current.week} game night in New Berlin, NY, photo ${index + 1} of ${visible.length}`}
                onError={(e) => {
                  // If the optimized copy can't be made, show the original file.
                  if (e.currentTarget.dataset.fallback !== "1") {
                    e.currentTarget.dataset.fallback = "1";
                    e.currentTarget.src = current.url;
                  }
                }}
                className="max-h-[80vh] max-w-full rounded-lg object-contain"
              />
            )}
          </div>
          <div className="mt-3 text-center text-sm text-white/80" onClick={(e) => e.stopPropagation()}>
            Week {current.week} &middot; {index + 1} of {visible.length}
            {current.caption && <div className="mt-1 text-white">{current.caption}</div>}
          </div>
          {visible.length > 1 && (
            <div className="mt-3 flex gap-3" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setOpenId(visible[(index - 1 + visible.length) % visible.length].id)}
                className="rounded-full bg-white/10 px-5 py-2 text-sm font-bold uppercase text-white hover:bg-white/20"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => setOpenId(visible[(index + 1) % visible.length].id)}
                className="rounded-full bg-white/10 px-5 py-2 text-sm font-bold uppercase text-white hover:bg-white/20"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

type RecapFeedItem = { season: string; week: number; body: string; updated: string };

// The published recap for the selected week (Weeks tab), with that week's photos and videos under it.
function WeekRecapCard({
  recaps,
  media,
  season,
  week,
}: {
  recaps: RecapFeedItem[] | null;
  media: MediaFeedItem[] | null;
  season: string;
  week: string;
}) {
  const weekNumber = Number((week.match(/\d+/) || [])[0]) || 0;
  const recap = (recaps || []).find((r) => r.season === season && r.week === weekNumber);
  const hasMedia = (media || []).some((m) => m.season === season && m.week === weekNumber);
  if (!recap && !hasMedia) return null;

  return (
    <Card
      title={`${week} Recap`}
      actions={
        <ShareMenu
          path={recap ? recapPath(season, weekNumber) : `/leagues?tab=photos&season=${encodeURIComponent(season)}&week=${encodeURIComponent(week)}`}
          title={`${season} ${week} ${recap ? "Recap" : "Photos"} | Empire Cornhole League`}
          text={recap ? "Results and photos from game night at Empire Cornhole League." : "Photos from game night at Empire Cornhole League."}
          align="right"
        />
      }
    >
      {recap && <RecapBody text={recap.body} />}
      {hasMedia && (
        <div className={recap ? "mt-6" : ""}>
          <PhotosPanel items={media} season={season} week={week} compact recaps={recaps} />
        </div>
      )}
    </Card>
  );
}

function Card({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-brand-panel p-4 md:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 md:mb-6">
        <h2 className="font-display text-2xl uppercase text-brand-text md:text-3xl">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

// Searchable player picker -- a plain <select> with 100+ alphabetical names is
// painful to scroll through on a phone, so this is a text input that filters
// as you type and falls back to showing the current value when closed.
function PlayerCombobox({
  players,
  value,
  onChange,
  allLabel,
  placeholder = "Search players...",
  id,
}: {
  players: string[];
  value: string;
  onChange: (value: string) => void;
  allLabel?: string;
  placeholder?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const autoId = useId();
  const inputId = id || `${autoId}-input`;
  const listId = `${autoId}-list`;

  const options = allLabel ? [allLabel, ...players] : players;
  const filtered = query ? options.filter((p) => p.toLowerCase().includes(query.toLowerCase())) : options;

  // pointerdown (not mousedown) so a tap outside closes it on touch screens too.
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) close();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  // Keep the highlighted option in view while arrowing through a long list.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function openList() {
    setOpen(true);
    setQuery("");
    const current = options.indexOf(value);
    setActive(current >= 0 ? current : 0);
  }

  function close() {
    setOpen(false);
    setQuery("");
  }

  function choose(p: string) {
    onChange(p);
    close();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      openList();
      return;
    }
    if (!open) return;

    const last = filtered.length - 1;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i >= last ? 0 : i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? last : i - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(last);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        id={inputId}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && filtered[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className="block min-h-11 w-full rounded-lg border border-white/15 bg-brand-raisedHover py-2 pl-3 pr-9 text-brand-text placeholder:text-brand-textFaint focus:border-brand-orange focus:outline-none"
        value={open ? query : value}
        placeholder={open ? value || placeholder : value ? undefined : placeholder}
        onFocus={openList}
        onClick={() => !open && openList()}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          if (!open) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />
      <svg
        viewBox="0 0 20 20"
        className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-textMuted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden
      >
        <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {open && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          className="popover-in absolute z-30 mt-1.5 max-h-72 w-full overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-brand-raised p-1 shadow-float"
        >
          {filtered.length === 0 && <div className="px-3 py-2.5 text-sm text-brand-textFaint">No players found</div>}
          {filtered.map((p, i) => (
            <div
              key={p}
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={p === value}
              // Keep focus in the input so the list doesn't close before the pick lands.
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={() => choose(p)}
              className={`flex min-h-11 cursor-pointer items-center justify-between rounded-lg px-3 text-[0.9375rem] ${
                i === active ? "bg-white/10" : ""
              } ${p === value ? "font-semibold text-brand-orange" : "text-brand-text"}`}
            >
              <span className="truncate">{p}</span>
              {p === value && (
                <svg viewBox="0 0 20 20" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth={2.25} aria-hidden>
                  <path d="m4.5 10.5 3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Gray placeholder boxes shaped like the real page, shown while the season's
// data is loading client-side. Replaces the old plain "Loading..." text so
// the first impression of the site feels finished rather than broken.
export function LoadingSkeleton() {
  return (
    <main className="min-h-screen bg-brand-bg pb-24 text-brand-text">
      <header className="border-b border-white/10 bg-brand-panel">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="space-y-2">
              <div className="h-6 w-40 rounded-md animate-pulse bg-white/10" />
              <div className="h-4 w-64 rounded-md animate-pulse bg-white/10" />
            </div>
          </div>
          <div className="hidden flex-wrap gap-2 md:flex">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 w-24 rounded-full animate-pulse bg-white/10" />
            ))}
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl p-4">
        <div className="rounded-2xl border border-white/10 bg-brand-panel p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-16 rounded-md animate-pulse bg-white/10" />
                <div className="h-10 w-40 rounded-lg animate-pulse bg-white/10" />
              </div>
            ))}
            <div className="h-4 w-32 rounded-md animate-pulse bg-white/10" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl space-y-6 p-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl border border-white/10 bg-brand-bg p-4">
              <div className="h-3 w-20 rounded-md animate-pulse bg-white/10" />
              <div className="mt-3 h-8 w-16 rounded-md animate-pulse bg-white/10" />
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-xl border border-white/10 bg-brand-bg p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-8 rounded-md animate-pulse bg-white/10" />
          ))}
        </div>
      </section>
    </main>
  );
}

function ShareButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="rounded-lg bg-brand-raisedHover px-3 py-2 text-sm font-bold hover:bg-white/15"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          // Clipboard API can be unavailable (older browsers, non-HTTPS) --
          // fall back to a manual prompt so the link is still copyable.
          window.prompt("Copy this link:", url);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Link copied!" : "Copy share link"}
    </button>
  );
}

type BadgeInfo = { id: string; icon: string; title: string; description: string; winners: string[]; display?: string };

function BadgeGrid({ badges, highlightPlayer }: { badges: BadgeInfo[]; highlightPlayer?: string }) {
  if (!badges.length) {
    return <p className="text-sm text-brand-textFaint">Not enough data yet to award badges here.</p>;
  }
  return (
    <StaggerIn className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {badges.map((badge) => (
        <BadgeCard key={badge.id} badge={badge} highlightPlayer={highlightPlayer} />
      ))}
    </StaggerIn>
  );
}

// Badges everyone earns (attendance, games played) list the whole league; show
// a handful and tuck the rest behind a toggle so the page isn't a wall of names.
const BADGE_WINNERS_PREVIEW = 5;

function BadgeCard({ badge, highlightPlayer }: { badge: BadgeInfo; highlightPlayer?: string }) {
  const [expanded, setExpanded] = useState(false);
  const tied = badge.winners.length > 1;
  const highlightAt = highlightPlayer ? badge.winners.indexOf(highlightPlayer) : -1;
  const collapsible = badge.winners.length > BADGE_WINNERS_PREVIEW + 1;
  const winners =
    !collapsible || expanded
      ? badge.winners
      : badge.winners.slice(0, BADGE_WINNERS_PREVIEW).concat(highlightAt >= BADGE_WINNERS_PREVIEW ? [highlightPlayer as string] : []);
  const hidden = badge.winners.length - winners.length;
  return (
    <div className="rounded-xl border border-white/10 bg-brand-bg p-4">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-2xl">{badge.icon}</span>
        <div className="font-display text-base uppercase tracking-[0.01em] text-brand-text">{badge.title}</div>
      </div>
      <p className="mb-3 text-xs text-brand-textFaint">{badge.description}</p>
      <div className="space-y-1">
        {winners.map((name) => (
          <div
            key={name}
            className={`rounded-lg px-2 py-1 text-sm ${
              name === highlightPlayer ? "bg-brand-orange/20 font-bold text-brand-text" : "text-brand-text"
            }`}
          >
            {name}
          </div>
        ))}
        {collapsible && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-1 min-h-9 px-2 text-sm font-semibold text-brand-textMuted hover:text-brand-text"
          >
            {expanded ? "Show fewer" : `+${hidden} more`}
          </button>
        )}
      </div>
      {badge.display && (
        <div className="mt-2 text-right text-xs font-bold text-brand-textMuted">
          {badge.display}
          {tied ? " (tied)" : ""}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: any }) {
  return (
    <div className="rounded-xl bg-brand-bg p-4">
      <div className="eyebrow">{label}</div>
      <div className="mt-1.5 text-3xl font-bold tabular-nums text-brand-text"><AnimatedNumber value={value} /></div>
    </div>
  );
}

// How many rows the leaderboard shows before "Show all".
const LEADERBOARD_PREVIEW = 20;

// The season standings as one ranked list: a podium for the top three, then a
// row per player with a bar scaled to the leader, the points they added in the
// newest week, and how far back they sit. Tapping anyone opens their profile.
function Leaderboard({
  rows,
  weekPoints,
  weekLabel,
  highlight,
  onSelect,
}: {
  rows: { name: string; points: number }[];
  /** Points scored in the newest week, by player. Omit when the list already shows a single week. */
  weekPoints?: Map<string, number>;
  weekLabel?: string;
  highlight?: string;
  onSelect?: (name: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);

  if (!rows.length) {
    return <p className="text-brand-textMuted">No standings yet for this season. Check back after the first league night.</p>;
  }

  const leader = rows[0].points || 1;
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  // Always keep the highlighted player on screen, even below the preview cut.
  const highlightIndex = highlight ? rest.findIndex((r) => r.name === highlight) : -1;
  const previewCount = LEADERBOARD_PREVIEW - 3;
  const visibleRest = showAll || highlightIndex >= previewCount ? rest : rest.slice(0, previewCount);
  const hiddenCount = rest.length - visibleRest.length;
  const showWeek = !!weekPoints && !!weekLabel;
  const rowGrid = showWeek
    ? "md:grid-cols-[2.5rem_minmax(0,15rem)_minmax(0,1fr)_5.5rem_5rem_4.5rem]"
    : "md:grid-cols-[2.5rem_minmax(0,15rem)_minmax(0,1fr)_5rem_4.5rem]";

  return (
    <div>
      <div className="grid gap-3 md:grid-cols-3 md:items-end">
        {podium.map((row, index) => {
          const rank = index + 1;
          const style = podiumStyle(rank);
          const gap = leader - row.points;
          const week = weekPoints?.get(row.name);
          return (
            <button
              type="button"
              key={`${row.name}-${index}`}
              onClick={() => onSelect?.(row.name)}
              aria-label={`${rank}. ${row.name}, ${formatValue(row.points, 0)} points. View profile`}
              // On desktop the leader sits in the middle, a step taller than 2nd and 3rd.
              className={`rounded-2xl bg-brand-raised p-4 text-left md:p-5 transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-brand-raisedHover active:scale-[0.98] ${style.rowClass} ${
                rank === 1 ? "md:order-2 md:pb-9 md:pt-7" : rank === 2 ? "md:order-1" : "md:order-3"
              } ${row.name === highlight ? "ring-2 ring-brand-orange" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`font-display text-3xl leading-none md:text-5xl ${style.textClass}`}>{rank}</span>
                <span className="eyebrow pt-1">{rank === 1 ? "Leader" : `${formatValue(gap, 0)} back`}</span>
              </div>
              <div className="mt-2 truncate text-lg font-bold text-brand-text md:mt-5">{row.name}</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={`font-display leading-none tabular-nums text-brand-text ${rank === 1 ? "text-4xl md:text-6xl" : "text-4xl md:text-5xl"}`}>
                  <AnimatedNumber value={formatValue(row.points, 0)} />
                </span>
                <span className="text-sm font-semibold text-brand-textMuted">pts</span>
              </div>
              {showWeek && (
                <div className="mt-1.5 text-sm text-brand-textSecondary md:mt-3">
                  {week ? `+${formatValue(week, 0)} in ${weekLabel}` : `Did not play ${weekLabel}`}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {rest.length > 0 && (
        <div className="mt-6">
          <div className={`hidden items-center gap-4 px-3 pb-2 text-[0.8125rem] font-semibold text-brand-textMuted md:grid ${rowGrid}`}>
            <span>#</span>
            <span>Player</span>
            <span />
            {showWeek && <span className="text-right">{weekLabel}</span>}
            <span className="text-right">Behind</span>
            <span className="text-right">Points</span>
          </div>
          <StaggerIn key={showAll ? "all" : "preview"} each={0.02}>
            {visibleRest.map((row, index) => {
              const rank = index + 4;
              const gap = leader - row.points;
              const week = weekPoints?.get(row.name);
              const mine = row.name === highlight;
              const width = `${Math.max(2, Math.round((row.points / leader) * 100))}%`;
              return (
                <button
                  type="button"
                  key={`${row.name}-${index}`}
                  onClick={() => onSelect?.(row.name)}
                  aria-label={`${rank}. ${row.name}, ${formatValue(row.points, 0)} points, ${formatValue(gap, 0)} behind the leader. View profile`}
                  className={`grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-t border-white/[0.06] px-3 py-3 text-left transition-colors duration-150 first:border-t-0 hover:bg-white/[0.05] md:gap-4 md:py-2.5 ${rowGrid} ${
                    mine ? "bg-brand-orange/10" : ""
                  }`}
                >
                  <span className="tabular-nums text-brand-textMuted">{rank}</span>
                  <span className="min-w-0">
                    <span className={`block truncate font-semibold ${mine ? "text-brand-orange" : "text-brand-text"}`}>{row.name}</span>
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/[0.07] md:hidden">
                      <span className={`block h-full rounded-full ${mine ? "bg-brand-orange" : "bg-white/40"}`} style={{ width }} />
                    </span>
                  </span>
                  <span className="hidden h-1.5 overflow-hidden rounded-full bg-white/[0.07] md:block">
                    <span className={`block h-full rounded-full ${mine ? "bg-brand-orange" : "bg-white/40"}`} style={{ width }} />
                  </span>
                  {showWeek && (
                    <span className="hidden text-right text-sm tabular-nums text-brand-textSecondary md:block">{week ? `+${formatValue(week, 0)}` : "-"}</span>
                  )}
                  <span className="hidden text-right text-sm tabular-nums text-brand-textMuted md:block">{formatValue(gap, 0)}</span>
                  <span className="text-right">
                    <span className="block text-lg font-bold tabular-nums text-brand-text">{formatValue(row.points, 0)}</span>
                    <span className="block text-xs tabular-nums text-brand-textMuted md:hidden">{formatValue(gap, 0)} back</span>
                  </span>
                </button>
              );
            })}
          </StaggerIn>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="mt-4 min-h-11 w-full rounded-full border border-white/15 px-5 text-[0.9375rem] font-semibold text-brand-textSecondary transition-colors duration-150 hover:border-white/35 hover:text-brand-text"
            >
              Show all {rows.length} players
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Pill-shaped switch between the views inside one League section.
function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex self-start rounded-full bg-white/[0.06] p-1">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`min-h-10 whitespace-nowrap rounded-full px-4 font-sans text-sm font-semibold transition-[background-color,color] duration-200 md:min-h-9 ${
              active ? "bg-brand-text text-brand-bg" : "text-brand-textSecondary hover:text-brand-text"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

// Pick several players by searching: each pick becomes a removable chip, so
// the table below stays on screen instead of sitting under a wall of checkboxes.
function PlayerMultiPicker({
  players,
  selected,
  onChange,
  id,
}: {
  players: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const options = players.filter((p) => !selected.includes(p) && p.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function add(name: string) {
    onChange([...selected, name]);
    setQuery("");
    setActive(0);
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className="field-control block w-full placeholder:text-brand-textFaint sm:max-w-md"
        placeholder={selected.length ? "Add another player..." : "All players. Search to compare a few..."}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i >= options.length - 1 ? 0 : i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (open && options[active]) add(options[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          } else if (e.key === "Backspace" && !query && selected.length) {
            onChange(selected.slice(0, -1));
          }
        }}
      />
      {open && (
        <div
          id={listId}
          role="listbox"
          className="popover-in absolute z-30 mt-1.5 max-h-72 w-full overflow-y-auto overscroll-contain rounded-xl border border-white/15 bg-brand-raised p-1 shadow-float sm:max-w-md"
        >
          {options.length === 0 && <div className="px-3 py-2.5 text-sm text-brand-textFaint">No players found</div>}
          {options.map((p, i) => (
            <div
              key={p}
              role="option"
              aria-selected={false}
              // Keep focus in the input so the list stays open for the next pick.
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={() => add(p)}
              className={`flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-[0.9375rem] text-brand-text ${i === active ? "bg-white/10" : ""}`}
            >
              <span className="truncate">{p}</span>
            </div>
          ))}
        </div>
      )}
      {selected.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {selected.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onChange(selected.filter((n) => n !== name))}
              aria-label={`Remove ${name}`}
              className="flex min-h-9 items-center gap-1.5 rounded-full bg-white/10 pl-3.5 pr-2.5 text-sm font-semibold text-brand-text transition-colors duration-150 hover:bg-white/15"
            >
              {name}
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-brand-textMuted" fill="none" stroke="currentColor" strokeWidth={2.25} aria-hidden>
                <path d="m5.5 5.5 9 9m0-9-9 9" strokeLinecap="round" />
              </svg>
            </button>
          ))}
          <button type="button" onClick={() => onChange([])} className="min-h-9 px-2 text-sm font-semibold text-brand-textMuted hover:text-brand-text">
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

function RankChangeBadge({ change }: { change: number | null }) {
  if (change === null || change === undefined || Number.isNaN(change)) {
    return <span className="text-brand-textFaint">-</span>;
  }
  if (change === 0) {
    return <span className="text-brand-textFaint">•</span>;
  }
  if (change > 0) {
    return <span className="font-bold text-brand-up">▲{change}</span>;
  }
  return <span className="font-bold text-brand-down">▼{Math.abs(change)}</span>;
}

// Season grid: one row per player, a column per week, and the season total.
// Header cells sort, so tapping a week shows who scored most that night.
function OverallGrid({
  grid,
  highlight,
  onSelect,
  onOpenScenarios,
}: {
  grid: ReturnType<typeof buildOverallGrid>;
  highlight?: string;
  onSelect: (name: string) => void;
  onOpenScenarios: () => void;
}) {
  const { rows, weekCount, playedWeeks, attendance } = grid;
  const [sort, setSort] = useState<{ key: string; dir: SortDirection }>({ key: "rank", dir: "asc" });

  const sorted = useMemo(() => {
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sort.key === "name") return a.name.localeCompare(b.name) * dir || a.rank - b.rank;
      const pick = (row: OverallRow) =>
        sort.key === "rank" ? row.rank
        : sort.key === "total" ? row.total
        : sort.key === "played" ? row.weeksPlayed
        : row.scores[Number(sort.key.slice(1)) - 1] ?? -1;
      const diff = pick(a) - pick(b);
      return diff ? diff * dir : a.rank - b.rank;
    });
  }, [rows, sort]);

  // Picking a player in the filter bar brings their row into view.
  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`overall-row-${compact(highlight)}`)?.scrollIntoView({ block: "center" });
  }, [highlight, rows.length]);

  if (!rows.length) {
    return <p className="text-brand-textMuted">No scores yet for this season. Check back after the first league night.</p>;
  }

  const sortBy = (key: string, firstDir: SortDirection) =>
    setSort((current) => (current.key === key ? { key, dir: current.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir }));
  const ariaSort = (key: string) => (sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none");
  const arrow = (key: string) => (sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : "");
  const headBtn = "min-h-9 whitespace-nowrap rounded-md px-1 font-semibold transition-colors duration-150 hover:text-brand-text";

  const lastPlayed = playedWeeks[playedWeeks.length - 1];
  const toGo = Math.max(0, SEASON_WEEKS - playedWeeks.length);
  const showDrops = playedWeeks.length > BEST_WEEKS_COUNTED;

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-brand-raised p-4 text-sm text-brand-textSecondary md:flex-row md:items-center md:justify-between">
        <p>
          Each player&apos;s best {BEST_WEEKS_COUNTED} of {SEASON_WEEKS} weeks count toward the total. A <span className="font-semibold text-brand-text">0</span> means they didn&apos;t play that week
          {toGo > 0 && <>, and a dash means that week hasn&apos;t been played yet</>}.
          {showDrops && <> Faded, crossed-out scores don&apos;t count.</>}
          {lastPlayed ? ` Through Week ${lastPlayed}${toGo > 0 ? `, ${toGo} to go` : ""}.` : ""}
        </p>
        <button
          type="button"
          onClick={onOpenScenarios}
          className="min-h-11 shrink-0 rounded-full border border-white/15 px-5 text-[0.9375rem] font-semibold text-brand-textSecondary transition-colors duration-150 hover:border-white/35 hover:text-brand-text"
        >
          Try what-if scores
        </button>
      </div>

      <div className="scroll-shadow-x overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-brand-panel">
                <button type="button" className={headBtn} onClick={() => sortBy("rank", "asc")} aria-label="Sort by rank">#{arrow("rank")}</button>
                <button type="button" className={`${headBtn} ml-1`} onClick={() => sortBy("name", "asc")} aria-label="Sort by player name">Player{arrow("name")}</button>
              </th>
              {Array.from({ length: weekCount }, (_, i) => {
                const key = `w${i + 1}`;
                const played = playedWeeks.includes(i + 1);
                return (
                  <th key={key} aria-sort={ariaSort(key)} className="!px-1" style={{ textAlign: "right" }}>
                    <button type="button" className={`${headBtn} ${played ? "" : "opacity-50"}`} onClick={() => sortBy(key, "desc")} aria-label={`Sort by Week ${i + 1}`}>
                      Wk {i + 1}{arrow(key)}
                    </button>
                  </th>
                );
              })}
              <th aria-sort={ariaSort("played")} className="!px-1" style={{ textAlign: "right" }}>
                <button type="button" className={headBtn} onClick={() => sortBy("played", "desc")}>Played{arrow("played")}</button>
              </th>
              <th aria-sort={ariaSort("total")} className="!pl-1" style={{ textAlign: "right" }}>
                <button type="button" className={`${headBtn} text-brand-text`} onClick={() => sortBy("total", "desc")}>Total{arrow("total")}</button>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const mine = row.name === highlight;
              return (
                <tr key={row.name} id={`overall-row-${compact(row.name)}`} className={`scroll-mt-48 ${mine ? "bg-brand-orange/10" : ""}`}>
                  <td className={`sticky left-0 z-10 max-w-[9.5rem] !pr-2 md:max-w-none md:whitespace-nowrap md:!pr-4 ${mine ? "bg-[#2a1812]" : "bg-brand-panel"}`}>
                    <div className="flex items-baseline">
                    <span className="w-6 shrink-0 text-brand-textMuted md:w-7">{row.rank}</span>
                    <button
                      type="button"
                      onClick={() => onSelect(row.name)}
                      className={`max-w-[7rem] text-left font-semibold leading-tight hover:underline md:max-w-none ${mine ? "text-brand-orange" : "text-brand-text"}`}
                    >
                      {row.name}
                    </button>
                    </div>
                  </td>
                  {row.scores.map((score, i) => (
                    <td key={i} className="!px-1 text-right">
                      {score === null ? (
                        <span className="text-brand-textFaint/50" aria-label="not played yet">–</span>
                      ) : row.dropped[i] ? (
                        <span className="text-brand-textFaint line-through decoration-white/40" title="Doesn't count toward the total">{score}</span>
                      ) : score === 0 ? (
                        <span className="text-brand-textFaint">0</span>
                      ) : (
                        <span className="text-brand-text">{score}</span>
                      )}
                    </td>
                  ))}
                  <td className="!px-1 text-right text-brand-textSecondary">{row.weeksPlayed}</td>
                  <td className="!pl-1 text-right text-lg font-bold text-brand-text">{formatValue(row.total, 0)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-white/15">
              <td className="sticky left-0 z-10 bg-brand-panel text-[0.8125rem] font-semibold text-brand-textMuted">Players that night</td>
              {attendance.map((count, i) => (
                <td key={i} className="!px-1 text-right text-[0.8125rem] text-brand-textMuted">{count === null ? "–" : count}</td>
              ))}
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function WeeklyTable({ rows }: { rows: any[] }) {
  return (
    <div className="scroll-shadow-x overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Rank</th><th className="sticky left-0 z-10 bg-brand-panel">Player</th><th>Team</th><th>Finish Pts</th><th>+/-</th>
            {weeklyStatColumns.map((col) => <th key={col.label} >{col.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${getPlayer(row)}-${getSeason(row)}-${getWeek(row)}-${getType(row)}-${index}`}>
              <td>{formatValue(row.Rank, 0)}</td>
              <td className="sticky left-0 z-10 whitespace-nowrap bg-brand-panel font-semibold text-brand-text">{getPlayer(row)}</td>
              <td className="whitespace-nowrap">{clean(row.Team) || "-"}</td>
              <td>{formatValue(row.Points, 0)}</td>
              <td><RankChangeBadge change={row.RankChange ?? null} /></td>
              {weeklyStatColumns.map((col) => (
                <td key={col.label} >{formatValue(getStatValue(row, col.label === "Points" ? ["StatPoints"] : col.keys), col.decimals)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EventSummary({ rows }: { rows: any[] }) {
  return (
    <div className="mt-6 rounded-xl border border-white/10 bg-brand-raised p-4">
      <h3 className="mb-3 font-display text-lg uppercase text-brand-textSecondary">Event Totals / Averages</h3>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
        {summarizeEvent(rows).map((item) => <MiniStat key={item.label} label={item.label} value={item.value} />)}
      </div>
    </div>
  );
}

// Columns where a bigger number is plainly better. The top value in each gets
// the accent color; columns that are neutral or lower-is-better are left alone.
const HIGHER_IS_BETTER = new Set([
  "Total Pts", "Average PPR", "Average DPR", "Avg Bags In", "Total Bags In", "Avg Bags In/Rd", "Bags On %", "Avg 4-Bagger %", "Total 4-Baggers", "1st in Stats",
  "totalPts", "avgPPR", "avgDPR", "bagsOnPct", "avgBagsInPerRd", "avgBaggerPct", "total4Baggers", "totalFirsts",
]);

function columnBests<C>(rows: any[], columns: C[], id: (col: C) => string, value: (row: any, col: C) => any) {
  const bests = new Map<string, number>();
  if (rows.length < 2) return bests;
  for (const col of columns) {
    if (!HIGHER_IS_BETTER.has(id(col))) continue;
    const max = Math.max(...rows.map((row) => numberVal(value(row, col)) || 0));
    if (max > 0) bests.set(id(col), max);
  }
  return bests;
}

function StatsTable({
  rows,
  sortKey,
  sortDirection,
  highlightPlayer,
  onSort,
}: {
  rows: any[];
  sortKey: string;
  sortDirection: SortDirection;
  highlightPlayer?: string;
  onSort: (key: string) => void;
}) {
  const columns = visibleStatColumns(rows);
  const bests = columnBests(rows, columns, (col) => col.label, (row, col) => getStatValue(row, col.keys));
  const isBest = (row: any, col: StatColumn) => bests.has(col.label) && numberVal(getStatValue(row, col.keys)) === bests.get(col.label);
  return (
    <>
      <div className="grid gap-3 md:hidden">
        {rows.map((row, index) => (
          <div key={`${getPlayer(row)}-${index}`} className={`rounded-xl p-4 ${getPlayer(row) === highlightPlayer ? "bg-brand-orange/10" : "bg-brand-raised"}`}>
            <div className="mb-3 text-lg font-bold text-brand-text">{getPlayer(row)}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-[0.9375rem]">
              {columns.map((col) => <div key={col.label}><div className="text-xs font-semibold text-brand-textMuted">{col.label}</div><div className={`font-bold tabular-nums ${isBest(row, col) ? "text-brand-orange" : ""}`}>{formatValue(getStatValue(row, col.keys), col.decimals)}</div></div>)}
            </div>
          </div>
        ))}
      </div>
      <div className="scroll-shadow-x hidden overflow-x-auto md:block">
        <table className="data-table min-w-[1150px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-brand-panel ">Player</th>
              {columns.map((col) => (
                <th key={col.label} className={`cursor-pointer whitespace-nowrap hover:text-brand-text ${sortKey === col.label ? "text-brand-text" : ""}`} onClick={() => onSort(col.label)}>
                  {col.label}{sortKey === col.label ? (sortDirection === "asc" ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${getPlayer(row)}-${index}`}>
                <td className={`sticky left-0 z-10 whitespace-nowrap bg-brand-panel font-semibold ${getPlayer(row) === highlightPlayer ? "text-brand-orange" : "text-brand-text"}`}>{getPlayer(row)}</td>
                {columns.map((col) => <td key={col.label} className={`whitespace-nowrap ${isBest(row, col) ? "font-bold text-brand-orange" : ""}`}>{formatValue(getStatValue(row, col.keys), col.decimals)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CareerStatsTable({
  rows,
  columns,
  sortKey,
  sortDirection,
  highlightPlayer,
  onSort,
}: {
  rows: any[];
  columns: { key: string; label: string; decimals: number }[];
  sortKey: string;
  sortDirection: SortDirection;
  highlightPlayer?: string;
  onSort: (key: string) => void;
}) {
  const bests = columnBests(rows, columns, (col) => col.key, (row, col) => row[col.key]);
  const isBest = (row: any, key: string) => bests.has(key) && numberVal(row[key]) === bests.get(key);
  return (
    <>
      <div className="grid gap-3 md:hidden">
        {rows.map((row) => (
          <div
            key={row.name}
            className={`rounded-xl p-4 ${row.name === highlightPlayer ? "bg-brand-orange/10" : "bg-brand-raised"}`}
          >
            <div className="mb-3 text-lg font-bold text-brand-text">{row.name}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-[0.9375rem]">
              {columns.map((col) => (
                <div key={col.key}>
                  <div className="text-xs font-semibold text-brand-textMuted">{col.label}</div>
                  <div className={`font-bold tabular-nums ${isBest(row, col.key) ? "text-brand-orange" : ""}`}>{formatValue(row[col.key], col.decimals)}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="scroll-shadow-x hidden overflow-x-auto md:block">
        <table className="data-table min-w-[1150px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-brand-panel ">Player</th>
              {columns.map((col) => (
                <th key={col.key} className={`cursor-pointer whitespace-nowrap hover:text-brand-text ${sortKey === col.key ? "text-brand-text" : ""}`} onClick={() => onSort(col.key)}>
                  {col.label}
                  {sortKey === col.key ? (sortDirection === "asc" ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className={`${row.name === highlightPlayer ? "bg-brand-orange/10" : ""}`}>
                <td className={`sticky left-0 z-10 whitespace-nowrap bg-brand-panel font-semibold ${row.name === highlightPlayer ? "text-brand-orange" : "text-brand-text"}`}>{row.name}</td>
                {columns.map((col) => (
                  <td key={col.key} className={`whitespace-nowrap ${isBest(row, col.key) ? "font-bold text-brand-orange" : ""}`}>
                    {formatValue(row[col.key], col.decimals)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PlayerStatsSummary({ row }: { row: any }) {
  if (!row) return <p className="text-brand-textMuted">No season stats found for this player.</p>;
  const columns = visibleStatColumns([row]);
  return (
    <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
      {columns.slice(1).map((col) => (
        <MiniStat key={col.label} label={col.label} value={formatValue(getStatValue(row, col.keys), col.decimals)} />
      ))}
    </div>
  );
}

// Career-aggregate version of PlayerStatsSummary, shown instead when the
// profile's season filter is set to "All Seasons" -- previously that setting
// still just showed the single most recent season's numbers (whichever
// season happened to sort last), which looked identical to picking that
// season directly and made "All Seasons" seem broken.
function CareerStatsSummary({ row, columns }: { row: any; columns: { key: string; label: string; decimals: number }[] }) {
  if (!row) return <p className="text-brand-textMuted">No career stats found for this player.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
      {columns.map((col) => (
        <MiniStat key={col.key} label={col.label} value={formatValue(row[col.key], col.decimals)} />
      ))}
    </div>
  );
}

function SeasonFinishesTable({ rows }: { rows: any[] }) {
  return (
    <div className="scroll-shadow-x overflow-x-auto">
      <table className="data-table">
        <thead><tr><th>Season</th><th>Finish</th><th>PPR</th><th>DPR</th><th>OPPR</th><th>Points</th><th>Rounds</th><th>4 Baggers</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getSeason(row)}><td className="whitespace-nowrap font-semibold">{getSeason(row)}</td><td className="font-bold">{formatValue(getStatValue(row, ["Finish"]), 0)}</td><td>{formatValue(getStatValue(row, ["Average PPR", "PPR"]), 2)}</td><td>{formatValue(getStatValue(row, ["Average DPR", "DPR"]), 2)}</td><td>{formatValue(getStatValue(row, ["Opponents Avg PPR", "OPPR"]), 2)}</td><td>{formatValue(getStatValue(row, ["Total Pts", "Total Points"]), 0)}</td><td>{formatValue(getStatValue(row, ["Total Rounds"]), 0)}</td><td>{formatValue(getStatValue(row, ["Total 4-Baggers", "4 Baggers"]), 0)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


function ScenarioTable({
  rows,
  inputs,
  setInputs,
  selectedPlayer,
  onSelect,
  onEditStart,
  onEditEnd,
  lowestLabel,
}: {
  rows: any[];
  inputs: Record<string, string>;
  setInputs: any;
  selectedPlayer: string;
  onSelect: (name: string) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  lowestLabel: string;
}) {
  return (
    <div className="scroll-shadow-x overflow-x-auto">
      <table className="data-table min-w-[950px]">
        <thead>
          <tr>
            <th>Projected Rank</th>
            <th>Player</th>
            <th>Current Rank</th>
            <th>Current Points</th>
            <th>{lowestLabel}</th>
            <th>Projected Score</th>
            <th>Net Gain</th>
            <th>Projected Points</th>
            <th>Highest Week</th>
            <th>PPR</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className={`${row.name === selectedPlayer ? "bg-brand-orange/10" : ""}`}>
              <td className="font-bold">{row.projectedRank}</td>
              <td className="whitespace-nowrap font-semibold text-brand-text">{row.name}</td>
              <td>{row.currentRank || "-"}</td>
              <td>{formatValue(row.currentTotal, 0)}</td>
              <td>{formatValue(row.lowestCounted, 0)}</td>
              <td>
                <input
                  className="field-control w-24"
                  type="number"
                  min="0"
                  value={inputs[row.name] ?? ""}
                  placeholder="score"
                  aria-label={`Projected score for ${row.name}`}
                  onFocus={() => {
                    onSelect(row.name);
                    onEditStart();
                  }}
                  onBlur={(e) => {
                    // Moving to another score box keeps the rows where they are.
                    const next = e.relatedTarget;
                    if (next instanceof HTMLInputElement && e.currentTarget.closest("table")?.contains(next)) return;
                    onEditEnd();
                  }}
                  onChange={(e) => {
                    const value = e.target.value;
                    setInputs((current) => ({ ...current, [row.name]: value }));
                  }}
                />
              </td>
              <td>{formatValue(row.netGain, 0)}</td>
              <td className="font-bold text-brand-text">{formatValue(row.projectedTotal, 0)}</td>
              <td>{formatValue(row.highestWeek, 0)}</td>
              <td>{formatValue(row.ppr, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CompareTable({ statA, statB, nameA, nameB }: { statA: any; statB: any; nameA: string; nameB: string }) {
  const columns = visibleStatColumns([statA, statB]);
  return (
    <div className="scroll-shadow-x overflow-x-auto">
      <table className="data-table table-fixed">
        <colgroup><col style={{ width: "34%" }} /><col /><col /></colgroup>
        {/* On phones the pickers sit above the table, so the picked names head the columns. */}
        <thead className="sm:hidden">
          <tr><th /><th className="truncate text-brand-text">{nameA || "Player A"}</th><th className="truncate text-brand-text">{nameB || "Player B"}</th></tr>
        </thead>
        <tbody>
          {columns.map((col) => (
            <tr key={col.label}><td className="text-brand-textSecondary">{col.label}</td><td className="font-semibold text-brand-text">{formatValue(getStatValue(statA, col.keys), col.decimals)}</td><td className="font-semibold text-brand-text">{formatValue(getStatValue(statB, col.keys), col.decimals)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
