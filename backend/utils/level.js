"use strict";

/**
 * Total XP required to reach a given level L (1-indexed):
 * XP_total = 100 * (L - 1) + 25 * (L - 1) * (L - 2)
 * L=1 -> 0, L=2 -> 100, L=3 -> 250, L=4 -> 450, L=5 -> 700, L=6 -> 1000...
 */
const getXpForLevel = (level) => {
    const l = Math.max(1, Math.floor(Number(level) || 1));
    return 100 * (l - 1) + 25 * (l - 1) * (l - 2);
};

/**
 * Compute user level (>= 1) from total XP using the exact inverse of
 * XP_total = 100 * (L - 1) + 25 * (L - 1) * (L - 2).
 */
const calculateLevelFromXp = (xp) => {
    const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
    let level = Math.floor((-15 + Math.sqrt(225 + 4 * safeXp)) / 10) + 1;
    if (!Number.isFinite(level) || level < 1) {
        level = 1;
    }
    while (getXpForLevel(level + 1) <= safeXp) {
        level += 1;
    }
    while (level > 1 && getXpForLevel(level) > safeXp) {
        level -= 1;
    }
    return level;
};

const getLevelProgress = (xp) => {
    const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
    const level = calculateLevelFromXp(safeXp);
    const currentLevelXp = getXpForLevel(level);
    const nextLevelXp = getXpForLevel(level + 1);
    const xpForNextLevel = Math.max(1, nextLevelXp - currentLevelXp);
    const xpIntoLevel = safeXp - currentLevelXp;

    return {
        level,
        xp: safeXp,
        currentLevelXp,
        nextLevelXp,
        xpIntoLevel,
        xpForNextLevel,
        xpRemaining: Math.max(0, nextLevelXp - safeXp),
        progressPercent: Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpForNextLevel) * 100)))
    };
};

module.exports = {
    getXpForLevel,
    calculateLevelFromXp,
    getLevelProgress
};
