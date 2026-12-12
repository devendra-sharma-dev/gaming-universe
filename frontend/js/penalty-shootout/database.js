(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.PenaltyDatabase = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const RANKING_SNAPSHOT = Object.freeze({
        date: "2026-11-25",
        source: "FIFA/Coca-Cola Men's World Ranking (November 25, 2026 release)",
        minFifaPoints: 1557.44,
        maxFifaPoints: 2004.48,
        formula: "round(clamp(72 + ((fifaPoints - 1557.44) / (2004.48 - 1557.44)) * 24, 72, 96))"
    });

    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    /**
     * Consistent normalization formula from official FIFA ranking points to [72, 96].
     */
    function normalizeCountryRating(fifaPoints) {
        const span = RANKING_SNAPSHOT.maxFifaPoints - RANKING_SNAPSHOT.minFifaPoints;
        const normalized = 72 + ((Number(fifaPoints) - RANKING_SNAPSHOT.minFifaPoints) / span) * 24;
        return Math.round(clamp(normalized, 72, 96));
    }

    /**
     * Helper to build a compact player object with full metadata.
     */
    function mkPlayer(
        countryCode,
        countryName,
        id,
        displayName,
        shirtName,
        shirtNumber,
        status,
        playerRating,
        penaltyRating,
        preferredFoot = "R",
        historicalShirtNumber = null
    ) {
        return {
            id: `${countryCode.toLowerCase()}-${id}`,
            displayName,
            shirtName,
            shirtNumber,
            historicalShirtNumber,
            nationality: countryName,
            countryCode,
            status,
            playerRating: clamp(Math.round(playerRating), 1, 100),
            penaltyRating: clamp(Math.round(penaltyRating), 1, 100),
            preferredFoot
        };
    }

    function mkGk(
        countryCode,
        countryName,
        id,
        displayName,
        shirtName,
        shirtNumber,
        status,
        gkRating,
        reach,
        reaction,
        prediction,
        historicalShirtNumber = null
    ) {
        return {
            id: `${countryCode.toLowerCase()}-gk-${id}`,
            displayName,
            shirtName,
            shirtNumber,
            historicalShirtNumber,
            nationality: countryName,
            countryCode,
            status,
            gkRating: clamp(Math.round(gkRating), 1, 100),
            reach: clamp(Math.round(reach), 1, 100),
            reaction: clamp(Math.round(reaction), 1, 100),
            prediction: clamp(Math.round(prediction), 1, 100)
        };
    }

    const RAW_TEAMS = [
        {
            fifaRank: 1, code: "ES", shortCode: "ESP", name: "Spain", fifaPoints: 2004.48,
            colors: { primary: "#c8102e", secondary: "#f1bf00", shorts: "#0a2240", text: "#f1bf00" },
            gk: ["casillas", "Iker Casillas", "CASILLAS", 1, "retired", 93, 91, 95, 92, "Historical #1 (2000-2016)"],
            takers: [
                ["yamal", "Lamine Yamal", "LAMINE YAMAL", 19, "active", 92, 86, "L", null],
                ["rodri", "Rodri", "RODRI", 16, "active", 93, 88, "R", null],
                ["pedri", "Pedri", "PEDRI", 20, "active", 90, 84, "R", null],
                ["oyarzabal", "Mikel Oyarzabal", "OYARZABAL", 21, "active", 86, 91, "L", null],
                ["olmo", "Dani Olmo", "DANI OLMO", 10, "active", 88, 86, "R", null],
                ["morata", "Álvaro Morata", "MORATA", 7, "active", 85, 83, "R", null],
                ["villa", "David Villa", "VILLA", 7, "retired", 92, 92, "R", "Historical #7 (2005-2017)"],
                ["ramos", "Sergio Ramos", "SERGIO RAMOS", 15, "retired", 92, 94, "R", "Historical #15 (2005-2021)"],
                ["alonso", "Xabi Alonso", "XABI ALONSO", 14, "retired", 90, 90, "R", "Historical #14 (2003-2014)"],
                ["raul", "Raúl González", "RAUL", 7, "retired", 92, 89, "L", "Historical #7 (1996-2006)"],
                ["iniesta", "Andrés Iniesta", "A. INIESTA", 6, "retired", 94, 88, "R", "Historical #6 (2006-2018)"]
            ]
        },
        {
            fifaRank: 2, code: "AR", shortCode: "ARG", name: "Argentina", fifaPoints: 1966.13,
            colors: { primary: "#75aadb", secondary: "#ffffff", shorts: "#0d1b2a", text: "#0d1b2a" },
            gk: ["martinez", "Emiliano Martínez", "E. MARTINEZ", 23, "active", 92, 91, 93, 95, null],
            takers: [
                ["messi", "Lionel Messi", "MESSI", 10, "active", 98, 95, "L", null],
                ["maradona", "Diego Maradona", "MARADONA", 10, "retired", 99, 94, "L", "Historical #10 (1977-1994)"],
                ["alvarez", "Julián Álvarez", "J. ALVAREZ", 9, "active", 89, 88, "R", null],
                ["martinez-l", "Lautaro Martínez", "LAUTARO", 22, "active", 90, 87, "R", null],
                ["mac-allister", "Alexis Mac Allister", "MAC ALLISTER", 20, "active", 88, 89, "R", null],
                ["fernandez", "Enzo Fernández", "ENZO", 24, "active", 87, 85, "R", null],
                ["di-maria", "Ángel Di María", "DI MARIA", 11, "retired", 90, 89, "L", "Historical #11 (2008-2024)"],
                ["aguero", "Sergio Agüero", "KUN AGUERO", 16, "retired", 91, 88, "R", "Historical #16 (2006-2021)"],
                ["batistuta", "Gabriel Batistuta", "BATISTUTA", 9, "retired", 93, 91, "R", "Historical #9 (1991-2002)"],
                ["riquelme", "Juan Román Riquelme", "RIQUELME", 10, "retired", 91, 92, "R", "Historical #10 (1997-2008)"],
                ["kempes", "Mario Kempes", "KEMPES", 10, "retired", 92, 88, "L", "Historical #10 (1973-1982)"]
            ]
        },
        {
            fifaRank: 3, code: "FR", shortCode: "FRA", name: "France", fifaPoints: 1950.82,
            colors: { primary: "#002395", secondary: "#ffffff", shorts: "#00145a", text: "#ffffff" },
            gk: ["lloris", "Hugo Lloris", "LLORIS", 1, "retired", 90, 90, 91, 88, "Historical #1 (2008-2022)"],
            takers: [
                ["mbappe", "Kylian Mbappé", "MBAPPE", 10, "active", 95, 93, "R", null],
                ["zidane", "Zinedine Zidane", "ZIDANE", 10, "retired", 96, 94, "R", "Historical #10 (1994-2006)"],
                ["platini", "Michel Platini", "PLATINI", 10, "retired", 95, 93, "R", "Historical #10 (1976-1987)"],
                ["henry", "Thierry Henry", "HENRY", 12, "retired", 94, 90, "R", "Historical #12 (1997-2010)"],
                ["griezmann", "Antoine Griezmann", "GRIEZMANN", 7, "retired", 90, 90, "L", "Historical #7 (2014-2024)"],
                ["giroud", "Olivier Giroud", "GIROUD", 9, "retired", 87, 89, "L", "Historical #9 (2011-2024)"],
                ["dembele", "Ousmane Dembélé", "DEMBELE", 11, "active", 89, 85, "L", null],
                ["tchouameni", "Aurélien Tchouaméni", "TCHOUAMENI", 8, "active", 87, 84, "R", null],
                ["benzema", "Karim Benzema", "BENZEMA", 19, "retired", 92, 91, "R", "Historical #19 (2007-2022)"],
                ["cantona", "Éric Cantona", "CANTONA", 7, "retired", 90, 92, "R", "Historical #7 (1987-1995)"],
                ["trezeguet", "David Trezeguet", "TREZEGUET", 20, "retired", 89, 86, "R", "Historical #20 (1998-2008)"]
            ]
        },
        {
            fifaRank: 4, code: "GB-ENG", shortCode: "ENG", name: "England", fifaPoints: 1938.90,
            colors: { primary: "#f5f7fa", secondary: "#cf142b", shorts: "#0a1e42", text: "#0a1e42" },
            gk: ["pickford", "Jordan Pickford", "PICKFORD", 1, "active", 89, 88, 91, 90, null],
            takers: [
                ["kane", "Harry Kane", "KANE", 9, "active", 93, 96, "R", null],
                ["bellingham", "Jude Bellingham", "BELLINGHAM", 10, "active", 92, 88, "R", null],
                ["saka", "Bukayo Saka", "SAKA", 7, "active", 90, 89, "L", null],
                ["palmer", "Cole Palmer", "PALMER", 20, "active", 89, 93, "L", null],
                ["shearer", "Alan Shearer", "SHEARER", 9, "retired", 92, 95, "R", "Historical #9 (1992-2000)"],
                ["rooney", "Wayne Rooney", "ROONEY", 10, "retired", 92, 89, "R", "Historical #10 (2003-2018)"],
                ["lampard", "Frank Lampard", "LAMPARD", 8, "retired", 91, 93, "R", "Historical #8 (1999-2014)"],
                ["gerrard", "Steven Gerrard", "GERRARD", 4, "retired", 91, 90, "R", "Historical #4 (2000-2014)"],
                ["beckham", "David Beckham", "BECKHAM", 7, "retired", 90, 91, "R", "Historical #7 (1996-2009)"],
                ["lineker", "Gary Lineker", "LINEKER", 10, "retired", 90, 89, "R", "Historical #10 (1984-1992)"],
                ["rice", "Declan Rice", "RICE", 4, "active", 89, 85, "R", null]
            ]
        },
        {
            fifaRank: 5, code: "PT", shortCode: "POR", name: "Portugal", fifaPoints: 1801.28,
            colors: { primary: "#b80c24", secondary: "#046a38", shorts: "#046a38", text: "#f4d03f" },
            gk: ["costa", "Diogo Costa", "DIOGO COSTA", 99, "active", 89, 89, 90, 92, null],
            takers: [
                ["cristiano-ronaldo", "Cristiano Ronaldo", "RONALDO", 7, "active", 97, 96, "R", null],
                ["fernandes", "Bruno Fernandes", "B. FERNANDES", 8, "active", 90, 93, "R", null],
                ["bernardo", "Bernardo Silva", "BERNARDO", 10, "active", 90, 86, "L", null],
                ["leao", "Rafael Leão", "RAFA LEAO", 17, "active", 88, 84, "R", null],
                ["vitinha", "Vitinha", "VITINHA", 23, "active", 88, 86, "R", null],
                ["felix", "João Félix", "JOAO FELIX", 11, "active", 85, 84, "R", null],
                ["eusebio", "Eusébio", "EUSEBIO", 13, "retired", 95, 94, "R", "Historical #13 (1961-1973)"],
                ["figo", "Luís Figo", "FIGO", 7, "retired", 93, 91, "R", "Historical #7 (1991-2006)"],
                ["rui-costa", "Rui Costa", "RUI COSTA", 10, "retired", 90, 89, "R", "Historical #10 (1993-2004)"],
                ["pauleta", "Pauleta", "PAULETA", 9, "retired", 87, 88, "R", "Historical #9 (1997-2006)"],
                ["nuno-gomes", "Nuno Gomes", "NUNO GOMES", 21, "retired", 85, 86, "R", "Historical #21 (1996-2011)"]
            ]
        },
        {
            fifaRank: 6, code: "BR", shortCode: "BRA", name: "Brazil", fifaPoints: 1800.91,
            colors: { primary: "#f7d117", secondary: "#009b3a", shorts: "#002776", text: "#009b3a" },
            gk: ["alisson", "Alisson Becker", "ALISSON", 1, "active", 91, 92, 91, 89, null],
            takers: [
                ["pele", "Pelé", "PELE", 10, "retired", 99, 96, "R", "Historical #10 (1957-1971)"],
                ["neymar", "Neymar Jr", "NEYMAR JR", 10, "active", 93, 95, "R", null],
                ["vinicius", "Vinícius Júnior", "VINI JR", 7, "active", 93, 88, "R", null],
                ["rodrygo", "Rodrygo", "RODRYGO", 11, "active", 89, 87, "R", null],
                ["raphinha", "Raphinha", "RAPHINHA", 19, "active", 89, 89, "L", null],
                ["ronaldo-nazario", "Ronaldo Nazário", "RONALDO", 9, "retired", 97, 92, "R", "Historical #9 (1994-2011)"],
                ["ronaldinho", "Ronaldinho", "RONALDINHO", 10, "retired", 96, 93, "R", "Historical #10 (1999-2013)"],
                ["zico", "Zico", "ZICO", 10, "retired", 95, 94, "R", "Historical #10 (1976-1986)"],
                ["romario", "Romário", "ROMARIO", 11, "retired", 94, 92, "R", "Historical #11 (1987-2005)"],
                ["rivaldo", "Rivaldo", "RIVALDO", 10, "retired", 93, 91, "L", "Historical #10 (1993-2003)"],
                ["kaka", "Kaká", "KAKA", 8, "retired", 93, 90, "R", "Historical #8 (2002-2016)"]
            ]
        },
        {
            fifaRank: 7, code: "MA", shortCode: "MAR", name: "Morocco", fifaPoints: 1791.35,
            colors: { primary: "#c1272d", secondary: "#006233", shorts: "#006233", text: "#ffffff" },
            gk: ["bounou", "Yassine Bounou", "BONO", 1, "active", 89, 90, 91, 91, null],
            takers: [
                ["hakimi", "Achraf Hakimi", "HAKIMI", 2, "active", 89, 88, "R", null],
                ["ziyech", "Hakim Ziyech", "ZIYECH", 7, "active", 86, 89, "L", null],
                ["en-nesyri", "Youssef En-Nesyri", "EN-NESYRI", 19, "active", 85, 86, "L", null],
                ["brahim", "Brahim Díaz", "BRAHIM", 10, "active", 86, 85, "R", null],
                ["boufal", "Sofiane Boufal", "BOUFAL", 17, "active", 82, 85, "R", null],
                ["ounahi", "Azzedine Ounahi", "OUNAHI", 8, "active", 82, 82, "R", null],
                ["rahimi", "Soufiane Rahimi", "RAHIMI", 9, "active", 83, 87, "R", null],
                ["sabiri", "Abdelhamid Sabiri", "SABIRI", 11, "active", 80, 86, "R", null],
                ["hadji", "Mustapha Hadji", "HADJI", 7, "retired", 86, 86, "R", "Historical #7 (1993-2002)"],
                ["chamakh", "Marouane Chamakh", "CHAMAKH", 17, "retired", 83, 84, "R", "Historical #17 (2003-2014)"],
                ["benatia", "Medhi Benatia", "BENATIA", 5, "retired", 86, 81, "R", "Historical #5 (2008-2019)"]
            ]
        },
        {
            fifaRank: 8, code: "BE", shortCode: "BEL", name: "Belgium", fifaPoints: 1790.37,
            colors: { primary: "#a61c28", secondary: "#fdda24", shorts: "#151515", text: "#fdda24" },
            gk: ["courtois", "Thibaut Courtois", "COURTOIS", 1, "active", 92, 95, 91, 89, null],
            takers: [
                ["de-bruyne", "Kevin De Bruyne", "DE BRUYNE", 7, "active", 93, 91, "R", null],
                ["lukaku", "Romelu Lukaku", "LUKAKU", 10, "active", 88, 89, "L", null],
                ["hazard", "Eden Hazard", "E. HAZARD", 10, "retired", 93, 92, "R", "Historical #10 (2008-2022)"],
                ["tielemans", "Youri Tielemans", "TIELEMANS", 8, "active", 85, 88, "R", null],
                ["trossard", "Leandro Trossard", "TROSSARD", 11, "active", 85, 86, "R", null],
                ["doku", "Jérémy Doku", "DOKU", 11, "active", 86, 82, "R", null],
                ["openda", "Loïs Openda", "OPENDA", 9, "active", 85, 85, "R", null],
                ["mertens", "Dries Mertens", "MERTENS", 14, "retired", 87, 88, "R", "Historical #14 (2011-2022)"],
                ["scifo", "Enzo Scifo", "SCIFO", 10, "retired", 88, 89, "R", "Historical #10 (1984-1998)"],
                ["ceulemans", "Jan Ceulemans", "CEULEMANS", 11, "retired", 88, 87, "R", "Historical #11 (1977-1991)"],
                ["wilmots", "Marc Wilmots", "WILMOTS", 7, "retired", 86, 87, "R", "Historical #7 (1990-2002)"]
            ]
        },
        {
            fifaRank: 9, code: "NL", shortCode: "NED", name: "Netherlands", fifaPoints: 1774.06,
            colors: { primary: "#f36c21", secondary: "#ffffff", shorts: "#111111", text: "#ffffff" },
            gk: ["van-der-sar", "Edwin van der Sar", "VAN DER SAR", 1, "retired", 92, 94, 90, 91, "Historical #1 (1995-2008)"],
            takers: [
                ["cruyff", "Johan Cruyff", "CRUYFF", 14, "retired", 98, 93, "R", "Historical #14 (1966-1977)"],
                ["van-basten", "Marco van Basten", "VAN BASTEN", 12, "retired", 95, 94, "R", "Historical #12 (1983-1992)"],
                ["depay", "Memphis Depay", "MEMPHIS", 10, "active", 86, 88, "R", null],
                ["gakpo", "Cody Gakpo", "GAKPO", 11, "active", 87, 86, "R", null],
                ["van-dijk", "Virgil van Dijk", "VAN DIJK", 4, "active", 91, 86, "R", null],
                ["de-jong", "Frenkie de Jong", "F. DE JONG", 21, "active", 88, 84, "R", null],
                ["simons", "Xavi Simons", "XAVI", 7, "active", 86, 85, "R", null],
                ["bergkamp", "Dennis Bergkamp", "BERGKAMP", 8, "retired", 93, 91, "R", "Historical #8 (1990-2000)"],
                ["van-persie", "Robin van Persie", "VAN PERSIE", 9, "retired", 91, 91, "L", "Historical #9 (2005-2017)"],
                ["robben", "Arjen Robben", "ROBBEN", 11, "retired", 92, 89, "L", "Historical #11 (2003-2017)"],
                ["koeman", "Ronald Koeman", "KOEMAN", 4, "retired", 91, 95, "R", "Historical #4 (1983-1994)"]
            ]
        },
        {
            fifaRank: 10, code: "CO", shortCode: "COL", name: "Colombia", fifaPoints: 1735.90,
            colors: { primary: "#fcd116", secondary: "#003893", shorts: "#003893", text: "#003893" },
            gk: ["ospina", "David Ospina", "OSPINA", 1, "active", 85, 84, 87, 86, null],
            takers: [
                ["james", "James Rodríguez", "JAMES", 10, "active", 88, 92, "L", null],
                ["diaz", "Luis Díaz", "LUIS DIAZ", 7, "active", 89, 86, "R", null],
                ["falcao", "Radamel Falcao", "FALCAO", 9, "retired", 90, 92, "R", "Historical #9 (2007-2023)"],
                ["duran", "Jhon Durán", "DURAN", 9, "active", 84, 85, "L", null],
                ["quintero", "Juan Fernando Quintero", "QUINTERO", 20, "active", 84, 89, "L", null],
                ["cuadrado", "Juan Cuadrado", "CUADRADO", 11, "active", 84, 87, "R", null],
                ["borre", "Rafael Santos Borré", "BORRE", 19, "active", 82, 85, "R", null],
                ["valderrama", "Carlos Valderrama", "VALDERRAMA", 10, "retired", 90, 88, "R", "Historical #10 (1985-1998)"],
                ["asprilla", "Faustino Asprilla", "ASPRILLA", 11, "retired", 88, 86, "R", "Historical #11 (1993-2001)"],
                ["rincon", "Freddy Rincón", "RINCON", 19, "retired", 87, 85, "R", "Historical #19 (1990-2001)"],
                ["cordoba", "Iván Córdoba", "CORDOBA", 2, "retired", 86, 82, "R", "Historical #2 (1997-2010)"]
            ]
        },
        {
            fifaRank: 11, code: "DE", shortCode: "GER", name: "Germany", fifaPoints: 1730.22,
            colors: { primary: "#f2f4f7", secondary: "#111111", shorts: "#111111", text: "#111111" },
            gk: ["neuer", "Manuel Neuer", "NEUER", 1, "retired", 94, 93, 94, 92, "Historical #1 (2009-2024)"],
            takers: [
                ["musiala", "Jamal Musiala", "MUSIALA", 10, "active", 91, 86, "R", null],
                ["wirtz", "Florian Wirtz", "WIRTZ", 17, "active", 90, 88, "R", null],
                ["havertz", "Kai Havertz", "HAVERTZ", 7, "active", 87, 90, "L", null],
                ["kimmich", "Joshua Kimmich", "KIMMICH", 6, "active", 89, 89, "R", null],
                ["kroos", "Toni Kroos", "KROOS", 8, "retired", 93, 91, "R", "Historical #8 (2010-2024)"],
                ["muller-t", "Thomas Müller", "MULLER", 13, "retired", 91, 90, "R", "Historical #13 (2010-2024)"],
                ["matthaus", "Lothar Matthäus", "MATTHAUS", 10, "retired", 95, 94, "R", "Historical #10 (1980-2000)"],
                ["muller-g", "Gerd Müller", "G. MULLER", 13, "retired", 96, 92, "R", "Historical #13 (1966-1974)"],
                ["klose", "Miroslav Klose", "KLOSE", 11, "retired", 91, 88, "R", "Historical #11 (2001-2014)"],
                ["ballack", "Michael Ballack", "BALLACK", 13, "retired", 91, 93, "R", "Historical #13 (1999-2010)"],
                ["klinsmann", "Jürgen Klinsmann", "KLINSMANN", 18, "retired", 91, 90, "R", "Historical #18 (1987-1998)"]
            ]
        },
        {
            fifaRank: 12, code: "CH", shortCode: "SUI", name: "Switzerland", fifaPoints: 1726.15,
            colors: { primary: "#d52b1e", secondary: "#ffffff", shorts: "#ffffff", text: "#ffffff" },
            gk: ["sommer", "Yann Sommer", "SOMMER", 1, "retired", 89, 86, 92, 90, "Historical #1 (2012-2024)"],
            takers: [
                ["xhaka", "Granit Xhaka", "XHAKA", 10, "active", 88, 88, "L", null],
                ["shaqiri", "Xherdan Shaqiri", "SHAQIRI", 23, "retired", 86, 89, "L", "Historical #23 (2010-2024)"],
                ["embolo", "Breel Embolo", "EMBOLO", 7, "active", 84, 85, "R", null],
                ["akanji", "Manuel Akanji", "AKANJI", 5, "active", 87, 83, "R", null],
                ["freuler", "Remo Freuler", "FREULER", 8, "active", 83, 84, "R", null],
                ["vargas", "Ruben Vargas", "VARGAS", 17, "active", 82, 83, "R", null],
                ["rodriguez-r", "Ricardo Rodríguez", "RODRIGUEZ", 13, "active", 83, 88, "L", null],
                ["chapuisat", "Stéphane Chapuisat", "CHAPUISAT", 9, "retired", 87, 87, "L", "Historical #9 (1989-2004)"],
                ["frei", "Alexander Frei", "FREI", 9, "retired", 87, 90, "R", "Historical #9 (2001-2011)"],
                ["inler", "Gökhan Inler", "INLER", 8, "retired", 84, 85, "R", "Historical #8 (2006-2015)"],
                ["yakin", "Hakan Yakin", "YAKIN", 10, "retired", 84, 87, "L", "Historical #10 (2000-2011)"]
            ]
        },
        {
            fifaRank: 13, code: "MX", shortCode: "MEX", name: "Mexico", fifaPoints: 1723.64,
            colors: { primary: "#006847", secondary: "#ce1126", shorts: "#ffffff", text: "#ffffff" },
            gk: ["ochoa", "Guillermo Ochoa", "OCHOA", 13, "active", 86, 85, 90, 86, null],
            takers: [
                ["jimenez", "Raúl Jiménez", "R. JIMENEZ", 9, "active", 85, 94, "R", null],
                ["lozano", "Hirving Lozano", "LOZANO", 22, "active", 84, 85, "R", null],
                ["gimenez", "Santiago Giménez", "GIMENEZ", 11, "active", 84, 86, "L", null],
                ["alvarez-e", "Edson Álvarez", "E. ALVAREZ", 4, "active", 85, 81, "R", null],
                ["pineda", "Orbelín Pineda", "PINEDA", 17, "active", 82, 84, "R", null],
                ["blanco", "Cuauhtémoc Blanco", "BLANCO", 10, "retired", 89, 95, "R", "Historical #10 (1995-2014)"],
                ["sanchez", "Hugo Sánchez", "H. SANCHEZ", 9, "retired", 93, 93, "L", "Historical #9 (1977-1998)"],
                ["hernandez-j", "Javier Hernández", "CHICHARITO", 14, "retired", 88, 86, "R", "Historical #14 (2009-2019)"],
                ["marquez", "Rafael Márquez", "MARQUEZ", 4, "retired", 90, 86, "R", "Historical #4 (1997-2018)"],
                ["borgetti", "Jared Borgetti", "BORGETTI", 9, "retired", 86, 88, "R", "Historical #9 (1997-2008)"],
                ["guardado", "Andrés Guardado", "GUARDADO", 18, "retired", 86, 87, "L", "Historical #18 (2005-2024)"]
            ]
        },
        {
            fifaRank: 14, code: "IT", shortCode: "ITA", name: "Italy", fifaPoints: 1717.20,
            colors: { primary: "#0055a4", secondary: "#ffffff", shorts: "#ffffff", text: "#ffffff" },
            gk: ["buffon", "Gianluigi Buffon", "BUFFON", 1, "retired", 95, 93, 95, 94, "Historical #1 (1997-2018)"],
            takers: [
                ["barella", "Nicolò Barella", "BARELLA", 18, "active", 89, 85, "R", null],
                ["chiesa", "Federico Chiesa", "CHIESA", 14, "active", 86, 85, "R", null],
                ["retegui", "Mateo Retegui", "RETEGUI", 9, "active", 85, 87, "R", null],
                ["jorginho", "Jorginho", "JORGINHO", 8, "active", 87, 91, "R", null],
                ["del-piero", "Alessandro Del Piero", "DEL PIERO", 10, "retired", 94, 94, "R", "Historical #10 (1995-2008)"],
                ["baggio", "Roberto Baggio", "R. BAGGIO", 10, "retired", 95, 91, "R", "Historical #10 (1988-2004)"],
                ["totti", "Francesco Totti", "TOTTI", 10, "retired", 94, 94, "R", "Historical #10 (1998-2006)"],
                ["pirlo", "Andrea Pirlo", "PIRLO", 21, "retired", 94, 93, "R", "Historical #21 (2002-2015)"],
                ["rossi", "Paolo Rossi", "P. ROSSI", 20, "retired", 92, 88, "R", "Historical #20 (1977-1986)"],
                ["inzaghi", "Filippo Inzaghi", "INZAGHI", 9, "retired", 90, 86, "R", "Historical #9 (1997-2007)"],
                ["de-rossi", "Daniele De Rossi", "DE ROSSI", 16, "retired", 89, 89, "R", "Historical #16 (2004-2017)"]
            ]
        },
        {
            fifaRank: 15, code: "HR", shortCode: "CRO", name: "Croatia", fifaPoints: 1714.22,
            colors: { primary: "#d92228", secondary: "#ffffff", shorts: "#ffffff", text: "#0b2c66" },
            gk: ["livakovic", "Dominik Livaković", "LIVAKOVIC", 1, "active", 88, 88, 90, 93, null],
            takers: [
                ["modric", "Luka Modrić", "MODRIC", 10, "active", 94, 92, "R", null],
                ["perisic", "Ivan Perišić", "PERISIC", 4, "active", 87, 89, "L", null],
                ["kovacic", "Mateo Kovačić", "KOVACIC", 8, "active", 86, 84, "R", null],
                ["kramaric", "Andrej Kramarić", "KRAMARIC", 9, "active", 85, 91, "R", null],
                ["petkovic", "Bruno Petković", "PETKOVIC", 16, "active", 82, 88, "R", null],
                ["mandzukic", "Mario Mandžukić", "MANDZUKIC", 17, "retired", 88, 88, "R", "Historical #17 (2007-2018)"],
                ["suker", "Davor Šuker", "SUKER", 9, "retired", 92, 93, "L", "Historical #9 (1992-2002)"],
                ["boban", "Zvonimir Boban", "BOBAN", 10, "retired", 90, 88, "R", "Historical #10 (1990-1999)"],
                ["rakitic", "Ivan Rakitić", "RAKITIC", 7, "retired", 89, 92, "R", "Historical #7 (2007-2019)"],
                ["prosinecki", "Robert Prosinečki", "PROSINECKI", 8, "retired", 89, 89, "R", "Historical #8 (1994-2002)"],
                ["brozovic", "Marcelo Brozović", "BROZOVIC", 11, "retired", 86, 87, "R", "Historical #11 (2014-2024)"]
            ]
        },
        {
            fifaRank: 16, code: "US", shortCode: "USA", name: "United States", fifaPoints: 1713.56,
            colors: { primary: "#ffffff", secondary: "#002868", shorts: "#002868", text: "#bf0a30" },
            gk: ["howard", "Tim Howard", "HOWARD", 1, "retired", 88, 89, 90, 87, "Historical #1 (2002-2017)"],
            takers: [
                ["pulisic", "Christian Pulisic", "PULISIC", 10, "active", 88, 91, "R", null],
                ["reyna-g", "Giovanni Reyna", "REYNA", 7, "active", 82, 85, "R", null],
                ["mckennie", "Weston McKennie", "MCKENNIE", 8, "active", 83, 83, "R", null],
                ["balogun", "Folarin Balogun", "BALOGUN", 20, "active", 83, 86, "R", null],
                ["weah", "Timothy Weah", "WEAH", 21, "active", 82, 82, "R", null],
                ["adams", "Tyler Adams", "ADAMS", 4, "active", 83, 79, "R", null],
                ["donovan", "Landon Donovan", "DONOVAN", 10, "retired", 89, 92, "R", "Historical #10 (2000-2014)"],
                ["dempsey", "Clint Dempsey", "DEMPSEY", 8, "retired", 88, 89, "R", "Historical #8 (2004-2017)"],
                ["mcbride", "Brian McBride", "MCBRIDE", 20, "retired", 85, 86, "R", "Historical #20 (1993-2006)"],
                ["reyna-c", "Claudio Reyna", "C. REYNA", 10, "retired", 86, 85, "R", "Historical #10 (1994-2006)"],
                ["wynalda", "Eric Wynalda", "WYNALDA", 11, "retired", 84, 86, "R", "Historical #11 (1990-2000)"]
            ]
        },
        {
            fifaRank: 17, code: "JP", shortCode: "JPN", name: "Japan", fifaPoints: 1684.61,
            colors: { primary: "#002366", secondary: "#ffffff", shorts: "#001440", text: "#ffffff" },
            gk: ["kawashima", "Eiji Kawashima", "KAWASHIMA", 1, "retired", 84, 84, 86, 85, "Historical #1 (2008-2022)"],
            takers: [
                ["kubo", "Takefusa Kubo", "KUBO", 20, "active", 86, 85, "L", null],
                ["mitoma", "Kaoru Mitoma", "MITOMA", 7, "active", 86, 84, "R", null],
                ["endo", "Wataru Endō", "ENDO", 6, "active", 85, 84, "R", null],
                ["doan", "Ritsu Dōan", "DOAN", 10, "active", 83, 86, "L", null],
                ["minamino", "Takumi Minamino", "MINAMINO", 8, "active", 83, 85, "R", null],
                ["ueda", "Ayase Ueda", "UEDA", 9, "active", 82, 87, "R", null],
                ["honda", "Keisuke Honda", "HONDA", 4, "retired", 88, 92, "L", "Historical #4 (2008-2018)"],
                ["nakamura", "Shunsuke Nakamura", "NAKAMURA", 10, "retired", 88, 91, "L", "Historical #10 (2000-2010)"],
                ["kagawa", "Shinji Kagawa", "KAGAWA", 10, "retired", 87, 86, "R", "Historical #10 (2008-2019)"],
                ["nakata", "Hidetoshi Nakata", "NAKATA", 7, "retired", 89, 88, "R", "Historical #7 (1997-2006)"],
                ["miura", "Kazuyoshi Miura", "KAZU", 11, "retired", 85, 87, "R", "Historical #11 (1990-2000)"]
            ]
        },
        {
            fifaRank: 18, code: "SN", shortCode: "SEN", name: "Senegal", fifaPoints: 1680.44,
            colors: { primary: "#ffffff", secondary: "#00853f", shorts: "#00853f", text: "#00853f" },
            gk: ["mendy", "Édouard Mendy", "E. MENDY", 16, "active", 87, 91, 88, 87, null],
            takers: [
                ["mane", "Sadio Mané", "MANE", 10, "active", 90, 91, "R", null],
                ["jackson", "Nicolas Jackson", "JACKSON", 7, "active", 84, 83, "R", null],
                ["sarr-i", "Ismaïla Sarr", "I. SARR", 18, "active", 83, 85, "R", null],
                ["sarr-p", "Pape Matar Sarr", "P. SARR", 17, "active", 83, 82, "R", null],
                ["koulibaly", "Kalidou Koulibaly", "KOULIBALY", 3, "active", 86, 82, "R", null],
                ["gueye", "Idrissa Gueye", "GANA", 5, "active", 83, 81, "R", null],
                ["diallo", "Habib Diallo", "H. DIALLO", 20, "active", 81, 85, "R", null],
                ["diouf", "El Hadji Diouf", "DIOUF", 11, "retired", 86, 86, "R", "Historical #11 (2000-2008)"],
                ["camara", "Henri Camara", "CAMARA", 7, "retired", 84, 85, "R", "Historical #7 (1999-2008)"],
                ["diop", "Papa Bouba Diop", "BOUBA DIOP", 19, "retired", 85, 83, "R", "Historical #19 (2001-2008)"],
                ["ba", "Demba Ba", "DEMBA BA", 9, "retired", 84, 87, "R", "Historical #9 (2007-2015)"]
            ]
        },
        {
            fifaRank: 19, code: "NO", shortCode: "NOR", name: "Norway", fifaPoints: 1650.89,
            colors: { primary: "#ba0c2f", secondary: "#00205b", shorts: "#00205b", text: "#ffffff" },
            gk: ["thorstvedt", "Erik Thorstvedt", "THORSTVEDT", 1, "retired", 85, 88, 84, 85, "Historical #1 (1982-1996)"],
            takers: [
                ["haaland", "Erling Haaland", "HAALAND", 9, "active", 94, 93, "L", null],
                ["odegaard", "Martin Ødegaard", "ODEGAARD", 10, "active", 90, 89, "L", null],
                ["sorloth", "Alexander Sørloth", "SORLOTH", 19, "active", 85, 86, "L", null],
                ["nusa", "Antonio Nusa", "NUSA", 20, "active", 81, 81, "R", null],
                ["berge", "Sander Berge", "BERGE", 8, "active", 82, 81, "R", null],
                ["ryerson", "Julian Ryerson", "RYERSON", 14, "active", 81, 79, "R", null],
                ["solskjaer", "Ole Gunnar Solskjær", "SOLSKJAER", 20, "retired", 89, 90, "R", "Historical #20 (1995-2007)"],
                ["carew", "John Carew", "CAREW", 10, "retired", 85, 87, "R", "Historical #10 (1998-2011)"],
                ["flo", "Tore André Flo", "FLO", 9, "retired", 85, 86, "R", "Historical #9 (1995-2004)"],
                ["iversen", "Steffen Iversen", "IVERSEN", 18, "retired", 83, 86, "R", "Historical #18 (1998-2011)"],
                ["pedersen", "Morten Gamst Pedersen", "PEDERSEN", 12, "retired", 82, 85, "L", "Historical #12 (2004-2014)"]
            ]
        },
        {
            fifaRank: 20, code: "UY", shortCode: "URU", name: "Uruguay", fifaPoints: 1644.48,
            colors: { primary: "#5ba4e5", secondary: "#111111", shorts: "#111111", text: "#ffffff" },
            gk: ["muslera", "Fernando Muslera", "MUSLERA", 1, "retired", 87, 88, 88, 87, "Historical #1 (2009-2024)"],
            takers: [
                ["valverde", "Federico Valverde", "VALVERDE", 15, "active", 90, 88, "R", null],
                ["nunez", "Darwin Núñez", "NUNEZ", 9, "active", 86, 84, "R", null],
                ["bentancur", "Rodrigo Bentancur", "BENTANCUR", 6, "active", 85, 84, "R", null],
                ["arrascaeta", "Giorgian de Arrascaeta", "DE ARRASCAETA", 10, "active", 85, 89, "R", null],
                ["suarez", "Luis Suárez", "SUAREZ", 9, "retired", 94, 92, "R", "Historical #9 (2007-2024)"],
                ["cavani", "Edinson Cavani", "CAVANI", 21, "retired", 91, 90, "R", "Historical #21 (2008-2022)"],
                ["forlan", "Diego Forlán", "FORLAN", 10, "retired", 92, 92, "R", "Historical #10 (2002-2014)"],
                ["francescoli", "Enzo Francescoli", "FRANCESCOLI", 9, "retired", 91, 90, "R", "Historical #9 (1982-1997)"],
                ["recoba", "Álvaro Recoba", "RECOBA", 20, "retired", 87, 90, "L", "Historical #20 (1995-2007)"],
                ["abreu", "Sebastián Abreu", "ABREU", 13, "retired", 84, 91, "R", "Historical #13 (1996-2012)"],
                ["ghiggia", "Alcides Ghiggia", "GHIGGIA", 7, "retired", 89, 86, "R", "Historical #7 (1950-1952)"]
            ]
        },
        {
            fifaRank: 21, code: "DK", shortCode: "DEN", name: "Denmark", fifaPoints: 1622.41,
            colors: { primary: "#c8102e", secondary: "#ffffff", shorts: "#ffffff", text: "#ffffff" },
            gk: ["schmeichel", "Peter Schmeichel", "SCHMEICHEL", 1, "retired", 93, 93, 93, 91, "Historical #1 (1987-2001)"],
            takers: [
                ["eriksen", "Christian Eriksen", "ERIKSEN", 10, "active", 87, 91, "R", null],
                ["hojlund", "Rasmus Højlund", "HOJLUND", 9, "active", 84, 85, "L", null],
                ["hojbjerg", "Pierre-Emile Højbjerg", "HOJBJERG", 23, "active", 84, 85, "R", null],
                ["damsgaard", "Mikkel Damsgaard", "DAMSGAARD", 14, "active", 82, 83, "R", null],
                ["wind", "Jonas Wind", "WIND", 19, "active", 81, 86, "R", null],
                ["dolberg", "Kasper Dolberg", "DOLBERG", 12, "active", 81, 86, "R", null],
                ["laudrup-m", "Michael Laudrup", "M. LAUDRUP", 10, "retired", 94, 91, "R", "Historical #10 (1982-1998)"],
                ["laudrup-b", "Brian Laudrup", "B. LAUDRUP", 11, "retired", 90, 88, "R", "Historical #11 (1987-1998)"],
                ["tomasson", "Jon Dahl Tomasson", "TOMASSON", 9, "retired", 87, 89, "R", "Historical #9 (1997-2010)"],
                ["elkjaer", "Preben Elkjær", "ELKJAER", 10, "retired", 89, 87, "R", "Historical #10 (1977-1988)"],
                ["simonsen", "Allan Simonsen", "SIMONSEN", 7, "retired", 90, 90, "R", "Historical #7 (1972-1986)"]
            ]
        },
        {
            fifaRank: 22, code: "AT", shortCode: "AUT", name: "Austria", fifaPoints: 1602.21,
            colors: { primary: "#ed2939", secondary: "#ffffff", shorts: "#ffffff", text: "#ffffff" },
            gk: ["pentz", "Patrick Pentz", "PENTZ", 13, "active", 82, 82, 85, 84, null],
            takers: [
                ["alaba", "David Alaba", "ALABA", 8, "active", 88, 90, "L", null],
                ["sabitzer", "Marcel Sabitzer", "SABITZER", 9, "active", 85, 89, "R", null],
                ["arnautovic", "Marko Arnautović", "ARNAUTOVIC", 7, "active", 83, 88, "R", null],
                ["baumgartner", "Christoph Baumgartner", "BAUMGARTNER", 19, "active", 83, 84, "R", null],
                ["laimer", "Konrad Laimer", "LAIMER", 20, "active", 84, 81, "R", null],
                ["gregoritsch", "Michael Gregoritsch", "GREGORITSCH", 11, "active", 80, 84, "L", null],
                ["polster", "Toni Polster", "POLSTER", 9, "retired", 87, 90, "L", "Historical #9 (1982-2000)"],
                ["krankl", "Hans Krankl", "KRANKL", 9, "retired", 89, 89, "L", "Historical #9 (1973-1985)"],
                ["herzog", "Andreas Herzog", "HERZOG", 10, "retired", 86, 89, "L", "Historical #10 (1988-2003)"],
                ["prohaska", "Herbert Prohaska", "PROHASKA", 8, "retired", 87, 87, "R", "Historical #8 (1974-1989)"],
                ["sindelar", "Matthias Sindelar", "SINDELAR", 9, "retired", 91, 88, "R", "Historical #9 (1926-1937)"]
            ]
        },
        {
            fifaRank: 23, code: "IR", shortCode: "IRN", name: "IR Iran", fifaPoints: 1597.59,
            colors: { primary: "#ffffff", secondary: "#239f40", shorts: "#ffffff", text: "#da0000" },
            gk: ["beiranvand", "Alireza Beiranvand", "BEIRANVAND", 1, "active", 83, 86, 84, 86, null],
            takers: [
                ["taremi", "Mehdi Taremi", "TAREMI", 9, "active", 84, 91, "R", null],
                ["azmoun", "Sardar Azmoun", "AZMOUN", 20, "active", 83, 86, "R", null],
                ["jahanbakhsh", "Alireza Jahanbakhsh", "JAHANBAKHSH", 7, "active", 80, 86, "R", null],
                ["ghayedi", "Mehdi Ghayedi", "GHAYEDI", 10, "active", 78, 82, "R", null],
                ["ghoddos", "Saman Ghoddos", "GHODDOS", 14, "active", 79, 83, "R", null],
                ["ezatolahi", "Saeid Ezatolahi", "EZATOLAHI", 6, "active", 78, 80, "R", null],
                ["daei", "Ali Daei", "DAEI", 10, "retired", 89, 92, "R", "Historical #10 (1993-2006)"],
                ["bagheri", "Karim Bagheri", "BAGHERI", 6, "retired", 86, 88, "R", "Historical #6 (1993-2010)"],
                ["karimi", "Ali Karimi", "KARIMI", 8, "retired", 87, 87, "R", "Historical #8 (1998-2012)"],
                ["nekounam", "Javad Nekounam", "NEKOUNAM", 6, "retired", 85, 89, "R", "Historical #6 (2000-2015)"],
                ["dejagah", "Ashkan Dejagah", "DEJAGAH", 21, "retired", 81, 84, "R", "Historical #21 (2012-2019)"]
            ]
        },
        {
            fifaRank: 24, code: "EC", shortCode: "ECU", name: "Ecuador", fifaPoints: 1593.34,
            colors: { primary: "#ffdd00", secondary: "#034ea2", shorts: "#034ea2", text: "#034ea2" },
            gk: ["galindez", "Hernán Galíndez", "GALINDEZ", 1, "active", 82, 82, 84, 83, null],
            takers: [
                ["valencia-e", "Enner Valencia", "E. VALENCIA", 13, "active", 84, 89, "R", null],
                ["caicedo", "Moisés Caicedo", "CAICEDO", 23, "active", 87, 83, "R", null],
                ["hincapie", "Piero Hincapié", "HINCAPIE", 3, "active", 85, 79, "L", null],
                ["plata", "Gonzalo Plata", "PLATA", 19, "active", 81, 82, "L", null],
                ["paez", "Kendry Páez", "PAEZ", 10, "active", 80, 82, "L", null],
                ["sarmiento", "Jeremy Sarmiento", "SARMIENTO", 16, "active", 79, 80, "R", null],
                ["valencia-a", "Antonio Valencia", "A. VALENCIA", 16, "retired", 87, 85, "R", "Historical #16 (2004-2019)"],
                ["delgado", "Agustín Delgado", "DELGADO", 11, "retired", 84, 85, "R", "Historical #11 (1994-2006)"],
                ["kaviedes", "Iván Kaviedes", "KAVIEDES", 9, "retired", 82, 84, "R", "Historical #9 (1998-2007)"],
                ["aguinaga", "Álex Aguinaga", "AGUINAGA", 10, "retired", 86, 88, "R", "Historical #10 (1987-2004)"],
                ["benitez", "Christian Benítez", "CHUCHO", 11, "retired", 84, 85, "R", "Historical #11 (2005-2013)"]
            ]
        },
        {
            fifaRank: 25, code: "CA", shortCode: "CAN", name: "Canada", fifaPoints: 1586.12,
            colors: { primary: "#d80621", secondary: "#ffffff", shorts: "#d80621", text: "#ffffff" },
            gk: ["borjan", "Milan Borjan", "BORJAN", 18, "active", 82, 84, 83, 84, null],
            takers: [
                ["davies", "Alphonso Davies", "DAVIES", 19, "active", 88, 86, "L", null],
                ["david", "Jonathan David", "DAVID", 20, "active", 86, 90, "R", null],
                ["larin", "Cyle Larin", "LARIN", 9, "active", 81, 86, "R", null],
                ["eustaquio", "Stephen Eustáquio", "EUSTAQUIO", 7, "active", 82, 84, "R", null],
                ["buchanan", "Tajon Buchanan", "BUCHANAN", 17, "active", 81, 81, "R", null],
                ["shaffelburg", "Jacob Shaffelburg", "SHAFFELBURG", 14, "active", 79, 80, "L", null],
                ["millar", "Liam Millar", "MILLAR", 23, "active", 78, 80, "R", null],
                ["hutchinson", "Atiba Hutchinson", "HUTCHINSON", 13, "retired", 84, 84, "R", "Historical #13 (2003-2023)"],
                ["de-rosario", "Dwayne De Rosario", "DE ROSARIO", 14, "retired", 84, 87, "R", "Historical #14 (1998-2015)"],
                ["stalteri", "Paul Stalteri", "STALTERI", 7, "retired", 80, 79, "R", "Historical #7 (1997-2010)"],
                ["radzinski", "Tomasz Radzinski", "RADZINSKI", 9, "retired", 82, 83, "R", "Historical #9 (1995-2009)"]
            ]
        },
        {
            fifaRank: 26, code: "EG", shortCode: "EGY", name: "Egypt", fifaPoints: 1580.49,
            colors: { primary: "#ce1126", secondary: "#000000", shorts: "#ffffff", text: "#ffffff" },
            gk: ["el-hadary", "Essam El Hadary", "EL HADARY", 1, "retired", 88, 86, 90, 91, "Historical #1 (1996-2018)"],
            takers: [
                ["salah", "Mohamed Salah", "M. SALAH", 10, "active", 94, 92, "L", null],
                ["marmoush", "Omar Marmoush", "MARMOUSH", 22, "active", 87, 88, "R", null],
                ["mostafa", "Mostafa Mohamed", "M. MOHAMED", 19, "active", 82, 85, "R", null],
                ["trezeguet-e", "Mahmoud Trézéguet", "TREZEGUET", 7, "active", 81, 83, "R", null],
                ["ashour", "Emam Ashour", "ASHOUR", 8, "active", 80, 82, "R", null],
                ["zizo", "Ahmed Sayed Zizo", "ZIZO", 25, "active", 81, 89, "R", null],
                ["aboutrika", "Mohamed Aboutrika", "ABOUTRIKA", 22, "retired", 89, 91, "R", "Historical #22 (2001-2013)"],
                ["hassan-ho", "Hossam Hassan", "H. HASSAN", 9, "retired", 88, 89, "R", "Historical #9 (1985-2006)"],
                ["hassan-ah", "Ahmed Hassan", "A. HASSAN", 17, "retired", 87, 88, "R", "Historical #17 (1995-2012)"],
                ["mido", "Mido", "MIDO", 9, "retired", 84, 85, "L", "Historical #9 (2001-2009)"],
                ["el-khatib", "Mahmoud El Khatib", "EL KHATIB", 10, "retired", 89, 89, "R", "Historical #10 (1974-1986)"]
            ]
        },
        {
            fifaRank: 27, code: "AU", shortCode: "AUS", name: "Australia", fifaPoints: 1576.90,
            colors: { primary: "#ffcd00", secondary: "#00843d", shorts: "#00843d", text: "#00843d" },
            gk: ["schwarzer", "Mark Schwarzer", "SCHWARZER", 1, "retired", 86, 89, 86, 87, "Historical #1 (1993-2013)"],
            takers: [
                ["goodwin", "Craig Goodwin", "GOODWIN", 23, "active", 80, 85, "L", null],
                ["irvine", "Jackson Irvine", "IRVINE", 22, "active", 81, 81, "R", null],
                ["leckie", "Mathew Leckie", "LECKIE", 7, "active", 79, 82, "R", null],
                ["duke", "Mitchell Duke", "DUKE", 15, "active", 78, 82, "R", null],
                ["mcgree", "Riley McGree", "MCGREE", 14, "active", 79, 81, "L", null],
                ["irankunda", "Nestory Irankunda", "IRANKUNDA", 17, "active", 78, 80, "R", null],
                ["cahill", "Tim Cahill", "CAHILL", 4, "retired", 87, 88, "R", "Historical #4 (2004-2018)"],
                ["viduka", "Mark Viduka", "VIDUKA", 9, "retired", 87, 88, "R", "Historical #9 (1994-2007)"],
                ["kewell", "Harry Kewell", "KEWELL", 10, "retired", 87, 87, "L", "Historical #10 (1996-2012)"],
                ["jedinak", "Mile Jedinak", "JEDINAK", 15, "retired", 83, 92, "R", "Historical #15 (2008-2018)"],
                ["aloisi", "John Aloisi", "ALOISI", 15, "retired", 82, 89, "R", "Historical #15 (1997-2008)"]
            ]
        },
        {
            fifaRank: 28, code: "CI", shortCode: "CIV", name: "Côte d'Ivoire", fifaPoints: 1565.93,
            colors: { primary: "#f77f00", secondary: "#009e60", shorts: "#ffffff", text: "#ffffff" },
            gk: ["barry", "Boubacar Barry", "COPA", 1, "retired", 82, 82, 85, 86, "Historical #1 (2000-2015)"],
            takers: [
                ["haller", "Sébastien Haller", "HALLER", 22, "active", 84, 91, "R", null],
                ["kessie", "Franck Kessié", "KESSIE", 8, "active", 85, 92, "R", null],
                ["pepe", "Nicolas Pépé", "PEPE", 19, "active", 82, 87, "L", null],
                ["adingra", "Simon Adingra", "ADINGRA", 24, "active", 82, 82, "R", null],
                ["fofana", "Seko Fofana", "S. FOFANA", 6, "active", 83, 83, "R", null],
                ["konate", "Karim Konaté", "KONATE", 10, "active", 79, 82, "R", null],
                ["drogba", "Didier Drogba", "DROGBA", 11, "retired", 93, 94, "R", "Historical #11 (2002-2014)"],
                ["toure-y", "Yaya Touré", "YAYA TOURE", 19, "retired", 92, 93, "R", "Historical #19 (2004-2015)"],
                ["kalou", "Salomon Kalou", "KALOU", 8, "retired", 85, 86, "R", "Historical #8 (2007-2017)"],
                ["gervinho", "Gervinho", "GERVINHO", 10, "retired", 84, 83, "R", "Historical #10 (2007-2021)"],
                ["toure-k", "Kolo Touré", "KOLO TOURE", 4, "retired", 86, 80, "R", "Historical #4 (2000-2015)"]
            ]
        },
        {
            fifaRank: 29, code: "NG", shortCode: "NGA", name: "Nigeria", fifaPoints: 1564.18,
            colors: { primary: "#008751", secondary: "#ffffff", shorts: "#ffffff", text: "#ffffff" },
            gk: ["enyeama", "Vincent Enyeama", "ENYEAMA", 1, "retired", 86, 85, 89, 88, "Historical #1 (2002-2015)"],
            takers: [
                ["osimhen", "Victor Osimhen", "OSIMHEN", 9, "active", 89, 87, "R", null],
                ["lookman", "Ademola Lookman", "LOOKMAN", 7, "active", 87, 88, "R", null],
                ["iwobi", "Alex Iwobi", "IWOBI", 17, "active", 82, 82, "R", null],
                ["chukwueze", "Samuel Chukwueze", "CHUKWUEZE", 11, "active", 81, 82, "L", null],
                ["boniface", "Victor Boniface", "BONIFACE", 22, "active", 84, 86, "R", null],
                ["ndidi", "Wilfred Ndidi", "NDIDI", 4, "active", 82, 79, "R", null],
                ["okocha", "Jay-Jay Okocha", "OKOCHA", 10, "retired", 90, 91, "R", "Historical #10 (1993-2006)"],
                ["kanu", "Nwankwo Kanu", "KANU", 4, "retired", 88, 87, "R", "Historical #4 (1994-2011)"],
                ["yekini", "Rashidi Yekini", "YEKINI", 9, "retired", 87, 88, "R", "Historical #9 (1984-1998)"],
                ["oliseh", "Sunday Oliseh", "OLISEH", 15, "retired", 85, 84, "R", "Historical #15 (1993-2002)"],
                ["martins", "Obafemi Martins", "MARTINS", 9, "retired", 84, 84, "L", "Historical #9 (2004-2015)"]
            ]
        },
        {
            fifaRank: 30, code: "KR", shortCode: "KOR", name: "South Korea", fifaPoints: 1560.02,
            colors: { primary: "#c8102e", secondary: "#003478", shorts: "#003478", text: "#ffffff" },
            gk: ["lee-wj", "Lee Woon-jae", "LEE W J", 1, "retired", 84, 83, 86, 89, "Historical #1 (1994-2010)"],
            takers: [
                ["son", "Son Heung-min", "SON", 7, "active", 91, 90, "R", null],
                ["lee-ki", "Lee Kang-in", "LEE K I", 18, "active", 85, 86, "L", null],
                ["hwang", "Hwang Hee-chan", "HWANG H C", 11, "active", 84, 87, "R", null],
                ["kim-mj", "Kim Min-jae", "KIM M J", 4, "active", 87, 80, "R", null],
                ["lee-js", "Lee Jae-sung", "LEE J S", 10, "active", 82, 83, "L", null],
                ["cho", "Cho Gue-sung", "CHO G S", 9, "active", 80, 86, "R", null],
                ["park", "Park Ji-sung", "PARK J S", 7, "retired", 89, 86, "R", "Historical #7 (2000-2011)"],
                ["cha", "Cha Bum-kun", "CHA B K", 11, "retired", 90, 89, "R", "Historical #11 (1972-1986)"],
                ["ahn", "Ahn Jung-hwan", "AHN J H", 19, "retired", 85, 87, "R", "Historical #19 (1997-2010)"],
                ["hong", "Hong Myung-bo", "HONG M B", 20, "retired", 87, 86, "R", "Historical #20 (1990-2002)"],
                ["ki", "Ki Sung-yueng", "KI S Y", 16, "retired", 83, 88, "R", "Historical #16 (2008-2019)"]
            ]
        },
        {
            fifaRank: 31, code: "PY", shortCode: "PAR", name: "Paraguay", fifaPoints: 1559.89,
            colors: { primary: "#d52b1e", secondary: "#ffffff", shorts: "#0038a8", text: "#0038a8" },
            gk: ["chilavert", "José Luis Chilavert", "CHILAVERT", 1, "retired", 89, 87, 88, 90, "Historical #1 (1989-2003)"],
            takers: [
                ["almiron", "Miguel Almirón", "ALMIRON", 10, "active", 82, 83, "L", null],
                ["enciso", "Julio Enciso", "ENCISO", 19, "active", 81, 83, "R", null],
                ["sanabria", "Antonio Sanabria", "SANABRIA", 9, "active", 80, 84, "R", null],
                ["sosa", "Ramón Sosa", "SOSA", 24, "active", 79, 81, "R", null],
                ["gomez-d", "Diego Gómez", "D. GOMEZ", 8, "active", 80, 82, "R", null],
                ["alderete", "Omar Alderete", "ALDERETE", 3, "active", 80, 77, "L", null],
                ["santa-cruz", "Roque Santa Cruz", "SANTA CRUZ", 9, "retired", 86, 87, "R", "Historical #9 (1999-2016)"],
                ["cardozo-j", "José Cardozo", "J. CARDOZO", 9, "retired", 86, 88, "R", "Historical #9 (1991-2006)"],
                ["cardozo-o", "Óscar Cardozo", "TACUARA", 7, "retired", 84, 91, "L", "Historical #7 (2006-2023)"],
                ["gamarra", "Carlos Gamarra", "GAMARRA", 4, "retired", 86, 81, "R", "Historical #4 (1993-2006)"],
                ["cabanas", "Roberto Cabañas", "CABANAS", 10, "retired", 85, 86, "R", "Historical #10 (1981-1993)"]
            ]
        },
        {
            fifaRank: 32, code: "DZ", shortCode: "ALG", name: "Algeria", fifaPoints: 1557.44,
            colors: { primary: "#ffffff", secondary: "#006233", shorts: "#006233", text: "#006233" },
            gk: ["mbolhi", "Raïs M'Bolhi", "M'BOLHI", 23, "active", 82, 83, 85, 84, null],
            takers: [
                ["mahrez", "Riyad Mahrez", "MAHREZ", 7, "active", 88, 90, "L", null],
                ["gouiri", "Amine Gouiri", "GOUIRI", 9, "active", 82, 84, "R", null],
                ["amoura", "Mohamed Amoura", "AMOURA", 18, "active", 82, 82, "R", null],
                ["bennacer", "Ismaël Bennacer", "BENNACER", 22, "active", 84, 83, "L", null],
                ["benrahma", "Said Benrahma", "BENRAHMA", 10, "active", 81, 86, "R", null],
                ["bounedjah", "Baghdad Bounedjah", "BOUNEDJAH", 9, "active", 80, 86, "R", null],
                ["slimani", "Islam Slimani", "SLIMANI", 13, "retired", 83, 87, "R", "Historical #13 (2012-2024)"],
                ["madjer", "Rabah Madjer", "MADJER", 11, "retired", 89, 89, "R", "Historical #11 (1978-1992)"],
                ["belloumi", "Lakhdar Belloumi", "BELLOUMI", 10, "retired", 88, 87, "R", "Historical #10 (1978-1989)"],
                ["feghouli", "Sofiane Feghouli", "FEGHOULI", 10, "retired", 82, 85, "R", "Historical #10 (2012-2024)"],
                ["brahimi", "Yacine Brahimi", "BRAHIMI", 11, "active", 82, 84, "R", null]
            ]
        }
    ];

    const TEAMS = RAW_TEAMS.map((t) => {
        const countryRating = normalizeCountryRating(t.fifaPoints);
        const players = t.takers.map(([id, displayName, shirtName, shirtNumber, status, pRating, penRating, foot, hist]) =>
            mkPlayer(t.code, t.name, id, displayName, shirtName, shirtNumber, status, pRating, penRating, foot, hist)
        );
        const [gkId, gkName, gkShirtName, gkNum, gkStatus, gkRating, reach, reaction, prediction, gkHist] = t.gk;
        const goalkeeper = mkGk(t.code, t.name, gkId, gkName, gkShirtName, gkNum, gkStatus, gkRating, reach, reaction, prediction, gkHist);
        const avgPenaltyRating = Math.round(
            players.reduce((sum, p) => sum + p.penaltyRating, 0) / players.length
        );

        return {
            fifaRank: t.fifaRank,
            code: t.code,
            shortCode: t.shortCode,
            name: t.name,
            fifaPoints: t.fifaPoints,
            countryRating,
            avgPenaltyRating,
            colors: t.colors,
            goalkeeper,
            players
        };
    });

    const TEAM_BY_CODE = new Map(TEAMS.map((t) => [t.code.toUpperCase(), t]));
    const ALL_PLAYERS = TEAMS.flatMap((t) => t.players);
    const PLAYER_BY_ID = new Map(ALL_PLAYERS.map((p) => [p.id, p]));

    function getAllTeams() {
        return TEAMS;
    }

    function getTeamByCode(code) {
        if (!code) return null;
        return TEAM_BY_CODE.get(String(code).toUpperCase().trim()) || null;
    }

    function getAllPlayers() {
        return ALL_PLAYERS;
    }

    function getPlayerById(id) {
        return PLAYER_BY_ID.get(id) || null;
    }

    return {
        RANKING_SNAPSHOT,
        normalizeCountryRating,
        TEAMS,
        ALL_PLAYERS,
        getAllTeams,
        getTeamByCode,
        getAllPlayers,
        getPlayerById
    };
}));
