const protocol = require('../protocol');
const sendContextChange = protocol.sendContextChange;
const navigationState = require('../state/navigationState');
const settings = require('../services/settings');
const logger = require('../../logger');

// ---------------------------------------------------------------------------
// Mock DAB stations (toggled via vehicle.json "dabData": "On"/"Off")
// ---------------------------------------------------------------------------
const MOCK_STATIONS = [
    { chNum: '5A', ensId: 1, sid: 1, cmpId: 1, componentName: 'BBC Radio 1', ensembleName: 'BBC National', radioText: 'Now Playing: Pop Hits' },
    { chNum: '5B', ensId: 1, sid: 2, cmpId: 2, componentName: 'BBC Radio 2', ensembleName: 'BBC National', radioText: 'Now Playing: Classic Rock' },
    { chNum: '5C', ensId: 2, sid: 3, cmpId: 3, componentName: 'BBC Radio 3', ensembleName: 'BBC National', radioText: 'Now Playing: Classical' },
    { chNum: '5D', ensId: 2, sid: 4, cmpId: 4, componentName: 'BBC Radio 4', ensembleName: 'BBC National', radioText: 'News & Talks' },
    { chNum: '6A', ensId: 3, sid: 5, cmpId: 5, componentName: 'Capital FM DAB', ensembleName: 'Digital One', radioText: 'Top 40 Hits' }
];

let currentStationIndex = 0;
let isScanOn = false;
let isTAOn = false;

function currentStation() {
    return MOCK_STATIONS[currentStationIndex];
}

// ---------------------------------------------------------------------------
// Message helpers
// ---------------------------------------------------------------------------
function sendDabMsg(ws, msgId, payload) {
    const msg = JSON.stringify({
        msgType: 'msg',
        uiaId: 'dab',
        msgId: msgId,
        params: { payload: payload }
    });
    ws.send(msg);
    logger.debug('dab', 'Sent %s', msgId);
}

function sendTunerStatus(ws, operationMode) {
    sendDabMsg(ws, 'DabTunerStatus', {
        DabTunerStatus: {
            operation_mode: operationMode || 'NORMAL_MODE',
            error_status: 'STATUS_OK'
        }
    });
}

function sendChannelInfo(ws) {
    const s = currentStation();
    sendDabMsg(ws, 'ChannelInfo', {
        ChannelInfo: {
            chNum: s.chNum,
            ensId: s.ensId,
            sid: s.sid,
            cmpId: s.cmpId
        }
    });
}

function sendDabState(ws) {
    const hasData = settings.HARDWARE_CONFIG.dabData === 'On';
    sendTunerStatus(ws, hasData ? 'NORMAL_MODE' : 'POWER_OFF_MODE');
    if (hasData) {
        sendChannelInfo(ws);
        sendScanStatus(ws, isScanOn);
        sendTAStatus(ws, isTAOn);
        sendLinkSetting(ws);
    }
}

function sendScanStatus(ws, scanOn) {
    sendDabMsg(ws, 'ScanStatus', { ScanOn: scanOn });
}

function sendTAStatus(ws, taOn) {
    sendDabMsg(ws, 'DABTAStatus', { DABTASetting: taOn });
}

function sendLinkSetting(ws) {
    sendDabMsg(ws, 'DabLinkSettingInfo', {
        DabLinkSettingStatus: {
            dab_link: true,
            fm_link: true
        }
    });
}

// ---------------------------------------------------------------------------
// Navigation between audio sources (bottom bar)
// ---------------------------------------------------------------------------
function handleSelectSource(ws) {
    // "SelectSource" UMP button on DAB Now Playing opens the Entertainment screen.
    sendContextChange(ws, 'system', 'Entertainment');
}

// ---------------------------------------------------------------------------
// Now Playing
// ---------------------------------------------------------------------------
function handleSelectDAB(ws) {
    sendDabState(ws);
    sendContextChange(ws, 'dab', 'NowPlaying');
}

// ---------------------------------------------------------------------------
// Station seeking
// ---------------------------------------------------------------------------
function handleSeekNext(ws) {
    currentStationIndex = (currentStationIndex + 1) % MOCK_STATIONS.length;
    sendTunerStatus(ws, 'ENSEMBLE_SEEK_UP_CHANGE_MODE');
    setTimeout(() => {
        sendTunerStatus(ws, 'NORMAL_MODE');
        sendChannelInfo(ws);
    }, 300);
}

function handleSeekPrevious(ws) {
    currentStationIndex = (currentStationIndex - 1 + MOCK_STATIONS.length) % MOCK_STATIONS.length;
    sendTunerStatus(ws, 'ENSEMBLE_SEEK_DOWN_CHANGE_MODE');
    setTimeout(() => {
        sendTunerStatus(ws, 'NORMAL_MODE');
        sendChannelInfo(ws);
    }, 300);
}

// ---------------------------------------------------------------------------
// Scan toggle
// ---------------------------------------------------------------------------
function handleSelectScan(ws) {
    isScanOn = !isScanOn;
    sendScanStatus(ws, isScanOn);
    if (isScanOn) {
        sendTunerStatus(ws, 'SCAN_MODE');
    } else {
        sendTunerStatus(ws, 'NORMAL_MODE');
    }
}

// ---------------------------------------------------------------------------
// Traffic Alert toggle
// ---------------------------------------------------------------------------
function handleTAToggle(ws) {
    isTAOn = !isTAOn;
    sendTAStatus(ws, isTAOn);
}

// ---------------------------------------------------------------------------
// Station List
// ---------------------------------------------------------------------------
function handleDisplayStationList(ws) {
    sendDabState(ws);
    sendContextChange(ws, 'dab', 'StationList');
    if (settings.HARDWARE_CONFIG.dabData === 'On') {
        // Report ensemble list available
        sendDabMsg(ws, 'EnsembleListStatus', { EnsembleListReady: true, numEnsembles: 1 });
        sendDabMsg(ws, 'FullListUpdateStatus', { updateComplete: true });
    }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function handleDisplayDABSettings(ws) {
    sendDabState(ws);
    sendContextChange(ws, 'dab', 'Settings');
}

function handleSelectSettings(ws) {
    // "Settings" UMP button -> audio settings
    const audiosettingsApp = require('./audiosettingsApp');
    audiosettingsApp.sendSoundState(ws);
    sendContextChange(ws, 'audiosettings', 'SoundTab');
}

// ---------------------------------------------------------------------------
// Favorites (stub – selection stored client-side)
// ---------------------------------------------------------------------------
function handleSelectFavorites(ws) {
    // No-op; real car stores favorites in DBAPI/radio service.
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
// NOTE: Entry points (SelectDAB / SelectRadioDAB) live in systemApp, mirroring
// SelectRadioFM. SelectSource is owned by stitcherApp; SelectFavorites by
// favoritesApp. Those events are intentionally absent here.
const events = {
    SelectSeekNext:        (ws) => handleSeekNext(ws),
    SelectSeekPrevious:    (ws) => handleSeekPrevious(ws),
    SelectScan:            (ws) => handleSelectScan(ws),
    TAToggle:              (ws) => handleTAToggle(ws),
    DisplayStationList:    (ws) => handleDisplayStationList(ws),
    DisplayDABSettings:    (ws) => handleDisplayDABSettings(ws),
    SelectDABSettings:     (ws) => handleDisplayDABSettings(ws),
    SelectFavoriteStation: (ws) => handleSelectDAB(ws)
};

module.exports = {
    events,
    handleSelectDAB,
    sendDabState,
    sendTunerStatus,
    MOCK_STATIONS,
    getState: () => ({ currentStationIndex, isScanOn, isTAOn })
};
