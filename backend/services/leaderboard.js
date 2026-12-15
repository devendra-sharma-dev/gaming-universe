"use strict";

const mongoose = require("mongoose");

const User = require("../models/User");
const LeaderboardXpPeriod = require("../models/LeaderboardXpPeriod");
const GameLeaderboardEntry = require("../models/GameLeaderboardEntry");
const LeaderboardSubmission = require("../models/LeaderboardSubmission");
const { calculateLevelFromXp } = require("../utils/level");
const {
    getDailyPeriodKey,
    getWeeklyPeriodKey,
    getPreviousWeeklyPeriodKey,
    getPeriodInfo
} = require("../utils/leaderboardPeriods");
const { getGameLeaderboardConfig } = require("../config/leaderboardGames");

const TOP_LIMIT = 100;

const upsertIncPeriodXp = async ({ userId, periodType, periodKey, xpDelta, session = null }) => {
    const filter = { periodType, periodKey, userId };
    const options = { upsert: true, ...(session ? { session } : {}) };
    try {
        await LeaderboardXpPeriod.updateOne(filter, { $inc: { xp: xpDelta } }, options);
    } catch (error) {
        if (error && error.code === 11000) {
            await LeaderboardXpPeriod.updateOne(filter, { $inc: { xp: xpDelta } }, session ? { session } : {});
            return;
        }
        throw error;
    }
};

/**
 * Records period XP (Daily & Weekly in Asia/Kolkata) alongside lifetime XP updates.
 */
const recordPeriodXp = async ({ userId, xpDelta, session = null, now = new Date() }) => {
    const validDelta = Number.isFinite(Number(xpDelta)) ? Math.max(0, Math.floor(Number(xpDelta))) : 0;
    if (!userId || validDelta <= 0) return;

    const dailyKey = getDailyPeriodKey(now);
    const weeklyKey = getWeeklyPeriodKey(now);

    await Promise.all([
        upsertIncPeriodXp({ userId, periodType: "daily", periodKey: dailyKey, xpDelta: validDelta, session }),
        upsertIncPeriodXp({ userId, periodType: "weekly", periodKey: weeklyKey, xpDelta: validDelta, session })
    ]);
};

const upsertBestGameEntry = async ({
    userId,
    gameId,
    periodType,
    periodKey,
    primaryScore,
    tieBreaker,
    achievedAt,
    sessionRef,
    meta,
    config,
    session = null
}) => {
    const primaryBetter = config.primaryDirection === -1
        ? { primaryScore: { $lt: primaryScore } }
        : { primaryScore: { $gt: primaryScore } };
    const tieBetter = config.tieDirection === -1
        ? { primaryScore, tieBreaker: { $lt: tieBreaker } }
        : { primaryScore, tieBreaker: { $gt: tieBreaker } };

    const updateFilter = {
        gameId,
        periodType,
        periodKey,
        userId,
        $or: [primaryBetter, tieBetter]
    };
    const updateDoc = {
        $set: {
            primaryScore,
            tieBreaker,
            achievedAt,
            sessionRef: sessionRef || null,
            meta: meta || null
        }
    };

    const res = await GameLeaderboardEntry.updateOne(
        updateFilter,
        updateDoc,
        session ? { session } : {}
    );
    if ((res?.matchedCount || 0) > 0) {
        return true;
    }

    const exists = await GameLeaderboardEntry.exists({ gameId, periodType, periodKey, userId })
        .session(session || null);
    if (exists) {
        return false;
    }

    try {
        await GameLeaderboardEntry.create(
            [{
                userId,
                gameId,
                periodType,
                periodKey,
                primaryScore,
                tieBreaker,
                achievedAt,
                sessionRef: sessionRef || null,
                meta: meta || null
            }],
            session ? { session } : {}
        );
        return true;
    } catch (error) {
        if (error && error.code === 11000) {
            const retry = await GameLeaderboardEntry.updateOne(
                updateFilter,
                updateDoc,
                session ? { session } : {}
            );
            return (retry?.matchedCount || 0) > 0;
        }
        throw error;
    }
};

/**
 * Records a validated completed game session into Daily, Weekly, and All-Time
 * By-Game leaderboards using the game's configured metric and tie-breaker.
 */
const recordGamePerformance = async ({
    userId,
    gameId,
    primaryScore,
    tieBreaker = 0,
    sessionRef = null,
    achievedAt = new Date(),
    meta = null,
    session = null,
    skipDedupe = false
}) => {
    const config = getGameLeaderboardConfig(gameId);
    if (!config || !userId) return { recorded: false };

    const numericPrimary = Number(primaryScore);
    const numericTie = Number(tieBreaker) || 0;
    if (!Number.isFinite(numericPrimary) || !Number.isFinite(numericTie)) {
        return { recorded: false };
    }

    if (sessionRef && !skipDedupe) {
        try {
            await LeaderboardSubmission.create(
                [{
                    gameId: config.gameId,
                    userId,
                    sessionRef: String(sessionRef),
                    recordedAt: achievedAt
                }],
                session ? { session } : {}
            );
        } catch (error) {
            if (error && error.code === 11000) {
                return { recorded: false, duplicate: true };
            }
            throw error;
        }
    }

    const periods = [
        { periodType: "daily", periodKey: getDailyPeriodKey(achievedAt) },
        { periodType: "weekly", periodKey: getWeeklyPeriodKey(achievedAt) },
        { periodType: "all-time", periodKey: "all-time" }
    ];

    await Promise.all(
        periods.map((p) =>
            upsertBestGameEntry({
                userId,
                gameId: config.gameId,
                periodType: p.periodType,
                periodKey: p.periodKey,
                primaryScore: numericPrimary,
                tieBreaker: numericTie,
                achievedAt,
                sessionRef,
                meta,
                config,
                session
            })
        )
    );

    return { recorded: true };
};

const upsertCumulativeWinEntry = async ({
    userId,
    gameId,
    periodType,
    periodKey,
    movesCount,
    achievedAt,
    sessionRef,
    session = null
}) => {
    const filter = { gameId, periodType, periodKey, userId };
    const tieVal = movesCount > 0 ? movesCount : 99;
    const update = {
        $inc: { primaryScore: 1 },
        $min: { tieBreaker: tieVal },
        $set: { achievedAt, sessionRef: sessionRef || null }
    };
    const options = { upsert: true, ...(session ? { session } : {}) };
    try {
        await GameLeaderboardEntry.updateOne(filter, update, options);
    } catch (error) {
        if (error && error.code === 11000) {
            await GameLeaderboardEntry.updateOne(filter, update, session ? { session } : {});
            return;
        }
        throw error;
    }
};

/**
 * Records a win for cumulative-win games (e.g., Tic Tac Toe) across Daily, Weekly, and All-Time.
 */
const recordCumulativeGameWin = async ({
    userId,
    gameId = "tic-tac-toe",
    movesCount = 0,
    sessionRef = null,
    achievedAt = new Date(),
    session = null
}) => {
    const config = getGameLeaderboardConfig(gameId);
    if (!config || !userId) return { recorded: false };

    if (sessionRef) {
        try {
            await LeaderboardSubmission.create(
                [{
                    gameId: config.gameId,
                    userId,
                    sessionRef: String(sessionRef),
                    recordedAt: achievedAt
                }],
                session ? { session } : {}
            );
        } catch (error) {
            if (error && error.code === 11000) {
                return { recorded: false, duplicate: true };
            }
            throw error;
        }
    }

    const periods = [
        { periodType: "daily", periodKey: getDailyPeriodKey(achievedAt) },
        { periodType: "weekly", periodKey: getWeeklyPeriodKey(achievedAt) },
        { periodType: "all-time", periodKey: "all-time" }
    ];

    await Promise.all(
        periods.map((p) =>
            upsertCumulativeWinEntry({
                userId,
                gameId: config.gameId,
                periodType: p.periodType,
                periodKey: p.periodKey,
                movesCount,
                achievedAt,
                sessionRef,
                session
            })
        )
    );

    return { recorded: true };
};

const assignCompetitionRanks = (items, keyFn) => {
    let prevKey = null;
    let prevRank = 1;
    return items.map((item, idx) => {
        const key = keyFn(item);
        const rank = idx === 0 ? 1 : (key === prevKey ? prevRank : idx + 1);
        prevKey = key;
        prevRank = rank;
        return { ...item, rank };
    });
};

const toAvatarText = (username) => String(username || "?").trim().charAt(0).toUpperCase() || "?";

const getPreviousWeeklyChampionId = async (now = new Date()) => {
    const prevWeeklyKey = getPreviousWeeklyPeriodKey(now);
    const champ = await LeaderboardXpPeriod.findOne({
        periodType: "weekly",
        periodKey: prevWeeklyKey,
        xp: { $gt: 0 }
    })
        .sort({ xp: -1, updatedAt: 1, userId: 1 })
        .select("userId")
        .lean();
    return champ ? String(champ.userId) : null;
};

const getGlobalLeaderboard = async ({ period = "all-time", currentUserId = null, limit = TOP_LIMIT, now = new Date() } = {}) => {
    const periodInfo = getPeriodInfo(period, now);
    const weeklyChampId = await getPreviousWeeklyChampionId(now).catch(() => null);

    if (periodInfo.period === "all-time") {
        const topUsers = await User.find({ username: { $exists: true, $ne: null } })
            .select("username xp level")
            .sort({ xp: -1, _id: 1 })
            .limit(limit)
            .lean();

        const rawItems = topUsers.map((user) => {
            const xp = user.xp || 0;
            const id = user._id.toString();
            return {
                id,
                username: user.username,
                avatarText: toAvatarText(user.username),
                level: calculateLevelFromXp(xp),
                xp,
                displayValue: `${xp.toLocaleString()} XP`,
                secondaryValue: null,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        });

        const leaderboard = assignCompetitionRanks(rawItems, (item) => String(item.xp));

        let currentUser = null;
        if (currentUserId) {
            const loggedInUser = await User.findById(currentUserId).select("username xp level").lean();
            if (loggedInUser && loggedInUser.username) {
                const userXp = loggedInUser.xp || 0;
                const id = loggedInUser._id.toString();
                const higherCount = await User.countDocuments({
                    username: { $exists: true, $ne: null },
                    xp: { $gt: userXp }
                });
                const inTop100 = leaderboard.some((u) => u.id === id);

                currentUser = {
                    id,
                    username: loggedInUser.username,
                    avatarText: toAvatarText(loggedInUser.username),
                    level: calculateLevelFromXp(userXp),
                    xp: userXp,
                    displayValue: `${userXp.toLocaleString()} XP`,
                    secondaryValue: null,
                    rank: higherCount + 1,
                    inTop100,
                    isRanked: true,
                    isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
                };
            }
        }

        return {
            scope: "global",
            period: periodInfo.period,
            periodInfo,
            leaderboard,
            currentUser
        };
    }

    // Daily or Weekly Global Leaderboard
    const periodRecords = await LeaderboardXpPeriod.find({
        periodType: periodInfo.period,
        periodKey: periodInfo.periodKey,
        xp: { $gt: 0 }
    })
        .sort({ xp: -1, updatedAt: 1, userId: 1 })
        .limit(limit)
        .lean();

    const userIds = periodRecords.map((r) => r.userId);
    const users = userIds.length > 0
        ? await User.find({ _id: { $in: userIds }, username: { $exists: true, $ne: null } })
            .select("username xp level")
            .lean()
        : [];
    const usersById = new Map(users.map((u) => [u._id.toString(), u]));

    const rawItems = periodRecords
        .map((rec) => {
            const id = String(rec.userId);
            const user = usersById.get(id);
            if (!user) return null;
            const periodXp = rec.xp || 0;
            return {
                id,
                username: user.username,
                avatarText: toAvatarText(user.username),
                level: calculateLevelFromXp(user.xp || 0),
                xp: periodXp,
                displayValue: `${periodXp.toLocaleString()} XP`,
                secondaryValue: null,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        })
        .filter(Boolean);

    const leaderboard = assignCompetitionRanks(rawItems, (item) => String(item.xp));

    let currentUser = null;
    if (currentUserId) {
        const loggedInUser = await User.findById(currentUserId).select("username xp level").lean();
        if (loggedInUser && loggedInUser.username) {
            const id = loggedInUser._id.toString();
            const myPeriodDoc = await LeaderboardXpPeriod.findOne({
                periodType: periodInfo.period,
                periodKey: periodInfo.periodKey,
                userId: loggedInUser._id
            }).select("xp").lean();

            const periodXp = myPeriodDoc?.xp || 0;
            let rank = null;
            let isRanked = false;
            if (periodXp > 0) {
                const higherCount = await LeaderboardXpPeriod.countDocuments({
                    periodType: periodInfo.period,
                    periodKey: periodInfo.periodKey,
                    xp: { $gt: periodXp }
                });
                rank = higherCount + 1;
                isRanked = true;
            }

            currentUser = {
                id,
                username: loggedInUser.username,
                avatarText: toAvatarText(loggedInUser.username),
                level: calculateLevelFromXp(loggedInUser.xp || 0),
                xp: periodXp,
                displayValue: `${periodXp.toLocaleString()} XP`,
                secondaryValue: null,
                rank,
                inTop100: isRanked && leaderboard.some((u) => u.id === id),
                isRanked,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        }
    }

    return {
        scope: "global",
        period: periodInfo.period,
        periodInfo,
        leaderboard,
        currentUser
    };
};

const getGameLeaderboard = async ({ gameId, period = "all-time", currentUserId = null, limit = TOP_LIMIT, now = new Date() } = {}) => {
    const config = getGameLeaderboardConfig(gameId);
    if (!config) return null;

    const periodInfo = getPeriodInfo(period, now);
    const sortSpec = {
        primaryScore: config.primaryDirection,
        tieBreaker: config.tieDirection,
        achievedAt: 1,
        userId: 1
    };

    const records = await GameLeaderboardEntry.find({
        gameId: config.gameId,
        periodType: periodInfo.period,
        periodKey: periodInfo.periodKey
    })
        .sort(sortSpec)
        .limit(limit)
        .lean();

    const userIds = records.map((r) => r.userId);
    const users = userIds.length > 0
        ? await User.find({ _id: { $in: userIds }, username: { $exists: true, $ne: null } })
            .select("username xp level")
            .lean()
        : [];
    const usersById = new Map(users.map((u) => [u._id.toString(), u]));

    const rawItems = records
        .map((rec) => {
            const id = String(rec.userId);
            const user = usersById.get(id);
            if (!user) return null;
            return {
                id,
                username: user.username,
                avatarText: toAvatarText(user.username),
                level: calculateLevelFromXp(user.xp || 0),
                primaryScore: rec.primaryScore,
                tieBreaker: rec.tieBreaker || 0,
                displayValue: config.formatPrimary(rec.primaryScore),
                secondaryValue: config.formatTieBreaker(rec.tieBreaker || 0),
                achievedAt: rec.achievedAt
            };
        })
        .filter(Boolean);

    const leaderboard = assignCompetitionRanks(
        rawItems,
        (item) => `${item.primaryScore}:${item.tieBreaker}`
    );

    let currentUser = null;
    if (currentUserId) {
        const loggedInUser = await User.findById(currentUserId).select("username xp level").lean();
        if (loggedInUser && loggedInUser.username) {
            const id = loggedInUser._id.toString();
            const myEntry = await GameLeaderboardEntry.findOne({
                gameId: config.gameId,
                periodType: periodInfo.period,
                periodKey: periodInfo.periodKey,
                userId: loggedInUser._id
            }).lean();

            if (myEntry) {
                const primaryAhead = config.primaryDirection === -1
                    ? { primaryScore: { $gt: myEntry.primaryScore } }
                    : { primaryScore: { $lt: myEntry.primaryScore } };
                const tieAhead = config.tieDirection === -1
                    ? { primaryScore: myEntry.primaryScore, tieBreaker: { $gt: myEntry.tieBreaker } }
                    : { primaryScore: myEntry.primaryScore, tieBreaker: { $lt: myEntry.tieBreaker } };

                const higherCount = await GameLeaderboardEntry.countDocuments({
                    gameId: config.gameId,
                    periodType: periodInfo.period,
                    periodKey: periodInfo.periodKey,
                    $or: [primaryAhead, tieAhead]
                });

                currentUser = {
                    id,
                    username: loggedInUser.username,
                    avatarText: toAvatarText(loggedInUser.username),
                    level: calculateLevelFromXp(loggedInUser.xp || 0),
                    primaryScore: myEntry.primaryScore,
                    tieBreaker: myEntry.tieBreaker || 0,
                    displayValue: config.formatPrimary(myEntry.primaryScore),
                    secondaryValue: config.formatTieBreaker(myEntry.tieBreaker || 0),
                    rank: higherCount + 1,
                    inTop100: leaderboard.some((u) => u.id === id),
                    isRanked: true
                };
            } else {
                currentUser = {
                    id,
                    username: loggedInUser.username,
                    avatarText: toAvatarText(loggedInUser.username),
                    level: calculateLevelFromXp(loggedInUser.xp || 0),
                    primaryScore: null,
                    tieBreaker: null,
                    displayValue: "—",
                    secondaryValue: null,
                    rank: null,
                    inTop100: false,
                    isRanked: false
                };
            }
        }
    }

    return {
        scope: "game",
        game: {
            gameId: config.gameId,
            title: config.title,
            metricLabel: config.metricLabel,
            tieBreakerLabel: config.tieBreakerLabel,
            lowerIsBetter: config.primaryDirection === 1,
            description: config.description
        },
        period: periodInfo.period,
        periodInfo,
        leaderboard,
        currentUser
    };
};

module.exports = {
    TOP_LIMIT,
    recordPeriodXp,
    recordGamePerformance,
    recordCumulativeGameWin,
    assignCompetitionRanks,
    getGlobalLeaderboard,
    getGameLeaderboard
};
