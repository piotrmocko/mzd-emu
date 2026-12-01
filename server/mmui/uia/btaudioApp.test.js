const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const btaudioApp = require('./btaudioApp');
const dispatcher = require('../dispatcher');
const settings = require('../services/settings');
const { createMockWs, contextPaths, msgIds, payloadOf } = require('../../testing/mockWs');
const { useCleanState, backStackPaths } = require('../../testing/state');

describe('btaudioApp', () => {
    useCleanState();

    it('SelectBTAudio sends DeviceInfo, ObjectInfo, PlayerState and opens NowPlayingAVRCP14', () => {
        const prev = settings.HARDWARE_CONFIG.btaudioData;
        try {
            settings.HARDWARE_CONFIG.btaudioData = 'On';
            const ws = createMockWs();
            dispatcher(ws, 'system', 'SelectBTAudio', {});

            assert.deepEqual(contextPaths(ws), ['btaudio/NowPlayingAVRCP14']);
            assert.deepEqual(backStackPaths(), ['btaudio/NowPlayingAVRCP14']);
            const ids = msgIds(ws);
            assert.ok(ids.includes('DeviceInfo'));
            assert.ok(ids.includes('ObjectInfo'));
            assert.ok(ids.includes('PlayerState'));
            assert.ok(ids.includes('ElapsedTime'));
            assert.equal(payloadOf(ws, 'DeviceInfo').connected, true);
        } finally {
            settings.HARDWARE_CONFIG.btaudioData = prev;
        }
    });

    it('btaudioData Off reports disconnected DeviceInfo', () => {
        const prev = settings.HARDWARE_CONFIG.btaudioData;
        try {
            settings.HARDWARE_CONFIG.btaudioData = 'Off';
            const ws = createMockWs();
            btaudioApp.handleSelectBTAudio(ws);

            assert.equal(payloadOf(ws, 'DeviceInfo').connected, false);
            assert.equal(msgIds(ws).includes('ObjectInfo'), false);
        } finally {
            settings.HARDWARE_CONFIG.btaudioData = prev;
        }
    });

    it('SelectRootMenu opens FileNavigation and SelectTrack switches track back to NowPlayingAVRCP14', () => {
        const ws = createMockWs();
        dispatcher(ws, 'btaudio', 'SelectRootMenu', {});

        assert.deepEqual(contextPaths(ws), ['btaudio/FileNavigation']);
        assert.equal(payloadOf(ws, 'CurrentFolder').isRootFolder, true);
        assert.equal(payloadOf(ws, 'CurrentFolder').subItemCount, btaudioApp.MOCK_TRACKS.length);

        ws.messages.length = 0;
        dispatcher(ws, 'btaudio', 'SelectTrack', { payload: { index: 1 } });
        assert.equal(btaudioApp.getState().currentTrackIndex, 1);
        assert.equal(
            payloadOf(ws, 'ObjectInfo').songDetails.titleInfo,
            btaudioApp.MOCK_TRACKS[1].titleInfo
        );
        assert.deepEqual(contextPaths(ws), ['btaudio/NowPlayingAVRCP14']);
    });

    it('Global.Pause / Global.Resume and ToggleShuffle / ToggleRepeat / ScanPlay update state', () => {
        const ws = createMockWs();
        dispatcher(ws, 'system', 'SelectBTAudio', {});
        ws.messages.length = 0;

        dispatcher(ws, 'common', 'Global.Pause', {});
        assert.equal(payloadOf(ws, 'PlayerState').playerState, 'PAUSED');

        dispatcher(ws, 'common', 'Global.Resume', {});
        assert.equal(payloadOf(ws, 'PlayerState').playerState, 'PLAYING');

        dispatcher(ws, 'btaudio', 'ToggleShuffle', {});
        assert.equal(payloadOf(ws, 'ShuffleState').shuffle, 'All');

        dispatcher(ws, 'btaudio', 'ToggleRepeat', {});
        assert.equal(payloadOf(ws, 'RepeatState').repeat, 'One');

        dispatcher(ws, 'btaudio', 'ScanPlay', {});
        assert.equal(payloadOf(ws, 'ScanState').scan, 'All');
    });

    it('SelectSource from btaudio returns to system/Entertainment', () => {
        const ws = createMockWs();
        dispatcher(ws, 'system', 'SelectBTAudio', {});
        ws.messages.length = 0;

        dispatcher(ws, 'btaudio', 'SelectSource', {});
        assert.deepEqual(contextPaths(ws), ['system/Entertainment']);
    });
});
