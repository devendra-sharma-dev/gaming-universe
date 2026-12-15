"use strict";

/**
 * Configurable per-game leaderboard metric & tie-breaker definitions for all 9 games.
 * primaryDirection / tieDirection: -1 = higher is better (DESC), 1 = lower is better (ASC).
 */
const GAME_LEADERBOARD_CONFIGS = {
    "tic-tac-toe": {
        gameId: "tic-tac-toe",
        title: "Tic Tac Toe",
        metricLabel: "Wins",
        tieBreakerLabel: "Fewest Moves",
        primaryDirection: -1,
        tieDirection: 1,
        mode: "cumulative",
        description: "Most match wins in the period, tie-broken by fewest moves to win",
        formatPrimary: (val) => `${Number(val || 0)} ${Number(val || 0) === 1 ? "Win" : "Wins"}`,
        formatTieBreaker: (val) => (Number(val) > 0 && Number(val) < 99 ? `${Number(val)} moves` : "—")
    },
    "word-bomb": {
        gameId: "word-bomb",
        title: "Word Bomb",
        metricLabel: "Best Streak",
        tieBreakerLabel: "Run XP",
        primaryDirection: -1,
        tieDirection: -1,
        description: "Longest word streak in a solo run, tie-broken by run XP",
        formatPrimary: (val) => `${Number(val || 0)} ${Number(val || 0) === 1 ? "Word" : "Words"}`,
        formatTieBreaker: (val) => `${Number(val || 0).toLocaleString()} XP`
    },
    timeline: {
        gameId: "timeline",
        title: "Timeline",
        metricLabel: "Score",
        tieBreakerLabel: "Correct",
        primaryDirection: -1,
        tieDirection: -1,
        description: "Highest daily score, tie-broken by correct placements",
        formatPrimary: (val) => `${Number(val || 0).toLocaleString()} pts`,
        formatTieBreaker: (val) => `${Number(val || 0)}/20 correct`
    },
    "mystery-country": {
        gameId: "mystery-country",
        title: "Mystery Country",
        metricLabel: "Points",
        tieBreakerLabel: "Round",
        primaryDirection: -1,
        tieDirection: 1,
        description: "Highest total points, tie-broken by earliest round solved",
        formatPrimary: (val) => `${Number(val || 0).toLocaleString()} pts`,
        formatTieBreaker: (val) => `Round ${Number(val || 1)}`
    },
    "estimate-it": {
        gameId: "estimate-it",
        title: "Estimate It",
        metricLabel: "Avg Error",
        tieBreakerLabel: "Score",
        primaryDirection: 1,
        tieDirection: -1,
        description: "Lowest average estimation error, tie-broken by points",
        formatPrimary: (val) => `${Number(val || 0).toFixed(2)}% err`,
        formatTieBreaker: (val) => `${Number(val || 0).toLocaleString()} pts`
    },
    "mini-olympics": {
        gameId: "mini-olympics",
        title: "Mini Olympics",
        metricLabel: "Points",
        tieBreakerLabel: "Gold Medals",
        primaryDirection: -1,
        tieDirection: -1,
        description: "Highest championship points, tie-broken by gold medals won",
        formatPrimary: (val) => `${Number(val || 0).toLocaleString()} pts`,
        formatTieBreaker: (val) => `${Number(val || 0)} Gold`
    },
    "puzzle-quest": {
        gameId: "puzzle-quest",
        title: "Clever Chaos",
        metricLabel: "Highest Stage",
        tieBreakerLabel: "Time",
        primaryDirection: -1,
        tieDirection: 1,
        description: "Highest stage completed, tie-broken by fastest completion time",
        formatPrimary: (val) => `Stage ${Number(val || 1)}`,
        formatTieBreaker: (val) => (Number(val) > 0 && Number(val) < 999999 ? `${Math.round(Number(val))}s` : "—")
    },
    cricket: {
        gameId: "cricket",
        title: "Cricket Arcade",
        metricLabel: "High Score",
        tieBreakerLabel: "Sixes",
        primaryDirection: -1,
        tieDirection: -1,
        description: "Highest runs scored in a match, tie-broken by sixes hit",
        formatPrimary: (val) => `${Number(val || 0)} ${Number(val || 0) === 1 ? "Run" : "Runs"}`,
        formatTieBreaker: (val) => `${Number(val || 0)} ${Number(val || 0) === 1 ? "Six" : "Sixes"}`
    },
    "penalty-shootout": {
        gameId: "penalty-shootout",
        title: "Penalty Pulse",
        metricLabel: "Best Score",
        tieBreakerLabel: "Accuracy",
        primaryDirection: -1,
        tieDirection: -1,
        description: "Highest shootout score, tie-broken by kick accuracy",
        formatPrimary: (val) => `${Number(val || 0)} ${Number(val || 0) === 1 ? "Goal" : "Goals"}`,
        formatTieBreaker: (val) => `${Number(val || 0).toFixed(1)}% Acc`
    }
};

const getGameLeaderboardConfig = (gameId) => {
    const key = String(gameId || "").trim().toLowerCase();
    return GAME_LEADERBOARD_CONFIGS[key] || null;
};

const listLeaderboardGames = () =>
    Object.values(GAME_LEADERBOARD_CONFIGS).map((cfg) => ({
        gameId: cfg.gameId,
        title: cfg.title,
        metricLabel: cfg.metricLabel,
        tieBreakerLabel: cfg.tieBreakerLabel,
        lowerIsBetter: cfg.primaryDirection === 1,
        description: cfg.description
    }));

const isBetterPerformance = (candidate, existing, config) => {
    if (!existing) return true;
    if (candidate.primaryScore !== existing.primaryScore) {
        return config.primaryDirection === -1
            ? candidate.primaryScore > existing.primaryScore
            : candidate.primaryScore < existing.primaryScore;
    }
    if (candidate.tieBreaker !== existing.tieBreaker) {
        return config.tieDirection === -1
            ? candidate.tieBreaker > existing.tieBreaker
            : candidate.tieBreaker < existing.tieBreaker;
    }
    return false;
};

module.exports = {
    GAME_LEADERBOARD_CONFIGS,
    getGameLeaderboardConfig,
    listLeaderboardGames,
    isBetterPerformance
};
