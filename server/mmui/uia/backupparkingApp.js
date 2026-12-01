const protocol = require('../protocol');
const sendContextChange = protocol.sendContextChange;
const navigationState = require('../state/navigationState');
const settings = require('../services/settings');
const logger = require('../../logger');

const RHD_DESTINATIONS = new Set([
    'SETTINGS_Destination_JP',
    'SETTINGS_Destination_UK',
    'SETTINGS_Destination_AU',
    'SETTINGS_Destination_RHD'
]);

const VIDEO_MIN = -5;
const VIDEO_MAX = 5;

let videoBrightness = 0;
let videoContrast = 0;
let videoTint = 0;
let videoColor = 0;
let miniViewPSD = 'miniViewOn';
let lastCameraContext = 'BackupCameraDisplay';

function clampVideoValue(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) {
        return 0;
    }
    return Math.max(VIDEO_MIN, Math.min(VIDEO_MAX, Math.round(num)));
}

function getSteeringWheelPos() {
    return RHD_DESTINATIONS.has(settings.HARDWARE_CONFIG.destinationCode) ? 'RHD' : 'LHD';
}

function sendBackupParkingMsg(ws, msgId, payload) {
    const msg = JSON.stringify({
        msgType: 'msg',
        uiaId: 'backupparking',
        msgId: msgId,
        params: { payload: payload }
    });
    ws.send(msg);
    logger.debug('backupparking', 'Sent %s', msgId);
}

function sendSteeringWheelPosition(ws) {
    sendBackupParkingMsg(ws, 'SteeringWheelPosition', {
        SteeringLocation: getSteeringWheelPos()
    });
}

function sendVideoSettings(ws) {
    sendBackupParkingMsg(ws, 'BrightnessSetting', { videoBrightness });
    sendBackupParkingMsg(ws, 'ContrastSetting', { videoContrast });
    sendBackupParkingMsg(ws, 'TintSetting', { videoTint });
    sendBackupParkingMsg(ws, 'ColorSetting', { videoColor });
}

function sendMiniViewStatus(ws) {
    sendBackupParkingMsg(ws, 'MiniViewStatus', { miniViewPSD });
}

function sendCameraState(ws) {
    sendSteeringWheelPosition(ws);
    sendVideoSettings(ws);
}

function handleSelectBackupCameraDisplay(ws) {
    lastCameraContext = 'BackupCameraDisplay';
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', 'BackupCameraDisplay');
}

function handleSelectBUCAndPSMDisplay(ws) {
    lastCameraContext = 'BUCAndPSMDisplay';
    sendCameraState(ws);
    sendMiniViewStatus(ws);
    sendContextChange(ws, 'backupparking', 'BUCAndPSMDisplay');
}

function handleSelectTVMCameraDisplay(ws) {
    lastCameraContext = 'TVMCameraDisplay';
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', 'TVMCameraDisplay');
}

function handleSelectTVMCameraInhibit(ws) {
    lastCameraContext = 'TVMCameraInhibit';
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', 'TVMCameraInhibit');
}

function handleSelectParkingSensorDisplay(ws) {
    sendContextChange(ws, 'backupparking', 'ParkingSensorDisplay');
}

function getVideoSettingsContextForCamera(cameraContext) {
    if (cameraContext === 'TVMCameraDisplay') {
        return 'TVMVideoSettings';
    }
    if (cameraContext === 'TVMCameraInhibit') {
        return 'TVMVideoSettingsInhibit';
    }
    return 'VideoSettings';
}

function handleSelectVideoSettings(ws) {
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', getVideoSettingsContextForCamera(lastCameraContext));
}

function handleSelectBackupVideoSettings(ws) {
    lastCameraContext = 'BackupCameraDisplay';
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', 'VideoSettings');
}

function handleSelectClose(ws) {
    const stack = navigationState.goBackStack;
    const top = stack[stack.length - 1];
    if (
        top &&
        top.uiaId === 'backupparking' &&
        (top.ctxtId === 'VideoSettings' ||
            top.ctxtId === 'TVMVideoSettings' ||
            top.ctxtId === 'TVMVideoSettingsInhibit')
    ) {
        stack.pop();
    }
    const target = lastCameraContext || 'BackupCameraDisplay';
    sendCameraState(ws);
    if (target === 'BUCAndPSMDisplay') {
        sendMiniViewStatus(ws);
    }
    sendContextChange(ws, 'backupparking', target, undefined, undefined, true);
}

function handleSetBrightnessValue(ws, params) {
    if (params && params.payload && params.payload.brightnessValue !== undefined) {
        videoBrightness = clampVideoValue(params.payload.brightnessValue);
    }
    sendBackupParkingMsg(ws, 'BrightnessSetting', { videoBrightness });
}

function handleSetContrastValue(ws, params) {
    if (params && params.payload && params.payload.contrastValue !== undefined) {
        videoContrast = clampVideoValue(params.payload.contrastValue);
    }
    sendBackupParkingMsg(ws, 'ContrastSetting', { videoContrast });
}

function handleSetTintValue(ws, params) {
    if (params && params.payload && params.payload.tintValue !== undefined) {
        videoTint = clampVideoValue(params.payload.tintValue);
    }
    sendBackupParkingMsg(ws, 'TintSetting', { videoTint });
}

function handleSetColorValue(ws, params) {
    if (params && params.payload && params.payload.colorValue !== undefined) {
        videoColor = clampVideoValue(params.payload.colorValue);
    }
    sendBackupParkingMsg(ws, 'ColorSetting', { videoColor });
}

function handleResetAll(ws) {
    videoBrightness = 0;
    videoContrast = 0;
    videoTint = 0;
    videoColor = 0;
    sendVideoSettings(ws);
}

function handleMiniViewOn(ws) {
    miniViewPSD = 'miniViewOn';
    sendMiniViewStatus(ws);
}

function handleMiniViewOff(ws) {
    miniViewPSD = 'miniViewOff';
    sendMiniViewStatus(ws);
}

function handleSelectCVC(ws) {
    const next =
        lastCameraContext === 'TVMCameraInhibit' ? 'TVMCameraDisplay' : 'TVMCameraInhibit';
    lastCameraContext = next;
    sendCameraState(ws);
    sendContextChange(ws, 'backupparking', next);
}

const events = {
    SelectBackupCameraDisplay: (ws) => handleSelectBackupCameraDisplay(ws),
    SelectBUCAndPSMDisplay: (ws) => handleSelectBUCAndPSMDisplay(ws),
    SelectBackupVideoSettings: (ws) => handleSelectBackupVideoSettings(ws),
    SelectTVMCameraDisplay: (ws) => handleSelectTVMCameraDisplay(ws),
    SelectTVMCameraInhibit: (ws) => handleSelectTVMCameraInhibit(ws),
    SelectParkingSensorDisplay: (ws) => handleSelectParkingSensorDisplay(ws),
    SelectVideoSettings: (ws) => handleSelectVideoSettings(ws),
    SelectClose: (ws) => handleSelectClose(ws),
    SetBrightnessValue: (ws, params) => handleSetBrightnessValue(ws, params),
    SetContrastValue: (ws, params) => handleSetContrastValue(ws, params),
    SetTintValue: (ws, params) => handleSetTintValue(ws, params),
    SetColorValue: (ws, params) => handleSetColorValue(ws, params),
    ResetAll: (ws) => handleResetAll(ws),
    MiniViewOn: (ws) => handleMiniViewOn(ws),
    MiniViewOff: (ws) => handleMiniViewOff(ws),
    SelectCVC: (ws) => handleSelectCVC(ws),
    AdjustAvailable: () => {}
};

module.exports = {
    events,
    handleSelectBackupCameraDisplay,
    handleSelectBUCAndPSMDisplay,
    handleSelectBackupVideoSettings,
    handleSelectTVMCameraDisplay,
    handleSelectTVMCameraInhibit,
    handleSelectParkingSensorDisplay,
    handleSelectVideoSettings,
    handleSelectClose,
    handleSetBrightnessValue,
    handleSetContrastValue,
    handleSetTintValue,
    handleSetColorValue,
    handleResetAll,
    handleMiniViewOn,
    handleMiniViewOff,
    handleSelectCVC,
    getSteeringWheelPos,
    getState: () => ({
        videoBrightness,
        videoContrast,
        videoTint,
        videoColor,
        miniViewPSD,
        lastCameraContext
    }),
    resetState: () => {
        videoBrightness = 0;
        videoContrast = 0;
        videoTint = 0;
        videoColor = 0;
        miniViewPSD = 'miniViewOn';
        lastCameraContext = 'BackupCameraDisplay';
    }
};
