const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { GameServer } = require('./game/GameServer');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.static('public'));

const gameServer = new GameServer(io);

app.get('/', (req, res) => {
  res.sendFile(__dirname + '/public/index.html');
});

server.listen(9000, () => {
  console.log('斗地主服务器已启动，监听地址: 0.0.0.0:9000');
  console.log('局域网内玩家可通过此地址连接');
});
