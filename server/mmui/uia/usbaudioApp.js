const protocol = require('../protocol');
const sendContextChange = protocol.sendContextChange;
const navigationState = require('../state/navigationState');
const settings = require('../services/settings');
const logger = require('../../logger');

// ---------------------------------------------------------------------------
// Mock USB Audio library (toggled via vehicle.json "usbaudioData": "On"/"Off")
// ---------------------------------------------------------------------------
const MOCK_TRACKS = [
    { title: 'Bohemian Rhapsody', artist: 'Queen', album: 'A Night at the Opera', genre: 'Rock', trackDuration: 354, trackIndex: 1 },
    { title: 'Hotel California', artist: 'Eagles', album: 'Hotel California', genre: 'Rock', trackDuration: 391, trackIndex: 2 },
    { title: 'Stairway to Heaven', artist: 'Led Zeppelin', album: 'Led Zeppelin IV', genre: 'Rock', trackDuration: 482, trackIndex: 3 },
    { title: 'Imagine', artist: 'John Lennon', album: 'Imagine', genre: 'Pop', trackDuration: 187, trackIndex: 4 },
    { title: 'Smells Like Teen Spirit', artist: 'Nirvana', album: 'Nevermind', genre: 'Grunge', trackDuration: 301, trackIndex: 5 }
];

const MOCK_DEVICE = {
    deviceId: 1,
    friendlyName: 'USB Drive',
    deviceType: 'USBMS'
};

let currentTrackIndex = 0;
let isPlaying = true;
let repeatMode = 'USBM_REPEAT_MODE_NONE';   // USBM_REPEAT_MODE_NONE | USBM_REPEAT_MODE_ONE | USBM_REPEAT_MODE_ALL
let shuffleMode = 'USBM_SHUFFLE_MODE_NONE'; // USBM_SHUFFLE_MODE_NONE | USBM_SHUFFLE_MODE_TRACKS
let elapsedSeconds = 0;
let elapsedTimer = null;

function currentTrack() {
    return MOCK_TRACKS[currentTrackIndex];
}

// ---------------------------------------------------------------------------
// Message helpers
// ---------------------------------------------------------------------------
function sendUsbMsg(ws, msgId, payload) {
    const msg = JSON.stringify({
        msgType: 'msg',
        uiaId: 'usbaudio',
        msgId: msgId,
        params: { payload: payload }
    });
    ws.send(msg);
    logger.debug('usbaudio', 'Sent %s', msgId);
}

function sendDeviceConnected(ws) {
    sendUsbMsg(ws, 'TimedSbn_ConnectionStatus', {
        status: 'Connected',
        usb: 'A',
        name: MOCK_DEVICE.friendlyName,
        deviceId: MOCK_DEVICE.deviceId,
        type: MOCK_DEVICE.deviceType
    });
}

function sendDeviceSelected(ws) {
    sendUsbMsg(ws, 'DeviceSelected', {
        deviceId: MOCK_DEVICE.deviceId
    });
}

function sendObjectInfo(ws) {
    const t = currentTrack();
    sendUsbMsg(ws, 'ObjectInfo', {
        trackIndex: t.trackIndex,
        trackIdOffSetInList: currentTrackIndex,
        genre: t.genre,
        artist: t.artist,
        title: t.title,
        album: t.album
    });
}

function sendCoverArt(ws) {
    sendUsbMsg(ws, 'CoverArt', {
        path: '/emulator/album-cover.svg'
    });
}

function sendPlaybackStatus(ws) {
    const t = currentTrack();
    sendUsbMsg(ws, 'PlaybackStatus', {
        deviceId: MOCK_DEVICE.deviceId,
        trackDuration: t.trackDuration,
        elapsedTime: elapsedSeconds
    });
}

function sendNowPlayingData(ws) {
    sendUsbMsg(ws, 'NowPlayingData', {
        repeatMode: repeatMode,
        shuffleMode: shuffleMode
    });
}

function sendRepeatShuffleStatus(ws) {
    sendUsbMsg(ws, 'RepeatShuffleStatus', {
        repeat: repeatMode,
        shuffle: shuffleMode
    });
}

function sendPlayerState(ws) {
    sendUsbMsg(ws, 'PlayerState', {
        playerState: isPlaying ? 'PLAY' : 'PAUSE'
    });
}

function sendBrowsingCapabilities(ws) {
    sendUsbMsg(ws, 'FolderBrowsingPossible', { deviceId: MOCK_DEVICE.deviceId, possible: true });
    sendUsbMsg(ws, 'MetadataBrowsingPossible', { deviceId: MOCK_DEVICE.deviceId, possible: true });
    sendUsbMsg(ws, 'SongListPossible', { deviceId: MOCK_DEVICE.deviceId, possible: true });
    sendUsbMsg(ws, 'MltPossible', { deviceId: MOCK_DEVICE.deviceId, possible: false });
}

function sendUsbaudioState(ws) {
    const hasData = settings.HARDWARE_CONFIG.usbaudioData === 'On';
    if (hasData) {
        sendDeviceConnected(ws);
        sendDeviceSelected(ws);
        sendBrowsingCapabilities(ws);
        sendNowPlayingData(ws);
        sendObjectInfo(ws);
        sendCoverArt(ws);
        sendPlaybackStatus(ws);
        sendPlayerState(ws);
        sendRepeatShuffleStatus(ws);
    } else {
        sendUsbMsg(ws, 'DeviceDisabled', { deviceId: 0 });
    }
}

// ---------------------------------------------------------------------------
// Elapsed time ticker (started/stopped with play/pause)
// ---------------------------------------------------------------------------
function startElapsedTimer(ws) {
    stopElapsedTimer();
    elapsedTimer = setInterval(() => {
        const stack = navigationState.goBackStack;
        const top = stack[stack.length - 1];
        if (
            !top ||
            top.uiaId !== 'usbaudio' ||
            (ws.readyState !== undefined && ws.readyState !== 1)
        ) {
            stopElapsedTimer();
            return;
        }
        try {
            elapsedSeconds++;
            sendPlaybackStatus(ws);
            if (elapsedSeconds >= currentTrack().trackDuration) {
                advanceTrack(ws);
            }
        } catch (_e) {
            stopElapsedTimer();
        }
    }, 1000);
    if (elapsedTimer.unref) {
        elapsedTimer.unref();
    }
}

function stopElapsedTimer() {
    if (elapsedTimer !== null) {
        clearInterval(elapsedTimer);
        elapsedTimer = null;
    }
}

// ---------------------------------------------------------------------------
// Now Playing (entry point called from systemApp)
// ---------------------------------------------------------------------------
function handleSelectUSBAudio(ws) {
    sendUsbaudioState(ws);
    sendContextChange(ws, 'usbaudio', 'NowPlaying');
    if (settings.HARDWARE_CONFIG.usbaudioData === 'On' && isPlaying) {
        startElapsedTimer(ws);
    }
}

// ---------------------------------------------------------------------------
// Playback controls (called from commonApp for Global.* events)
// ---------------------------------------------------------------------------
function handlePlay(ws) {
    isPlaying = true;
    sendPlayerState(ws);
    startElapsedTimer(ws);
}

function handlePause(ws) {
    isPlaying = false;
    sendPlayerState(ws);
    stopElapsedTimer();
}

function advanceTrack(ws) {
    if (shuffleMode !== 'USBM_SHUFFLE_MODE_NONE') {
        currentTrackIndex = Math.floor(Math.random() * MOCK_TRACKS.length);
    } else {
        currentTrackIndex = (currentTrackIndex + 1) % MOCK_TRACKS.length;
    }
    elapsedSeconds = 0;
    sendObjectInfo(ws);
    sendCoverArt(ws);
    sendPlaybackStatus(ws);
    sendPlayerState(ws);
    if (isPlaying) {
        startElapsedTimer(ws);
    }
}

function handleSkipNext(ws) {
    stopElapsedTimer();
    advanceTrack(ws);
}

function handleSkipPrevious(ws) {
    stopElapsedTimer();
    if (elapsedSeconds > 3) {
        elapsedSeconds = 0;
        sendPlaybackStatus(ws);
        if (isPlaying) startElapsedTimer(ws);
    } else {
        currentTrackIndex = (currentTrackIndex - 1 + MOCK_TRACKS.length) % MOCK_TRACKS.length;
        elapsedSeconds = 0;
        sendObjectInfo(ws);
        sendCoverArt(ws);
        sendPlaybackStatus(ws);
        sendPlayerState(ws);
        if (isPlaying) startElapsedTimer(ws);
    }
}

function handleFastForwardStart(ws) {
    stopElapsedTimer();
    elapsedSeconds = Math.min(elapsedSeconds + 10, currentTrack().trackDuration - 1);
    sendPlaybackStatus(ws);
}

function handleRewindStart(ws) {
    stopElapsedTimer();
    elapsedSeconds = Math.max(0, elapsedSeconds - 10);
    sendPlaybackStatus(ws);
}

function handleFastForwardStop(ws) {
    if (isPlaying) startElapsedTimer(ws);
}

function handleRewindStop(ws) {
    if (isPlaying) startElapsedTimer(ws);
}

// ---------------------------------------------------------------------------
// Repeat / Shuffle
// ---------------------------------------------------------------------------
function handleSelectRepeat(ws) {
    if (repeatMode === 'USBM_REPEAT_MODE_NONE') {
        repeatMode = 'USBM_REPEAT_MODE_ONE';
    } else if (repeatMode === 'USBM_REPEAT_MODE_ONE') {
        repeatMode = 'USBM_REPEAT_MODE_ALL';
    } else {
        repeatMode = 'USBM_REPEAT_MODE_NONE';
    }
    sendRepeatShuffleStatus(ws);
}

function handleSelectShuffle(ws) {
    shuffleMode =
        shuffleMode === 'USBM_SHUFFLE_MODE_NONE'
            ? 'USBM_SHUFFLE_MODE_TRACKS'
            : 'USBM_SHUFFLE_MODE_NONE';
    sendRepeatShuffleStatus(ws);
}

// ---------------------------------------------------------------------------
// Root menu & browsing
// ---------------------------------------------------------------------------
function handleSelectRootFolder(ws) {
    sendContextChange(ws, 'usbaudio', 'USBAudio');
}

function handleSongList(ws) {
    sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'AllSongs' } });
}

function handlePlayItem(ws, params) {
    const objectId = params && params.payload && params.payload.objectId;
    if (typeof objectId === 'number' && objectId >= 0 && objectId < MOCK_TRACKS.length) {
        currentTrackIndex = objectId;
    } else if (params && params.payload && params.payload.folderId) {
        currentTrackIndex = 0;
    }
    elapsedSeconds = 0;
    isPlaying = true;
    sendObjectInfo(ws);
    sendCoverArt(ws);
    sendPlaybackStatus(ws);
    sendPlayerState(ws);
    sendContextChange(ws, 'usbaudio', 'NowPlaying');
    if (settings.HARDWARE_CONFIG.usbaudioData === 'On') {
        startElapsedTimer(ws);
    }
}

// ---------------------------------------------------------------------------
// Settings (bottom-bar "Settings" button)
// ---------------------------------------------------------------------------
function handleSelectSettings(ws) {
    const audiosettingsApp = require('./audiosettingsApp');
    audiosettingsApp.sendSoundState(ws);
    sendContextChange(ws, 'audiosettings', 'SoundTab');
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
// NOTE: Entry points (SelectUSBA / SelectUSBB / SelectUSBAudio / SelectUSBMedia)
// live in systemApp. SelectSourceMenu and Global.* playback events live in commonApp.
const events = {
    SelectRootFolder: (ws) => handleSelectRootFolder(ws),
    SongList: (ws) => handleSongList(ws),
    BrowseSongs: (ws) => sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'AllSongs' } }),
    BrowseArtists: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Artists', { payload: { path: 'AllArtists' } }),
    BrowseAlbums: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Albums', { payload: { path: 'AllAlbums' } }),
    BrowseGenres: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Genres', { payload: { path: 'AllGenres' } }),
    BrowsePlaylists: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Playlists', { payload: { path: 'AllPlaylists' } }),
    BrowseFolders: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Folders', {
            payload: { path: 'FolderSongs', folderId: 1, folderName: MOCK_DEVICE.friendlyName }
        }),
    BrowseAudiobooks: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Audiobooks', { payload: { path: 'AllAudiobooks' } }),
    BrowsePodcasts: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Podcasts', { payload: { path: 'AllPodcasts' } }),
    BrowseGenre: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'GenreSongs' } }),
    BrowseAlbumArtist: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'AlbumSongs' } }),
    BrowsePlaylist: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'PlaylistSongs' } }),
    BrowseFolder: (ws) =>
        sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'FolderSongs' } }),
    BrowseAll: (ws) => sendContextChange(ws, 'usbaudio', 'Songs', { payload: { path: 'AllSongs' } }),
    PlaySongIndex: (ws, params) => handlePlayItem(ws, params),
    PlaySongs: (ws, params) => handlePlayItem(ws, params),
    PlayAlbums: (ws, params) => handlePlayItem(ws, params),
    PlayArtists: (ws, params) => handlePlayItem(ws, params),
    PlayGenres: (ws, params) => handlePlayItem(ws, params),
    PlayPlaylists: (ws, params) => handlePlayItem(ws, params),
    PlayFolders: (ws, params) => handlePlayItem(ws, params),
    PlayAnyArtist: (ws, params) => handlePlayItem(ws, params),
    PlayAnyAlbum: (ws, params) => handlePlayItem(ws, params),
    PlayGenre: (ws, params) => handlePlayItem(ws, params),
    PlayPlaylist: (ws, params) => handlePlayItem(ws, params),
    PlayFolder: (ws, params) => handlePlayItem(ws, params),
    SkipNext: (ws) => handleSkipNext(ws),
    SkipPrevious: (ws) => handleSkipPrevious(ws),
    FastForwardStart: (ws) => handleFastForwardStart(ws),
    RewindStart: (ws) => handleRewindStart(ws),
    FastForwardStop: (ws) => handleFastForwardStop(ws),
    RewindStop: (ws) => handleRewindStop(ws),
    Repeat: (ws) => handleSelectRepeat(ws),
    Shuffle: (ws) => handleSelectShuffle(ws),
    SelectRepeat: (ws) => handleSelectRepeat(ws),
    SelectShuffle: (ws) => handleSelectShuffle(ws),
    SelectUSBSettings: (ws) => handleSelectSettings(ws)
};

module.exports = {
    events,
    handleSelectUSBAudio,
    handlePlay,
    handlePause,
    handleSkipNext,
    handleSkipPrevious,
    sendUsbaudioState,
    MOCK_TRACKS,
    MOCK_DEVICE,
    getState: () => ({ currentTrackIndex, isPlaying, repeatMode, shuffleMode, elapsedSeconds })
};
