const logger = require('../../logger');

// Emulated entertainment audio mute state (volume-knob press on the head unit).
//
// In the firmware, Common.js listens for `Global.StatusUpdateVolumeOnOff` on `uiaId: "common"`
// with `payload.volumeOnOffStatus` ("VolumeOff" or "VolumeOn") and renders:
//   - a persistent WinkCtrl overlay (`IcnWinkMute.png`) on `NowPlaying4Tmplt` screens (e.g. FM Radio),
//   - a 3s WinkCtrl overlay on other Entertainment screens or when unmuting, or
//   - `TimedSbn_StatusUpdateVolumeOnOff` in the status bar on non-Entertainment screens.
let isMuted = false;
const clients = new Set();
const listeners = new Set();

function getState() {
    return { muted: isMuted };
}

function notify() {
    const state = getState();
    listeners.forEach((listener) => listener(state));
}

function sendMuteState(ws) {
    ws.send(
        JSON.stringify({
            msgType: 'msg',
            uiaId: 'common',
            msgId: 'Global.StatusUpdateVolumeOnOff',
            params: {
                payload: {
                    volumeOnOffStatus: isMuted ? 'VolumeOff' : 'VolumeOn'
                }
            }
        })
    );
}

function setMuted(muted) {
    const nextMuted = Boolean(muted);
    if (nextMuted === isMuted) {
        return;
    }
    isMuted = nextMuted;
    logger.info('mute', 'Audio %s', isMuted ? 'muted' : 'unmuted');
    clients.forEach((ws) => {
        sendMuteState(ws);
    });
    notify();
}

function toggleMute() {
    setMuted(!isMuted);
}

function attach(ws) {
    clients.add(ws);
    ws.once('close', () => {
        clients.delete(ws);
    });
}

function onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

module.exports = {
    attach: attach,
    onChange: onChange,
    sendMuteState: sendMuteState,
    setMuted: setMuted,
    toggleMute: toggleMute,
    getState: getState,
    isMuted: () => isMuted,
    reset: () => {
        isMuted = false;
    }
};
