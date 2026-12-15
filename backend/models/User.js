const mongoose = require("mongoose");
const { calculateLevelFromXp } = require("../utils/level");

const userSchema = new mongoose.Schema(
    {
        email: {
            type: String,
            trim: true,
            lowercase: true,
            unique: true,
            sparse: true,
            index: true
        },
        emailVerified: { type: Boolean, default: false },
        username: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
            index: true
        },

        usernameNormalized: {
            type: String,
            lowercase: true,
            trim: true,
            unique: true,
            sparse: true,
            index: true
        },

        mobile: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
            index: true
        },

        mobileVerified: {
            type: Boolean,
            default: false
        },

        passwordHash: {
            type: String,
            select: false
        },

        xp: {
            type: Number,
            default: 0,
            min: 0
        },

        level: {
            type: Number,
            default: 1,
            min: 1
        },

        notifiedLevel: {
            type: Number,
            default: 1,
            min: 1
        },

        wordBombHighScore: {
            type: Number,
            default: 0,
            min: 0
        },

        favorites: {
            type: [mongoose.Schema.Types.Mixed],
            default: []
        }
    },
    {
        timestamps: true,
        toJSON: {
            transform: (_document, returnedObject) => {
                delete returnedObject.passwordHash;
                returnedObject.level = calculateLevelFromXp(returnedObject.xp || 0);
                returnedObject.notifiedLevel = Math.max(1, Number(returnedObject.notifiedLevel) || 1);
                return returnedObject;
            }
        },
        toObject: {
            transform: (_document, returnedObject) => {
                delete returnedObject.passwordHash;
                returnedObject.level = calculateLevelFromXp(returnedObject.xp || 0);
                returnedObject.notifiedLevel = Math.max(1, Number(returnedObject.notifiedLevel) || 1);
                return returnedObject;
            }
        }
    }
);

userSchema.pre("save", function syncLevelFromXp(next) {
    this.level = calculateLevelFromXp(this.xp || 0);
    next();
});

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
