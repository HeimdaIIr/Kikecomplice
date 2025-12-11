// Kikécomplice - Logique côté client

const socket = io({
    transports: ['polling']
});

// État de l'application
const appState = {
    mode: 'multiplayer',
    roomCode: null,
    isHost: false
};

// État du jeu
const gameState = {
    teams: [],
    scores: {},
    currentWord: null,
    currentCategory: null,
    isActive: false,
    isGuessing: false,
    activePlayerName: null,
    guessingPlayerName: null,
    rerollsLeft: 3,
    roundNumber: 1
};

// Éléments du DOM
const screens = {
    homeScreen: document.getElementById('home-screen'),
    createRoomScreen: document.getElementById('create-room-screen'),
    joinRoomScreen: document.getElementById('join-room-screen'),
    rulesScreen: document.getElementById('rules-screen'),
    lobbyScreen: document.getElementById('lobby-screen'),
    gameContainer: document.getElementById('game-container')
};

const elements = {
    // Boutons principaux
    createRoomBtn: document.getElementById('create-room-btn'),
    joinRoomBtn: document.getElementById('join-room-btn'),
    rulesBtn: document.getElementById('rules-btn'),
    closeRulesBtn: document.getElementById('close-rules-btn'),

    // Création de salle
    hostName: document.getElementById('host-name'),
    roomPassword: document.getElementById('room-password'),
    confirmCreateBtn: document.getElementById('confirm-create-btn'),
    backFromCreateBtn: document.getElementById('back-from-create-btn'),

    // Rejoindre salle
    joinName: document.getElementById('join-name'),
    joinCode: document.getElementById('join-code'),
    joinPassword: document.getElementById('join-password'),
    confirmJoinBtn: document.getElementById('confirm-join-btn'),
    backFromJoinBtn: document.getElementById('back-from-join-btn'),

    // Lobby
    lobbyRoomCode: document.getElementById('lobby-room-code'),
    lobbyPlayersList: document.getElementById('lobby-players-list'),
    numTeams: document.getElementById('num-teams'),
    teamNamesContainer: document.getElementById('team-names-container'),
    startGameBtn: document.getElementById('start-game-btn'),
    leaveLobbyBtn: document.getElementById('leave-lobby-btn'),

    // Jeu
    currentRoom: document.getElementById('current-room'),
    scoresContainer: document.getElementById('scores-container'),
    roundCounter: document.getElementById('round-counter'),
    gameMessage: document.getElementById('game-message'),

    // Interface joueur actif
    activePlayerInterface: document.getElementById('active-player-interface'),
    wordCategory: document.getElementById('word-category'),
    secretWord: document.getElementById('secret-word'),
    rerollsLeft: document.getElementById('rerolls-left'),
    rerollBtn: document.getElementById('reroll-btn'),
    pointsButtonsContainer: document.getElementById('points-buttons-container'),
    nextRoundBtn: document.getElementById('next-round-btn'),

    // Interface spectateur
    spectatorInterface: document.getElementById('spectator-interface'),
    spectatorMessage: document.getElementById('spectator-message'),

    // Joueurs en ligne
    playersPanel: document.querySelector('.players-panel'),
    playersList: document.getElementById('players-list')
};

// === FONCTIONS UTILITAIRES ===

function hideAllScreens() {
    Object.values(screens).forEach(screen => screen.classList.add('hidden'));
}

function showScreen(screen) {
    hideAllScreens();
    screen.classList.remove('hidden');
}

// === NAVIGATION ===

elements.createRoomBtn.addEventListener('click', () => {
    showScreen(screens.createRoomScreen);
});

elements.joinRoomBtn.addEventListener('click', () => {
    showScreen(screens.joinRoomScreen);
});

elements.rulesBtn.addEventListener('click', () => {
    screens.rulesScreen.classList.remove('hidden');
});

elements.closeRulesBtn.addEventListener('click', () => {
    screens.rulesScreen.classList.add('hidden');
});

elements.backFromCreateBtn.addEventListener('click', () => {
    showScreen(screens.homeScreen);
});

elements.backFromJoinBtn.addEventListener('click', () => {
    showScreen(screens.homeScreen);
});

// === CRÉATION DE SALLE ===

elements.confirmCreateBtn.addEventListener('click', () => {
    const playerName = elements.hostName.value.trim();
    const password = elements.roomPassword.value;

    if (!playerName) {
        alert('Veuillez entrer un pseudo');
        return;
    }

    socket.emit('createRoom', {
        playerName: playerName,
        password: password
    });
});

// === REJOINDRE UNE SALLE ===

elements.confirmJoinBtn.addEventListener('click', () => {
    const playerName = elements.joinName.value.trim();
    const roomCode = elements.joinCode.value.trim().toUpperCase();
    const password = elements.joinPassword.value;

    if (!playerName || !roomCode) {
        alert('Veuillez entrer un pseudo et un code de salle');
        return;
    }

    socket.emit('joinRoom', {
        playerName: playerName,
        roomCode: roomCode,
        password: password
    });
});

// === LOBBY ===

elements.numTeams.addEventListener('change', () => {
    updateTeamInputs();
});

function updateTeamInputs() {
    const numTeams = parseInt(elements.numTeams.value);
    elements.teamNamesContainer.innerHTML = '';

    for (let i = 0; i < numTeams; i++) {
        const div = document.createElement('div');
        div.className = 'team-name-input';
        div.innerHTML = `
            <label for="team-name-${i}">Nom de l'équipe ${i + 1}</label>
            <input type="text" id="team-name-${i}" placeholder="Équipe ${i + 1}" value="Équipe ${i + 1}">
        `;
        elements.teamNamesContainer.appendChild(div);
    }
}

elements.leaveLobbyBtn.addEventListener('click', () => {
    socket.emit('leaveLobby', appState.roomCode);
    showScreen(screens.homeScreen);
    appState.roomCode = null;
    appState.isHost = false;
});

elements.startGameBtn.addEventListener('click', () => {
    const numTeams = parseInt(elements.numTeams.value);
    const teams = [];

    // Récupérer les noms d'équipes
    for (let i = 0; i < numTeams; i++) {
        const teamNameInput = document.getElementById(`team-name-${i}`);
        teams.push({
            name: teamNameInput.value || `Équipe ${i + 1}`,
            playerIds: []
        });
    }

    // Ouvrir une modal pour assigner les joueurs aux équipes
    assignPlayersToTeams(teams);
});

function assignPlayersToTeams(teams) {
    // Pour simplifier, on va alterner les joueurs entre les équipes
    const players = Array.from(elements.lobbyPlayersList.children).map(li => {
        return { id: li.dataset.playerId, name: li.textContent.replace('👑 ', '').replace('👤 ', '') };
    });

    players.forEach((player, index) => {
        const teamIndex = index % teams.length;
        teams[teamIndex].playerIds.push(player.id);
    });

    // Vérifier que chaque équipe a au moins 2 joueurs
    const invalidTeam = teams.find(team => team.playerIds.length < 2);
    if (invalidTeam) {
        alert('Chaque équipe doit avoir au moins 2 joueurs !');
        return;
    }

    socket.emit('startGameFromLobby', {
        roomCode: appState.roomCode,
        teams: teams
    });
});

// === JEU ===

elements.rerollBtn.addEventListener('click', () => {
    socket.emit('rerollWord', appState.roomCode);
});

elements.nextRoundBtn.addEventListener('click', () => {
    socket.emit('nextRound', appState.roomCode);
    elements.nextRoundBtn.classList.add('hidden');
});

function createScoresDisplay() {
    elements.scoresContainer.innerHTML = '';

    gameState.teams.forEach((team, index) => {
        const div = document.createElement('div');
        div.className = 'team-score';
        div.id = `team-score-${index}`;
        div.innerHTML = `
            <h3>${team.name}</h3>
            <div class="score">${gameState.scores[index] || 0}</div>
        `;
        elements.scoresContainer.appendChild(div);
    });
}

function updateScores() {
    gameState.teams.forEach((team, index) => {
        const scoreDiv = document.getElementById(`team-score-${index}`);
        if (scoreDiv) {
            scoreDiv.querySelector('.score').textContent = gameState.scores[index] || 0;
        }
    });
}

function createPointsButtons() {
    elements.pointsButtonsContainer.innerHTML = '';

    gameState.teams.forEach((team, index) => {
        const button = document.createElement('button');
        button.className = 'btn btn-success';
        button.textContent = team.name;
        button.style.marginTop = '8px';
        button.addEventListener('click', () => {
            socket.emit('givePoint', {
                roomCode: appState.roomCode,
                teamIndex: index
            });
            elements.nextRoundBtn.classList.remove('hidden');
        });
        elements.pointsButtonsContainer.appendChild(button);
    });
}

// === ÉVÉNEMENTS SOCKET.IO ===

socket.on('roomCreated', (data) => {
    appState.roomCode = data.roomCode;
    appState.isHost = true;

    elements.lobbyRoomCode.textContent = data.roomCode;
    updateTeamInputs();

    showScreen(screens.lobbyScreen);
});

socket.on('roomJoined', (data) => {
    appState.roomCode = data.roomCode;
    appState.isHost = data.isHost;

    elements.lobbyRoomCode.textContent = data.roomCode;

    showScreen(screens.lobbyScreen);
});

socket.on('lobbyPlayersUpdate', (players) => {
    elements.lobbyPlayersList.innerHTML = '';

    players.forEach(player => {
        const li = document.createElement('li');
        li.textContent = player.name;
        li.dataset.playerId = player.id;

        if (player.isHost) {
            li.classList.add('host');
        }

        elements.lobbyPlayersList.appendChild(li);
    });

    // Afficher le bouton "Démarrer" seulement pour l'hôte et si >= 4 joueurs
    if (appState.isHost && players.length >= 4) {
        elements.startGameBtn.classList.remove('hidden');
    } else {
        elements.startGameBtn.classList.add('hidden');
    }
});

socket.on('gameStarted', (data) => {
    gameState.teams = data.teams;
    gameState.scores = data.scores;
    gameState.isActive = data.isActive;
    gameState.isGuessing = data.isGuessing;
    gameState.currentWord = data.word;
    gameState.currentCategory = data.category;
    gameState.activePlayerName = data.activePlayerName;
    gameState.guessingPlayerName = data.guessingPlayerName;
    gameState.rerollsLeft = data.rerollsLeft;
    gameState.roundNumber = data.roundNumber;

    showScreen(screens.gameContainer);
    createScoresDisplay();

    elements.roundCounter.textContent = `Tour ${gameState.roundNumber}`;
    elements.currentRoom.parentElement.style.display = 'block';
    elements.currentRoom.textContent = appState.roomCode;

    if (gameState.isActive) {
        // Joueur actif : affiche le mot et les contrôles
        elements.activePlayerInterface.classList.remove('hidden');
        elements.spectatorInterface.classList.add('hidden');

        elements.wordCategory.textContent = gameState.currentCategory;
        elements.secretWord.textContent = gameState.currentWord;
        elements.rerollsLeft.textContent = gameState.rerollsLeft;
        elements.gameMessage.textContent = `Vous faites deviner à ${gameState.guessingPlayerName}`;

        createPointsButtons();

        if (gameState.rerollsLeft === 0) {
            elements.rerollBtn.disabled = true;
            elements.rerollBtn.textContent = 'Plus de relances';
        }
    } else {
        // Spectateur : affiche qui joue
        elements.activePlayerInterface.classList.add('hidden');
        elements.spectatorInterface.classList.remove('hidden');

        elements.spectatorMessage.textContent = `${gameState.activePlayerName} fait deviner à ${gameState.guessingPlayerName}`;
        elements.gameMessage.textContent = 'Écoutez et essayez de deviner !';
    }
});

socket.on('wordUpdated', (data) => {
    gameState.currentWord = data.word;
    gameState.currentCategory = data.category;
    gameState.rerollsLeft = data.rerollsLeft;

    elements.secretWord.textContent = gameState.currentWord;
    elements.wordCategory.textContent = gameState.currentCategory;
    elements.rerollsLeft.textContent = gameState.rerollsLeft;

    if (gameState.rerollsLeft === 0) {
        elements.rerollBtn.disabled = true;
        elements.rerollBtn.textContent = 'Plus de relances';
    }
});

socket.on('pointGiven', (data) => {
    gameState.scores = data.scores;
    updateScores();
});

socket.on('newRound', (data) => {
    gameState.isActive = data.isActive;
    gameState.isGuessing = data.isGuessing;
    gameState.currentWord = data.word;
    gameState.currentCategory = data.category;
    gameState.activePlayerName = data.activePlayerName;
    gameState.guessingPlayerName = data.guessingPlayerName;
    gameState.rerollsLeft = data.rerollsLeft;
    gameState.roundNumber = data.roundNumber;
    gameState.scores = data.scores;

    elements.roundCounter.textContent = `Tour ${gameState.roundNumber}`;
    updateScores();

    if (gameState.isActive) {
        elements.activePlayerInterface.classList.remove('hidden');
        elements.spectatorInterface.classList.add('hidden');

        elements.wordCategory.textContent = gameState.currentCategory;
        elements.secretWord.textContent = gameState.currentWord;
        elements.rerollsLeft.textContent = gameState.rerollsLeft;
        elements.gameMessage.textContent = `Vous faites deviner à ${gameState.guessingPlayerName}`;

        elements.rerollBtn.disabled = false;
        elements.rerollBtn.textContent = '🔄 Relancer le mot';
        elements.nextRoundBtn.classList.add('hidden');

        createPointsButtons();
    } else {
        elements.activePlayerInterface.classList.add('hidden');
        elements.spectatorInterface.classList.remove('hidden');

        elements.spectatorMessage.textContent = `${gameState.activePlayerName} fait deviner à ${gameState.guessingPlayerName}`;
        elements.gameMessage.textContent = 'Écoutez et essayez de deviner !';
    }
});

socket.on('onlinePlayersUpdate', (players) => {
    // Optionnel : afficher la liste des joueurs connectés
});

socket.on('error', (message) => {
    alert(message);
});

// === INITIALISATION ===
console.log('Kikécomplice chargé !');
