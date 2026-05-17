class LandlordGame {
    constructor() {
        this.socket = null;
        this.playerId = null;
        this.playerName = '';
        this.gameState = 'disconnected';
        this.currentHand = [];
        this.playersInfo = {};
        this.landlordId = null;
        this.bottomCards = [];
        this.lastPlay = null;
        this.bombCount = 0;
        this.rocketCount = 0;
        this.playerOrder = [];
        
        this.selectedCards = [];
        this.cardButtons = [];
        
        this.turnTimer = null;
        this.turnTimeLeft = 0;
        this.turnTimeout = 20;
        this.currentMustPlay = false;
        
        this.initUI();
        this.setupEventListeners();
        this.getLocalIP();
    }

    initUI() {
        this.statusElement = document.getElementById('status');
        this.timerElement = document.getElementById('timer');
        this.playersTable = document.getElementById('players-table').querySelector('tbody');
        this.handCardsContainer = document.getElementById('hand-cards');
        this.playedArea = document.getElementById('played-area');
        this.bottomCardsContainer = document.getElementById('bottom-cards');
        this.landlordInfoElement = document.getElementById('landlord-info');
        
        this.downstreamInfo = document.getElementById('downstream-info');
        this.selfInfo = document.getElementById('self-info');
        this.upstreamInfo = document.getElementById('upstream-info');
        
        this.bidBtn = document.getElementById('bid-btn');
        this.playBtn = document.getElementById('play-btn');
        this.passBtn = document.getElementById('pass-btn');
        this.startBtn = document.getElementById('start-btn');
        this.resetScoreBtn = document.getElementById('reset-score-btn');
        
        this.connectDialog = document.getElementById('connect-dialog');
        this.connectBtn = document.getElementById('connect-btn');
        this.serverHostInput = document.getElementById('server-host');
        this.serverPortInput = document.getElementById('server-port');
        this.playerNameInput = document.getElementById('player-name');
        
        this.gameEndDialog = document.getElementById('game-end-dialog');
        this.gameEndContent = document.getElementById('game-end-content');
        this.closeGameEndBtn = document.getElementById('close-game-end-btn');
        
        this.bombEffect = document.getElementById('bomb-effect');
        
        this.downstreamName = document.getElementById('downstream-name');
        this.downstreamStatus = document.getElementById('downstream-status');
        this.selfName = document.getElementById('self-name');
        this.selfStatus = document.getElementById('self-status');
        this.upstreamName = document.getElementById('upstream-name');
        this.upstreamStatus = document.getElementById('upstream-status');
    }

    setupEventListeners() {
        this.connectBtn.addEventListener('click', () => this.connectToServer());
        this.startBtn.addEventListener('click', () => this.requestStartGame());
        this.bidBtn.addEventListener('click', () => this.sendBid());
        this.playBtn.addEventListener('click', () => this.playCards());
        this.passBtn.addEventListener('click', () => this.passTurn());
        this.resetScoreBtn.addEventListener('click', () => this.requestResetScore());
        this.closeGameEndBtn.addEventListener('click', () => this.closeGameEndDialog());
        
        // 赋值本机IP到输入框
        this.serverHostInput.value = this.getLocalIP();
        // ====================================================
    
        this.serverPortInput.value = '9000';
        this.playerNameInput.value = '玩家' + Math.floor(Math.random() * 9000 + 1000);
    }


    // 提取为独立方法，便于维护和测试
    getLocalIP() {
        try {
            // Node.js 环境：通过 os 模块获取
            if (typeof require !== 'undefined') {
                const os = require('os');
                const interfaces = os.networkInterfaces();
                for (const name of Object.keys(interfaces)) {
                    for (const net of interfaces[name]) {
                        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('127.')) {
                            return net.address;
                        }
                    }
                }
            }
        } catch (e) {
            // 可能处于浏览器环境或 require 不可用，忽略错误
            console.warn('无法通过 os 模块获取 IP，将使用默认值', e);
        }
    
        // 浏览器环境：可用 location.hostname 或空置让用户手动填写
        if (typeof window !== 'undefined' && window.location) {
            return window.location.hostname || '127.0.0.1';
        }
    
        // 最终兜底
        return '127.0.0.1';
    }

    connectToServer() {
        const host = this.serverHostInput.value;
        const port = parseInt(this.serverPortInput.value);
        this.playerName = this.playerNameInput.value || '玩家' + Math.floor(Math.random() * 9000 + 1000);
        
        this.socket = io(`http://${host}:${port}`);
        
        this.socket.on('connect', () => {
            this.statusElement.textContent = `🔗 已连接至 ${host}:${port}`;
            this.gameState = 'connected';
            this.connectDialog.classList.add('hidden');
            
            this.socket.emit('join', { name: this.playerName });
        });
        
        this.socket.on('connected', (data) => {
            this.playerId = data.playerId;
            this.gameState = 'waiting';
            this.statusElement.textContent = `✅ 已连接 | ID: ${this.playerId}`;
            
            if (data.players) {
                this.playersInfo = {};
                for (const p of data.players) {
                    this.playersInfo[p.id] = p;
                }
                this.updatePlayersList();
            }
            
            this.startBtn.disabled = false;
            this.resetScoreBtn.disabled = false;
        });
        
        this.socket.on('players_updated', (data) => {
            this.playersInfo = {};
            for (const p of data.players) {
                this.playersInfo[p.id] = p;
            }
            this.updatePlayersList();
            
            const realCount = Object.values(this.playersInfo).filter(p => !p.isAi).length;
            const aiCount = Object.values(this.playersInfo).filter(p => p.isAi).length;
            this.statusElement.textContent = `✅ 已连接 | 玩家: ${Object.keys(this.playersInfo).length}人 (人工${realCount}+AI{aiCount})`;
        });
        
        this.socket.on('start_confirmation', (data) => {
            const confirmed = data.confirmedCount;
            const total = data.totalRealPlayers;
            this.statusElement.textContent = `⏳ 等待确认... (${confirmed}/${total}) AI已自动确认`;
            if (confirmed === total) {
                this.statusElement.textContent = '🎉 所有玩家已确认，游戏即将开始...';
            }
        });
        
        this.socket.on('game_start', (data) => {
            this.gameState = 'started';
            this.currentHand = data.myHand;
            this.playerOrder = data.playerOrder;
            this.bombCount = 0;
            this.rocketCount = 0;
            
            this.playersInfo = {};
            for (const p of data.players) {
                this.playersInfo[p.id] = p;
            }
            
            this.clearPlayedArea();
            this.clearBottomCards();
            this.initPlayedInfo();
            this.updatePlayersList();
            this.displayHandCards();
            
            if (data.currentTurn === this.playerId) {
                this.enableBidding(true);
            }
        });
        
        this.socket.on('bidding_start', (data) => {
            if (data.currentTurn === this.playerId) {
                this.enableBidding(true);
            } else {
                this.enableBidding(false);
            }
        });
        
        this.socket.on('next_bidder', (data) => {
            if (data.currentTurn === this.playerId) {
                this.enableBidding(true);
            } else {
                this.enableBidding(false);
            }
        });
        
        this.socket.on('bid_result', (data) => {
            this.updateBidStatus(data.playerId, data.score);
        });
        
        this.socket.on('landlord_selected', (data) => {
            this.landlordId = data.landlordId;
            this.bottomCards = data.bottomCards;
            
            if (data.playerOrder) {
                this.playerOrder = data.playerOrder;
                console.log(`[DEBUG] 收到新玩家顺序: ${this.playerOrder.join(', ')}`);
                console.log(`[DEBUG] 自己的playerId: ${this.playerId}`);
            }
            
            if (this.landlordId in this.playersInfo) {
                this.playersInfo[this.landlordId].handCount = data.landlordHandCount;
            }
            
            if (this.landlordId === this.playerId) {
                this.currentHand.push(...data.bottomCards);
                this.currentHand.sort((a, b) => this.cardValue(a) - this.cardValue(b));
                this.displayHandCards();
            }
            
            this.updatePlayersList();
            this.initPlayedInfo();
            this.showLandlordSelection(data);
        });
        
        this.socket.on('play_start', (data) => {
            this.roundStartPlayer = data.currentTurn;
            this.lastPlay = null;
            
            this.updatePlayedInfoDisplay();
            
            if (data.currentTurn === this.playerId) {
                this.enablePlaying(true, data.mustPlay);
            } else {
                this.enablePlaying(false);
            }
        });
        
        this.socket.on('next_player', (data) => {
            console.log(`[DEBUG] next_player - currentTurn: ${data.currentTurn}, mustPlay: ${data.mustPlay}`);
            console.log(`[DEBUG] 自己的playerId: ${this.playerId}, 当前玩家顺序: ${this.playerOrder.join(', ')}`);
            
            if (data.currentTurn === this.playerId) {
                console.log(`[DEBUG] 轮到自己出牌，mustPlay: ${data.mustPlay}`);
                this.enablePlaying(true, data.mustPlay);
            } else {
                console.log(`[DEBUG] 轮到 ${data.currentTurn} 出牌`);
                this.enablePlaying(false);
            }
        });
        
        this.socket.on('play_result', (data) => {
            const playerId = data.playerId;
            const cards = data.cards;
            
            this.lastPlay = { playerId, cards };
            
            const isBomb = data.cardType === 'bomb';
            const isRocket = data.cardType === 'rocket';
            
            if (isBomb) {
                this.bombCount++;
                this.statusElement.textContent = `💣 炸弹! 当前倍数 ×${Math.pow(2, this.bombCount) * Math.pow(2, this.rocketCount)}`;
                this.showBombEffect(false);
            } else if (isRocket) {
                this.rocketCount++;
                this.statusElement.textContent = `🚀 火箭! 当前倍数 ×${Math.pow(2, this.bombCount) * Math.pow(2, this.rocketCount)}`;
                this.showBombEffect(true);
            }
            
            if (playerId in this.playersInfo) {
                this.playersInfo[playerId].handCount = data.handCount;
                this.updatePlayersList();
            }
            
            if (playerId === this.playerId) {
                for (const card of cards) {
                    const idx = this.currentHand.indexOf(card);
                    if (idx > -1) {
                        this.currentHand.splice(idx, 1);
                    }
                }
                this.displayHandCards();
            }
            
            this.showPlayedCards(playerId, cards, isBomb, isRocket);
            this.updatePlayedInfo(playerId, cards);
        });
        
        this.socket.on('pass', (data) => {
            this.showPass(data.playerId);
            this.updatePlayedInfo(data.playerId, ['过']);
        });
        
        this.socket.on('new_round', (data) => {
            this.roundStartPlayer = data.startPlayer;
            this.lastPlay = null;
            this.clearPlayedArea();
        });
        
        this.socket.on('play_error', (data) => {
            alert(data.message);
        });
        
        this.socket.on('game_end', (data) => {
            this.stopTurnTimer();
            
            const winner = this.playersInfo[data.winnerId]?.name || '未知';
            this.showGameEndDialog(data);
            
            this.playersInfo = {};
            for (const p of data.players) {
                this.playersInfo[p.id] = p;
            }
            this.updatePlayersList();
            
            this.gameState = 'waiting';
            this.currentMustPlay = false;
            this.statusElement.textContent = '⏳ 等待开始新游戏...';
            
            this.bidBtn.disabled = true;
            this.playBtn.disabled = true;
            this.passBtn.disabled = true;
            this.startBtn.disabled = false;
            this.resetScoreBtn.disabled = false;
            
            this.currentHand = [];
            this.selectedCards = [];
            this.handCardsContainer.innerHTML = '';
            this.playedArea.innerHTML = '';
        });
        
        this.socket.on('player_left', (data) => {
            this.playersTable.innerHTML = '';
            this.playersInfo = {};
            alert(data.message);
            this.resetGameUI();
        });
        
        this.socket.on('score_reset', (data) => {
            this.playersInfo = {};
            for (const p of data.players) {
                this.playersInfo[p.id] = p;
            }
            this.updatePlayersList();
            this.resetScoreBtn.disabled = false;
            this.statusElement.textContent = '积分已重置为5000';
        });
        
        this.socket.on('reset_score_confirmation_required', (data) => {
            this.resetScoreBtn.disabled = true;
            const requester = this.playersInfo[data.requesterId]?.name || '未知';
            this.statusElement.textContent = `等待积分重置确认 (${data.confirmedCount}/${data.totalRealPlayers}) - ${requester}发起`;
        });
        
        this.socket.on('reset_score_cancelled', () => {
            this.resetScoreBtn.disabled = false;
            this.statusElement.textContent = '积分重置已取消';
        });
        
        this.socket.on('error', (data) => {
            alert(data.message);
        });
        
        this.socket.on('disconnect', () => {
            this.statusElement.textContent = '⚠️ 与服务器断开连接';
            this.gameState = 'disconnected';
            this.connectDialog.classList.remove('hidden');
            this.resetGameUI();
        });
    }

    updatePlayersList() {
        this.playersTable.innerHTML = '';
        
        const totalMultiplier = Math.pow(2, this.bombCount) * Math.pow(2, this.rocketCount);
        
        for (const [playerId, info] of Object.entries(this.playersInfo)) {
            const isSelf = playerId === this.playerId;
            const isLandlord = playerId === this.landlordId;
            const identity = this.getIdentity(playerId);
            
            let status = info.isAi ? '🤖 AI' : '🧑 玩家';
            status += ` (${identity})`;
            if (isLandlord) {
                status += ' 👑';
            }
            
            const row = document.createElement('tr');
            if (identity === '自己') {
                row.classList.add('self-row');
            } else if (identity === '伙伴') {
                row.classList.add('partner-row');
            } else {
                row.classList.add('opponent-row');
            }
            if (isLandlord) {
                row.classList.add('landlord-highlight');
            }
            
            row.innerHTML = `
                <td>${info.name}</td>
                <td>${status}</td>
                <td>${info.handCount}</td>
                <td>×${totalMultiplier}</td>
                <td>${info.roundScore || 0}</td>
                <td>${info.totalScore || 5000}</td>
            `;
            
            this.playersTable.appendChild(row);
        }
    }

    getIdentity(playerId) {
        if (playerId === this.playerId) {
            return '自己';
        }
        if (this.landlordId === this.playerId) {
            return '对手';
        }
        if (playerId === this.landlordId) {
            return '对手';
        }
        return '伙伴';
    }

    displayHandCards() {
        this.handCardsContainer.innerHTML = '';
        this.cardButtons = [];
        this.selectedCards = [];
        
        const sortedHand = [...this.currentHand].sort((a, b) => this.cardValue(a) - this.cardValue(b));
        
        for (const card of sortedHand) {
            const cardElement = this.createCardElement(card);
            cardElement.addEventListener('click', () => this.toggleCard(card));
            this.handCardsContainer.appendChild(cardElement);
            this.cardButtons.push({ card, element: cardElement });
        }
    }

    createCardElement(card, isPlayed = false, isBomb = false, isRocket = false) {
        const div = document.createElement('div');
        div.className = 'card';
        
        if (isBomb) div.classList.add('bomb');
        if (isRocket) div.classList.add('rocket');
        
        if (card === '小王' || card === '大王') {
            div.textContent = card;
            div.classList.add('red');
        } else {
            const suit = card.slice(-1);
            const value = card.slice(0, -1);
            div.textContent = value + suit;
            
            if (suit === '♥' || suit === '♦') {
                div.classList.add('red');
            } else {
                div.classList.add('black');
            }
        }
        
        return div;
    }

    toggleCard(card) {
        const idx = this.selectedCards.indexOf(card);
        if (idx > -1) {
            this.selectedCards.splice(idx, 1);
        } else {
            this.selectedCards.push(card);
        }
        
        this.updateCardSelection();
    }

    updateCardSelection() {
        for (const btn of this.cardButtons) {
            if (this.selectedCards.includes(btn.card)) {
                btn.element.classList.add('selected');
            } else {
                btn.element.classList.remove('selected');
            }
        }
    }

    enableBidding(isTurn) {
        this.bidBtn.disabled = !isTurn;
        this.resetScoreBtn.disabled = true;
        if (isTurn) {
            document.querySelector('input[name="bid"][value="0"]').checked = true;
            this.bidBtn.focus();
        }
    }

    enablePlaying(isTurn, mustPlay = false) {
        this.playBtn.disabled = !isTurn;
        this.passBtn.disabled = mustPlay || !isTurn;
        this.resetScoreBtn.disabled = true;
        
        this.currentMustPlay = mustPlay;
        
        if (isTurn) {
            this.startTurnTimer();
            if (mustPlay) {
                this.statusElement.textContent = '🎯 轮到你了！必须出牌，不能过';
            } else {
                this.statusElement.textContent = '🎯 轮到你了！';
            }
        } else {
            this.stopTurnTimer();
        }
    }

    startTurnTimer() {
        this.stopTurnTimer();
        this.turnTimeLeft = this.turnTimeout;
        this.updateTimerDisplay();
    }

    stopTurnTimer() {
        if (this.turnTimer) {
            clearInterval(this.turnTimer);
            this.turnTimer = null;
        }
        this.timerElement.textContent = '';
        this.turnTimeLeft = 0;
    }

    updateTimerDisplay() {
        if (this.turnTimeLeft > 0) {
            this.timerElement.textContent = `[倒计时: ${this.turnTimeLeft}秒]`;
            this.turnTimeLeft--;
            this.turnTimer = setTimeout(() => this.updateTimerDisplay(), 1000);
        } else {
            this.timerElement.textContent = '[时间到!]';
            this.onTurnTimeout();
        }
    }

    onTurnTimeout() {
        if (this.currentMustPlay) {
            if (this.currentHand.length > 0) {
                const smallest = this.currentHand.reduce((min, c) => 
                    this.cardValue(c) < this.cardValue(min) ? c : min
                );
                this.selectedCards = [smallest];
                this.updateCardSelection();
                this.playCards();
            }
        } else {
            if (this.selectedCards.length > 0) {
                this.playCards();
            } else {
                this.passTurn();
            }
        }
    }

    sendBid() {
        const score = parseInt(document.querySelector('input[name="bid"]:checked').value);
        if (this.socket && this.gameState === 'started') {
            this.socket.emit('bid', { score });
            this.bidBtn.disabled = true;
        }
    }

    playCards() {
        this.stopTurnTimer();
        
        if (this.selectedCards.length === 0 || !this.socket) {
            alert('请选择要出的牌');
            return;
        }
        
        this.socket.emit('play', { cards: this.selectedCards });
        this.selectedCards = [];
        this.updateCardSelection();
    }

    passTurn() {
        this.stopTurnTimer();
        this.socket.emit('pass');
    }

    requestStartGame() {
        if (this.socket && this.gameState === 'waiting') {
            this.socket.emit('request_start');
            this.startBtn.disabled = true;
            this.resetScoreBtn.disabled = true;
            this.statusElement.textContent = '⏳ 等待其他玩家确认...';
        }
    }

    requestResetScore() {
        if (this.socket) {
            this.socket.emit('request_reset_score', { confirm: true });
        }
    }

    showPlayedCards(playerId, cards, isBomb, isRocket) {
        this.playedArea.innerHTML = '';
        for (const card of cards) {
            const cardElement = this.createCardElement(card, true, isBomb, isRocket);
            this.playedArea.appendChild(cardElement);
        }
    }

    clearPlayedArea() {
        this.playedArea.innerHTML = '';
    }

    clearBottomCards() {
        this.bottomCardsContainer.innerHTML = `
            <div class="card back">?</div>
            <div class="card back">?</div>
            <div class="card back">?</div>
        `;
        this.landlordInfoElement.textContent = '';
    }

    showLandlordSelection(data) {
        this.bottomCardsContainer.innerHTML = '';
        for (const card of data.bottomCards) {
            const cardElement = this.createCardElement(card);
            this.bottomCardsContainer.appendChild(cardElement);
        }
        
        const landlordName = this.playersInfo[data.landlordId]?.name || '未知';
        this.landlordInfoElement.textContent = `👑 ${landlordName} 成为地主，获得底牌！`;
    }

    updatePlayedInfo(playerId, cards) {
        const playerName = this.playersInfo[playerId]?.name || '未知';
        const cardsText = cards.length > 0 ? cards.join(' ') : '-';
        
        if (playerId === this.playerId) {
            this.selfInfo.textContent = cardsText;
        } else {
            const idx = this.playerOrder.indexOf(this.playerId);
            const nextIdx = (idx + 1) % this.playerOrder.length;
            const downstreamId = this.playerOrder[nextIdx];
            
            if (playerId === downstreamId) {
                this.downstreamInfo.textContent = cardsText;
            } else {
                this.upstreamInfo.textContent = cardsText;
            }
        }
    }

    updatePlayedInfoDisplay() {
        this.downstreamInfo.textContent = '-';
        this.selfInfo.textContent = '-';
        this.upstreamInfo.textContent = '-';
    }

    initPlayedInfo() {
        this.updatePlayedInfoDisplay();
        this.updatePlayerLabels();
    }

    updatePlayerLabels() {
        if (this.playerOrder.length < 3) return;
        
        const idx = this.playerOrder.indexOf(this.playerId);
        const nextIdx = (idx + 1) % this.playerOrder.length;
        const prevIdx = (idx + 2) % this.playerOrder.length;
        
        const downstreamId = this.playerOrder[nextIdx];
        const upstreamId = this.playerOrder[prevIdx];
        
        this.updatePlayerLabel(downstreamId, this.downstreamName, this.downstreamStatus);
        this.updatePlayerLabel(this.playerId, this.selfName, this.selfStatus);
        this.updatePlayerLabel(upstreamId, this.upstreamName, this.upstreamStatus);
    }

    updatePlayerLabel(playerId, nameElement, statusElement) {
        const player = this.playersInfo[playerId];
        if (!player) {
            nameElement.textContent = '-';
            statusElement.textContent = '-';
            statusElement.className = 'player-status';
            return;
        }
        
        nameElement.textContent = player.name;
        
        const isLandlord = playerId === this.landlordId;
        const isAi = player.isAi;
        
        let statusText = '';
        let statusClass = '';
        
        if (isLandlord) {
            statusText = '👑 地主';
            statusClass = 'landlord';
        } else {
            statusText = '农民';
            statusClass = 'farmer';
        }
        
        if (isAi) {
            statusText += ' · AI';
            statusClass += ' ai';
        } else {
            statusText += ' · 真人';
            statusClass += ' real';
        }
        
        statusElement.textContent = statusText;
        statusElement.className = `player-status ${statusClass}`;
    }

    showPass(playerId) {
        const playerName = this.playersInfo[playerId]?.name || '未知';
        this.statusElement.textContent = `${playerName} 选择过牌`;
    }

    showBombEffect(isRocket) {
        this.bombEffect.classList.remove('hidden');
        this.bombEffect.classList.remove('rocket');
        if (isRocket) {
            this.bombEffect.classList.add('rocket');
        }
        
        setTimeout(() => {
            this.bombEffect.classList.add('hidden');
        }, 800);
    }

    showGameEndDialog(data) {
        let content = `
            <h3 class="winner-tag">【 ${data.winnerName} 获胜！】</h3>
            <p><strong>基础信息</strong></p>
            <p>底分：${data.baseScore} 分（叫分倍数 ×${data.bidMultiple}）</p>
            <p>炸弹数：${data.bombCount} 个　　火箭数：${data.rocketCount} 个</p>
            <p>总倍数 = 2^${data.bombCount} × 2^${data.rocketCount} = ×${data.totalMultiplier}</p>
            <p><strong>各玩家积分明细</strong></p>
        `;
        
        for (const player of data.players) {
            const isSelf = player.id === this.playerId;
            const identity = player.isLandlord ? '地主' : '农民';
            const roundScore = player.roundScore || 0;
            const totalScore = player.totalScore || 5000;
            const sign = roundScore >= 0 ? '+' : '';
            
            if (isSelf) {
                content += `
                    <p class="highlight-self">▸ ${player.name}（${identity}）← 我</p>
                    <p class="score-gold">    当局积分：${sign}${roundScore} 分   总积分：${totalScore} 分</p>
                `;
            } else {
                content += `
                    <p>▸ ${player.name}（${identity}）</p>
                    <p>    当局积分：${sign}${roundScore} 分   总积分：${totalScore} 分</p>
                `;
            }
        }
        
        content += `<p><strong>【 ${data.result}方胜利】</strong></p>`;
        
        this.gameEndContent.innerHTML = content;
        this.gameEndDialog.classList.remove('hidden');
    }

    closeGameEndDialog() {
        this.gameEndDialog.classList.add('hidden');
    }

    resetGameUI() {
        this.currentHand = [];
        this.selectedCards = [];
        this.handCardsContainer.innerHTML = '';
        this.playedArea.innerHTML = '';
        this.clearBottomCards();
        this.updatePlayedInfoDisplay();
        
        this.bidBtn.disabled = true;
        this.playBtn.disabled = true;
        this.passBtn.disabled = true;
        this.startBtn.disabled = true;
        this.resetScoreBtn.disabled = true;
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

    updateBidStatus(playerId, score) {
        const playerName = this.playersInfo[playerId]?.name || '未知';
        const bidText = score === 0 ? '不叫' : `${score}分`;
        this.statusElement.textContent = `${playerName} 叫${bidText}`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new LandlordGame();
});
