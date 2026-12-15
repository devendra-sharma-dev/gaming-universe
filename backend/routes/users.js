const express = require("express");

const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const { calculateLevelFromXp, getLevelProgress } = require("../utils/level");
const { VALID_PERIODS } = require("../utils/leaderboardPeriods");
const { getGlobalLeaderboard } = require("../services/leaderboard");
const createHttpError = require("../utils/httpError");

const router = express.Router();

router.get("/me", requireAuth, (request, response) => {
    const xp = request.user.xp || 0;
    const level = calculateLevelFromXp(xp);
    const notifiedLevel = Math.max(1, Number(request.user.notifiedLevel) || 1);

    response.json({
        success: true,
        data: {
            id: request.user._id,
            username: request.user.username,
            email: request.user.email,
            xp,
            level,
            notifiedLevel,
            levelProgress: getLevelProgress(xp),
            favorites: request.user.favorites,
            wordBombHighScore: request.user.wordBombHighScore || 0
        }
    });
});

/**
 * POST /api/v1/users/level-notification/ack
 * Acknowledges a displayed level-up notification up to the displayed level
 * (clamped to current server-calculated level and updated monotonically with $max).
 */
router.post("/level-notification/ack", requireAuth, async (request, response, next) => {
    try {
        const rawLevel = request.body?.level;
        const requestedLevel = Number(rawLevel);
        if (!Number.isInteger(requestedLevel) || requestedLevel < 1) {
            return next(createHttpError(400, "A valid displayed level is required."));
        }

        const currentLevel = calculateLevelFromXp(request.user.xp || 0);
        const ackLevel = Math.min(requestedLevel, currentLevel);

        const updatedUser = await User.findByIdAndUpdate(
            request.user._id,
            { $max: { notifiedLevel: ackLevel } },
            { new: true }
        ).select("xp level notifiedLevel").lean();

        const actualLevel = calculateLevelFromXp(updatedUser?.xp ?? request.user.xp ?? 0);
        const notifiedLevel = Math.max(1, Number(updatedUser?.notifiedLevel) || ackLevel);

        return response.json({
            success: true,
            data: {
                level: actualLevel,
                notifiedLevel
            }
        });
    } catch (error) {
        return next(error);
    }
});

/**
 * GET /api/v1/users/leaderboard
 * Fetches top 20 users ranked by XP descending across the entire database.
 * If user is logged in (session/auth header), calculates their exact global rank
 * and XP across all users and returns `currentUser`.
 */
router.get("/leaderboard", async (request, response, next) => {
    try {
        const rawPeriod = String(request.query?.period || "all-time").trim().toLowerCase();
        const period = VALID_PERIODS.has(rawPeriod) ? rawPeriod : "all-time";
        const currentUserId = request.session?.userId || null;
        const data = await getGlobalLeaderboard({ period, currentUserId });

        return response.json({
            success: true,
            data
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
