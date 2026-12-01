const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const dabApp = require('./dabApp');
const dispatcher = require('../dispatcher');
const settings = require('../services/settings');
const { createMockWs, contextPaths, msgIds, payloadOf } = require('../../testing/mockWs');
const { useCleanState, backStackPaths } = require('../../testing/state');

describe('dabApp', () => {
    useCleanState();

    it('SelectDAB sends tuner status, channel info, and opens dab/NowPlaying', () => {
        const prev = settings.HARDWARE_CONFIG.dabData;
        try {
            settings.HARDWARE_CONFIG.dabData = 'On';
            const ws = createMockWs();
            dispatcher(ws, 'system', 'SelectDAB', {});

            assert.deepEqual(contextPaths(ws), ['dab/NowPlaying']);
            assert.deepEqual(backStackPaths(), ['dab/NowPlaying']);
            const ids = msgIds(ws);
            assert.ok(ids.includes('DabTunerStatus'));
            assert.ok(ids.includes('ChannelInfo'));
            assert.ok(ids.includes('ScanStatus'));
            assert.ok(ids.includes('DABTAStatus'));
            assert.equal(payloadOf(ws, 'DabTunerStatus').DabTunerStatus.operation_mode, 'NORMAL_MODE');
        } finally {
            settings.HARDWARE_CONFIG.dabData = prev;
        }
    });

    it('dabData Off sends POWER_OFF_MODE without ChannelInfo', () => {
        const prev = settings.HARDWARE_CONFIG.dabData;
        try {
            settings.HARDWARE_CONFIG.dabData = 'Off';
            const ws = createMockWs();
            dabApp.handleSelectDAB(ws);

            assert.equal(
                payloadOf(ws, 'DabTunerStatus').DabTunerStatus.operation_mode,
                'POWER_OFF_MODE'
            );
            assert.equal(msgIds(ws).includes('ChannelInfo'), false);
        } finally {
            settings.HARDWARE_CONFIG.dabData = prev;
        }
    });

    it('SelectScan and TAToggle flip scan and traffic alert state', () => {
        const ws = createMockWs();
        const initialScan = dabApp.getState().isScanOn;
        const initialTA = dabApp.getState().isTAOn;

        dabApp.events.SelectScan(ws);
        assert.equal(dabApp.getState().isScanOn, !initialScan);
        assert.equal(payloadOf(ws, 'ScanStatus').ScanOn, !initialScan);

        dabApp.events.TAToggle(ws);
        assert.equal(dabApp.getState().isTAOn, !initialTA);
        assert.equal(payloadOf(ws, 'DABTAStatus').DABTASetting, !initialTA);
    });

    it('DisplayStationList and DisplayDABSettings navigate to StationList and Settings', () => {
        const ws = createMockWs();
        dabApp.events.DisplayStationList(ws);
        dabApp.events.DisplayDABSettings(ws);
        assert.deepEqual(contextPaths(ws), ['dab/StationList', 'dab/Settings']);
    });

    it('SelectSource from dab returns to system/Entertainment', () => {
        const ws = createMockWs();
        dispatcher(ws, 'system', 'SelectDAB', {});
        ws.messages.length = 0;

        dispatcher(ws, 'dab', 'SelectSource', {});
        assert.deepEqual(contextPaths(ws), ['system/Entertainment']);
    });
});
