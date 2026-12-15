"use strict";

(() => {
    const storageKey = "gaming-universe.open-tabs";
    // randomUUID requires a secure context; getRandomValues also works on local HTTP hosts.
    const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
    const tabId = randomToken();
    const connectionToken = randomToken();
    let channel = null;
    try {
        if (typeof BroadcastChannel === "function") channel = new BroadcastChannel(storageKey);
    } catch (_error) { /* Some browser privacy settings disable cross-tab messaging. */ }
    let token = null;
    let acceptPeer = null;
    if (channel) channel.onmessage = ({ data }) => {
        if (data?.type === "session-request" && token) channel.postMessage({ type: "session-response", to: data.from, token });
        if (data?.type === "session-response" && data.to === tabId && /^[a-f0-9]{64}$/.test(data.token)) acceptPeer?.(data.token);
        if (data?.type === "identity-changed") window.location.reload();
    };
    const initialize = async () => {
        let stored = null;
        try {
            if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
                stored = localStorage.getItem(storageKey);
            }
            if (!stored && typeof sessionStorage !== "undefined" && sessionStorage && typeof sessionStorage.getItem === "function") {
                stored = sessionStorage.getItem(storageKey);
            }
        } catch (_error) { /* Storage may be disabled. */ }

        // Only search peers if no stored token was found
        const peer = (!stored && channel) ? await new Promise(resolve => {
            const timer = setTimeout(() => { acceptPeer = null; resolve(null); }, 250);
            acceptPeer = value => { clearTimeout(timer); acceptPeer = null; resolve(value); };
            channel.postMessage({ type: "session-request", from: tabId });
        }) : null;

        token = peer || (/^[a-f0-9]{64}$/.test(stored) ? stored : randomToken());
        try {
            if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.setItem === "function") {
                localStorage.setItem(storageKey, token);
            }
        } catch (_error) { /* Storage disabled */ }
        try {
            if (typeof sessionStorage !== "undefined" && sessionStorage && typeof sessionStorage.setItem === "function") {
                sessionStorage.setItem(storageKey, token);
            }
        } catch (_error) { /* Storage disabled */ }
    };
    // Serialize simultaneous new tabs so they discover the first tab's token.
    let ready;
    try {
        ready = navigator.locks ? navigator.locks.request(storageKey, initialize).catch(initialize) : initialize();
    } catch (_error) { ready = initialize(); }
    const apiHost = window.location.hostname || "localhost";
    const apiOrigin = window.GAMING_UNIVERSE_API_ORIGIN || `${window.location.protocol === "https:" ? "https:" : "http:"}//${apiHost}:5051`;
    const getXpForLevel = (level) => {
        const l = Math.max(1, Math.floor(Number(level) || 1));
        return 100 * (l - 1) + 25 * (l - 1) * (l - 2);
    };
    const calculateLevelFromXp = (xp) => {
        const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
        let level = Math.floor((-15 + Math.sqrt(225 + 4 * safeXp)) / 10) + 1;
        if (!Number.isFinite(level) || level < 1) level = 1;
        while (getXpForLevel(level + 1) <= safeXp) level += 1;
        while (level > 1 && getXpForLevel(level) > safeXp) level -= 1;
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
    const escapeHtml = (value) => String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    const syncPlayerLevelBadge = (user) => {
        if (typeof document === "undefined") return;
        const containers = document.querySelectorAll(".navigation-player");
        containers.forEach((playerContainer) => {
            const playerNameEl = playerContainer.querySelector(".player-name");
            let levelBadge = playerContainer.querySelector(".player-level");
            if (!levelBadge) {
                levelBadge = document.createElement("span");
                levelBadge.className = "player-level";
                levelBadge.setAttribute("aria-label", "Player level");
                if (playerNameEl && playerNameEl.parentNode === playerContainer) {
                    playerNameEl.insertAdjacentElement("afterend", levelBadge);
                } else {
                    playerContainer.appendChild(levelBadge);
                }
            }
            if (user && user.username) {
                const hasXp = user.xp !== undefined && user.xp !== null;
                const safeXp = Math.max(0, Math.floor(Number(user.xp) || 0));
                const level = hasXp
                    ? calculateLevelFromXp(safeXp)
                    : Math.max(1, Math.floor(Number(user.level) || 1));
                levelBadge.textContent = String(level);
                levelBadge.setAttribute("aria-label", `Level ${level}`);
                levelBadge.title = hasXp ? `Level ${level} · ${safeXp.toLocaleString()} XP` : `Level ${level}`;
                levelBadge.hidden = false;
            } else {
                levelBadge.textContent = "";
                levelBadge.removeAttribute("title");
                levelBadge.hidden = true;
            }
        });
    };
    const renderAccountProfileHtml = (user, { showUpdatePassword = true } = {}) => {
        const progress = getLevelProgress(user?.xp || 0);
        const username = escapeHtml(user?.username || "PLAYER");
        const email = escapeHtml(user?.email || "Authenticated User");
        return `
            <div class="auth-account">
                <div class="auth-account-badge">
                    <div class="auth-account-info">
                        <strong class="auth-account-username">@${username}</strong>
                        <span class="auth-account-email">${email}</span>
                    </div>
                    <div class="auth-account-stats">
                        <div class="auth-account-level">LVL ${progress.level}</div>
                        <div class="auth-account-xp">${progress.xp.toLocaleString()} XP</div>
                    </div>
                </div>
                <div class="auth-account-progress">
                    <div class="auth-account-progress-head">
                        <span>LEVEL ${progress.level}</span>
                        <span>${progress.xpIntoLevel.toLocaleString()} / ${progress.xpForNextLevel.toLocaleString()} XP TO LVL ${progress.level + 1}</span>
                    </div>
                    <div class="auth-account-progress-bar" role="progressbar" aria-valuenow="${progress.progressPercent}" aria-valuemin="0" aria-valuemax="100" aria-label="Level progress">
                        <div class="auth-account-progress-fill" style="width: ${progress.progressPercent}%"></div>
                    </div>
                </div>
                <div class="auth-account-actions">
                    ${showUpdatePassword ? '<button class="game-action-button auth-update-pw-btn" type="button" data-auth-start-update-pw>UPDATE PASSWORD</button>' : ""}
                    <button class="game-secondary-button auth-logout-btn" type="button" data-auth-logout>LOG OUT</button>
                </div>
            </div>
        `;
    };
    let socketClient;
    window.GamingSession = {
        ready,
        apiOrigin,
        getXpForLevel,
        calculateLevelFromXp,
        getLevelProgress,
        syncPlayerLevelBadge,
        renderAccountProfileHtml,
        loadSocketClient: () => {
            if (window.io) return Promise.resolve();
            if (!socketClient) socketClient = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = `${apiOrigin}/socket.io/socket.io.js`;
                script.onload = resolve;
                script.onerror = () => { socketClient = null; script.remove(); reject(new Error("Cannot connect to the game server. Check that the backend is running.")); };
                document.head.append(script);
            });
            return socketClient;
        },
        fetch: async (url, options = {}) => {
            await ready;
            const headers = new Headers(options.headers);
            headers.set("X-Browser-Session", token);
            return fetch(url, { ...options, headers, credentials: "include" });
        },
        socketAuth: callback => { ready.then(() => callback({ browserToken: token, connectionToken })); },
        identityChanged: () => channel?.postMessage({ type: "identity-changed" }),
        clearSession: () => {
            try { if (typeof localStorage !== "undefined" && localStorage) localStorage.removeItem(storageKey); } catch (_e) {}
            try { if (typeof sessionStorage !== "undefined" && sessionStorage) sessionStorage.removeItem(storageKey); } catch (_e) {}
            token = randomToken();
            try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(storageKey, token); } catch (_e) {}
            try { if (typeof sessionStorage !== "undefined" && sessionStorage) sessionStorage.setItem(storageKey, token); } catch (_e) {}
        }
    };
})();
