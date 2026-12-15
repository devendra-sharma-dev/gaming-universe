"use strict";

const express = require("express");
const mongoose = require("mongoose");

const PenaltyShootoutProfile = require("../models/PenaltyShootoutProfile");
const User = require("../models/User");
const { awardUserXp } = require("../services/xp");
const { recordGamePerformance } = require("../services/leaderboard");
const { calculateLevelFromXp } = require("../utils/level");
const createHttpError = require("../utils/httpError");
const {
    database,
    createEmptyStats,
    computeDerivedRates,
    applyMatchToStats,
    calculateMatchXp
} = require("../games/penaltyShootout");

const router = express.Router();

const asyncRoute = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

const isDbConnected = () => mongoose.connection.readyState === 1;

/**
 * GET /api/v1/penalty-shootout/database
 * Public endpoint returning FIFA snapshot metadata, 32 teams, and 352 players.
 */
router.get("/database", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.json({
        success: true,
        data: {
            snapshot: database.RANKING_SNAPSHOT,
            teams: database.getAllTeams(),
            totalTeams: database.getAllTeams().length,
            totalPlayers: database.getAllPlayers().length
        }
    });
});

/**
 * GET /api/v1/penalty-shootout/profile
 * Returns persisted career stats, player stats, and saved active state for registered users,
 * or clean guest defaults when unauthenticated.
 */
router.get(
    "/profile",
    asyncRoute(async (req, res) => {
        const userId = req.session?.userId || null;

        if (!userId || !isDbConnected()) {
            return res.json({
                success: true,
                data: {
                    isGuest: true,
                    stats: computeDerivedRates(createEmptyStats()),
                    playerStats: {},
                    activeMatch: null,
                    activeWorldCup: null,
                    recentMatches: []
                }
            });
        }

        const profile = await PenaltyShootoutProfile.findOne({ userId }).lean();
        if (!profile) {
            return res.json({
                success: true,
                data: {
                    isGuest: false,
                    stats: computeDerivedRates(createEmptyStats()),
                    playerStats: {},
                    activeMatch: null,
                    activeWorldCup: null,
                    recentMatches: []
                }
            });
        }

        return res.json({
            success: true,
            data: {
                isGuest: false,
                stats: computeDerivedRates(profile.stats || createEmptyStats()),
                playerStats: profile.playerStats || {},
                activeMatch: profile.activeMatch || null,
                activeWorldCup: profile.activeWorldCup || null,
                recentMatches: profile.recentMatches || []
            }
        });
    })
);

/**
 * POST /api/v1/penalty-shootout/state
 * Persists active match and/or World Cup bracket state for registered users.
 */
router.post(
    "/state",
    asyncRoute(async (req, res) => {
        const userId = req.session?.userId || null;
        const { activeMatch, activeWorldCup } = req.body || {};

        if (!userId || !isDbConnected()) {
            return res.json({
                success: true,
                data: { saved: false, isGuest: true }
            });
        }

        const update = {};
        if (activeMatch !== undefined) update.activeMatch = activeMatch;
        if (activeWorldCup !== undefined) update.activeWorldCup = activeWorldCup;

        await PenaltyShootoutProfile.findOneAndUpdate(
            { userId },
            { $set: update },
            { upsert: true, new: true }
        );

        return res.json({
            success: true,
            data: { saved: true, isGuest: false }
        });
    })
);

/**
 * POST /api/v1/penalty-shootout/match/complete
 * Records a completed shootout match, updates career & per-player stats,
 * saves World Cup bracket progression, and awards XP for registered users.
 */
router.post(
    "/match/complete",
    asyncRoute(async (req, res) => {
        const { match, activeWorldCup } = req.body || {};

        if (!match || typeof match !== "object" || !match.matchId) {
            throw createHttpError(400, "Valid completed match payload is required.");
        }

        if (match.status !== "completed" || !["player", "ai"].includes(match.winner)) {
            throw createHttpError(400, "Match must be completed with a valid winner.");
        }

        const playerKicks = Array.isArray(match.playerKicks) ? match.playerKicks : [];
        const aiKicks = Array.isArray(match.aiKicks) ? match.aiKicks : [];
        if (Math.max(playerKicks.length, aiKicks.length) < 3 || Math.min(playerKicks.length, aiKicks.length) < 2) {
            throw createHttpError(400, "Completed match must contain valid penalty kick records.");
        }

        const xpEarned = calculateMatchXp(match, activeWorldCup);
        const userId = req.session?.userId || null;

        if (!userId || !isDbConnected()) {
            return res.json({
                success: true,
                data: {
                    isGuest: true,
                    xpEarned,
                    totalXp: null
                }
            });
        }

        let profile = await PenaltyShootoutProfile.findOne({ userId });
        if (!profile) {
            profile = new PenaltyShootoutProfile({
                userId,
                stats: createEmptyStats(),
                playerStats: {},
                recentMatches: [],
                completedMatchIds: []
            });
        }

        const alreadyRecorded = (profile.completedMatchIds || []).includes(match.matchId);
        let awardedXp = 0;
        let totalXp = null;

        if (!alreadyRecorded) {
            const merged = applyMatchToStats(profile.stats, profile.playerStats, match);
            profile.stats = merged.stats;
            profile.playerStats = merged.playerStats;
            profile.markModified("playerStats");

            const summary = {
                matchId: match.matchId,
                mode: match.mode || "quick",
                stageKey: match.stageKey || null,
                stageName: match.stageName || "International Friendly",
                playerTeamCode: match.playerTeamCode,
                aiTeamCode: match.aiTeamCode,
                playerScore: match.playerScore,
                aiScore: match.aiScore,
                winner: match.winner,
                kicksCount: playerKicks.length,
                completedAt: new Date().toISOString()
            };

            profile.recentMatches = [summary, ...(profile.recentMatches || [])].slice(0, 15);
            profile.completedMatchIds = [match.matchId, ...(profile.completedMatchIds || [])].slice(0, 100);
            awardedXp = xpEarned;
        }

        profile.activeMatch = null;
        if (activeWorldCup !== undefined) {
            profile.activeWorldCup = activeWorldCup;
        }

        const [, updatedUser] = await Promise.all([
            profile.save(),
            awardedXp > 0
                ? awardUserXp(userId, awardedXp)
                : Promise.resolve(null)
        ]);
        if (!alreadyRecorded && isDbConnected()) {
            const goalsScored = playerKicks.filter((k) => k.outcome === "goal").length;
            const accuracy = Number(((goalsScored / Math.max(1, playerKicks.length)) * 100).toFixed(1));
            await recordGamePerformance({
                userId,
                gameId: "penalty-shootout",
                primaryScore: goalsScored,
                tieBreaker: accuracy,
                sessionRef: String(match.matchId),
                achievedAt: new Date(),
                meta: { goals: goalsScored, kicks: playerKicks.length, accuracy, won: match.winner === "player" }
            }).catch(() => {});
        }
        if (updatedUser) {
            totalXp = updatedUser.xp;
        }

        return res.json({
            success: true,
            data: {
                isGuest: false,
                xpEarned: awardedXp,
                totalXp,
                ...(totalXp !== null ? { level: calculateLevelFromXp(totalXp) } : {}),
                stats: computeDerivedRates(profile.stats),
                playerStats: profile.playerStats,
                recentMatches: profile.recentMatches,
                activeWorldCup: profile.activeWorldCup
            }
        });
    })
);

module.exports = router;
