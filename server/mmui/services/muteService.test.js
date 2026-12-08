const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const muteService = require('./muteService');
const { createMockWs } = require('../../testing/mockWs');
const { useCleanState } = require('../../testing/state');

function createClient(t) {
    const ws = createMockWs();
    muteService.attach(ws);
    t.after(() => ws.close());
    return ws;
}

const volumeMessages = (ws) =>
    ws.messages
        .filter((m) => m.uiaId === 'common' && m.msgId === 'Global.StatusUpdateVolumeOnOff')
        .map((m) => m.params.payload.volumeOnOffStatus);

describe('muteService', () => {
    useCleanState();

    it('starts unmuted', () => {
        assert.equal(muteService.isMuted(), false);
        assert.deepEqual(muteService.getState(), { muted: false });
    });

    it('setMuted emits Global.StatusUpdateVolumeOnOff to attached clients when state changes', (t) => {
        const ws = createClient(t);

        muteService.setMuted(true);
        assert.equal(muteService.isMuted(), true);
        assert.deepEqual(volumeMessages(ws), ['VolumeOff']);

        // Repeated calls with the same state are ignored.
        muteService.setMuted(true);
        assert.deepEqual(volumeMessages(ws), ['VolumeOff']);

        muteService.setMuted(false);
        assert.equal(muteService.isMuted(), false);
        assert.deepEqual(volumeMessages(ws), ['VolumeOff', 'VolumeOn']);
    });

    it('toggleMute flips state and notifies listeners', (t) => {
        const ws = createClient(t);
        const events = [];
        const unsubscribe = muteService.onChange((state) => events.push(state));
        t.after(unsubscribe);

        muteService.toggleMute();
        muteService.toggleMute();

        assert.deepEqual(events, [{ muted: true }, { muted: false }]);
        assert.deepEqual(volumeMessages(ws), ['VolumeOff', 'VolumeOn']);
    });

    it('disconnected GUI clients stop receiving mute updates', (t) => {
        const gone = createClient(t);
        const active = createClient(t);

        gone.close();
        muteService.setMuted(true);

        assert.deepEqual(volumeMessages(gone), []);
        assert.deepEqual(volumeMessages(active), ['VolumeOff']);
    });

    it('reset restores the unmuted state', () => {
        muteService.setMuted(true);
        assert.equal(muteService.isMuted(), true);

        muteService.reset();
        assert.equal(muteService.isMuted(), false);
    });
});
