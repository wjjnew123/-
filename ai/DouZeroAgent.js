class DouZeroAgent {
    constructor() {
        this.cardValues = {
            '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
            'J': 11, 'Q': 12, 'K': 13, 'A': 14, '2': 15, '小王': 16, '大王': 17
        };
        
        this.cardTypeWeights = {
            'rocket': 1000,
            'bomb': 500,
            'four_two': 400,
            'plane_pair': 350,
            'plane_single': 300,
            'plane': 250,
            'triple_two': 150,
            'triple_one': 120,
            'triple': 100,
            'double_straight': 80,
            'straight': 60,
            'pair': 20,
            'single': 5
        };
    }

    getAction(state) {
        const hand = state.hand;
        const lastPlay = state.lastPlay;
        const isLandlord = state.currentPlayer === state.landlord;
        
        if (!hand || hand.length === 0) {
            return [];
        }
        
        const handAnalysis = this.analyzeHand(hand);
        
        if (!lastPlay || !lastPlay.cards || lastPlay.cards.length === 0) {
            return this.decideFirstPlay(hand, handAnalysis, isLandlord);
        } else {
            return this.decideResponsePlay(hand, handAnalysis, lastPlay, isLandlord);
        }
    }

    getBid(state) {
        const hand = state.hand;
        const handStrength = this.evaluateHandStrength(hand);
        
        if (handStrength >= 0.7) {
            return 3;
        } else if (handStrength >= 0.5) {
            return Math.random() < 0.5 ? 2 : 3;
        } else if (handStrength >= 0.35) {
            return Math.random() < 0.5 ? 1 : 2;
        } else {
            return Math.random() < 0.5 ? 0 : 1;
        }
    }

    evaluateHandStrength(hand) {
        let score = 0;
        let totalWeight = 0;
        
        const cardCounts = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            cardCounts[key] = (cardCounts[key] || 0) + 1;
        }
        
        for (const [key, count] of Object.entries(cardCounts)) {
            if (key === '小王' || key === '大王') {
                continue;
            }
            
            if (count === 4) {
                score += this.cardTypeWeights['bomb'];
                totalWeight += this.cardTypeWeights['bomb'];
            } else if (count === 3) {
                score += this.cardTypeWeights['triple'];
                totalWeight += this.cardTypeWeights['triple'];
            } else if (count === 2) {
                score += this.cardTypeWeights['pair'];
                totalWeight += this.cardTypeWeights['pair'];
            } else {
                score += this.cardTypeWeights['single'];
                totalWeight += this.cardTypeWeights['single'];
            }
        }
        
        if (hand.includes('小王') && hand.includes('大王')) {
            score += this.cardTypeWeights['rocket'];
            totalWeight += this.cardTypeWeights['rocket'];
        }
        
        const twoCount = hand.filter(c => this._getCardKey(c) === '2').length;
        score += twoCount * 30;
        totalWeight += twoCount * 30;
        
        const aCount = hand.filter(c => this._getCardKey(c) === 'A').length;
        score += aCount * 15;
        totalWeight += aCount * 15;
        
        if (totalWeight === 0) {
            return 0.0;
        }
        
        return Math.min(1.0, score / totalWeight);
    }

    analyzeHand(hand) {
        const cardCounts = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            cardCounts[key] = (cardCounts[key] || 0) + 1;
        }
        
        const triples = [];
        const pairs = [];
        const singles = [];
        
        for (const [key, count] of Object.entries(cardCounts)) {
            if (count >= 3) {
                triples.push(...Array(Math.floor(count / 3)).fill(key));
                const remaining = count % 3;
                if (remaining === 2) {
                    pairs.push(key);
                } else if (remaining === 1) {
                    singles.push(key);
                }
            } else if (count === 2) {
                pairs.push(key);
            } else {
                singles.push(key);
            }
        }
        
        return {
            cardCounts,
            triples,
            pairs,
            singles,
            hasRocket: hand.includes('小王') && hand.includes('大王'),
            bombCount: Object.values(cardCounts).filter(c => c === 4).length,
            highCards: hand.filter(c => this._getCardValue(c) >= 14)
        };
    }

    decideFirstPlay(hand, analysis, isLandlord) {
        if (isLandlord) {
            return this._landlordFirstPlay(hand, analysis);
        } else {
            return this._farmerFirstPlay(hand, analysis);
        }
    }

    _landlordFirstPlay(hand, analysis) {
        if (analysis.bombCount >= 2 && analysis.hasRocket) {
            if (Math.random() < 0.3) {
                return this._findBomb(hand);
            }
        }
        
        const straight = this._findSmallestStraight(hand);
        if (straight) {
            return straight;
        }
        
        const doubleStraight = this._findSmallestDoubleStraight(hand);
        if (doubleStraight) {
            return doubleStraight;
        }
        
        const tripleOne = this._findSmallestTripleOne(hand);
        if (tripleOne) {
            return tripleOne;
        }
        
        const pair = this._findSmallestPair(hand);
        if (pair) {
            return pair;
        }
        
        return this._findSmallestSingle(hand);
    }

    _farmerFirstPlay(hand, analysis) {
        if (Math.random() < 0.4) {
            return [];
        }
        
        const single = this._findSmallestSingle(hand);
        if (single && this._getCardValue(single[0]) <= 8) {
            return single;
        }
        
        const pair = this._findSmallestPair(hand);
        if (pair && this._getCardValue(pair[0]) <= 10) {
            return pair;
        }
        
        return [];
    }

    decideResponsePlay(hand, analysis, lastPlay, isLandlord) {
        const lastCards = lastPlay.cards;
        if (!lastCards || lastCards.length === 0) {
            return [];
        }
        
        const [lastType, lastVal] = this._detectCardType(lastCards);
        
        if (!lastType) {
            return [];
        }
        
        const response = this._findResponse(hand, lastCards, lastType, lastVal, analysis);
        
        if (response) {
            const shouldPlay = this._shouldPlay(response, lastType, isLandlord);
            if (shouldPlay) {
                return response;
            }
        }
        
        return [];
    }

    _findResponse(hand, lastCards, lastType, lastVal, analysis) {
        if (analysis.hasRocket && lastType !== 'rocket') {
            return ['小王', '大王'];
        }
        
        if (lastType !== 'rocket') {
            const bomb = this._findBiggerBomb(hand, lastType, lastVal);
            if (bomb) {
                return bomb;
            }
        }
        
        return this._findSameTypeResponse(hand, lastCards, lastType, lastVal);
    }

    _findSameTypeResponse(hand, lastCards, lastType, lastVal) {
        switch (lastType) {
            case 'single':
                return this._findBiggerSingle(hand, lastVal);
            case 'pair':
                return this._findBiggerPair(hand, lastVal);
            case 'triple':
                return this._findBiggerTriple(hand, lastVal);
            case 'triple_one':
                return this._findBiggerTripleOne(hand, lastVal);
            case 'triple_two':
                return this._findBiggerTripleTwo(hand, lastVal);
            case 'straight':
                return this._findBiggerStraight(hand, lastVal, lastCards.length);
            case 'double_straight':
                return this._findBiggerDoubleStraight(hand, lastVal, lastCards.length);
            case 'plane':
                return this._findBiggerPlane(hand, lastVal, lastCards.length);
            case 'plane_single':
                return this._findBiggerPlaneSingle(hand, lastVal, lastCards.length);
            default:
                return null;
        }
    }

    _shouldPlay(response, lastType, isLandlord) {
        if (this._isBomb(response) || this._isRocket(response)) {
            if (isLandlord) {
                return Math.random() < 0.7;
            } else {
                return Math.random() < 0.4;
            }
        }
        
        return Math.random() < 0.65;
    }

    _detectCardType(cards) {
        if (cards.length === 2 && cards.includes('小王') && cards.includes('大王')) {
            return ['rocket', 0];
        }
        
        const values = cards.map(c => this._getCardValue(c));
        const uniqueValues = [...new Set(values)];
        
        if (cards.length === 4 && uniqueValues.length === 1) {
            return ['bomb', values[0]];
        }
        
        if (cards.length === 1) {
            return ['single', values[0]];
        }
        
        if (cards.length === 2 && uniqueValues.length === 1) {
            return ['pair', values[0]];
        }
        
        if (cards.length === 3 && uniqueValues.length === 1) {
            return ['triple', values[0]];
        }
        
        if (cards.length === 4) {
            const counts = {};
            for (const v of values) {
                counts[v] = (counts[v] || 0) + 1;
            }
            if (counts[3]) {
                const tripleVal = Object.keys(counts).find(k => counts[k] === 3);
                return ['triple_one', parseInt(tripleVal)];
            }
        }
        
        if (cards.length === 5) {
            const counts = {};
            for (const v of values) {
                counts[v] = (counts[v] || 0) + 1;
            }
            if (counts[3] && counts[2]) {
                const tripleVal = Object.keys(counts).find(k => counts[k] === 3);
                return ['triple_two', parseInt(tripleVal)];
            }
        }
        
        if (cards.length >= 5 && uniqueValues.length === cards.length) {
            const sortedVals = [...uniqueValues].sort((a, b) => a - b);
            const isStraight = sortedVals.every((v, i) => i === 0 || v === sortedVals[i - 1] + 1);
            if (isStraight && Math.max(...sortedVals) <= 14) {
                return ['straight', Math.min(...sortedVals)];
            }
        }
        
        if (cards.length >= 6 && cards.length % 2 === 0) {
            const counts = {};
            for (const v of values) {
                counts[v] = (counts[v] || 0) + 1;
            }
            if (Object.values(counts).every(c => c === 2)) {
                const sortedVals = [...Object.keys(counts)].map(Number).sort((a, b) => a - b);
                const isDoubleStraight = sortedVals.every((v, i) => i === 0 || v === sortedVals[i - 1] + 1);
                if (isDoubleStraight && Math.max(...sortedVals) <= 14) {
                    return ['double_straight', Math.min(...sortedVals)];
                }
            }
        }
        
        return [null, 0];
    }

    _getCardKey(card) {
        if (card === '小王' || card === '大王') {
            return card;
        }
        let key = card.slice(0, -1);
        if (key === 'T') {
            return '10';
        }
        return key;
    }

    _getCardValue(card) {
        if (this.cardValues[card]) {
            return this.cardValues[card];
        }
        const key = this._getCardKey(card);
        return this.cardValues[key] || 0;
    }

    _isRocket(cards) {
        return cards.length === 2 && cards.includes('小王') && cards.includes('大王');
    }

    _isBomb(cards) {
        if (cards.length !== 4) {
            return false;
        }
        const keys = cards.map(c => this._getCardKey(c));
        return new Set(keys).size === 1;
    }

    _findBomb(hand) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length === 4) {
                return cards;
            }
        }
        return null;
    }

    _findBiggerBomb(hand, lastType, lastVal) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const bombs = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length === 4) {
                const val = this._getCardValue(cards[0]);
                if (lastType !== 'bomb' && lastType !== 'rocket') {
                    bombs.push([val, cards]);
                } else if (lastType === 'bomb' && lastVal !== 0 && val > lastVal) {
                    bombs.push([val, cards]);
                }
            }
        }
        
        if (bombs.length > 0) {
            bombs.sort((a, b) => a[0] - b[0]);
            return bombs[0][1];
        }
        return null;
    }

    _findSmallestSingle(hand) {
        if (!hand || hand.length === 0) {
            return [];
        }
        const sortedHand = [...hand].sort((a, b) => this._getCardValue(a) - this._getCardValue(b));
        return [sortedHand[0]];
    }

    _findBiggerSingle(hand, minVal) {
        const candidates = hand.filter(c => this._getCardValue(c) > minVal);
        if (candidates.length > 0) {
            candidates.sort((a, b) => this._getCardValue(a) - this._getCardValue(b));
            return [candidates[0]];
        }
        return null;
    }

    _findSmallestPair(hand) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const pairs = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 2) {
                pairs.push([this._getCardValue(cards[0]), cards.slice(0, 2)]);
            }
        }
        
        if (pairs.length > 0) {
            pairs.sort((a, b) => a[0] - b[0]);
            return pairs[0][1];
        }
        return null;
    }

    _findBiggerPair(hand, minVal) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const pairs = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 2) {
                const val = this._getCardValue(cards[0]);
                if (val > minVal) {
                    pairs.push([val, cards.slice(0, 2)]);
                }
            }
        }
        
        if (pairs.length > 0) {
            pairs.sort((a, b) => a[0] - b[0]);
            return pairs[0][1];
        }
        return null;
    }

    _findSmallestTriple(hand) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const triples = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 3) {
                triples.push([this._getCardValue(cards[0]), cards.slice(0, 3)]);
            }
        }
        
        if (triples.length > 0) {
            triples.sort((a, b) => a[0] - b[0]);
            return triples[0][1];
        }
        return null;
    }

    _findBiggerTriple(hand, minVal) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const triples = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 3) {
                const val = this._getCardValue(cards[0]);
                if (val > minVal) {
                    triples.push([val, cards.slice(0, 3)]);
                }
            }
        }
        
        if (triples.length > 0) {
            triples.sort((a, b) => a[0] - b[0]);
            return triples[0][1];
        }
        return null;
    }

    _findSmallestTripleOne(hand) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length === 4) {
                return [...cards.slice(0, 3), cards[3]];
            }
        }
        
        const triples = [];
        const singles = [];
        
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 3) {
                triples.push([this._getCardValue(cards[0]), cards.slice(0, 3)]);
            } else if (cards.length === 1) {
                singles.push(cards[0]);
            }
        }
        
        if (triples.length > 0 && singles.length > 0) {
            triples.sort((a, b) => a[0] - b[0]);
            return [...triples[0][1], singles[0]];
        }
        return null;
    }

    _findBiggerTripleOne(hand, minVal) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length === 4) {
                const val = this._getCardValue(cards[0]);
                if (val > minVal) {
                    return [...cards.slice(0, 3), cards[3]];
                }
            }
        }
        
        const availableCards = {};
        for (const [key, cards] of Object.entries(cardGroups)) {
            const val = this._getCardValue(cards[0]);
            if (cards.length >= 3 && val > minVal) {
                availableCards[key] = cards;
            }
        }
        
        const singles = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (!availableCards[key]) {
                singles.push(...cards);
            }
        }
        
        for (const key of Object.keys(availableCards).sort()) {
            const val = this._getCardValue(availableCards[key][0]);
            if (val > minVal && singles.length > 0) {
                return [...availableCards[key].slice(0, 3), singles[0]];
            }
        }
        
        return null;
    }

    _findBiggerTripleTwo(hand, minVal) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length === 4) {
                const val = this._getCardValue(cards[0]);
                if (val > minVal) {
                    return [...cards.slice(0, 3), ...cards.slice(3)];
                }
            }
        }
        
        const availableTriples = {};
        for (const [key, cards] of Object.entries(cardGroups)) {
            const val = this._getCardValue(cards[0]);
            if (cards.length >= 3 && val > minVal) {
                availableTriples[key] = cards;
            }
        }
        
        const pairs = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (!availableTriples[key] && cards.length >= 2) {
                pairs.push(cards.slice(0, 2));
            }
        }
        
        for (const key of Object.keys(availableTriples).sort()) {
            const val = this._getCardValue(availableTriples[key][0]);
            if (val > minVal && pairs.length > 0) {
                return [...availableTriples[key].slice(0, 3), ...pairs[0]];
            }
        }
        
        return null;
    }

    _findSmallestStraight(hand, minLength = 5) {
        const values = [...new Set(hand.map(c => this._getCardValue(c)))].sort((a, b) => a - b);
        const filteredValues = values.filter(v => v <= 14);
        
        for (let start = 0; start <= filteredValues.length - minLength; start++) {
            for (let length = minLength; length <= Math.min(filteredValues.length - start, 10); length++) {
                const end = start + length;
                const subseq = filteredValues.slice(start, end);
                const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
                
                if (isConsecutive) {
                    const result = [];
                    for (const v of subseq) {
                        for (const card of hand) {
                            if (this._getCardValue(card) === v && !result.includes(card)) {
                                result.push(card);
                                break;
                            }
                        }
                    }
                    return result;
                }
            }
        }
        return null;
    }

    _findBiggerStraight(hand, minVal, length) {
        const values = [...new Set(hand.map(c => this._getCardValue(c)))].sort((a, b) => a - b);
        const filteredValues = values.filter(v => v >= 3 && v <= 14);
        
        if (filteredValues.length < length) {
            return null;
        }
        
        for (let start = 0; start <= filteredValues.length - length; start++) {
            const subseq = filteredValues.slice(start, start + length);
            const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
            
            if (isConsecutive && subseq[0] > minVal) {
                const result = [];
                for (const v of subseq) {
                    for (const card of hand) {
                        if (this._getCardValue(card) === v && !result.includes(card)) {
                            result.push(card);
                            break;
                        }
                    }
                }
                return result;
            }
        }
        return null;
    }

    _findSmallestDoubleStraight(hand, minPairs = 3) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const pairValues = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 2 && !['2', '小王', '大王'].includes(key)) {
                for (const c of hand) {
                    if (c.slice(0, -1) === key || c === key) {
                        pairValues.push(this._getCardValue(c));
                        break;
                    }
                }
            }
        }
        
        const uniquePairValues = [...new Set(pairValues)].sort((a, b) => a - b);
        
        for (let start = 0; start <= uniquePairValues.length - minPairs; start++) {
            for (let length = minPairs; length <= Math.min(uniquePairValues.length - start, 10); length++) {
                const end = start + length;
                const subseq = uniquePairValues.slice(start, end);
                const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
                
                if (isConsecutive) {
                    const result = [];
                    for (const v of subseq) {
                        for (const [key, cards] of Object.entries(cardGroups)) {
                            if (this._getCardValue(key) === v && cards.length >= 2) {
                                result.push(...cards.slice(0, 2));
                                break;
                            }
                        }
                    }
                    return result;
                }
            }
        }
        return null;
    }

    _findBiggerDoubleStraight(hand, minVal, length) {
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const pairValues = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 2 && !['2', '小王', '大王'].includes(key)) {
                for (const c of hand) {
                    if (c.slice(0, -1) === key || c === key) {
                        pairValues.push(this._getCardValue(c));
                        break;
                    }
                }
            }
        }
        
        const uniquePairValues = [...new Set(pairValues)].sort((a, b) => a - b);
        const pairCountNeeded = length / 2;
        
        if (uniquePairValues.length < pairCountNeeded) {
            return null;
        }
        
        for (let start = 0; start <= uniquePairValues.length - pairCountNeeded; start++) {
            const subseq = uniquePairValues.slice(start, start + pairCountNeeded);
            const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
            
            if (isConsecutive && subseq[0] > minVal) {
                const result = [];
                for (const v of subseq) {
                    for (const [key, cards] of Object.entries(cardGroups)) {
                        if (this._getCardValue(key) === v && cards.length >= 2) {
                            result.push(...cards.slice(0, 2));
                            break;
                        }
                    }
                }
                return result;
            }
        }
        return null;
    }

    _findBiggerPlane(hand, minVal, length) {
        const planeCount = length / 3;
        
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const tripleValues = [];
        for (const [key, cards] of Object.entries(cardGroups)) {
            if (cards.length >= 3) {
                tripleValues.push(this._getCardValue(key));
            }
        }
        
        const filteredTripleValues = tripleValues.filter(v => v >= 3 && v <= 14);
        
        if (filteredTripleValues.length < planeCount) {
            return null;
        }
        
        for (let start = 0; start <= filteredTripleValues.length - planeCount; start++) {
            const subseq = filteredTripleValues.slice(start, start + planeCount);
            const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
            
            if (isConsecutive && subseq[0] > minVal) {
                const result = [];
                for (const v of subseq) {
                    for (const [key, cards] of Object.entries(cardGroups)) {
                        if (this._getCardValue(key) === v && cards.length >= 3) {
                            result.push(...cards.slice(0, 3));
                            break;
                        }
                    }
                }
                return result;
            }
        }
        return null;
    }

    _findBiggerPlaneSingle(hand, minVal, length) {
        const planeCount = length / 4;
        
        const cardGroups = {};
        for (const card of hand) {
            const key = this._getCardKey(card);
            if (!cardGroups[key]) {
                cardGroups[key] = [];
            }
            cardGroups[key].push(card);
        }
        
        const tripleValues = [...new Set(
            Object.entries(cardGroups)
                .filter(([k, v]) => v.length >= 3 && this._getCardValue(k) <= 14 && this._getCardValue(k) > minVal)
                .map(([k]) => this._getCardValue(k))
        )].sort((a, b) => a - b);
        
        const singleCards = hand.filter(c => cardGroups[this._getCardKey(c)].length === 1);
        
        for (let start = 0; start <= tripleValues.length - planeCount; start++) {
            const subseq = tripleValues.slice(start, start + planeCount);
            const isConsecutive = subseq.every((v, i) => i === 0 || v === subseq[i - 1] + 1);
            
            if (isConsecutive) {
                const result = [];
                const usedKeys = new Set();
                
                for (const v of subseq) {
                    for (const [key, cards] of Object.entries(cardGroups)) {
                        if (this._getCardValue(key) === v && cards.length >= 3) {
                            result.push(...cards.slice(0, 3));
                            usedKeys.add(key);
                            break;
                        }
                    }
                }
                
                let added = 0;
                for (const card of singleCards) {
                    if (added >= planeCount) break;
                    if (!usedKeys.has(this._getCardKey(card))) {
                        result.push(card);
                        added++;
                    }
                }
                
                if (added === planeCount) {
                    return result;
                }
            }
        }
        return null;
    }
}

module.exports = DouZeroAgent;
