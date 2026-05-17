const DouZeroAgent = require('../ai/DouZeroAgent');

class LandlordGame {
    constructor() {
        this.players = [];
        this.gameState = "waiting";
        this.hands = {};
        this.currentTurn = null;
        this.landlord = null;
        this.lastPlay = { playerId: null, cards: [] };
        this.lastPlayType = null;
        this.deck = [];
        this.bottomCards = [];
        this.bids = {};
        this.currentBid = 0;
        this.playerOrder = [];
        this.startConfirmations = new Set();
        this.passCount = 0;
        this.totalScores = {};
        this.roundScores = {};
        this.resetConfirmations = new Set();
        this.bombCount = 0;
        this.rocketCount = 0;
        
        this.aiAgent = null;
        this.useAdvancedAI = false;
    }

    createDeck() {
        const suits = ['♠', '♥', '♦', '♣'];
        const values = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
        let deck = [];
        for (const suit of suits) {
            for (const value of values) {
                deck.push(`${value}${suit}`);
            }
        }
        deck.push('小王', '大王');
        
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }

    dealCards() {
        this.deck = this.createDeck();
        this.hands = {};
        this.bottomCards = this.deck.slice(-3);
        this.deck = this.deck.slice(0, -3);

        for (let i = 0; i < this.players.length; i++) {
            const playerId = this.players[i].playerId;
            this.hands[playerId] = this.deck.slice(i * 17, (i + 1) * 17).sort((a, b) => this.cardValue(a) - this.cardValue(b));
        }

        this.gameState = "bidding";
        this.bids = {};
        for (const p of this.players) {
            this.bids[p.playerId] = 0;
        }
        this.currentBid = 0;
        
        const realPlayers = this.players.filter(p => !p.isAi).map(p => p.playerId);
        const aiPlayers = this.players.filter(p => p.isAi).map(p => p.playerId);
        
        for (let i = realPlayers.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [realPlayers[i], realPlayers[j]] = [realPlayers[j], realPlayers[i]];
        }
        for (let i = aiPlayers.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [aiPlayers[i], aiPlayers[j]] = [aiPlayers[j], aiPlayers[i]];
        }
        
        this.playerOrder = realPlayers.concat(aiPlayers);
        this.landlord = null;
        this.lastPlay = { playerId: null, cards: [] };
        this.passCount = 0;
        this.bombCount = 0;
        this.rocketCount = 0;
    }

    setAiAgent(agentType = "douzero") {
        if (agentType === "douzero") {
            this.aiAgent = new DouZeroAgent();
            this.useAdvancedAI = true;
            console.log("已启用 DouZero 高级AI");
        } else {
            this.aiAgent = null;
            this.useAdvancedAI = false;
            console.log("使用默认规则引擎AI");
        }
    }

    getGameState(playerId) {
        const remainingCards = {};
        for (const p of this.players) {
            remainingCards[p.playerId] = this.hands[p.playerId] ? this.hands[p.playerId].length : 0;
        }
        
        return {
            hand: this.hands[playerId] ? [...this.hands[playerId]] : [],
            lastPlay: { 
                playerId: this.lastPlay.playerId,
                cards: this.lastPlay.cards ? [...this.lastPlay.cards] : []
            },
            landlord: this.landlord,
            playerOrder: [...this.playerOrder],
            currentPlayer: playerId,
            remainingCards,
            bombCount: this.bombCount,
            rocketCount: this.rocketCount,
            baseScore: 10,
            currentBid: this.currentBid,
            gameState: this.gameState
        };
    }

    cardValue(card) {
        const order = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2', '小王', '大王'];
        for (let i = 0; i < order.length; i++) {
            if (card.includes(order[i])) {
                return i;
            }
        }
        return -1;
    }

    getCardType(cards) {
        if (!cards || cards.length === 0) {
            return null;
        }

        if (cards.length === 2 && cards.includes('小王') && cards.includes('大王')) {
            return ["rocket", 0];
        }

        const sortedCards = [...cards].sort((a, b) => this.cardValue(a) - this.cardValue(b));
        const cardVals = sortedCards.map(c => this.cardValue(c));
        
        const counts = {};
        for (const val of cardVals) {
            counts[val] = (counts[val] || 0) + 1;
        }
        
        const uniqueVals = Object.keys(counts).map(Number);

        if (cards.length === 4 && uniqueVals.length === 1) {
            return ["bomb", cardVals[0]];
        }

        if (cards.length === 1) {
            return ["single", cardVals[0]];
        }

        if (cards.length === 2 && uniqueVals.length === 1) {
            return ["pair", cardVals[0]];
        }

        if (cards.length === 3 && uniqueVals.length === 1) {
            return ["triple", cardVals[0]];
        }

        if (cards.length === 4) {
            for (const val of Object.keys(counts)) {
                if (counts[val] === 3) {
                    return ["triple_one", parseInt(val)];
                }
            }
        }

        if (cards.length === 5) {
            for (const val of Object.keys(counts)) {
                if (counts[val] === 3) {
                    const otherVal = uniqueVals.find(v => v !== parseInt(val));
                    if (counts[otherVal] === 2) {
                        return ["triple_two", parseInt(val)];
                    }
                }
            }
        }

        if (cards.length === 6) {
            for (const val of Object.keys(counts)) {
                if (counts[val] === 4) {
                    return ["four_two", parseInt(val)];
                }
            }
        }

        const tripleVals = [];
        for (const [val, cnt] of Object.entries(counts)) {
            if (cnt >= 3 && parseInt(val) <= 11) {
                tripleVals.push(parseInt(val));
            }
        }

        if (tripleVals.length >= 2) {
            const sortedTriples = [...tripleVals].sort((a, b) => a - b);
            let currentStreak = [sortedTriples[0]];
            let longestStreak = [sortedTriples[0]];

            for (let i = 1; i < sortedTriples.length; i++) {
                if (sortedTriples[i] === sortedTriples[i - 1] + 1) {
                    currentStreak.push(sortedTriples[i]);
                } else {
                    if (currentStreak.length > longestStreak.length) {
                        longestStreak = [...currentStreak];
                    }
                    currentStreak = [sortedTriples[i]];
                }
            }

            if (currentStreak.length > longestStreak.length) {
                longestStreak = [...currentStreak];
            }

            const n = longestStreak.length;
            if (n >= 2) {
                const planeMin = Math.min(...longestStreak);
                const planeBaseCount = 3 * n;
                const remainingCount = cards.length - planeBaseCount;

                if (remainingCount === 0) {
                    return ["plane", planeMin, n];
                } else if (remainingCount === n) {
                    let valid = true;
                    for (const val of Object.keys(counts)) {
                        const v = parseInt(val);
                        if (longestStreak.includes(v)) {
                            if (counts[val] < 3) {
                                valid = false;
                                break;
                            }
                        } else {
                            if (counts[val] !== 1) {
                                valid = false;
                                break;
                            }
                        }
                    }
                    if (valid) {
                        return ["plane_single", planeMin, n];
                    }
                } else if (remainingCount === 2 * n) {
                    let valid = true;
                    let pairCount = 0;
                    for (const val of Object.keys(counts)) {
                        const v = parseInt(val);
                        if (longestStreak.includes(v)) {
                            if (counts[val] < 3) {
                                valid = false;
                                break;
                            }
                        } else {
                            if (counts[val] !== 2) {
                                valid = false;
                                break;
                            }
                            pairCount++;
                        }
                    }
                    if (valid && pairCount === n) {
                        return ["plane_pair", planeMin, n];
                    }
                }
            }
        }

        if (cards.length >= 5 && uniqueVals.length === cards.length) {
            let isStraight = true;
            const sortedUnique = [...uniqueVals].sort((a, b) => a - b);
            for (let i = 1; i < sortedUnique.length; i++) {
                if (sortedUnique[i] - sortedUnique[i - 1] !== 1) {
                    isStraight = false;
                    break;
                }
            }
            if (isStraight && Math.max(...sortedUnique) <= 11) {
                return ["straight", Math.min(...sortedUnique)];
            }
        }

        if (cards.length >= 6 && cards.length % 2 === 0) {
            let isDoubleStraight = true;
            const sortedUnique = [...uniqueVals].sort((a, b) => a - b);
            for (let i = 0; i < sortedUnique.length - 1; i++) {
                if (sortedUnique[i + 1] - sortedUnique[i] !== 1) {
                    isDoubleStraight = false;
                    break;
                }
            }
            if (isDoubleStraight && Math.max(...sortedUnique) <= 11) {
                for (const val of uniqueVals) {
                    if (counts[val] !== 2) {
                        isDoubleStraight = false;
                        break;
                    }
                }
                if (isDoubleStraight) {
                    return ["double_straight", Math.min(...sortedUnique)];
                }
            }
        }

        return null;
    }

    canPlay(cards, lastPlay) {
        if (!cards || cards.length === 0) {
            return false;
        }

        if (!lastPlay || !lastPlay.cards || lastPlay.cards.length === 0) {
            const cardType = this.getCardType(cards);
            return cardType !== null;
        }

        const currentTypeInfo = this.getCardType(cards);
        const lastTypeInfo = this.getCardType(lastPlay.cards);

        if (!currentTypeInfo) {
            return false;
        }

        let currentType, currentVal, currentCount;
        if (currentTypeInfo.length === 3) {
            [currentType, currentVal, currentCount] = currentTypeInfo;
        } else {
            [currentType, currentVal] = currentTypeInfo;
            currentCount = null;
        }

        let lastType, lastVal, lastCount;
        if (lastTypeInfo.length === 3) {
            [lastType, lastVal, lastCount] = lastTypeInfo;
        } else {
            [lastType, lastVal] = lastTypeInfo;
            lastCount = null;
        }

        if (currentType === "rocket") {
            return true;
        }

        if (currentType === "bomb") {
            if (lastType !== "bomb" && lastType !== "rocket") {
                return true;
            }
            if (lastType === "bomb" && currentVal > lastVal) {
                return true;
            }
        }

        if (currentType === lastType) {
            if (["plane", "plane_single", "plane_pair"].includes(currentType)) {
                return currentCount === lastCount && currentVal > lastVal;
            } else if (["straight", "double_straight"].includes(currentType)) {
                return cards.length === lastPlay.cards.length && currentVal > lastVal;
            } else {
                return currentVal > lastVal;
            }
        }

        return false;
    }

    checkWinner(playerId) {
        return this.hands[playerId] && this.hands[playerId].length === 0;
    }

    processAiTurn(playerId) {
        return new Promise((resolve) => {
            setTimeout(() => {
                if (this.useAdvancedAI && this.aiAgent) {
                    const state = this.getGameState(playerId);
                    const action = this.aiAgent.getAction(state);
                    resolve(action);
                } else {
                    const hand = [...(this.hands[playerId] || [])].sort((a, b) => this.cardValue(a) - this.cardValue(b));
                    
                    if (!this.lastPlay.cards || this.lastPlay.cards.length === 0) {
                        resolve(this.findBestStartPlay(hand));
                    } else {
                        resolve(this.findBestResponsePlay(hand, this.lastPlay.cards));
                    }
                }
            }, 800);
        });
    }

    findBestStartPlay(hand) {
        if (!hand || hand.length === 0) {
            return [];
        }

        const counts = {};
        for (const card of hand) {
            const key = card.includes('王') ? card : card.slice(0, -1);
            counts[key] = (counts[key] || 0) + 1;
        }

        const planes = this.findPlanes(hand);
        if (planes.length > 0) {
            planes.sort((a, b) => {
                if (a.length !== b.length) return a.length - b.length;
                return this.cardValue(a[0]) - this.cardValue(b[0]);
            });
            return planes[0];
        }

        const straight = this.findStraight(hand);
        if (straight) {
            return straight;
        }

        const doubleStraight = this.findDoubleStraight(hand);
        if (doubleStraight) {
            return doubleStraight;
        }

        const pairs = [];
        for (const [key, count] of Object.entries(counts)) {
            if (count >= 2) {
                const pairCards = hand.filter(c => 
                    (c.slice(0, -1) === key && !key.includes('王')) || c === key
                ).slice(0, 2);
                if (pairCards.length >= 2) {
                    pairs.push(pairCards);
                }
            }
        }
        if (pairs.length > 0) {
            pairs.sort((a, b) => this.cardValue(a[0]) - this.cardValue(b[0]));
            return pairs[0];
        }

        const triples = [];
        for (const [key, count] of Object.entries(counts)) {
            if (count >= 3 && !key.includes('王')) {
                const tripleCards = hand.filter(c => c.slice(0, -1) === key).slice(0, 3);
                if (tripleCards.length >= 3) {
                    triples.push(tripleCards);
                }
            }
        }
        if (triples.length > 0) {
            triples.sort((a, b) => this.cardValue(a[0]) - this.cardValue(b[0]));
            return triples[0];
        }

        return [hand[0]];
    }

    findBestResponsePlay(hand, lastPlayCards) {
        const lastTypeInfo = this.getCardType(lastPlayCards);
        if (!lastTypeInfo) {
            return [];
        }
        const lastType = lastTypeInfo[0];
        const lastVal = lastTypeInfo[1];

        const possiblePlays = [];

        if (lastType === "single") {
            for (const card of hand) {
                if (this.cardValue(card) > lastVal) {
                    possiblePlays.push([card]);
                }
            }
        }

        if (lastType === "pair") {
            const pairs = this.findPairs(hand);
            for (const p of pairs) {
                if (this.cardValue(p[0]) > lastVal) {
                    possiblePlays.push(p);
                }
            }
        }

        if (lastType === "triple") {
            const triples = this.findTriples(hand);
            for (const t of triples) {
                if (this.cardValue(t[0]) > lastVal) {
                    possiblePlays.push(t);
                }
            }
        }

        if (lastType === "triple_one") {
            const tripleOnes = this.findTripleOnes(hand);
            for (const to of tripleOnes) {
                const toTypeInfo = this.getCardType(to);
                if (toTypeInfo && toTypeInfo[1] > lastVal) {
                    possiblePlays.push(to);
                }
            }
        }

        if (lastType === "straight") {
            const straights = this.findAllStraights(hand);
            for (const s of straights) {
                const sTypeInfo = this.getCardType(s);
                if (sTypeInfo && s.length === lastPlayCards.length && sTypeInfo[1] > lastVal) {
                    possiblePlays.push(s);
                }
            }
        }

        if (lastType === "double_straight") {
            const doubleStraights = this.findAllDoubleStraights(hand);
            for (const ds of doubleStraights) {
                const dsTypeInfo = this.getCardType(ds);
                if (dsTypeInfo && ds.length === lastPlayCards.length && dsTypeInfo[1] > lastVal) {
                    possiblePlays.push(ds);
                }
            }
        }

        if (["plane", "plane_single", "plane_pair"].includes(lastType)) {
            const planes = this.findPlanes(hand);
            for (const p of planes) {
                const pTypeInfo = this.getCardType(p);
                if (pTypeInfo) {
                    const pType = pTypeInfo[0];
                    const pVal = pTypeInfo[1];
                    const pCount = pTypeInfo.length >= 3 ? pTypeInfo[2] : 0;
                    const lastCount = lastTypeInfo.length >= 3 ? lastTypeInfo[2] : 0;
                    if (pType === lastType && pCount === lastCount && pVal > lastVal) {
                        possiblePlays.push(p);
                    }
                }
            }
        }

        if (hand.includes('小王') && hand.includes('大王') && lastType !== "rocket") {
            possiblePlays.push(['小王', '大王']);
        }

        if (lastType !== "rocket") {
            const bombs = this.findBombs(hand);
            for (const b of bombs) {
                possiblePlays.push(b);
            }
        }

        if (possiblePlays.length > 0) {
            possiblePlays.sort((a, b) => {
                if (a.length !== b.length) return a.length - b.length;
                return this.cardValue(a[0]) - this.cardValue(b[0]);
            });
            return possiblePlays[0];
        }

        return [];
    }

    findPairs(hand) {
        const pairs = [];
        const seen = new Set();
        for (let i = 0; i < hand.length; i++) {
            if (seen.has(i)) continue;
            for (let j = i + 1; j < hand.length; j++) {
                if (seen.has(j)) continue;
                if (hand[i].slice(0, -1) === hand[j].slice(0, -1) && !hand[i].includes('王')) {
                    pairs.push([hand[i], hand[j]]);
                    seen.add(i);
                    seen.add(j);
                    break;
                }
            }
        }
        return pairs;
    }

    findTriples(hand) {
        const triples = [];
        const keys = new Set(hand.filter(c => !c.includes('王')).map(c => c.slice(0, -1)));
        for (const key of keys) {
            const cards = hand.filter(c => c.slice(0, -1) === key);
            if (cards.length >= 3) {
                triples.push(cards.slice(0, 3));
            }
        }
        return triples;
    }

    findTripleOnes(hand) {
        const tripleOnes = [];
        const triples = this.findTriples(hand);
        for (const t of triples) {
            const extraCards = hand.filter(c => !t.includes(c));
            for (const extra of extraCards) {
                tripleOnes.push([...t, extra]);
            }
        }
        return tripleOnes;
    }

    findBombs(hand) {
        const bombs = [];
        const keys = new Set(hand.filter(c => !c.includes('王')).map(c => c.slice(0, -1)));
        for (const key of keys) {
            const cards = hand.filter(c => c.slice(0, -1) === key);
            if (cards.length === 4) {
                bombs.push(cards);
            }
        }
        return bombs;
    }

    findStraight(hand) {
        const cardVals = [...new Set(hand.map(c => this.cardValue(c)))].sort((a, b) => a - b);
        const uniqueVals = cardVals.filter(v => v <= 11);

        let longestStraight = [];
        let currentStraight = [];

        for (const val of uniqueVals) {
            if (!currentStraight.length || val === currentStraight[currentStraight.length - 1] + 1) {
                currentStraight.push(val);
            } else {
                if (currentStraight.length >= 5 && currentStraight.length > longestStraight.length) {
                    longestStraight = [...currentStraight];
                }
                currentStraight = [val];
            }
        }

        if (currentStraight.length >= 5 && currentStraight.length > longestStraight.length) {
            longestStraight = [...currentStraight];
        }

        if (longestStraight.length > 0) {
            const result = [];
            for (const val of longestStraight) {
                for (const card of hand) {
                    if (this.cardValue(card) === val) {
                        result.push(card);
                        break;
                    }
                }
            }
            return result;
        }
        return null;
    }

    findAllStraights(hand) {
        const straights = [];
        const cardVals = [...new Set(hand.map(c => this.cardValue(c)))].sort((a, b) => a - b);
        const uniqueVals = cardVals.filter(v => v >= 3 && v <= 11);

        for (let length = 5; length <= Math.min(13, uniqueVals.length); length++) {
            for (let start = 0; start <= uniqueVals.length - length; start++) {
                const straightVals = uniqueVals.slice(start, start + length);
                let isValid = true;
                for (let i = 1; i < length; i++) {
                    if (straightVals[i] - straightVals[i - 1] !== 1) {
                        isValid = false;
                        break;
                    }
                }
                if (isValid) {
                    const straightCards = [];
                    for (const val of straightVals) {
                        for (const card of hand) {
                            if (this.cardValue(card) === val && !straightCards.includes(card)) {
                                straightCards.push(card);
                                break;
                            }
                        }
                    }
                    if (straightCards.length === length) {
                        straights.push(straightCards);
                    }
                }
            }
        }
        return straights;
    }

    findDoubleStraight(hand) {
        const counts = {};
        for (const card of hand) {
            const key = card.includes('王') ? card : card.slice(0, -1);
            counts[key] = (counts[key] || 0) + 1;
        }

        const pairVals = [];
        for (const [key, count] of Object.entries(counts)) {
            if (count >= 2 && !['2', '小王', '大王'].includes(key)) {
                for (const c of hand) {
                    if (c.slice(0, -1) === key || c === key) {
                        pairVals.push(this.cardValue(c));
                        break;
                    }
                }
            }
        }

        const uniquePairVals = [...new Set(pairVals)].sort((a, b) => a - b);

        let longestDs = [];
        let currentDs = [];

        for (const val of uniquePairVals) {
            if (!currentDs.length || val === currentDs[currentDs.length - 1] + 1) {
                currentDs.push(val);
            } else {
                if (currentDs.length >= 3 && currentDs.length > longestDs.length) {
                    longestDs = [...currentDs];
                }
                currentDs = [val];
            }
        }

        if (currentDs.length >= 3 && currentDs.length > longestDs.length) {
            longestDs = [...currentDs];
        }

        if (longestDs.length > 0) {
            const result = [];
            for (const val of longestDs) {
                let found = 0;
                for (const card of hand) {
                    if (this.cardValue(card) === val && found < 2) {
                        result.push(card);
                        found++;
                    }
                }
            }
            return result;
        }
        return null;
    }

    findAllDoubleStraights(hand) {
        const doubleStraights = [];
        const counts = {};
        for (const card of hand) {
            const key = card.includes('王') ? card : card.slice(0, -1);
            counts[key] = (counts[key] || 0) + 1;
        }

        const pairVals = [];
        for (const [key, count] of Object.entries(counts)) {
            if (count >= 2 && !['2', '小王', '大王'].includes(key)) {
                for (const c of hand) {
                    if (c.slice(0, -1) === key || c === key) {
                        pairVals.push(this.cardValue(c));
                        break;
                    }
                }
            }
        }

        const uniquePairVals = [...new Set(pairVals)].sort((a, b) => a - b);

        for (let length = 3; length <= Math.min(10, uniquePairVals.length); length++) {
            for (let start = 0; start <= uniquePairVals.length - length; start++) {
                const dsVals = uniquePairVals.slice(start, start + length);
                let isValid = true;
                for (let i = 1; i < length; i++) {
                    if (dsVals[i] - dsVals[i - 1] !== 1) {
                        isValid = false;
                        break;
                    }
                }
                if (isValid && Math.max(...dsVals) <= 11) {
                    const dsCards = [];
                    for (const val of dsVals) {
                        let found = 0;
                        for (const card of hand) {
                            if (this.cardValue(card) === val && !dsCards.includes(card) && found < 2) {
                                dsCards.push(card);
                                found++;
                            }
                        }
                    }
                    if (dsCards.length === length * 2) {
                        doubleStraights.push(dsCards);
                    }
                }
            }
        }
        return doubleStraights;
    }

    findPlanes(hand) {
        const planes = [];
        if (hand.length < 6) return planes;

        const cardGroups = {};
        for (const card of hand) {
            const val = this.cardValue(card);
            if (!cardGroups[val]) {
                cardGroups[val] = [];
            }
            cardGroups[val].push(card);
        }

        const tripleVals = [];
        for (const [val, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 3 && parseInt(val) <= 11) {
                tripleVals.push(parseInt(val));
            }
        }

        if (tripleVals.length < 2) return planes;

        const sortedTriples = [...tripleVals].sort((a, b) => a - b);
        const allPossiblePlanes = [];

        for (let startIdx = 0; startIdx < sortedTriples.length; startIdx++) {
            for (let endIdx = startIdx + 1; endIdx < sortedTriples.length; endIdx++) {
                const subSeq = sortedTriples.slice(startIdx, endIdx + 1);
                let isConsecutive = true;
                for (let i = 1; i < subSeq.length; i++) {
                    if (subSeq[i] !== subSeq[i - 1] + 1) {
                        isConsecutive = false;
                        break;
                    }
                }
                if (isConsecutive && subSeq.length >= 2) {
                    allPossiblePlanes.push(subSeq);
                }
            }
        }

        for (const planeSeq of allPossiblePlanes) {
            const n = planeSeq.length;
            const validPlaneCards = [];
            for (const val of planeSeq) {
                validPlaneCards.push(...cardGroups[val].slice(0, 3));
            }

            planes.push([...validPlaneCards]);

            const availableCards = [];
            for (const [val, cards] of Object.entries(cardGroups)) {
                const v = parseInt(val);
                if (!planeSeq.includes(v)) {
                    availableCards.push(...cards);
                } else {
                    availableCards.push(...cards.slice(3));
                }
            }

            if (availableCards.length >= n) {
                const used = new Set();
                const singleCards = [];
                for (const card of availableCards) {
                    if (singleCards.length === n) break;
                    if (!used.has(card)) {
                        singleCards.push(card);
                        used.add(card);
                    }
                }
                if (singleCards.length === n) {
                    planes.push([...validPlaneCards, ...singleCards]);
                }
            }
        }

        const uniquePlanes = [];
        const seen = new Set();
        for (const p of planes) {
            const key = [...p].sort((a, b) => this.cardValue(a) - this.cardValue(b)).join(',');
            if (!seen.has(key)) {
                seen.add(key);
                uniquePlanes.push(p);
            }
        }

        return uniquePlanes;
    }
}

module.exports = LandlordGame;
