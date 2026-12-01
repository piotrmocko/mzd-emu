const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const usbaudioApp = require('./usbaudioApp');
const dispatcher = require('../dispatcher');
const settings = require('../services/settings');
const { createMockWs, contextPaths, msgIds, payloadOf } = require('../../testing/mockWs');
const { useCleanState, backStackPaths } = require('../../testing/state');

describe('usbaudioApp', () => {
    useCleanState();

    it('SelectUSBA sends device, track, cover art, playback state and opens usbaudio/NowPlaying', () => {
        const prev = settings.HARDWARE_CONFIG.usbaudioData;
        try {
            settings.HARDWARE_CONFIG.usbaudioData = 'On';
            const ws = createMockWs();
            dispatcher(ws, 'system', 'SelectUSBA', {});

            assert.deepEqual(contextPaths(ws), ['usbaudio/NowPlaying']);
            assert.deepEqual(backStackPaths(), ['usbaudio/NowPlaying']);
            const ids = msgIds(ws);
            assert.ok(ids.includes('TimedSbn_ConnectionStatus'));
            assert.ok(ids.includes('DeviceSelected'));
            assert.ok(ids.includes('NowPlayingData'));
            assert.ok(ids.includes('ObjectInfo'));
            assert.ok(ids.includes('CoverArt'));
            assert.ok(ids.includes('PlaybackStatus'));
            assert.ok(ids.includes('PlayerState'));
            assert.ok(ids.includes('RepeatShuffleStatus'));
            assert.equal(payloadOf(ws, 'CoverArt').path, '/emulator/album-cover.svg');
            assert.equal(payloadOf(ws, 'PlayerState').playerState, 'PLAY');
        } finally {
            settings.HARDWARE_CONFIG.usbaudioData = prev;
        }
    });

    it('usbaudioData Off sends DeviceDisabled', () => {
        const prev = settings.HARDWARE_CONFIG.usbaudioData;
        try {
            settings.HARDWARE_CONFIG.usbaudioData = 'Off';
            const ws = createMockWs();
            usbaudioApp.handleSelectUSBAudio(ws);

            assert.deepEqual(msgIds(ws), ['DeviceDisabled']);
            assert.deepEqual(contextPaths(ws), ['usbaudio/NowPlaying']);
        } finally {
            settings.HARDWARE_CONFIG.usbaudioData = prev;
        }
    });

    it('SelectRootFolder opens USBAudio root menu and SongList opens Songs with AllSongs path', () => {
        const ws = createMockWs();
        dispatcher(ws, 'usbaudio', 'SelectRootFolder', {});
        dispatcher(ws, 'usbaudio', 'SongList', {});

        assert.deepEqual(contextPaths(ws), ['usbaudio/USBAudio', 'usbaudio/Songs']);
        const songsCtxt = ws.messages.find((m) => m.ctxtId === 'Songs');
        assert.equal(songsCtxt.params.payload.path, 'AllSongs');
    });

    it('PlaySongIndex switches to the selected track and returns to NowPlaying', () => {
        const ws = createMockWs();
        dispatcher(ws, 'usbaudio', 'PlaySongIndex', { payload: { objectId: 2 } });

        assert.equal(usbaudioApp.getState().currentTrackIndex, 2);
        assert.equal(payloadOf(ws, 'ObjectInfo').title, usbaudioApp.MOCK_TRACKS[2].title);
        assert.equal(payloadOf(ws, 'CoverArt').path, '/emulator/album-cover.svg');
        assert.deepEqual(contextPaths(ws), ['usbaudio/NowPlaying']);
    });

    it('Global.Pause / Global.Resume and Repeat / Shuffle update state', () => {
        const ws = createMockWs();
        dispatcher(ws, 'system', 'SelectUSBA', {});
        ws.messages.length = 0;

        dispatcher(ws, 'Common', 'Global.Pause', {});
        assert.equal(payloadOf(ws, 'PlayerState').playerState, 'PAUSE');

        dispatcher(ws, 'Common', 'Global.Resume', {});
        assert.equal(payloadOf(ws, 'PlayerState').playerState, 'PLAY');

        dispatcher(ws, 'usbaudio', 'Repeat', {});
        assert.equal(payloadOf(ws, 'RepeatShuffleStatus').repeat, 'USBM_REPEAT_MODE_ONE');

        dispatcher(ws, 'usbaudio', 'Shuffle', {});
        assert.equal(payloadOf(ws, 'RepeatShuffleStatus').shuffle, 'USBM_SHUFFLE_MODE_TRACKS');
    });

    it('SelectSourceMenu from usbaudio returns to system/Entertainment', () => {
        const ws = createMockWs();
        dispatcher(ws, 'system', 'SelectUSBA', {});
        ws.messages.length = 0;

        dispatcher(ws, 'usbaudio', 'SelectSourceMenu', {});
        assert.deepEqual(contextPaths(ws), ['system/Entertainment']);
    });
});
