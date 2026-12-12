(function (root) {
    "use strict";

    /**
     * Self-contained SVG & Canvas flag renderer for all 32 FIFA-ranked nations.
     * Ensures crisp vector flags on Windows/Desktop/Mobile without relying on emoji fonts or CDNs.
     */
    const FLAG_SPECS = {
        ES: { type: "h3_custom", c: ["#aa151b", "#f1bf00", "#aa151b"], ratios: [0.25, 0.5, 0.25], badge: "#aa151b" },
        AR: { type: "h3_sun", c: ["#74acdf", "#ffffff", "#74acdf"], sun: "#f6b40e" },
        FR: { type: "v3", c: ["#002395", "#ffffff", "#ed2939"] },
        "GB-ENG": { type: "cross", bg: "#ffffff", fg: "#ce1124" },
        PT: { type: "v2_asym", c: ["#006600", "#ff0000"], split: 0.4, crest: "#ffff00" },
        BR: { type: "brazil", bg: "#009c3b", diamond: "#ffdf00", globe: "#002776" },
        MA: { type: "solid_star", bg: "#c1272d", star: "#006233" },
        BE: { type: "v3", c: ["#000000", "#fae042", "#ed2939"] },
        NL: { type: "h3", c: ["#ae1c28", "#ffffff", "#21468b"] },
        CO: { type: "h3_custom", c: ["#fcd116", "#003893", "#ce1126"], ratios: [0.5, 0.25, 0.25] },
        DE: { type: "h3", c: ["#000000", "#dd0000", "#ffce00"] },
        CH: { type: "swiss", bg: "#d52b1e", fg: "#ffffff" },
        MX: { type: "v3_badge", c: ["#006847", "#ffffff", "#ce1126"], badge: "#7a5230" },
        IT: { type: "v3", c: ["#009246", "#ffffff", "#ce2b37"] },
        HR: { type: "h3_badge", c: ["#ff0000", "#ffffff", "#171796"], badge: "#ff0000" },
        US: { type: "usa", red: "#b22234", white: "#ffffff", blue: "#3c3b6e" },
        JP: { type: "circle", bg: "#ffffff", fg: "#bc002d" },
        SN: { type: "v3_star", c: ["#00853f", "#fdef42", "#e31b23"], star: "#00853f" },
        NO: { type: "nordic", bg: "#ba0c2f", border: "#ffffff", cross: "#00205b" },
        UY: { type: "uruguay", blue: "#0038a8", white: "#ffffff", sun: "#fcd116" },
        DK: { type: "nordic_simple", bg: "#c8102e", cross: "#ffffff" },
        AT: { type: "h3", c: ["#ed2939", "#ffffff", "#ed2939"] },
        IR: { type: "h3_badge", c: ["#239f40", "#ffffff", "#da0000"], badge: "#da0000" },
        EC: { type: "h3_custom", c: ["#ffdd00", "#034ea2", "#ed1c24"], ratios: [0.5, 0.25, 0.25], badge: "#8b6914" },
        CA: { type: "canada", red: "#d80621", white: "#ffffff" },
        EG: { type: "h3_badge", c: ["#ce1126", "#ffffff", "#000000"], badge: "#c09300" },
        AU: { type: "australia", bg: "#00008b", red: "#ff0000", white: "#ffffff" },
        CI: { type: "v3", c: ["#f77f00", "#ffffff", "#009e60"] },
        NG: { type: "v3", c: ["#008751", "#ffffff", "#008751"] },
        KR: { type: "korea", bg: "#ffffff", red: "#cd2e3a", blue: "#0047a0" },
        PY: { type: "h3_badge", c: ["#d52b1e", "#ffffff", "#0038a8"], badge: "#d4af37" },
        DZ: { type: "v2_crescent", c: ["#006233", "#ffffff"], fg: "#d21034" }
    };

    function getFlagSvg(code, className = "ps-flag-svg") {
        const spec = FLAG_SPECS[code] || FLAG_SPECS.ES;
        let inner = "";
        const W = 60, H = 40;

        switch (spec.type) {
            case "h3":
                inner = `
                    <rect width="60" height="13.4" y="0" fill="${spec.c[0]}"/>
                    <rect width="60" height="13.4" y="13.3" fill="${spec.c[1]}"/>
                    <rect width="60" height="13.4" y="26.6" fill="${spec.c[2]}"/>`;
                break;
            case "h3_custom": {
                const h0 = H * spec.ratios[0];
                const h1 = H * spec.ratios[1];
                const h2 = H * spec.ratios[2];
                inner = `
                    <rect width="60" height="${h0}" y="0" fill="${spec.c[0]}"/>
                    <rect width="60" height="${h1}" y="${h0}" fill="${spec.c[1]}"/>
                    <rect width="60" height="${h2}" y="${h0 + h1}" fill="${spec.c[2]}"/>`;
                if (spec.badge) {
                    inner += `<circle cx="18" cy="20" r="5" fill="${spec.badge}" stroke="#ffd700" stroke-width="1"/>`;
                }
                break;
            }
            case "h3_sun":
                inner = `
                    <rect width="60" height="13.4" y="0" fill="${spec.c[0]}"/>
                    <rect width="60" height="13.4" y="13.3" fill="${spec.c[1]}"/>
                    <rect width="60" height="13.4" y="26.6" fill="${spec.c[2]}"/>
                    <circle cx="30" cy="20" r="4.5" fill="${spec.sun}"/>`;
                break;
            case "h3_badge":
                inner = `
                    <rect width="60" height="13.4" y="0" fill="${spec.c[0]}"/>
                    <rect width="60" height="13.4" y="13.3" fill="${spec.c[1]}"/>
                    <rect width="60" height="13.4" y="26.6" fill="${spec.c[2]}"/>
                    <rect x="26" y="16" width="8" height="8" rx="2" fill="${spec.badge}"/>`;
                break;
            case "v3":
                inner = `
                    <rect width="20" height="40" x="0" fill="${spec.c[0]}"/>
                    <rect width="20" height="40" x="20" fill="${spec.c[1]}"/>
                    <rect width="20" height="40" x="40" fill="${spec.c[2]}"/>`;
                break;
            case "v3_badge":
                inner = `
                    <rect width="20" height="40" x="0" fill="${spec.c[0]}"/>
                    <rect width="20" height="40" x="20" fill="${spec.c[1]}"/>
                    <rect width="20" height="40" x="40" fill="${spec.c[2]}"/>
                    <circle cx="30" cy="20" r="4.5" fill="${spec.badge}"/>`;
                break;
            case "v3_star":
                inner = `
                    <rect width="20" height="40" x="0" fill="${spec.c[0]}"/>
                    <rect width="20" height="40" x="20" fill="${spec.c[1]}"/>
                    <rect width="20" height="40" x="40" fill="${spec.c[2]}"/>
                    <polygon points="30,14 31.8,18.5 36.5,18.5 32.7,21.4 34.1,26 30,23.2 25.9,26 27.3,21.4 23.5,18.5 28.2,18.5" fill="${spec.star}"/>`;
                break;
            case "v2_asym":
                inner = `
                    <rect width="${W * spec.split}" height="40" x="0" fill="${spec.c[0]}"/>
                    <rect width="${W * (1 - spec.split)}" height="40" x="${W * spec.split}" fill="${spec.c[1]}"/>
                    <circle cx="${W * spec.split}" cy="20" r="6.5" fill="${spec.crest}" stroke="#003399" stroke-width="1.2"/>`;
                break;
            case "v2_crescent":
                inner = `
                    <rect width="30" height="40" x="0" fill="${spec.c[0]}"/>
                    <rect width="30" height="40" x="30" fill="${spec.c[1]}"/>
                    <circle cx="30" cy="20" r="8" fill="${spec.fg}"/>
                    <circle cx="32.5" cy="20" r="6.3" fill="${spec.c[1]}"/>
                    <path d="M30,20 A6.3,6.3 0 0,0 32.5,25.5" fill="none"/>
                    <polygon points="33,17 34,19.3 36.5,19.3 34.5,20.8 35.2,23 33,21.6 30.8,23 31.5,20.8 29.5,19.3 32,19.3" fill="${spec.fg}"/>`;
                break;
            case "cross":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <rect x="26" y="0" width="8" height="40" fill="${spec.fg}"/>
                    <rect x="0" y="16" width="60" height="8" fill="${spec.fg}"/>`;
                break;
            case "swiss":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <rect x="26" y="9" width="8" height="22" fill="${spec.fg}"/>
                    <rect x="19" y="16" width="22" height="8" fill="${spec.fg}"/>`;
                break;
            case "nordic":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <rect x="17" y="0" width="10" height="40" fill="${spec.border}"/>
                    <rect x="0" y="15" width="60" height="10" fill="${spec.border}"/>
                    <rect x="19" y="0" width="6" height="40" fill="${spec.cross}"/>
                    <rect x="0" y="17" width="60" height="6" fill="${spec.cross}"/>`;
                break;
            case "nordic_simple":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <rect x="18" y="0" width="7" height="40" fill="${spec.cross}"/>
                    <rect x="0" y="16.5" width="60" height="7" fill="${spec.cross}"/>`;
                break;
            case "brazil":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <polygon points="30,5 53,20 30,35 7,20" fill="${spec.diamond}"/>
                    <circle cx="30" cy="20" r="7.5" fill="${spec.globe}"/>
                    <path d="M23,19 Q30,17 37,22" stroke="#ffffff" stroke-width="1.5" fill="none"/>`;
                break;
            case "solid_star":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <polygon points="30,11 32.6,18 40,18 34,22.4 36.2,29.5 30,25.2 23.8,29.5 26,22.4 20,18 27.4,18" fill="none" stroke="${spec.star}" stroke-width="2.2"/>`;
                break;
            case "circle":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <circle cx="30" cy="20" r="10.5" fill="${spec.fg}"/>`;
                break;
            case "usa":
                inner = `<rect width="60" height="40" fill="${spec.white}"/>`;
                for (let i = 0; i < 7; i += 2) {
                    inner += `<rect width="60" height="${40 / 7}" y="${(i * 40) / 7}" fill="${spec.red}"/>`;
                }
                inner += `<rect width="26" height="22" x="0" y="0" fill="${spec.blue}"/>`;
                inner += `<circle cx="7" cy="6" r="1.4" fill="#fff"/><circle cx="13" cy="6" r="1.4" fill="#fff"/><circle cx="19" cy="6" r="1.4" fill="#fff"/>`;
                inner += `<circle cx="10" cy="11" r="1.4" fill="#fff"/><circle cx="16" cy="11" r="1.4" fill="#fff"/>`;
                inner += `<circle cx="7" cy="16" r="1.4" fill="#fff"/><circle cx="13" cy="16" r="1.4" fill="#fff"/><circle cx="19" cy="16" r="1.4" fill="#fff"/>`;
                break;
            case "uruguay":
                inner = `<rect width="60" height="40" fill="${spec.white}"/>`;
                for (let i = 1; i < 9; i += 2) {
                    inner += `<rect width="60" height="4.4" y="${i * 4.44}" fill="${spec.blue}"/>`;
                }
                inner += `<rect width="22" height="20" fill="${spec.white}"/>`;
                inner += `<circle cx="11" cy="10" r="5" fill="${spec.sun}"/>`;
                break;
            case "canada":
                inner = `
                    <rect width="15" height="40" x="0" fill="${spec.red}"/>
                    <rect width="30" height="40" x="15" fill="${spec.white}"/>
                    <rect width="15" height="40" x="45" fill="${spec.red}"/>
                    <polygon points="30,10 32,16 37,15 34,20 38,22 31,24 31,30 29,30 29,24 22,22 26,20 23,15 28,16" fill="${spec.red}"/>`;
                break;
            case "australia":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <rect x="0" y="0" width="26" height="20" fill="#00008b"/>
                    <line x1="0" y1="0" x2="26" y2="20" stroke="#fff" stroke-width="3"/>
                    <line x1="26" y1="0" x2="0" y2="20" stroke="#fff" stroke-width="3"/>
                    <rect x="10.5" y="0" width="5" height="20" fill="#fff"/>
                    <rect x="0" y="7.5" width="26" height="5" fill="#fff"/>
                    <rect x="11.5" y="0" width="3" height="20" fill="${spec.red}"/>
                    <rect x="0" y="8.5" width="26" height="3" fill="${spec.red}"/>
                    <circle cx="13" cy="29" r="3" fill="#fff"/>
                    <circle cx="44" cy="11" r="2" fill="#fff"/>
                    <circle cx="50" cy="20" r="2" fill="#fff"/>
                    <circle cx="44" cy="29" r="2" fill="#fff"/>
                    <circle cx="38" cy="19" r="2" fill="#fff"/>`;
                break;
            case "korea":
                inner = `
                    <rect width="60" height="40" fill="${spec.bg}"/>
                    <path d="M30,11 A9,9 0 0,1 30,29 A4.5,4.5 0 0,1 30,20 A4.5,4.5 0 0,0 30,11 Z" fill="${spec.red}"/>
                    <path d="M30,11 A4.5,4.5 0 0,1 30,20 A4.5,4.5 0 0,0 30,29 A9,9 0 0,1 30,11 Z" fill="${spec.blue}"/>
                    <line x1="12" y1="11" x2="18" y2="7" stroke="#111" stroke-width="2"/>
                    <line x1="42" y1="7" x2="48" y2="11" stroke="#111" stroke-width="2"/>
                    <line x1="12" y1="29" x2="18" y2="33" stroke="#111" stroke-width="2"/>
                    <line x1="42" y1="33" x2="48" y2="29" stroke="#111" stroke-width="2"/>`;
                break;
            default:
                inner = `<rect width="60" height="40" fill="#1e293b"/>`;
        }

        return `<svg class="${className}" viewBox="0 0 60 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;
    }

    root.PenaltyFlags = { getFlagSvg };
}(typeof self !== "undefined" ? self : this));
