const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const path = require('path');
const words = require('./words');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    },
    transports: ['websocket', 'polling'],
    allowEIO3: true
});

const PORT = process.env.PORT || 3001;

// Servir les fichiers statiques
app.use(express.static(path.join(__dirname, 'public')));

// Stocker les salles de jeu
const rooms = new Map();

// Fonction pour générer un code de salle unique
function generateRoomCode() {
    const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    if (rooms.has(code)) {
        return generateRoomCode();
    }
    return code;
}

// Classe pour gérer une salle de jeu
class GameRoom {
    constructor(roomCode, password, hostId, hostName) {
        this.roomCode = roomCode;
        this.password = password;
        this.hostId = hostId;
        this.players = [{ id: hostId, name: hostName, isHost: true }];
        this.teams = [];
        this.currentTeamIndex = 0;
        this.currentWord = null;
        this.currentCategory = null;
        this.isStarted = false;
        this.usedWords = new Set();
        this.activePlayerId = null; // Joueur qui fait deviner
        this.guessingPlayerId = null; // Joueur qui doit deviner
        this.rerollsLeft = 3; // Nombre de relances restantes
        this.roundNumber = 1;
        this.scores = {}; // { teamIndex: score }
    }

    addPlayer(socketId, playerName) {
        if (!this.players.find(p => p.id === socketId)) {
            this.players.push({
                id: socketId,
                name: playerName,
                isHost: false
            });
        }
    }

    removePlayer(socketId) {
        this.players = this.players.filter(p => p.id !== socketId);
        if (socketId === this.hostId && this.players.length > 0) {
            this.hostId = this.players[0].id;
            this.players[0].isHost = true;
        }
    }

    isHost(socketId) {
        return socketId === this.hostId;
    }

    startGame(teams) {
        this.teams = teams;
        this.isStarted = true;
        // Initialiser les scores
        teams.forEach((team, index) => {
            this.scores[index] = 0;
        });
        // Démarrer le premier tour
        this.newRound();
    }

    newRound() {
        // Sélectionner un mot aléatoire non utilisé
        let availableWords = words.filter((_, index) => !this.usedWords.has(index));

        if (availableWords.length === 0) {
            this.usedWords.clear();
            availableWords = words;
        }

        const randomIndex = Math.floor(Math.random() * availableWords.length);
        const wordData = availableWords[randomIndex];
        this.currentWord = wordData.word;
        this.currentCategory = wordData.category;
        this.usedWords.add(words.indexOf(wordData));

        // Réinitialiser les relances
        this.rerollsLeft = 3;

        // Sélectionner le joueur actif et le joueur qui devine dans l'équipe actuelle
        const currentTeam = this.teams[this.currentTeamIndex];
        const teamPlayerIds = currentTeam.playerIds;

        // Rotation des joueurs dans l'équipe
        if (!this.teamPlayerIndexes) {
            this.teamPlayerIndexes = {};
        }
        if (this.teamPlayerIndexes[this.currentTeamIndex] === undefined) {
            this.teamPlayerIndexes[this.currentTeamIndex] = 0;
        }

        // Joueur actif = index actuel
        const activeIndex = this.teamPlayerIndexes[this.currentTeamIndex];
        this.activePlayerId = teamPlayerIds[activeIndex % teamPlayerIds.length];

        // Joueur qui devine = index suivant
        const guessingIndex = (activeIndex + 1) % teamPlayerIds.length;
        this.guessingPlayerId = teamPlayerIds[guessingIndex];
    }

    rerollWord() {
        if (this.rerollsLeft > 0) {
            this.rerollsLeft--;

            // Sélectionner un nouveau mot
            let availableWords = words.filter((_, index) => !this.usedWords.has(index));

            if (availableWords.length === 0) {
                this.usedWords.clear();
                availableWords = words;
            }

            const randomIndex = Math.floor(Math.random() * availableWords.length);
            const wordData = availableWords[randomIndex];
            this.currentWord = wordData.word;
            this.currentCategory = wordData.category;
            this.usedWords.add(words.indexOf(wordData));

            return true;
        }
        return false;
    }

    givePoint(teamIndex) {
        this.scores[teamIndex] = (this.scores[teamIndex] || 0) + 1;
    }

    nextTeam() {
        this.roundNumber++;

        // Incrémenter l'index du joueur dans l'équipe actuelle
        this.teamPlayerIndexes[this.currentTeamIndex]++;

        // Passer à l'équipe suivante
        this.currentTeamIndex = (this.currentTeamIndex + 1) % this.teams.length;

        // Nouveau tour
        this.newRound();
    }
}

// Gestion des connexions Socket.IO
io.on('connection', (socket) => {
    console.log(`Nouveau joueur connecté: ${socket.id}`);

    // === CRÉER UNE SALLE ===
    socket.on('createRoom', (data) => {
        const { playerName, password } = data;
        const roomCode = generateRoomCode();

        const room = new GameRoom(roomCode, password, socket.id, playerName);
        rooms.set(roomCode, room);

        socket.join(roomCode);
        socket.roomCode = roomCode;
        socket.playerName = playerName;

        console.log(`Salle créée: ${roomCode} par ${playerName}`);

        socket.emit('roomCreated', { roomCode: roomCode });
        io.to(roomCode).emit('lobbyPlayersUpdate', room.players);
    });

    // === REJOINDRE UNE SALLE ===
    socket.on('joinRoom', (data) => {
        const { playerName, roomCode, password } = data;

        if (!rooms.has(roomCode)) {
            socket.emit('error', 'Cette salle n\'existe pas');
            return;
        }

        const room = rooms.get(roomCode);

        if (room.password && room.password !== password) {
            socket.emit('error', 'Mot de passe incorrect');
            return;
        }

        if (room.isStarted) {
            socket.emit('error', 'La partie a déjà commencé');
            return;
        }

        room.addPlayer(socket.id, playerName);
        socket.join(roomCode);
        socket.roomCode = roomCode;
        socket.playerName = playerName;

        socket.emit('roomJoined', { roomCode: roomCode, isHost: false });
        io.to(roomCode).emit('lobbyPlayersUpdate', room.players);

        console.log(`${playerName} a rejoint ${roomCode}`);
    });

    // === QUITTER LE LOBBY ===
    socket.on('leaveLobby', (roomCode) => {
        const room = rooms.get(roomCode);
        if (!room) return;

        room.removePlayer(socket.id);

        if (room.players.length === 0) {
            rooms.delete(roomCode);
            console.log(`Salle ${roomCode} supprimée (vide)`);
        } else {
            io.to(roomCode).emit('lobbyPlayersUpdate', room.players);
        }

        socket.leave(roomCode);
    });

    // === DÉMARRER LA PARTIE ===
    socket.on('startGameFromLobby', (data) => {
        const { roomCode, teams } = data;
        const room = rooms.get(roomCode);

        if (!room || !room.isHost(socket.id)) {
            socket.emit('error', 'Erreur lors du démarrage');
            return;
        }

        room.startGame(teams);
        console.log(`Partie démarrée dans ${roomCode}`);

        // Envoyer l'état initial à chaque joueur
        room.players.forEach(player => {
            const isActive = player.id === room.activePlayerId;
            const isGuessing = player.id === room.guessingPlayerId;

            io.to(player.id).emit('gameStarted', {
                teams: room.teams,
                scores: room.scores,
                isActive: isActive,
                isGuessing: isGuessing,
                word: isActive ? room.currentWord : null,
                category: isActive ? room.currentCategory : null,
                activePlayerName: room.players.find(p => p.id === room.activePlayerId)?.name,
                guessingPlayerName: room.players.find(p => p.id === room.guessingPlayerId)?.name,
                rerollsLeft: room.rerollsLeft,
                roundNumber: room.roundNumber
            });
        });

        io.to(roomCode).emit('onlinePlayersUpdate', room.players);
    });

    // === RELANCER LE MOT ===
    socket.on('rerollWord', (roomCode) => {
        const room = rooms.get(roomCode);
        if (!room || socket.id !== room.activePlayerId) return;

        const success = room.rerollWord();

        if (success) {
            // Envoyer le nouveau mot au joueur actif uniquement
            socket.emit('wordUpdated', {
                word: room.currentWord,
                category: room.currentCategory,
                rerollsLeft: room.rerollsLeft
            });
        } else {
            socket.emit('error', 'Plus de relances disponibles');
        }
    });

    // === DONNER UN POINT ===
    socket.on('givePoint', (data) => {
        const { roomCode, teamIndex } = data;
        const room = rooms.get(roomCode);

        if (!room || socket.id !== room.activePlayerId) return;

        room.givePoint(teamIndex);

        // Informer tous les joueurs
        io.to(roomCode).emit('pointGiven', {
            teamIndex: teamIndex,
            scores: room.scores
        });
    });

    // === TOUR SUIVANT ===
    socket.on('nextRound', (roomCode) => {
        const room = rooms.get(roomCode);
        if (!room || socket.id !== room.activePlayerId) return;

        room.nextTeam();

        // Envoyer le nouvel état à chaque joueur
        room.players.forEach(player => {
            const isActive = player.id === room.activePlayerId;
            const isGuessing = player.id === room.guessingPlayerId;

            io.to(player.id).emit('newRound', {
                isActive: isActive,
                isGuessing: isGuessing,
                word: isActive ? room.currentWord : null,
                category: isActive ? room.currentCategory : null,
                activePlayerName: room.players.find(p => p.id === room.activePlayerId)?.name,
                guessingPlayerName: room.players.find(p => p.id === room.guessingPlayerId)?.name,
                rerollsLeft: room.rerollsLeft,
                roundNumber: room.roundNumber,
                scores: room.scores
            });
        });
    });

    // === DÉCONNEXION ===
    socket.on('disconnect', () => {
        console.log(`Joueur déconnecté: ${socket.id}`);

        if (socket.roomCode) {
            const room = rooms.get(socket.roomCode);
            if (room) {
                room.removePlayer(socket.id);

                if (room.isStarted) {
                    io.to(socket.roomCode).emit('onlinePlayersUpdate', room.players);
                } else {
                    io.to(socket.roomCode).emit('lobbyPlayersUpdate', room.players);
                }

                if (room.players.length === 0) {
                    rooms.delete(socket.roomCode);
                    console.log(`Salle ${socket.roomCode} supprimée (vide)`);
                }
            }
        }
    });
});

// Route de santé
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        rooms: rooms.size,
        players: Array.from(rooms.values()).reduce((sum, room) => sum + room.players.length, 0)
    });
});

// Démarrer le serveur
server.listen(PORT, () => {
    console.log(`Serveur Kikécomplice démarré sur le port ${PORT}`);
    console.log(`Accédez au jeu sur http://localhost:${PORT}`);
});
