const WebSocketServer = require('ws').Server;
const logger = require('../logger');
const temperatureService = require('./services/temperatureService');
const muteService = require('./services/muteService');

// WebSocket endpoint for the emulator's own controls (the panel next to the GUI in the browser).
// It is deliberately separate from the guiifm socket: the GUI from jci/ must only see what the
// head unit would send, while these controls only exist in the emulator.
function createControlServer(port) {
    const server = new WebSocketServer({ port: port });

    server.on('connection', (ws) => {
        const sendTemperature = (state) =>
            ws.send(JSON.stringify({ type: 'temperature', state: state }));
        const sendMute = (state) => ws.send(JSON.stringify({ type: 'mute', state: state }));
        sendTemperature(temperatureService.getState());
        sendMute(muteService.getState());
        const unsubscribeTemperature = temperatureService.onChange(sendTemperature);
        const unsubscribeMute = muteService.onChange(sendMute);
        ws.on('close', () => {
            unsubscribeTemperature();
            unsubscribeMute();
        });
        ws.on('error', (error) => logger.error('control', 'WebSocket error: %s', error.message));
        ws.on('message', (raw) => {
            let data;
            try {
                data = JSON.parse(raw.toString());
            } catch {
                return;
            }
            if (data && data.type === 'setTemperature') {
                temperatureService.setTemperature(data.value);
            } else if (data && data.type === 'setMuted') {
                muteService.setMuted(data.muted);
            } else if (data && data.type === 'toggleMute') {
                muteService.toggleMute();
            }
        });
    });

    return server;
}

module.exports = { createControlServer: createControlServer };
