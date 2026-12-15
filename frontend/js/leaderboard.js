/**
 * GAMING UNIVERSE - LEADERBOARD PAGE & NAVIGATION
 * Replaces the legacy popup modal with a dedicated leaderboard page supporting:
 * - Time Periods: Daily | Weekly | All Time (Asia/Kolkata IST schedule)
 * - Scopes: Global (XP) | By Game (configurable game-specific metrics)
 */
(() => {
    "use strict";

    // On non-leaderboard pages, ensure the Leaderboard nav link navigates to ./leaderboard.html
    document.addEventListener("click", (event) => {
        const btn = event.target.closest("#nav-leaderboard-btn");
        if (!btn) return;
        const isLeaderboardPage = Boolean(document.getElementById("leaderboard-page-root"));
        if (!isLeaderboardPage) {
            event.preventDefault();
            window.location.href = "./leaderboard.html";
        }
    });

    window.openUniverseLeaderboard = () => {
        window.location.href = "./leaderboard.html";
    };
    window.closeUniverseLeaderboard = () => {};

    const initLeaderboardPage = () => {
        const root = document.getElementById("leaderboard-page-root");
        if (!root) return;

        const apiOrigin = window.GamingSession?.apiOrigin || "";
        const API = `${apiOrigin}/api/v1`;

        const bodyEl = document.getElementById("lb-page-body");
        const tableTitleEl = document.getElementById("lb-table-title");
        const resetLabelEl = document.getElementById("lb-reset-label");
        const gamePickerEl = document.getElementById("lb-game-picker");
        const gameSelectEl = document.getElementById("lb-game-select");
        const periodBtns = Array.from(document.querySelectorAll("[data-lb-period]"));
        const scopeBtns = Array.from(document.querySelectorAll("[data-lb-scope]"));

        const escapeHtml = (value) => String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");

        const fetchApi = async (path, options = {}) => {
            if (window.GamingSession?.ready) await window.GamingSession.ready;
            const fetchFn = window.GamingSession?.fetch || window.fetch;
            const res = await fetchFn(`${API}${path}`, {
                credentials: "include",
                headers: { "Content-Type": "application/json", ...(options.headers || {}) },
                ...options
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json.success) {
                throw new Error(json.error?.message || "Could not load leaderboard.");
            }
            return json.data;
        };

        // ── Header Search, Glow & Account Modal ─────────────────────────────
        const gameCatalog = [
            { id: "001", slug: "tic-tac-toe", title: "Tic Tac Toe", status: "LIVE", url: "game.html?game=tic-tac-toe" },
            { id: "002", slug: "word-bomb", title: "Word Bomb", status: "LIVE", url: "word-bomb.html" },
            { id: "003", slug: "timeline", title: "Timeline", status: "DAILY", url: "timeline.html" },
            { id: "004", slug: "mystery-country", title: "Mystery Country", status: "DAILY", url: "mystery-country.html" },
            { id: "005", slug: "estimate-it", title: "Estimate It", status: "DAILY", url: "estimate-it.html" },
            { id: "006", slug: "mini-olympics", title: "Mini Olympics", status: "LIVE", url: "mini-olympics.html" },
            { id: "007", slug: "puzzle-quest", title: "Clever Chaos", status: "LIVE", url: "puzzle-quest.html" },
            { id: "008", slug: "cricket", title: "Cricket Arcade", status: "LIVE", url: "cricket.html" },
            { id: "009", slug: "penalty-shootout", title: "Penalty Pulse", status: "LIVE", url: "penalty-shootout.html" }
        ];

        const searchInput = document.getElementById("game-search");
        const searchResults = document.getElementById("game-search-results");
        if (searchInput && searchResults) {
            const closeSearch = () => {
                searchResults.hidden = true;
                searchResults.innerHTML = "";
            };
            searchInput.addEventListener("input", () => {
                const q = searchInput.value.trim().toLowerCase();
                if (!q) {
                    closeSearch();
                    return;
                }
                const matches = gameCatalog
                    .filter((g) => g.title.toLowerCase().includes(q) || g.slug.includes(q))
                    .slice(0, 5);
                searchResults.innerHTML = matches.length
                    ? matches.map((g) => `<a href="./${g.url}"><span>${g.id}</span><strong>${g.title}</strong><small>${g.status}</small></a>`).join("")
                    : `<p class="search-empty">NO GAME FOUND</p>`;
                searchResults.hidden = false;
            });
            document.addEventListener("click", (e) => {
                if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) closeSearch();
            });
        }

        const navEl = document.querySelector(".main-navigation");
        if (navEl) {
            navEl.addEventListener("mousemove", (e) => {
                const rect = navEl.getBoundingClientRect();
                if (rect.width && rect.height) {
                    navEl.style.setProperty("--mouse-x", `${((e.clientX - rect.left) / rect.width) * 100}%`);
                    navEl.style.setProperty("--mouse-y", `${((e.clientY - rect.top) / rect.height) * 100}%`);
                }
            });
            navEl.addEventListener("mouseleave", () => {
                navEl.style.setProperty("--mouse-x", "50%");
                navEl.style.setProperty("--mouse-y", "50%");
            });
        }

        // Player identity & auth modal
        let currentAuthUser = null;
        const playerButton = document.getElementById("player-menu-button");
        const playerNameEl = document.querySelector(".player-name");
        const playerStatusDot = document.querySelector(".player-status");
        const authOverlay = document.getElementById("auth-overlay");
        const authView = document.getElementById("auth-view");
        const authMessage = document.getElementById("auth-message");
        const authTitle = document.getElementById("auth-title");
        const authNavEl = document.getElementById("auth-navigation");
        const authCloseBtn = document.getElementById("auth-close-button");
        let authStep = "login";
        let authContext = {};

        const updateHeaderIdentity = (user) => {
            currentAuthUser = user || null;
            if (playerNameEl) {
                playerNameEl.textContent = user?.username ? `@${user.username}` : "GUEST";
            }
            if (playerStatusDot) {
                playerStatusDot.classList.toggle("is-active", Boolean(user?.username));
            }
            window.GamingSession?.syncPlayerLevelBadge(currentAuthUser);
        };

        const setAuthMessage = (msg, isError = false) => {
            if (!authMessage) return;
            authMessage.textContent = msg || "";
            authMessage.classList.toggle("is-error", isError);
        };

        const closeAuth = () => {
            if (!authOverlay) return;
            authOverlay.hidden = true;
            authOverlay.setAttribute("aria-hidden", "true");
        };

        const openAuth = (step = "login", ctx = {}) => {
            authStep = step;
            authContext = ctx;
            if (authOverlay) {
                authOverlay.hidden = false;
                authOverlay.setAttribute("aria-hidden", "false");
            }
            renderAuthModal();
        };

        const renderAuthModal = () => {
            if (!authView) return;
            setAuthMessage("");
            if (authStep === "account") {
                authTitle.innerHTML = "PLAYER <span>PROFILE</span>";
                setAuthMessage("Manage your player profile and session.");
                authView.innerHTML = window.GamingSession.renderAccountProfileHtml(currentAuthUser, { showUpdatePassword: false });
                if (authNavEl) authNavEl.hidden = true;
                return;
            }
            if (authStep === "otp") {
                authTitle.innerHTML = "EMAIL <span>VERIFICATION</span>";
                setAuthMessage(`Enter the 6-digit code sent to ${authContext.email}.`);
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="verify-otp">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-otp-input">VERIFICATION CODE</label>
                            <input id="auth-otp-input" name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
                        </div>
                        <button class="game-action-button" type="submit">VERIFY CODE</button>
                    </form>`;
                if (authNavEl) authNavEl.hidden = true;
                return;
            }
            if (authStep === "username") {
                authTitle.innerHTML = "SETUP <span>IDENTITY</span>";
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="register">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-user">CHOOSE USERNAME</label>
                            <input id="auth-reg-user" name="username" type="text" minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" required>
                        </div>
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-pass">PASSWORD</label>
                            <input id="auth-reg-pass" name="password" type="password" minlength="6" required>
                        </div>
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-reg-conf">CONFIRM PASSWORD</label>
                            <input id="auth-reg-conf" name="confirmPassword" type="password" minlength="6" required>
                        </div>
                        <button class="game-action-button" type="submit">COMPLETE SIGN UP</button>
                    </form>`;
                if (authNavEl) authNavEl.hidden = true;
                return;
            }
            if (authStep === "signup") {
                authTitle.innerHTML = "JOIN THE <span>UNIVERSE</span>";
                authView.innerHTML = `
                    <form class="auth-form" data-auth-action="send-otp">
                        <div class="auth-field">
                            <label class="auth-field-label" for="auth-signup-email">EMAIL ADDRESS</label>
                            <input id="auth-signup-email" name="email" type="email" required>
                        </div>
                        <button class="game-action-button" type="submit">SEND VERIFICATION CODE</button>
                    </form>`;
                if (authNavEl) {
                    authNavEl.hidden = false;
                    authNavEl.innerHTML = `<div class="auth-nav-row"><button type="button" class="auth-nav-link" data-auth-switch="login">ALREADY REGISTERED? SIGN IN</button></div>`;
                }
                return;
            }
            authTitle.innerHTML = "ENTER THE <span>UNIVERSE</span>";
            setAuthMessage("Sign in to track your rank on the leaderboard.");
            authView.innerHTML = `
                <form class="auth-form" data-auth-action="login">
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-login-identifier">USERNAME OR EMAIL</label>
                        <input id="auth-login-identifier" name="identifier" type="text" autocomplete="username" required>
                    </div>
                    <div class="auth-field">
                        <label class="auth-field-label" for="auth-login-password">PASSWORD</label>
                        <input id="auth-login-password" name="password" type="password" autocomplete="current-password" required>
                    </div>
                    <button class="game-action-button" type="submit">SIGN IN</button>
                </form>`;
            if (authNavEl) {
                authNavEl.hidden = false;
                authNavEl.innerHTML = `<div class="auth-nav-row"><button type="button" class="auth-nav-link" data-auth-switch="signup">NEW HERE? CREATE ACCOUNT</button></div>`;
            }
        };

        authView?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const form = e.target;
            const action = form.dataset.authAction;
            try {
                if (action === "login") {
                    const data = await fetchApi("/auth/login", {
                        method: "POST",
                        body: JSON.stringify({ identifier: form.identifier.value.trim(), password: form.password.value })
                    });
                    updateHeaderIdentity(data.user || data);
                    closeAuth();
                    window.GamingSession?.identityChanged();
                    loadLeaderboard();
                } else if (action === "send-otp") {
                    const email = form.email.value.trim().toLowerCase();
                    await fetchApi("/auth/otp/send", { method: "POST", body: JSON.stringify({ email }) });
                    openAuth("otp", { email });
                } else if (action === "verify-otp") {
                    await fetchApi("/auth/otp/verify", {
                        method: "POST",
                        body: JSON.stringify({ email: authContext.email, otp: form.otp.value.trim() })
                    });
                    openAuth("username", { email: authContext.email });
                } else if (action === "register") {
                    if (form.password.value !== form.confirmPassword.value) throw new Error("Passwords do not match.");
                    const data = await fetchApi("/auth/register", {
                        method: "POST",
                        body: JSON.stringify({ username: form.username.value.trim(), password: form.password.value })
                    });
                    updateHeaderIdentity(data.user || data);
                    closeAuth();
                    window.GamingSession?.identityChanged();
                    loadLeaderboard();
                }
            } catch (err) {
                setAuthMessage(err.message || "Request failed.", true);
            }
        });

        document.addEventListener("click", async (e) => {
            const sw = e.target.closest("[data-auth-switch]");
            if (sw) {
                openAuth(sw.dataset.authSwitch);
                return;
            }
            if (e.target.closest("[data-auth-logout]")) {
                try {
                    await fetchApi("/auth/logout", { method: "POST" });
                } catch (_e) {}
                window.GamingSession?.clearSession();
                updateHeaderIdentity(null);
                closeAuth();
                window.GamingSession?.identityChanged();
                loadLeaderboard();
            }
        });

        playerButton?.addEventListener("click", () => openAuth(currentAuthUser ? "account" : "login"));
        playerButton?.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                playerButton.click();
            }
        });
        authCloseBtn?.addEventListener("click", closeAuth);
        authOverlay?.addEventListener("click", (e) => { if (e.target === authOverlay) closeAuth(); });

        fetchApi("/users/me")
            .then((user) => updateHeaderIdentity(user.user || user))
            .catch(() => updateHeaderIdentity(null));

        // ── Leaderboard State & Filter Controls ─────────────────────────────
        const params = new URLSearchParams(window.location.search);
        const validPeriods = new Set(["daily", "weekly", "all-time"]);
        const state = {
            period: validPeriods.has(params.get("period")) ? params.get("period") : "all-time",
            scope: params.get("scope") === "game" ? "game" : "global",
            gameId: params.get("game") || "",
            games: []
        };
        let requestRevision = 0;

        const formatPeriodTitle = (period) => (period === "daily" ? "Daily" : period === "weekly" ? "Weekly" : "All-Time");

        const updateTableTitle = (gameTitle = null) => {
            if (!tableTitleEl) return;
            const periodLabel = formatPeriodTitle(state.period);
            if (state.scope === "game") {
                const selectedGame = gameTitle || state.games.find((g) => g.gameId === state.gameId)?.title || "Game";
                tableTitleEl.textContent = `${periodLabel} ${selectedGame} Rankings`;
            } else {
                tableTitleEl.textContent = `${periodLabel} Global Rankings`;
            }
        };

        const syncControlUi = () => {
            periodBtns.forEach((btn) => {
                const active = btn.dataset.lbPeriod === state.period;
                btn.classList.toggle("active", active);
                btn.setAttribute("aria-selected", active ? "true" : "false");
            });
            scopeBtns.forEach((btn) => {
                const active = btn.dataset.lbScope === state.scope;
                btn.classList.toggle("active", active);
                btn.setAttribute("aria-selected", active ? "true" : "false");
            });
            if (gamePickerEl) {
                gamePickerEl.hidden = state.scope !== "game";
            }
            if (gameSelectEl && state.gameId) {
                gameSelectEl.value = state.gameId;
            }
            updateTableTitle();
            const nextParams = new URLSearchParams();
            nextParams.set("period", state.period);
            nextParams.set("scope", state.scope);
            if (state.scope === "game" && state.gameId) {
                nextParams.set("game", state.gameId);
            }
            const newUrl = `${window.location.pathname}?${nextParams.toString()}`;
            window.history.replaceState(null, "", newUrl);
        };

        const renderSkeleton = () => {
            bodyEl.innerHTML = `
                <div class="lb-skeleton" aria-label="Loading leaderboard">
                    <div class="lb-skeleton-list">
                        ${Array.from({ length: 8 }, () => `<div class="lb-skel-row"></div>`).join("")}
                    </div>
                </div>
            `;
        };

        const renderError = (message) => {
            bodyEl.innerHTML = `
                <div class="lb-error glass-panel">
                    <span class="lb-error-icon" aria-hidden="true">⚠️</span>
                    <h3>COULD NOT LOAD LEADERBOARD</h3>
                    <p>${escapeHtml(message || "Unable to connect to leaderboard server.")}</p>
                    <button type="button" class="lb-retry-btn" id="lb-retry-btn">TRY AGAIN</button>
                </div>
            `;
            document.getElementById("lb-retry-btn")?.addEventListener("click", loadLeaderboard);
        };

        const renderLeaderboard = (data) => {
            const entries = data.leaderboard || [];
            const currentUser = data.currentUser;
            const isGame = data.scope === "game";

            if (resetLabelEl && data.periodInfo?.resetLabel) {
                resetLabelEl.textContent = data.periodInfo.resetLabel;
            }
            updateTableTitle(isGame && data.game ? data.game.title : null);

            const renderUserBanner = () => {
                if (!currentUser) {
                    return `
                        <div class="lb-user-banner guest-banner">
                            <div class="lb-guest-msg">
                                <span>Sign in to see your personal rank and compete across Daily, Weekly, and All-Time boards.</span>
                            </div>
                        </div>
                    `;
                }
                if (currentUser.inTop100) {
                    return "";
                }
                const rankDisplay = currentUser.isRanked && currentUser.rank ? `#${currentUser.rank}` : "—";
                const subCopy = currentUser.isRanked
                    ? (currentUser.inTop100 ? "Ranked in Top 100" : "Your current position outside the Top 100")
                    : (isGame
                        ? `Complete a valid ${data.game?.title || "game"} session in this period to rank`
                        : "Earn XP during this period to enter the rankings");
                return `
                    <div class="lb-user-banner ${currentUser.inTop100 ? "in-top-20" : "outside-top-20"}">
                        <div class="lb-user-banner-rank">
                            <span class="lb-ub-label">YOUR RANK</span>
                            <strong>${rankDisplay}</strong>
                        </div>
                        <div class="lb-user-banner-avatar" aria-hidden="true">${escapeHtml(currentUser.avatarText)}</div>
                        <div class="lb-user-banner-info">
                            <div class="lb-user-banner-name">
                                <span>@${escapeHtml(currentUser.username)}</span>
                                <span class="lb-lvl-pill">LVL ${currentUser.level}</span>
                                <span class="lb-you-pill">YOU</span>
                            </div>
                            <span class="lb-user-banner-sub">${escapeHtml(subCopy)}</span>
                        </div>
                        <div class="lb-user-banner-xp">
                            <strong>${escapeHtml(currentUser.displayValue)}</strong>
                            ${currentUser.secondaryValue ? `<small>${escapeHtml(currentUser.secondaryValue)}</small>` : ""}
                        </div>
                    </div>
                `;
            };

            if (entries.length === 0) {
                bodyEl.innerHTML = `
                    <div class="lb-empty glass-panel">
                        <span class="lb-empty-icon" aria-hidden="true">🏆</span>
                        <h3>NO RANKED PLAYERS YET</h3>
                        <p>Be the first to set a record for this ${isGame ? "game and " : ""}time period!</p>
                    </div>
                    ${renderUserBanner()}
                `;
                return;
            }

            const medalForRank = (rank) => (rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "");
            const tierClassForRank = (rank) => (rank === 1 ? "lb-row-gold" : rank === 2 ? "lb-row-silver" : rank === 3 ? "lb-row-bronze" : "");

            const tableRows = entries.map((u) => {
                const isMe = currentUser && currentUser.id === u.id;
                const medal = medalForRank(u.rank);
                const tierClass = tierClassForRank(u.rank);
                const rowClasses = [tierClass, isMe ? "is-current-user-row" : ""].filter(Boolean).join(" ");
                return `
                    <tr class="${rowClasses}">
                        <td class="lb-col-rank"><span class="lb-rank-badge">#${u.rank}</span></td>
                        <td class="lb-col-player">
                            <span class="lb-avatar" aria-hidden="true">${escapeHtml(u.avatarText)}</span>
                            <span class="lb-player-name">@${escapeHtml(u.username)}</span>
                            ${medal ? `<span class="lb-medal-tag" title="Rank #${u.rank} medal">${medal}</span>` : ""}
                            ${isMe ? '<span class="lb-you-tag">YOU</span>' : ""}
                            ${u.isWeeklyChampion ? '<span class="lb-champ-tag" title="Last week champion">CHAMP</span>' : ""}
                        </td>
                        <td class="lb-col-level"><span class="lb-lvl-pill">LVL ${u.level}</span></td>
                        <td class="lb-col-xp">
                            <strong>${escapeHtml(u.displayValue)}</strong>
                            ${u.secondaryValue ? `<small class="lb-tie-sub">${escapeHtml(u.secondaryValue)}</small>` : ""}
                        </td>
                    </tr>
                `;
            }).join("");

            const metricHeader = isGame && data.game ? data.game.metricLabel.toUpperCase() : "XP";
            const tableHtml = `
                <div class="lb-table-scroll">
                    <table class="lb-table">
                        <thead>
                            <tr>
                                <th class="lb-col-rank">RANK</th>
                                <th class="lb-col-player-head">PLAYER</th>
                                <th class="lb-col-level">LEVEL</th>
                                <th class="lb-col-xp">${escapeHtml(metricHeader)}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tableRows}
                        </tbody>
                    </table>
                </div>
            `;

            bodyEl.innerHTML = `
                <div class="lb-results-fade">
                    ${tableHtml}
                    ${renderUserBanner()}
                </div>
            `;
        };

        let gamesLoadPromise = null;
        const ensureGamesLoaded = async () => {
            if (state.games.length > 0) return state.games;
            if (!gamesLoadPromise) {
                gamesLoadPromise = fetchApi("/leaderboard/games")
                    .then((data) => {
                        state.games = data.games || [];
                        if (gameSelectEl) {
                            gameSelectEl.innerHTML = state.games
                                .map((g) => `<option value="${escapeHtml(g.gameId)}">${escapeHtml(g.title)}</option>`)
                                .join("");
                        }
                        if (!state.gameId || !state.games.some((g) => g.gameId === state.gameId)) {
                            state.gameId = state.games[0]?.gameId || "";
                        }
                        if (gameSelectEl && state.gameId) {
                            gameSelectEl.value = state.gameId;
                        }
                        return state.games;
                    })
                    .catch((err) => {
                        gamesLoadPromise = null;
                        throw err;
                    });
            }
            return gamesLoadPromise;
        };

        async function loadLeaderboard() {
            const revision = ++requestRevision;
            syncControlUi();
            renderSkeleton();

            try {
                if (state.scope === "game") {
                    await ensureGamesLoaded();
                    if (revision !== requestRevision) return;
                    syncControlUi();
                    if (!state.gameId) {
                        renderError("No games configured for By Game leaderboard.");
                        return;
                    }
                    const data = await fetchApi(`/leaderboard/game/${encodeURIComponent(state.gameId)}?period=${encodeURIComponent(state.period)}`);
                    if (revision !== requestRevision) return;
                    renderLeaderboard(data);
                } else {
                    const data = await fetchApi(`/leaderboard/global?period=${encodeURIComponent(state.period)}`);
                    if (revision !== requestRevision) return;
                    renderLeaderboard(data);
                }
            } catch (err) {
                if (revision !== requestRevision) return;
                renderError(err.message);
            }
        }

        periodBtns.forEach((btn) => {
            btn.addEventListener("click", () => {
                const nextPeriod = btn.dataset.lbPeriod;
                if (!nextPeriod || nextPeriod === state.period) return;
                state.period = nextPeriod;
                loadLeaderboard();
            });
        });

        scopeBtns.forEach((btn) => {
            btn.addEventListener("click", () => {
                const nextScope = btn.dataset.lbScope;
                if (!nextScope || nextScope === state.scope) return;
                state.scope = nextScope;
                loadLeaderboard();
            });
        });

        gameSelectEl?.addEventListener("change", () => {
            if (!gameSelectEl.value || gameSelectEl.value === state.gameId) return;
            state.gameId = gameSelectEl.value;
            loadLeaderboard();
        });

        ensureGamesLoaded().catch(() => {});
        loadLeaderboard();
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initLeaderboardPage);
    } else {
        initLeaderboardPage();
    }
})();
