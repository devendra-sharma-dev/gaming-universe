"use strict";

const mongoose = require("mongoose");

const penaltyShootoutProfileSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
            index: true
        },
        stats: {
            matchesPlayed: { type: Number, default: 0 },
            matchWins: { type: Number, default: 0 },
            matchLosses: { type: Number, default: 0 },
            worldCupRuns: { type: Number, default: 0 },
            worldCupTitles: { type: Number, default: 0 },
            shotsTaken: { type: Number, default: 0 },
            goals: { type: Number, default: 0 },
            misses: { type: Number, default: 0 },
            shotsSavedByOpponent: { type: Number, default: 0 },
            gkFaced: { type: Number, default: 0 },
            gkSaves: { type: Number, default: 0 },
            gkGoalsConceded: { type: Number, default: 0 },
            currentScoringStreak: { type: Number, default: 0 },
            longestScoringStreak: { type: Number, default: 0 }
        },
        playerStats: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        activeMatch: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        },
        activeWorldCup: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        },
        recentMatches: {
            type: [mongoose.Schema.Types.Mixed],
            default: []
        },
        completedMatchIds: {
            type: [String],
            default: []
        }
    },
    { timestamps: true }
);

module.exports =
    mongoose.models.PenaltyShootoutProfile ||
    mongoose.model("PenaltyShootoutProfile", penaltyShootoutProfileSchema);
