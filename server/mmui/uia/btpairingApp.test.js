const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const btpairingApp = require('./btpairingApp');
const settings = require('../services/settings');
const { createMockWs, contexts, payloadOf } = require('../../testing/mockWs');
const { useCleanState, setBackStack, backStack } = require('../../testing/state');

// What sendPhoneConnectedStatus (the status bar and the paired list) reports for the given
// head unit Bluetooth switch, the mock phone's own Bluetooth link, and the paired devices toggle.
function phoneStatus(bluetooth, link, devices = 'On') {
    settings.currentSettings.bluetooth = bluetooth;
    settings.HARDWARE_CONFIG.phoneBluetoothConnection = link;
    settings.HARDWARE_CONFIG.phoneBluetoothDevices = devices;
    const ws = createMockWs();
    btpairingApp.sendPhoneConnectedStatus(ws);
    return {
        list: payloadOf(ws, 'BTStatusAndList').pairedDeviceList,
        signal: payloadOf(ws, 'SignalStrengthStatus').signalStrengthValue,
        battery: payloadOf(ws, 'BatteryStatus')
    };
}

describe('btpairingApp', () => {
    const fixture = useCleanState();

    describe('Bluetooth state', () => {
        it('carries the switch, the head unit identity and the projection status', () => {
            for (const [bluetooth, devices, status, expectedCount] of [
                ['On', 'On', 1, 2],
                ['On', 'Off', 1, 0],
                ['Off', 'On', 0, 0]
            ]) {
                settings.currentSettings.bluetooth = bluetooth;
                settings.HARDWARE_CONFIG.phoneBluetoothDevices = devices;
                const ws = createMockWs();
                btpairingApp.sendBluetoothState(ws);

                const list = payloadOf(ws, 'BTStatusAndList').pairedDeviceList;
                assert.equal(list.status, status, `${bluetooth}/${devices}`);
                assert.equal(list.listItem.length, expectedCount, `${bluetooth}/${devices}`);
                assert.equal(payloadOf(ws, 'DeviceInfo').DeviceInfoMsg.deviceName, 'Mazda');
                const cpConnected =
                    (settings.HARDWARE_CONFIG.appleCarPlayAvailable === 'On' ||
                        settings.HARDWARE_CONFIG.appleWirelessCarPlayAvailable === 'On') &&
                    settings.HARDWARE_CONFIG.appleCarPlayConnection === 'On'
                        ? 1
                        : 0;
                const aaConnected =
                    settings.HARDWARE_CONFIG.androidAutoAvailable === 'On' &&
                    settings.HARDWARE_CONFIG.androidAutoConnection === 'On';
                assert.equal(
                    payloadOf(ws, 'CarPlayConnectionStatus').isCarPlayConnected,
                    cpConnected
                );
                assert.equal(
                    payloadOf(ws, 'AndroidAutoConnectionStatus').isAndroidAutoConnected,
                    aaConnected
                );
            }
        });

        it('the switch is saved and reported at once, without changing screen', () => {
            settings.currentSettings.bluetooth = 'Off';

            let ws = createMockWs();
            btpairingApp.events.ToggleBluetoothOn(ws);
            assert.equal(settings.currentSettings.bluetooth, 'On');
            assert.equal(payloadOf(ws, 'BTStatusAndList').pairedDeviceList.status, 1);
            assert.deepEqual(contexts(ws), []);

            ws = createMockWs();
            btpairingApp.events.ToggleBluetoothOff(ws);
            assert.equal(settings.currentSettings.bluetooth, 'Off');
            assert.equal(payloadOf(ws, 'BTStatusAndList').pairedDeviceList.status, 0);
            assert.equal(fixture.saves, 2);
        });
    });

    describe('the mock phone', () => {
        it('lists two paired devices when phoneBluetoothDevices is On, with the first connected when phoneBluetoothConnection is On', () => {
            const connected = phoneStatus('On', 'On');
            assert.equal(connected.list.listItem.length, 2);
            assert.equal(connected.list.listItem[0].itemLabel, 'iPhone 15 Pro');
            assert.equal(connected.list.listItem[0].status, 1);
            assert.equal(connected.list.listItem[0].connect_disconnect_Success, 3);
            assert.equal(connected.list.listItem[1].itemLabel, 'Pixel 8');
            assert.equal(connected.list.listItem[1].status, 0);
            assert.equal(connected.list.listItem[1].connect_disconnect_Success, 0);

            // The head unit's Bluetooth On, the phone's own off: both listed, neither connected.
            const linkOff = phoneStatus('On', 'Off');
            assert.equal(linkOff.list.listItem.length, 2);
            for (const device of linkOff.list.listItem) {
                assert.equal(device.status, 0);
                assert.equal(device.connect_disconnect_Success, 0);
            }

            assert.deepEqual(phoneStatus('On', 'On', 'Off').list.listItem, []);
            assert.deepEqual(phoneStatus('Off', 'On').list.listItem, []);
        });

        it('the status bar shows signal and battery only while Bluetooth is On', () => {
            const on = phoneStatus('On', 'On');
            assert.equal(on.signal, 4);
            assert.equal(on.battery.currValue, 4);
            assert.equal(on.battery.PhoneBatteryStatusAvailable, true);
            assert.equal(on.list.status, 1);
            assert.equal(on.list.listItem.length, 2);

            const off = phoneStatus('Off', 'On');
            assert.equal(off.signal, -1);
            assert.equal(off.battery.currValue, 0);
            assert.equal(off.battery.PhoneBatteryStatusAvailable, false);
            assert.equal(off.list.status, 0);
        });

        it('with the phone link off the emulator still shows signal and battery', () => {
            // The indicators follow the Bluetooth switch only (current emulator behaviour, not
            // checked on the car).
            assert.equal(phoneStatus('On', 'Off').signal, 4);
        });
    });

    describe('screens', () => {
        it('each screen refreshes the Bluetooth state, then opens its context', () => {
            for (const [eventId, expected] of [
                ['SelectBluetooth', 'BTConnectionManager'],
                ['SelectBluetoothSettings', 'BluetoothSettings'],
                ['AddNewDevice', 'Discoverable']
            ]) {
                setBackStack();
                const ws = createMockWs();
                btpairingApp.events[eventId](ws);
                assert.deepEqual(contexts(ws), [expected], eventId);
                assert.equal(ws.messages[0].msgId, 'BTStatusAndList', `${eventId}: state first`);
                assert.deepEqual(backStack(), [expected]);
            }
        });
    });

    describe('Cancel', () => {
        it('in Discoverable goes back through the real Add New Device flow', () => {
            btpairingApp.events.SelectBluetooth(createMockWs());
            btpairingApp.events.AddNewDevice(createMockWs());
            assert.deepEqual(backStack(), ['BTConnectionManager', 'Discoverable']);

            const ws = createMockWs();
            assert.equal(btpairingApp.handleCancel(ws), true);
            assert.deepEqual(backStack(), ['BTConnectionManager']);
            assert.deepEqual(contexts(ws), ['BTConnectionManager']);
        });

        it('in another Bluetooth context is not handled', () => {
            setBackStack(['btpairing', 'BTConnectionManager']);
            const ws = createMockWs();
            assert.equal(btpairingApp.handleCancel(ws), false);
            assert.deepEqual(ws.messages, []);
        });

        it('is not handled on an empty stack, outside btpairing, or without a screen below', () => {
            const ws = createMockWs();
            assert.equal(btpairingApp.handleCancel(ws), false, 'empty stack');

            setBackStack(['syssettings', 'Discoverable']);
            assert.equal(btpairingApp.handleCancel(ws), false, 'another application');

            setBackStack(['btpairing', 'Discoverable']);
            assert.equal(btpairingApp.handleCancel(ws), false, 'nothing to go back to');
            assert.deepEqual(backStack(), ['Discoverable'], 'the stack is left alone');
            assert.deepEqual(ws.messages, []);
        });
    });

    describe('change pair code', () => {
        it('ChangePairCode opens ChangePairCode and ChangePairCodeYes updates pairCode', () => {
            try {
                setBackStack(['btpairing', 'BluetoothSettings']);
                const ws = createMockWs();
                btpairingApp.events.ChangePairCode(ws);
                assert.deepEqual(contexts(ws), ['ChangePairCode']);

                const wsSave = createMockWs();
                btpairingApp.events.ChangePairCodeYes(wsSave, { payload: { input: '1234' } });
                assert.equal(btpairingApp.getPairCode(), '1234');
                assert.deepEqual(contexts(wsSave), ['BluetoothSettings']);
            } finally {
                btpairingApp.setPairCode('0000');
            }
        });
    });
});
