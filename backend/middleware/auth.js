const User = require("../models/User");
const { matchesBrowserSession } = require("../services/browserSession");
const { calculateLevelFromXp } = require("../utils/level");

const requireAuth = async (request, response, next) => {
    try {
        if (!request.session?.userId || !matchesBrowserSession(request.session, request.get("X-Browser-Session"))) {
            return response.status(401).json({
                success: false,
                error: {
                    message: "Authentication required."
                }
            });
        }

        const user = await User.findById(request.session.userId)
            .select("_id username email xp level notifiedLevel favorites wordBombHighScore")
            .lean();

        if (!user) {
            request.session.destroy(() => {});

            return response.status(401).json({
                success: false,
                error: {
                    message: "Authentication required."
                }
            });
        }

        const computedLevel = calculateLevelFromXp(user.xp || 0);
        if (user.level !== computedLevel) {
            await User.updateOne({ _id: user._id }, { $set: { level: computedLevel } });
            user.level = computedLevel;
        }
        user.notifiedLevel = Math.max(1, Number(user.notifiedLevel) || 1);

        request.user = user;

        return next();
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    requireAuth
};
