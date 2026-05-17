const LandlordGame = require('./LandlordGame');

class GameServer {
    constructor(io) {
        this.io = io;
        this.game = new LandlordGame();
        this.playerIdCounter = 0;
        this.aiIdCounter = 0;
        this.socketMap = new Map();
        
        this.game.setAiAgent("douzero");
        
        this.setupEventHandlers();
    }

    setupEventHandlers() {
        this.io.on('connection', (socket) => {
            console.log(`新连接: ${socket.id}`);
            
            socket.on('join', (data) => {
                this.handleJoin(socket, data);
            });
            
            socket.on('request_start', () => {
                this.handleRequestStart(socket);
            });
            
            socket.on('bid', (data) => {
                this.handleBid(socket, data);
            });
            
            socket.on('play', (data) => {
                this.handlePlay(socket, data);
            });
            
            socket.on('pass', () => {
                this.handlePass(socket);
            });
            
            socket.on('request_reset_score', (data) => {
                this.handleResetScore(socket, data);
            });
            
            socket.on('disconnect', () => {
                this.handleDisconnect(socket);
            });
        });
    }

    handleJoin(socket, data) {
        const name = data.name || `玩家${Math.floor(Math.random() * 9000) + 1000}`;
        
        if (this.game.gameState !== "waiting") {
            socket.emit('error', { message: "游戏已开始，无法加入，请等待下一局" });
            return;
        }
        
        const realPlayers = this.game.players.filter(p => !p.isAi);
        if (realPlayers.length >= 3) {
            socket.emit('error', { message: "服务器已满，请稍后再试" });
            return;
        }
        
        this.playerIdCounter++;
        const playerId = `player_${this.playerIdCounter}`;
        
        this.game.players.push({
            socket,
            address: socket.id,
            isAi: false,
            playerId,
            name
        });
        
        this.socketMap.set(socket.id, playerId);
        
        if (!this.game.totalScores[playerId]) {
            this.game.totalScores[playerId] = 5000;
        }
        if (!this.game.roundScores[playerId]) {
            this.game.roundScores[playerId] = 0;
        }
        
        console.log(`玩家加入: ${name} (ID: ${playerId})`);
        
        this.checkAndStartAi();
        
        const playersToSend = this.game.players.map(p => ({
            id: p.playerId,
            name: p.name,
            isAi: p.isAi,
            handCount: "?",
            totalScore: this.game.totalScores[p.playerId] || 5000,
            roundScore: this.game.roundScores[p.playerId] || 0
        }));
        
        socket.emit('connected', {
            playerId,
            name,
            players: playersToSend
        });
        
        this.notifyAll({
            type: 'players_updated',
            players: this.getPlayersInfo()
        });
    }

    checkAndStartAi() {
        const realPlayers = this.game.players.filter(p => !p.isAi);
        const realCount = realPlayers.length;
        const aiPlayers = this.game.players.filter(p => p.isAi);
        const currentAiCount = aiPlayers.length;
        
        console.log(`当前真实玩家数: ${realCount}，当前AI数: ${currentAiCount}`);
        
        if (realCount > 3) {
            const removeCount = realCount - 3;
            for (let i = 0; i < removeCount; i++) {
                for (let j = this.game.players.length - 1; j >= 0; j--) {
                    if (!this.game.players[j].isAi) {
                        const removed = this.game.players.splice(j, 1)[0];
                        console.log(`移除人工玩家: ${removed.name}`);
                        break;
                    }
                }
            }
        }
        
        if (realCount < 1) {
            console.log("警告：没有人工玩家，无法开始游戏，等待人工玩家加入...");
            if (currentAiCount > 0) {
                this.game.players = [];
                console.log("已清除所有AI，等待人工玩家加入");
            }
            return;
        }
        
        const aiNeeded = Math.min(2, 3 - realCount);
        
        if (currentAiCount > aiNeeded) {
            const removeCount = currentAiCount - aiNeeded;
            for (let i = 0; i < removeCount; i++) {
                for (let j = this.game.players.length - 1; j >= 0; j--) {
                    if (this.game.players[j].isAi) {
                        const removed = this.game.players.splice(j, 1)[0];
                        console.log(`移除AI: ${removed.name}`);
                        break;
                    }
                }
            }
        } else if (currentAiCount < aiNeeded) {
            const addCount = aiNeeded - currentAiCount;
            for (let i = 0; i < addCount; i++) {
                this.aiIdCounter++;
                const aiId = `ai_${this.aiIdCounter}`;
                const aiName = `AI玩家${currentAiCount + i + 1}`;
                
                this.game.players.push({
                    socket: null,
                    address: ["AI", 0],
                    isAi: true,
                    playerId: aiId,
                    name: aiName
                });
                
                if (!this.game.totalScores[aiId]) {
                    this.game.totalScores[aiId] = 5000;
                }
                if (!this.game.roundScores[aiId]) {
                    this.game.roundScores[aiId] = 0;
                }
                
                console.log(`AI加入: ${aiName} (ID: ${aiId})`);
            }
        }
        
        console.log(`最终玩家列表: ${this.game.players.map(p => `${p.name} (${p.isAi ? 'AI' : 'Real'})`).join(', ')}`);
    }

    getPlayersInfo() {
        return this.game.players.map(p => ({
            id: p.playerId,
            name: p.name,
            isAi: p.isAi,
            handCount: this.game.gameState === "playing" ? 
                (this.game.hands[p.playerId] ? this.game.hands[p.playerId].length : "?") : "?",
            totalScore: this.game.totalScores[p.playerId] || 5000,
            roundScore: this.game.roundScores[p.playerId] || 0,
            isLandlord: p.playerId === this.game.landlord
        }));
    }

    handleRequestStart(socket) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        if (this.game.gameState !== "waiting") {
            return;
        }
        
        this.game.startConfirmations.add(playerId);
        
        for (const p of this.game.players) {
            if (p.isAi) {
                this.game.startConfirmations.add(p.playerId);
            }
        }
        
        const realPlayers = this.game.players.filter(p => !p.isAi);
        const confirmedReal = realPlayers.filter(p => this.game.startConfirmations.has(p.playerId));
        
        console.log(`handle_request_start: gameState=${this.game.gameState}, playerId=${playerId}`);
        console.log(`real_players=${realPlayers.length}, confirmed_real=${confirmedReal.length}`);
        
        this.notifyAll({
            type: 'start_confirmation',
            playerId,
            confirmedCount: confirmedReal.length,
            totalRealPlayers: realPlayers.length,
            aiCount: this.game.players.filter(p => p.isAi).length
        });
        
        if (confirmedReal.length === realPlayers.length) {
            console.log("所有玩家已确认，开始游戏！");
            this.game.startConfirmations.clear();
            this.startGame();
        }
    }

    startGame() {
        this.game.gameState = "dealing";
        this.game.dealCards();
        
        for (const playerId of Object.keys(this.game.roundScores)) {
            this.game.roundScores[playerId] = 0;
        }
        
        const gameInfo = {
            type: 'game_start',
            players: this.getPlayersInfo(),
            playerOrder: this.game.playerOrder,
            currentTurn: this.game.playerOrder[0],
            bottomCount: 3
        };
        
        for (const p of this.game.players) {
            if (!p.isAi && p.socket) {
                const playerInfo = { ...gameInfo };
                playerInfo.myHand = this.game.hands[p.playerId] || [];
                p.socket.emit('game_start', playerInfo);
            }
        }
        
        this.game.gameState = "bidding";
        this.game.currentTurn = this.game.playerOrder[0];
        
        this.notifyAll({
            type: 'bidding_start',
            currentTurn: this.game.currentTurn
        });
        
        if (this.isCurrentPlayerAi()) {
            this.triggerAiBid();
        }
    }

    handleBid(socket, data) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        if (this.game.gameState !== "bidding" || this.game.currentTurn !== playerId) {
            return;
        }
        
        const score = data.score;
        this.game.bids[playerId] = score;
        if (score > this.game.currentBid) {
            this.game.currentBid = score;
        }
        
        this.notifyAll({
            type: 'bid_result',
            playerId,
            score
        });
        
        const remaining = this.game.playerOrder.filter(p => this.game.bids[p] === 0);
        const allBid = Object.values(this.game.bids).every(s => s > 0);
        
        if (!remaining.length || allBid || this.game.currentBid === 3) {
            let highestBidder = Object.entries(this.game.bids).reduce((max, [id, s]) => 
                s > (this.game.bids[max] || 0) ? id : max, this.game.playerOrder[0]);
            
            if (this.game.bids[highestBidder] === 0) {
                highestBidder = this.game.playerOrder[0];
            }
            
            this.game.landlord = highestBidder;
            
            if (this.game.hands[highestBidder]) {
                this.game.hands[highestBidder].push(...this.game.bottomCards);
                this.game.hands[highestBidder].sort((a, b) => this.game.cardValue(a) - this.game.cardValue(b));
            }
            
            this.game.gameState = "playing";
            const idx = this.game.playerOrder.indexOf(highestBidder);
            this.game.playerOrder = [...this.game.playerOrder.slice(idx), ...this.game.playerOrder.slice(0, idx)];
            this.game.currentTurn = this.game.playerOrder[0];
            
            this.notifyAll({
                type: 'landlord_selected',
                landlordId: highestBidder,
                bottomCards: this.game.bottomCards,
                landlordHandCount: this.game.hands[highestBidder] ? this.game.hands[highestBidder].length : 0,
                playerOrder: this.game.playerOrder
            });
            
            this.notifyAll({
                type: 'play_start',
                currentTurn: this.game.currentTurn,
                mustPlay: true
            });
            
            if (this.isCurrentPlayerAi()) {
                this.triggerAiTurn();
            }
        } else {
            const currentIdx = this.game.playerOrder.indexOf(playerId);
            const nextIdx = (currentIdx + 1) % this.game.playerOrder.length;
            this.game.currentTurn = this.game.playerOrder[nextIdx];
            
            this.notifyAll({
                type: 'next_bidder',
                currentTurn: this.game.currentTurn
            });
            
            if (this.isCurrentPlayerAi()) {
                this.triggerAiBid();
            }
        }
    }

    handlePlay(socket, data) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        console.log(`handle_play: playerId=${playerId}, cards=${data.cards}`);
        
        if (this.game.gameState !== "playing" || this.game.currentTurn !== playerId) {
            console.log(`handle_play: 状态不匹配 gameState=${this.game.gameState}, currentTurn=${this.game.currentTurn}`);
            return;
        }
        
        const cards = data.cards;
        
        if (this.game.canPlay(cards, this.game.lastPlay)) {
            console.log("handle_play: 出牌验证通过");
            
            if (this.game.hands[playerId]) {
                for (const card of cards) {
                    const idx = this.game.hands[playerId].indexOf(card);
                    if (idx > -1) {
                        this.game.hands[playerId].splice(idx, 1);
                    }
                }
            }
            
            const typeInfo = this.game.getCardType(cards);
            const cardType = typeInfo ? typeInfo[0] : null;
            
            if (cardType === "bomb") {
                this.game.bombCount++;
                console.log(`handle_play: 检测到炸弹，炸弹计数 = ${this.game.bombCount}`);
            } else if (cardType === "rocket") {
                this.game.rocketCount++;
                console.log(`handle_play: 检测到火箭，火箭计数 = ${this.game.rocketCount}`);
            }
            
            this.game.lastPlay = { playerId, cards };
            this.game.lastPlayType = cardType;
            console.log(`[DEBUG] 出牌成功，重置 passCount 从 ${this.game.passCount} 到 0`);
            this.game.passCount = 0;
            
            const remainingCards = this.game.hands[playerId] ? this.game.hands[playerId].length : 0;
            
            this.notifyAll({
                type: 'play_result',
                playerId,
                cards,
                handCount: remainingCards,
                cardType
            });
            
            console.log(`[DEBUG] 出牌后 - 玩家: ${playerId}, 剩余手牌: ${remainingCards}, gameState: ${this.game.gameState}`);
            
            const isWinner = this.game.checkWinner(playerId);
            console.log(`[DEBUG] checkWinner 结果: ${isWinner}`);
            
            if (isWinner) {
                console.log(`[DEBUG] 玩家 ${playerId} 获胜，调用 endGame`);
                this.endGame(playerId);
                return;
            }
            
            this.nextPlayerTurn();
        } else {
            console.log("handle_play: 出牌验证失败");
            socket.emit('play_error', {
                message: "选择的牌不符合规则，必须大于上家的牌或选择正确的牌型"
            });
        }
    }

    handlePass(socket) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        console.log(`[DEBUG] handlePass - playerId: ${playerId}, currentTurn: ${this.game.currentTurn}, gameState: ${this.game.gameState}`);
        
        if (this.game.gameState !== "playing" || this.game.currentTurn !== playerId) {
            console.log(`[DEBUG] handlePass - 状态不匹配，忽略过牌请求`);
            return;
        }
        
        this.game.passCount++;
        console.log(`[DEBUG] handlePass - passCount 增加到: ${this.game.passCount}`);
        
        this.notifyAll({
            type: 'pass',
            playerId
        });
        
        if (this.game.passCount >= 2 && this.game.lastPlay.playerId !== null) {
            console.log(`[DEBUG] 过牌检查 - passCount: ${this.game.passCount}, lastPlay.playerId: ${this.game.lastPlay.playerId}, currentTurn: ${this.game.currentTurn}`);
            console.log(`[DEBUG] 玩家顺序: ${this.game.playerOrder.join(', ')}`);
            
            this.game.passCount = 0;
            const lastPlayer = this.game.lastPlay.playerId;
            this.game.currentTurn = lastPlayer;
            this.game.lastPlay = { playerId: null, cards: [] };
            this.game.lastPlayType = null;

            console.log(`[DEBUG] 重置后 currentTurn: ${this.game.currentTurn}`);
            
            this.notifyAll({
                type: 'next_player',
                currentTurn: this.game.currentTurn,
                mustPlay: true
            });

            if (this.isCurrentPlayerAi()) {
                this.triggerAiTurn();
            }
        } else {
            this.nextPlayerTurn();
        }
    }

    handleResetScore(socket, data) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        if (data.confirm) {
            this.game.resetConfirmations.add(playerId);
            
            const realPlayers = this.game.players.filter(p => !p.isAi);
            const confirmedReal = realPlayers.filter(p => this.game.resetConfirmations.has(p.playerId));
            
            if (confirmedReal.length === realPlayers.length) {
                for (const p of this.game.players) {
                    this.game.totalScores[p.playerId] = 5000;
                    this.game.roundScores[p.playerId] = 0;
                }
                
                this.game.resetConfirmations.clear();
                
                this.notifyAll({
                    type: 'score_reset',
                    players: this.getPlayersInfo()
                });
            } else {
                this.notifyAll({
                    type: 'reset_score_confirmation_required',
                    requesterId: playerId,
                    confirmedCount: confirmedReal.length,
                    totalRealPlayers: realPlayers.length
                });
            }
        }
    }

    handleDisconnect(socket) {
        const playerId = this.socketMap.get(socket.id);
        if (!playerId) return;
        
        console.log(`玩家已断开: ${playerId}`);
        
        const idx = this.game.players.findIndex(p => p.playerId === playerId);
        if (idx > -1) {
            this.game.players.splice(idx, 1);
        }
        
        this.socketMap.delete(socket.id);
        
        const realPlayers = this.game.players.filter(p => !p.isAi);
        
        if (realPlayers.length === 0) {
            console.log("警告：没有人工玩家，无法开始游戏，等待人工玩家加入...");
            this.game.players = [];
            this.game.gameState = "waiting";
            console.log("已清除所有AI，等待人工玩家加入");
        }
        
        this.notifyAll({
            type: 'player_left',
            playerId,
            message: "玩家已离开，游戏将重置"
        });
        
        if (this.game.gameState !== "waiting") {
            this.game.gameState = "waiting";
            this.game.players = this.game.players.filter(p => !p.isAi);
        }
    }

    nextPlayerTurn() {
        const currentIdx = this.game.playerOrder.indexOf(this.game.currentTurn);
        const nextIdx = (currentIdx + 1) % this.game.playerOrder.length;
        this.game.currentTurn = this.game.playerOrder[nextIdx];
        
        const mustPlay = !this.game.lastPlay.cards || this.game.lastPlay.cards.length === 0;
        
        this.notifyAll({
            type: 'next_player',
            currentTurn: this.game.currentTurn,
            mustPlay
        });
        
        if (this.isCurrentPlayerAi()) {
            this.triggerAiTurn();
        }
    }

    isCurrentPlayerAi() {
        const player = this.game.players.find(p => p.playerId === this.game.currentTurn);
        return player ? player.isAi : false;
    }

    triggerAiBid() {
        setTimeout(async () => {
            if (this.game.gameState !== "bidding" || !this.isCurrentPlayerAi()) {
                return;
            }
            
            let bid = 0;
            if (this.game.useAdvancedAI && this.game.aiAgent) {
                const state = this.game.getGameState(this.game.currentTurn);
                bid = this.game.aiAgent.getBid(state);
            } else {
                bid = Math.random() < 0.3 ? Math.floor(Math.random() * 3) + 1 : 0;
            }
            
            this.game.bids[this.game.currentTurn] = bid;
            if (bid > this.game.currentBid) {
                this.game.currentBid = bid;
            }
            
            this.notifyAll({
                type: 'bid_result',
                playerId: this.game.currentTurn,
                score: bid
            });
            
            const remaining = this.game.playerOrder.filter(p => this.game.bids[p] === 0);
            const allBid = Object.values(this.game.bids).every(s => s > 0);
            
            if (!remaining.length || allBid || this.game.currentBid === 3) {
                let highestBidder = Object.entries(this.game.bids).reduce((max, [id, s]) => 
                    s > (this.game.bids[max] || 0) ? id : max, this.game.playerOrder[0]);
                
                if (this.game.bids[highestBidder] === 0) {
                    highestBidder = this.game.playerOrder[0];
                }
                
                this.game.landlord = highestBidder;
                
                if (this.game.hands[highestBidder]) {
                    this.game.hands[highestBidder].push(...this.game.bottomCards);
                    this.game.hands[highestBidder].sort((a, b) => this.game.cardValue(a) - this.game.cardValue(b));
                }
                
                this.notifyAll({
                    type: 'landlord_selected',
                    landlordId: highestBidder,
                    bottomCards: this.game.bottomCards,
                    landlordHandCount: this.game.hands[highestBidder] ? this.game.hands[highestBidder].length : 0
                });
                
                this.game.gameState = "playing";
                const idx = this.game.playerOrder.indexOf(highestBidder);
                this.game.playerOrder = [...this.game.playerOrder.slice(idx), ...this.game.playerOrder.slice(0, idx)];
                this.game.currentTurn = this.game.playerOrder[0];
                
                this.notifyAll({
                    type: 'play_start',
                    currentTurn: this.game.currentTurn,
                    mustPlay: true
                });
                
                if (this.isCurrentPlayerAi()) {
                    this.triggerAiTurn();
                }
            } else {
                const currentIdx = this.game.playerOrder.indexOf(this.game.currentTurn);
                const nextIdx = (currentIdx + 1) % this.game.playerOrder.length;
                this.game.currentTurn = this.game.playerOrder[nextIdx];
                
                this.notifyAll({
                    type: 'next_bidder',
                    currentTurn: this.game.currentTurn
                });
                
                if (this.isCurrentPlayerAi()) {
                    this.triggerAiTurn();
                }
            }
        }, 1000);
    }

    triggerAiTurn() {
        setTimeout(async () => {
            if (this.game.gameState !== "playing" || !this.isCurrentPlayerAi()) {
                return;
            }
            
            const mustPlay = !this.game.lastPlay.cards || this.game.lastPlay.cards.length === 0;
            let action = await this.game.processAiTurn(this.game.currentTurn);
            
            if (mustPlay && (!action || action.length === 0)) {
                const hand = this.game.hands[this.game.currentTurn];
                if (hand && hand.length > 0) {
                    const sortedHand = [...hand].sort((a, b) => this.game.cardValue(a) - this.game.cardValue(b));
                    action = [sortedHand[0]];
                }
            }
            
            if (action && action.length > 0) {
                this.handleAiPlay(action);
            } else {
                this.handleAiPass();
            }
        }, 800);
    }

    handleAiPlay(cards) {
        const playerId = this.game.currentTurn;
        
        if (this.game.canPlay(cards, this.game.lastPlay)) {
            if (this.game.hands[playerId]) {
                for (const card of cards) {
                    const idx = this.game.hands[playerId].indexOf(card);
                    if (idx > -1) {
                        this.game.hands[playerId].splice(idx, 1);
                    }
                }
            }
            
            const typeInfo = this.game.getCardType(cards);
            const cardType = typeInfo ? typeInfo[0] : null;
            
            if (cardType === "bomb") {
                this.game.bombCount++;
            } else if (cardType === "rocket") {
                this.game.rocketCount++;
            }
            
            this.game.lastPlay = { playerId, cards };
            this.game.lastPlayType = cardType;
            console.log(`[DEBUG] 出牌成功，重置 passCount 从 ${this.game.passCount} 到 0`);
            this.game.passCount = 0;
            
            const remainingCards = this.game.hands[playerId] ? this.game.hands[playerId].length : 0;
            
            this.notifyAll({
                type: 'play_result',
                playerId,
                cards,
                handCount: remainingCards,
                cardType
            });
            
            console.log(`[DEBUG] 出牌后 - 玩家: ${playerId}, 剩余手牌: ${remainingCards}, gameState: ${this.game.gameState}`);
            
            const isWinner = this.game.checkWinner(playerId);
            console.log(`[DEBUG] checkWinner 结果: ${isWinner}`);
            
            if (isWinner) {
                console.log(`[DEBUG] 玩家 ${playerId} 获胜，调用 endGame`);
                this.endGame(playerId);
                return;
            }
            
            this.nextPlayerTurn();
        } else {
            this.handleAiPass();
        }
    }

    handleAiPass() {
        const playerId = this.game.currentTurn;
        
        this.game.passCount++;
        
        this.notifyAll({
            type: 'pass',
            playerId
        });

        if (this.game.passCount >= 2 && this.game.lastPlay.playerId !== null) {
            console.log(`AI pass后所有玩家都过牌，轮到 ${this.game.lastPlay.playerId} 继续`);
            this.game.passCount = 0;
            const lastPlayer = this.game.lastPlay.playerId;
            this.game.currentTurn = lastPlayer;
            this.game.lastPlay = { playerId: null, cards: [] };
            this.game.lastPlayType = null;

            this.notifyAll({
                type: 'next_player',
                currentTurn: this.game.currentTurn,
                mustPlay: true
            });

            if (this.isCurrentPlayerAi()) {
                this.triggerAiTurn();
            }
        } else {
            this.nextPlayerTurn();
        }
    }

    endGame(winnerId) {
        const isLandlordWin = winnerId === this.game.landlord;
        const baseScore = 10;
        const bidMultiple = this.game.currentBid || 1;
        const bombMultiple = Math.pow(2, this.game.bombCount);
        const rocketMultiple = Math.pow(2, this.game.rocketCount);
        const totalMultiplier = bidMultiple * bombMultiple * rocketMultiple;
        
        const landlordScore = baseScore * totalMultiplier;
        
        for (const p of this.game.players) {
            if (p.playerId === winnerId) {
                if (isLandlordWin) {
                    this.game.roundScores[p.playerId] = landlordScore;
                } else {
                    this.game.roundScores[p.playerId] = landlordScore / 2;
                }
            } else {
                if (p.playerId === this.game.landlord) {
                    this.game.roundScores[p.playerId] = -landlordScore;
                } else {
                    if (!isLandlordWin) {
                        this.game.roundScores[p.playerId] = landlordScore / 2;
                    } else {
                        this.game.roundScores[p.playerId] = -landlordScore / 2;
                    }
                }
            }
            
            this.game.totalScores[p.playerId] += this.game.roundScores[p.playerId];
        }
        
        const winner = this.game.players.find(p => p.playerId === winnerId);
        const winnerName = winner ? winner.name : "未知";
        
        this.notifyAll({
            type: 'game_end',
            winnerId,
            winnerName,
            isLandlordWin,
            baseScore,
            bidMultiple,
            bombCount: this.game.bombCount,
            rocketCount: this.game.rocketCount,
            totalMultiplier,
            players: this.getPlayersInfo(),
            result: isLandlordWin ? "地主" : "农民"
        });

        console.log(`游戏结束，获胜者: ${winnerName}, 设置游戏状态为 waiting`);
        this.game.gameState = "waiting";
        this.game.startConfirmations.clear();
        console.log(`当前游戏状态: ${this.game.gameState}`);
    }

    notifyAll(data) {
        this.io.emit(data.type, data);
    }
}

module.exports = { GameServer };
