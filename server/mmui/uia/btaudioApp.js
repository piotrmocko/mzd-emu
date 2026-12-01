const protocol = require('../protocol');
const sendContextChange = protocol.sendContextChange;
const settings = require('../services/settings');
const logger = require('../../logger');

// ---------------------------------------------------------------------------
// Mock Bluetooth Audio tracks (toggled via vehicle.json "btaudioData": "On"/"Off")
// ---------------------------------------------------------------------------
const MOCK_TRACKS = [
    {
        titleInfo: 'Blinding Lights',
        artistInfo: 'The Weeknd',
        albumInfo: 'After Hours',
        trackDuration: 200,
        trackNumber: 1
    },
    {
        titleInfo: 'Midnight City',
        artistInfo: 'M83',
        albumInfo: "Hurry Up, We're Dreaming",
        trackDuration: 243,
        trackNumber: 2
    },
    {
        titleInfo: 'Do I Wanna Know?',
        artistInfo: 'Arctic Monkeys',
        albumInfo: 'AM',
        trackDuration: 272,
        trackNumber: 3
    },
    {
        titleInfo: 'Feel Good Inc.',
        artistInfo: 'Gorillaz',
        albumInfo: 'Demon Days',
        trackDuration: 222,
        trackNumber: 4
    }
];

const MOCK_DEVICE_NAME = 'iPhone';

let currentTrackIndex = 0;
let isPlaying = true;
let shuffleState = 'Off'; // 'Off' | 'Group' | 'All'
let repeatState = 'Off';  // 'Off' | 'One' | 'All'
let scanState = 'Off';    // 'Off' | 'Group' | 'All'
let elapsedSeconds = 12;

function currentTrack() {
    return MOCK_TRACKS[currentTrackIndex];
}

// ---------------------------------------------------------------------------
// Message helpers
// ---------------------------------------------------------------------------
function sendBtAudioMsg(ws, msgId, payload) {
    const msg = JSON.stringify({
        msgType: 'msg',
        uiaId: 'btaudio',
        msgId: msgId,
        params: { payload: payload }
    });
    ws.send(msg);
    logger.debug('btaudio', 'Sent %s', msgId);
}

function sendDeviceInfo(ws, connected) {
    sendBtAudioMsg(ws, 'DeviceInfo', {
        connected: connected,
        deviceName: connected ? MOCK_DEVICE_NAME : ''
    });
}

function sendObjectInfo(ws) {
    const t = currentTrack();
    sendBtAudioMsg(ws, 'ObjectInfo', {
        songDetails: {
            titleInfo: t.titleInfo,
            artistInfo: t.artistInfo,
            albumInfo: t.albumInfo,
            trackDuration: t.trackDuration,
            trackNumber: t.trackNumber,
            totalTracks: MOCK_TRACKS.length
        }
    });
}

function sendPlayerState(ws) {
    sendBtAudioMsg(ws, 'PlayerState', {
        playerState: isPlaying ? 'PLAYING' : 'PAUSED'
    });
}

function sendElapsedTime(ws) {
    sendBtAudioMsg(ws, 'ElapsedTime', {
        time: elapsedSeconds
    });
}

function sendRepeatState(ws) {
    sendBtAudioMsg(ws, 'RepeatState', { repeat: repeatState });
}

function sendShuffleState(ws) {
    sendBtAudioMsg(ws, 'ShuffleState', { shuffle: shuffleState });
}

function sendScanState(ws) {
    sendBtAudioMsg(ws, 'ScanState', { scan: scanState });
}

function sendBtaudioState(ws) {
    const hasData = settings.HARDWARE_CONFIG.btaudioData === 'On';
    sendDeviceInfo(ws, hasData);
    if (hasData) {
        sendObjectInfo(ws);
        sendPlayerState(ws);
        sendElapsedTime(ws);
        sendRepeatState(ws);
        sendShuffleState(ws);
        sendScanState(ws);
    }
}

// ---------------------------------------------------------------------------
// Now Playing (entry point called from systemApp)
// ---------------------------------------------------------------------------
function handleSelectBTAudio(ws) {
    sendBtaudioState(ws);
    sendContextChange(ws, 'btaudio', 'NowPlayingAVRCP14');
}

// ---------------------------------------------------------------------------
// Playback controls (called from commonApp for Global.* events)
// ---------------------------------------------------------------------------
function handlePlay(ws) {
    isPlaying = true;
    sendPlayerState(ws);
}

function handlePause(ws) {
    isPlaying = false;
    sendPlayerState(ws);
}

function handleNext(ws) {
    if (shuffleState !== 'Off') {
        currentTrackIndex = Math.floor(Math.random() * MOCK_TRACKS.length);
    } else {
        currentTrackIndex = (currentTrackIndex + 1) % MOCK_TRACKS.length;
    }
    elapsedSeconds = 0;
    sendObjectInfo(ws);
    sendElapsedTime(ws);
}

function handlePrevious(ws) {
    if (elapsedSeconds > 3) {
        elapsedSeconds = 0;
        sendElapsedTime(ws);
    } else {
        currentTrackIndex = (currentTrackIndex - 1 + MOCK_TRACKS.length) % MOCK_TRACKS.length;
        elapsedSeconds = 0;
        sendObjectInfo(ws);
        sendElapsedTime(ws);
    }
}

// ---------------------------------------------------------------------------
// UMP toggles
// ---------------------------------------------------------------------------
function handleToggleShuffle(ws) {
    shuffleState = shuffleState === 'Off' ? 'All' : 'Off';
    sendShuffleState(ws);
}

function handleToggleRepeat(ws) {
    if (repeatState === 'Off') {
        repeatState = 'One';
    } else if (repeatState === 'One') {
        repeatState = 'All';
    } else {
        repeatState = 'Off';
    }
    sendRepeatState(ws);
}

function handleScanPlay(ws) {
    scanState = scanState === 'Off' ? 'All' : 'Off';
    sendScanState(ws);
}

// ---------------------------------------------------------------------------
// Root menu (FileNavigation)
// ---------------------------------------------------------------------------
function handleSelectRootMenu(ws) {
    const hasData = settings.HARDWARE_CONFIG.btaudioData === 'On';
    const count = hasData ? MOCK_TRACKS.length : 0;
    sendBtAudioMsg(ws, 'CurrentFolder', {
        folderName: hasData ? MOCK_DEVICE_NAME : 'Bluetooth',
        subItemCount: count,
        isRootFolder: true
    });
    sendContextChange(ws, 'btaudio', 'FileNavigation');
    if (count > 0) {
        const timer = setTimeout(() => {
            if (ws.readyState !== undefined && ws.readyState !== 1) {
                return;
            }
            MOCK_TRACKS.forEach((t, index) => {
                sendBtAudioMsg(ws, 'FolderItem', {
                    folderItem: {
                        name: t.titleInfo,
                        index: index,
                        attribute: 0,
                        type: 'File'
                    }
                });
            });
        }, 100);
        if (timer.unref) {
            timer.unref();
        }
    }
}

function handleSelectTrack(ws, params) {
    const index = params && params.payload && params.payload.index;
    if (typeof index === 'number' && index >= 0 && index < MOCK_TRACKS.length) {
        currentTrackIndex = index;
    }
    elapsedSeconds = 0;
    isPlaying = true;
    sendObjectInfo(ws);
    sendPlayerState(ws);
    sendElapsedTime(ws);
    sendContextChange(ws, 'btaudio', 'NowPlayingAVRCP14');
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
// NOTE: Entry point SelectBTAudio lives in systemApp; SelectSource and Global.*
// playback events live in commonApp.
const events = {
    SelectRootMenu: (ws) => handleSelectRootMenu(ws),
    SelectTrack: (ws, params) => handleSelectTrack(ws, params),
    ToggleShuffle: (ws) => handleToggleShuffle(ws),
    ToggleRepeat: (ws) => handleToggleRepeat(ws),
    ScanPlay: (ws) => handleScanPlay(ws)
};

module.exports = {
    events,
    handleSelectBTAudio,
    handlePlay,
    handlePause,
    handleNext,
    handlePrevious,
    sendBtaudioState,
    MOCK_TRACKS,
    getState: () => ({
        currentTrackIndex,
        isPlaying,
        shuffleState,
        repeatState,
        scanState,
        elapsedSeconds
    })
};
