const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const backupparkingApp = require('./backupparkingApp');
const dispatcher = require('../dispatcher');
const settings = require('../services/settings');
const { createMockWs, contextPaths, msgIds, payloadOf } = require('../../testing/mockWs');
const { useCleanState, backStackPaths } = require('../../testing/state');

describe('backupparkingApp', () => {
    useCleanState();
    beforeEach(() => backupparkingApp.resetState());

    it('SelectBackupCameraDisplay sends SteeringWheelPosition + video settings and opens BackupCameraDisplay', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SelectBackupCameraDisplay', {});

        assert.deepEqual(contextPaths(ws), ['backupparking/BackupCameraDisplay']);
        assert.deepEqual(backStackPaths(), ['backupparking/BackupCameraDisplay']);
        const ids = msgIds(ws);
        assert.ok(ids.includes('SteeringWheelPosition'));
        assert.ok(ids.includes('BrightnessSetting'));
        assert.ok(ids.includes('ContrastSetting'));
        assert.ok(ids.includes('TintSetting'));
        assert.ok(ids.includes('ColorSetting'));
    });

    it('SelectBUCAndPSMDisplay sends MiniViewStatus and opens BUCAndPSMDisplay', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SelectBUCAndPSMDisplay', {});

        assert.deepEqual(contextPaths(ws), ['backupparking/BUCAndPSMDisplay']);
        assert.equal(payloadOf(ws, 'MiniViewStatus').miniViewPSD, 'miniViewOn');
    });

    it('SelectTVMCameraDisplay, SelectTVMCameraInhibit, and SelectParkingSensorDisplay open their contexts', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SelectTVMCameraDisplay', {});
        dispatcher(ws, 'backupparking', 'SelectTVMCameraInhibit', {});
        dispatcher(ws, 'backupparking', 'SelectParkingSensorDisplay', {});

        assert.deepEqual(contextPaths(ws), [
            'backupparking/TVMCameraDisplay',
            'backupparking/TVMCameraInhibit',
            'backupparking/ParkingSensorDisplay'
        ]);
    });

    it('SelectVideoSettings opens context matching active camera and SelectClose returns to it', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SelectTVMCameraDisplay', {});
        ws.messages.length = 0;

        dispatcher(ws, 'backupparking', 'SelectVideoSettings', {});
        assert.deepEqual(contextPaths(ws), ['backupparking/TVMVideoSettings']);
        assert.deepEqual(backStackPaths(), [
            'backupparking/TVMCameraDisplay',
            'backupparking/TVMVideoSettings'
        ]);

        ws.messages.length = 0;
        dispatcher(ws, 'backupparking', 'SelectClose', {});
        assert.deepEqual(contextPaths(ws), ['backupparking/TVMCameraDisplay']);
        assert.deepEqual(backStackPaths(), ['backupparking/TVMCameraDisplay']);
    });

    it('SelectBackupVideoSettings opens VideoSettings and SelectClose returns to BackupCameraDisplay', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SelectBackupVideoSettings', {});
        assert.deepEqual(contextPaths(ws), ['backupparking/VideoSettings']);

        ws.messages.length = 0;
        dispatcher(ws, 'backupparking', 'SelectClose', {});
        assert.deepEqual(contextPaths(ws), ['backupparking/BackupCameraDisplay']);
    });

    it('slider events clamp values to -5..5 and ResetAll restores zeros', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'SetBrightnessValue', { payload: { brightnessValue: 3 } });
        dispatcher(ws, 'backupparking', 'SetContrastValue', { payload: { contrastValue: -9 } });
        dispatcher(ws, 'backupparking', 'SetTintValue', { payload: { tintValue: 12 } });
        dispatcher(ws, 'backupparking', 'SetColorValue', { payload: { colorValue: -2 } });

        assert.deepEqual(
            {
                videoBrightness: backupparkingApp.getState().videoBrightness,
                videoContrast: backupparkingApp.getState().videoContrast,
                videoTint: backupparkingApp.getState().videoTint,
                videoColor: backupparkingApp.getState().videoColor
            },
            { videoBrightness: 3, videoContrast: -5, videoTint: 5, videoColor: -2 }
        );

        ws.messages.length = 0;
        dispatcher(ws, 'backupparking', 'ResetAll', {});
        assert.equal(payloadOf(ws, 'BrightnessSetting').videoBrightness, 0);
        assert.equal(payloadOf(ws, 'ContrastSetting').videoContrast, 0);
        assert.equal(payloadOf(ws, 'TintSetting').videoTint, 0);
        assert.equal(payloadOf(ws, 'ColorSetting').videoColor, 0);
    });

    it('MiniViewOff / MiniViewOn and SelectCVC update state', () => {
        const ws = createMockWs();
        dispatcher(ws, 'backupparking', 'MiniViewOff', {});
        assert.equal(payloadOf(ws, 'MiniViewStatus').miniViewPSD, 'miniViewOff');

        dispatcher(ws, 'backupparking', 'MiniViewOn', {});
        assert.equal(payloadOf(ws, 'MiniViewStatus').miniViewPSD, 'miniViewOn');

        dispatcher(ws, 'backupparking', 'SelectTVMCameraDisplay', {});
        ws.messages.length = 0;
        dispatcher(ws, 'backupparking', 'SelectCVC', {});
        assert.deepEqual(contextPaths(ws), ['backupparking/TVMCameraInhibit']);
    });

    it('getSteeringWheelPos returns RHD for UK/JP/AU/RHD destinations and LHD otherwise', () => {
        const prev = settings.HARDWARE_CONFIG.destinationCode;
        try {
            settings.HARDWARE_CONFIG.destinationCode = 'SETTINGS_Destination_EU';
            assert.equal(backupparkingApp.getSteeringWheelPos(), 'LHD');

            settings.HARDWARE_CONFIG.destinationCode = 'SETTINGS_Destination_UK';
            assert.equal(backupparkingApp.getSteeringWheelPos(), 'RHD');
        } finally {
            settings.HARDWARE_CONFIG.destinationCode = prev;
        }
    });
});
