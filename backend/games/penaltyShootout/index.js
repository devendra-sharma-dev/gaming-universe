"use strict";

const database = require("../../../frontend/js/penalty-shootout/database");
const engine = require("../../../frontend/js/penalty-shootout/engine");

function createEmptyStats() {
    return {
        matchesPlayed: 0,
        matchWins: 0,
        matchLosses: 0,
        worldCupRuns: 0,
        worldCupTitles: 0,
        shotsTaken: 0,
        goals: 0,
        misses: 0,
        shotsSavedByOpponent: 0,
        gkFaced: 0,
        gkSaves: 0,
        gkGoalsConceded: 0,
        currentScoringStreak: 0,
        longestScoringStreak: 0
    };
}

function computeDerivedRates(stats) {
    const shotsTaken = Number(stats.shotsTaken) || 0;
    const goals = Number(stats.goals) || 0;
    const gkFaced = Number(stats.gkFaced) || 0;
    const gkSaves = Number(stats.gkSaves) || 0;

    return {
        ...stats,
        conversionRate: shotsTaken > 0 ? Number(((goals / shotsTaken) * 100).toFixed(1)) : 0,
        saveRate: gkFaced > 0 ? Number(((gkSaves / gkFaced) * 100).toFixed(1)) : 0
    };
}

function applyMatchToStats(stats, playerStatsMap, matchPayload) {
    const next = { ...createEmptyStats(), ...stats };
    const playerKicks = Array.isArray(matchPayload.playerKicks) ? matchPayload.playerKicks : [];
    const aiKicks = Array.isArray(matchPayload.aiKicks) ? matchPayload.aiKicks : [];
    const won = matchPayload.winner === "player";

    next.matchesPlayed += 1;
    if (won) next.matchWins += 1;
    else next.matchLosses += 1;

    if (matchPayload.mode === "world_cup" && matchPayload.stageKey === "R32") {
        next.worldCupRuns += 1;
    }
    if (matchPayload.mode === "world_cup" && matchPayload.stageKey === "FINAL" && won) {
        next.worldCupTitles += 1;
    }

    const updatedPlayers = { ...(playerStatsMap || {}) };

    for (const kick of playerKicks) {
        next.shotsTaken += 1;
        const pid = kick.shooterId;
        if (pid) {
            const cur = updatedPlayers[pid] || {
                playerId: pid,
                shooterName: kick.shooterName || pid,
                shots: 0,
                goals: 0,
                misses: 0,
                saved: 0
            };
            cur.shots += 1;
            if (kick.outcome === "goal") {
                cur.goals += 1;
            } else if (kick.outcome === "saved") {
                cur.saved += 1;
            } else {
                cur.misses += 1;
            }
            updatedPlayers[pid] = cur;
        }

        if (kick.outcome === "goal") {
            next.goals += 1;
            next.currentScoringStreak += 1;
            if (next.currentScoringStreak > next.longestScoringStreak) {
                next.longestScoringStreak = next.currentScoringStreak;
            }
        } else {
            next.currentScoringStreak = 0;
            if (kick.outcome === "saved") {
                next.shotsSavedByOpponent += 1;
            } else {
                next.misses += 1;
            }
        }
    }

    for (const kick of aiKicks) {
        next.gkFaced += 1;
        if (kick.outcome === "saved") {
            next.gkSaves += 1;
        } else if (kick.outcome === "goal") {
            next.gkGoalsConceded += 1;
        }
    }

    return {
        stats: next,
        playerStats: updatedPlayers
    };
}

function calculateMatchXp(matchPayload, activeWorldCup = null) {
    const won = matchPayload.winner === "player";

    if (matchPayload.mode === "world_cup") {
        if (activeWorldCup && typeof activeWorldCup === "object") {
            if (activeWorldCup.status === "active") {
                return 0; // Awarded only when tournament ends
            }
            if (activeWorldCup.status === "champion") {
                return 300; // 50 participation + 5 wins * 50
            }
            if (activeWorldCup.status === "eliminated") {
                const wins = Math.max(0, Math.min(4, Number(activeWorldCup.currentStageIndex) || 0));
                return 50 + wins * 50;
            }
        }

        const stageOrder = ["R32", "R16", "QF", "SF", "FINAL"];
        const stageIdx = Math.max(0, stageOrder.indexOf(matchPayload.stageKey));
        if (won && matchPayload.stageKey === "FINAL") {
            return 300;
        }
        if (!won) {
            return 50 + stageIdx * 50;
        }
        return 0;
    }

    // Quick Match: 100 XP for victory, 30 XP for loss
    return won ? 100 : 30;
}

module.exports = {
    database,
    engine,
    createEmptyStats,
    computeDerivedRates,
    applyMatchToStats,
    calculateMatchXp
};
