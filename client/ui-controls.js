// Emulator-only controls shown next to the 800x480 head unit screen.
//
// Nothing here exists on the car and nothing is injected into the firmware GUI from jci/:
// the panel talks to the emulator server over its own WebSocket (controlPort), and the server
// then behaves like the car's services would (see mmui/temperatureService.js).
(function () {
    'use strict';

    // The head unit screen is a fixed 800x480 block in the corner (ui-wayland.js), so the
    // panel takes the free space on its right.
    var PANEL_LEFT = 830;
    var SEND_THROTTLE_MS = 80;
    var RECONNECT_MS = 2000;

    var socket = null;
    var state = null;
    var muteState = { muted: false };
    var sendTimer = null;
    var ui = {};

    function el(tag, css, text) {
        var node = document.createElement(tag);
        if (css) {
            node.style.cssText = css;
        }
        if (text) {
            node.textContent = text;
        }
        return node;
    }

    // Whether to show what lies outside the 800x480 screen (the head unit cuts it off).
    var OUTSIDE_CLASS = 'emulator-show-outside';
    var OUTSIDE_KEY = 'emulator.showOutside';

    function buildOutsideSwitch() {
        var row = el('label', 'display:block;margin-top:14px;font-size:13px;cursor:default;');
        var box = el('input', 'margin:0 6px 0 0;vertical-align:middle;');
        box.type = 'checkbox';
        box.checked = localStorage.getItem(OUTSIDE_KEY) === '1';
        function apply() {
            document.documentElement.classList.toggle(OUTSIDE_CLASS, box.checked);
            localStorage.setItem(OUTSIDE_KEY, box.checked ? '1' : '0');
        }
        box.addEventListener('change', apply);
        apply();
        row.appendChild(box);
        row.appendChild(document.createTextNode('Show what lies outside the screen'));
        row.appendChild(
            el(
                'div',
                'color:#777;font-size:11px;margin:2px 0 0 20px;',
                'Dimmed; the head unit cuts it off.'
            )
        );
        return row;
    }

    function jumpToScreen(screenId) {
        var fw = window.framework;
        if (!fw || !fw.sendEventToMmui) {
            return;
        }
        switch (screenId) {
            case 'home':
            case 'system/HomeScreen':
                fw.sendEventToMmui('system', 'Global.IntentHome');
                break;
            case 'entertainment':
            case 'system/Entertainment':
                fw.sendEventToMmui('system', 'SelectEntertainment');
                break;
            case 'communication':
            case 'system/Communication':
                fw.sendEventToMmui('system', 'SelectCommunication');
                break;
            case 'fmradio':
            case 'radio':
            case 'fmradio/NowPlaying':
                fw.sendEventToMmui('system', 'SelectRadioFM');
                break;
            case 'tune':
            case 'fmradio/Tune':
                fw.sendEventToMmui('fmradio', 'SelectTune');
                break;
            case 'stationlist':
            case 'fmradio/StationList':
                fw.sendEventToMmui('fmradio', 'SelectStationList');
                break;
            case 'dialpad':
            case 'phone':
            case 'phone/DialPad':
                fw.sendEventToMmui('system', 'SelectPhone');
                break;
            case 'recentcalls':
            case 'callhistory':
            case 'phone/RecentCalls':
                fw.sendEventToMmui('system', 'SelectCallHistory');
                break;
            case 'call':
            case 'activecall':
            case 'phone/ActiveCall':
                fw.sendEventToMmui('phone', 'CallDialpadNumber', {
                    payload: { number: '555-0142' }
                });
                break;
            case 'phone/HangUpCall':
                fw.sendEventToMmui('phone', 'HangUpCall');
                break;
            case 'dtmf':
            case 'phone/ActiveCallDTMF':
                fw.sendEventToMmui('phone', 'SelectDtmfShow');
                break;
            case 'contacts':
            case 'contacts/Contacts':
                fw.sendEventToMmui('system', 'SelectContacts');
                break;
            case 'sms':
            case 'smsinbox':
            case 'sms/SMSInbox':
                fw.sendEventToMmui('system', 'SelectSms');
                break;
            case 'smsdetail':
            case 'sms/SMSMessageDetail':
                fw.sendEventToMmui('sms', 'SelectConversation');
                break;
            case 'keyboard':
            case 'netmgmt/KeyboardInput':
                fw.sendEventToMmui('netmgmt', 'SelectKeyboardInput');
                break;
            case 'compose':
            case 'syssettings/ComposeMessage':
                fw.sendEventToMmui('syssettings', 'SelectComposeMessage');
                break;
            case 'fmsettings':
            case 'fmradio/Settings':
                fw.sendEventToMmui('fmradio', 'SelectSettings');
                break;
            case 'commsettings':
            case 'syssettings/CommunicationSettings':
                fw.sendEventToMmui('syssettings', 'SelectCommunicationSettings');
                break;
            case 'presetmessages':
            case 'syssettings/PresetMessages':
                fw.sendEventToMmui('syssettings', 'SelectPresetMessages');
                break;
            case 'display':
            case 'syssettings/DisplayTab':
                fw.sendEventToMmui('system', 'Global.IntentSettingsTab', {
                    payload: { settingsTab: 'Display' }
                });
                break;
            case 'displayoff':
            case 'system/DisplayOff':
                fw.sendEventToMmui('syssettings', 'SelectDisplayOff');
                break;
            case 'displayclock':
            case 'system/DisplayClock':
                fw.sendEventToMmui('syssettings', 'SelectDisplayClock');
                break;
            case 'backupcamera':
            case 'backupparking/BackupCameraDisplay':
                fw.sendEventToMmui('backupparking', 'SelectBackupCameraDisplay');
                break;
            case 'bucpsm':
            case 'backupparking/BUCAndPSMDisplay':
                fw.sendEventToMmui('backupparking', 'SelectBUCAndPSMDisplay');
                break;
            case 'backupvideosettings':
            case 'backupparking/VideoSettings':
                fw.sendEventToMmui('backupparking', 'SelectBackupVideoSettings');
                break;
            case 'tvmcamera':
            case 'backupparking/TVMCameraDisplay':
                fw.sendEventToMmui('backupparking', 'SelectTVMCameraDisplay');
                break;
            case 'tvminhibit':
            case 'backupparking/TVMCameraInhibit':
                fw.sendEventToMmui('backupparking', 'SelectTVMCameraInhibit');
                break;
            case 'parkingsensor':
            case 'backupparking/ParkingSensorDisplay':
                fw.sendEventToMmui('backupparking', 'SelectParkingSensorDisplay');
                break;
        }
    }

    function buildScreenNavigator() {
        var section = el('div', 'margin-top:16px;padding-top:14px;border-top:1px solid #eee;');
        section.appendChild(
            el('div', 'font-weight:bold;margin-bottom:6px;', 'Simulated Apps & Views')
        );

        var quickRow = el(
            'div',
            'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px;'
        );
        var quickButtons = [
            { label: '⌨️ Full Keyboard', screen: 'netmgmt/KeyboardInput', bg: '#4a69bd' },
            { label: '📞 Phone Dialpad', screen: 'phone/DialPad', bg: '#0078d4' },
            { label: '📇 Contacts', screen: 'contacts/Contacts', bg: '#10ac84' },
            { label: '💬 Text Messages', screen: 'sms/SMSInbox', bg: '#e58e26' },
            { label: '📻 FM Radio', screen: 'fmradio/NowPlaying', bg: '#6c5ce7' },
            { label: '📋 Call History', screen: 'phone/RecentCalls', bg: '#0984e3' }
        ];

        var select = el('select', 'width:100%;padding:6px;font-size:13px;margin-bottom:8px;');

        quickButtons.forEach(function (qb) {
            var btn = el(
                'button',
                'padding:6px;font-size:11px;font-weight:bold;cursor:pointer;background:' +
                    qb.bg +
                    ';color:#fff;border:none;border-radius:3px;text-align:center;',
                qb.label
            );
            btn.addEventListener('click', function () {
                jumpToScreen(qb.screen);
                select.value = qb.screen;
            });
            quickRow.appendChild(btn);
        });
        section.appendChild(quickRow);

        var screens = [
            { id: 'netmgmt/KeyboardInput', label: 'Full Keyboard (Wi-Fi "spacja")' },
            { id: 'syssettings/ComposeMessage', label: 'Full Keyboard (Edit Message)' },
            { id: 'phone/DialPad', label: 'Phone Dialer (DialPad2)' },
            { id: 'phone/RecentCalls', label: 'Call History (RecentCalls)' },
            { id: 'phone/ActiveCall', label: 'Active Phone Call' },
            { id: 'phone/ActiveCallDTMF', label: 'In-Call DTMF Dialpad' },
            { id: 'contacts/Contacts', label: 'Contacts (Letter Index)' },
            { id: 'sms/SMSInbox', label: 'Text Messages (SMS Inbox)' },
            { id: 'sms/SMSMessageDetail', label: 'SMS Message Detail' },
            { id: 'fmradio/NowPlaying', label: 'FM Radio (Now Playing)' },
            { id: 'fmradio/Tune', label: 'FM Radio (Tuner Dial)' },
            { id: 'fmradio/StationList', label: 'FM Radio (Station List)' },
            { id: 'fmradio/Settings', label: 'FM Radio Settings' },
            { id: 'syssettings/CommunicationSettings', label: 'Communication Settings' },
            { id: 'syssettings/PresetMessages', label: 'Communication: Preset Messages' },
            { id: 'system/Communication', label: 'Communication Menu' },
            { id: 'system/Entertainment', label: 'Entertainment Menu' },
            { id: 'system/HomeScreen', label: 'Home Screen' },
            { id: 'syssettings/DisplayTab', label: 'Settings: Display Tab' },
            { id: 'system/DisplayOff', label: 'Display: Turn Display Off' },
            { id: 'system/DisplayClock', label: 'Display: Turn Off & Show Clock' },
            { id: 'backupparking/BackupCameraDisplay', label: 'Backup Camera' },
            { id: 'backupparking/BUCAndPSMDisplay', label: 'Backup Camera + PSM' },
            { id: 'backupparking/VideoSettings', label: 'Backup Camera: Video Settings' },
            { id: 'backupparking/TVMCameraDisplay', label: '360° View (TVM Camera)' },
            { id: 'backupparking/TVMCameraInhibit', label: '360° View (TVM Inhibit)' },
            { id: 'backupparking/ParkingSensorDisplay', label: 'Parking Sensor Display' }
        ];

        screens.forEach(function (s) {
            var opt = el('option', '', s.label);
            opt.value = s.id;
            select.appendChild(opt);
        });
        section.appendChild(select);

        var btnRow = el('div', 'display:flex;gap:6px;margin-bottom:8px;');
        var jumpBtn = el(
            'button',
            'flex:1;padding:6px 10px;font-size:12px;cursor:pointer;background:#0078d4;color:#fff;border:none;border-radius:3px;',
            'Open View'
        );
        jumpBtn.addEventListener('click', function () {
            jumpToScreen(select.value);
        });
        btnRow.appendChild(jumpBtn);

        var callBtn = el(
            'button',
            'flex:1;padding:6px 10px;font-size:12px;cursor:pointer;background:#28a745;color:#fff;border:none;border-radius:3px;',
            'Toggle Call'
        );
        var callActive = false;
        callBtn.addEventListener('click', function () {
            callActive = !callActive;
            if (callActive) {
                jumpToScreen('phone/ActiveCall');
                callBtn.textContent = 'End Call';
                callBtn.style.background = '#dc3545';
            } else {
                jumpToScreen('phone/HangUpCall');
                callBtn.textContent = 'Toggle Call';
                callBtn.style.background = '#28a745';
            }
        });
        btnRow.appendChild(callBtn);
        section.appendChild(btnRow);

        var hint = el(
            'div',
            'color:#777;font-size:11px;',
            'Or pass URL param ?screen=dialpad, fmradio, contacts, sms, call, keyboard'
        );
        section.appendChild(hint);

        return section;
    }

    function checkUrlScreenParam() {
        var params = new URLSearchParams(window.location.search);
        var screen = params.get('screen');
        if (!screen) {
            return;
        }
        var attempts = 0;
        var timer = setInterval(function () {
            attempts++;
            var fw = window.framework;
            if (fw && fw.sendEventToMmui && fw._currentContext) {
                clearInterval(timer);
                setTimeout(function () {
                    jumpToScreen(screen);
                }, 400);
            } else if (attempts > 60) {
                clearInterval(timer);
            }
        }, 100);
    }

    function buildPanel() {
        var panel = el(
            'div',
            'position:fixed;top:0;left:' +
                PANEL_LEFT +
                'px;width:300px;padding:14px 16px;box-sizing:border-box;' +
                'font:14px/1.4 sans-serif;color:#222;background:#fff;' +
                'border-left:1px solid #ccc;min-height:480px;z-index:2147483647;'
        );
        // ui-polyfills.html keeps the normal arrow cursor on this id.
        panel.id = 'emulator-controls';
        panel.appendChild(el('div', 'font-weight:bold;font-size:16px;', 'Emulator controls'));
        panel.appendChild(
            el('div', 'color:#777;font-size:12px;margin-bottom:14px;', 'Not part of the head unit')
        );

        panel.appendChild(el('div', '', 'Display temperature'));
        ui.value = el('div', 'font-size:28px;font-weight:bold;margin:4px 0;', '-- °C');
        panel.appendChild(ui.value);

        ui.slider = el('input', 'width:100%;margin:0;');
        ui.slider.type = 'range';
        ui.slider.step = '1';
        ui.slider.addEventListener('input', onSlide);
        panel.appendChild(ui.slider);

        // Threshold marks under the slider.
        ui.marks = el('div', 'position:relative;height:30px;font-size:11px;color:#777;');
        panel.appendChild(ui.marks);

        ui.status = el('div', 'margin-top:8px;font-weight:bold;', '');
        panel.appendChild(ui.status);
        ui.note = el('div', 'margin-top:6px;color:#666;font-size:12px;', '');
        panel.appendChild(ui.note);
        panel.appendChild(buildOutsideSwitch());
        panel.appendChild(buildMuteControl());
        panel.appendChild(buildScreenNavigator());
        ui.link = el('div', 'margin-top:14px;font-size:12px;color:#999;', 'Connecting…');
        panel.appendChild(ui.link);
        // Outside the body: the body clips everything to the 800x480 screen.
        document.documentElement.appendChild(panel);
    }

    function sendMuteToggle() {
        if (socket && socket.readyState === 1) {
            socket.send(JSON.stringify({ type: 'toggleMute' }));
        }
    }

    function buildMuteControl() {
        var section = el('div', 'margin-top:14px;padding-top:14px;border-top:1px solid #eee;');
        var header = el(
            'div',
            'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;'
        );
        header.appendChild(el('span', 'font-weight:bold;', 'Audio'));
        ui.muteStatus = el('span', 'font-weight:bold;color:#2a7;', 'Unmuted');
        header.appendChild(ui.muteStatus);
        section.appendChild(header);

        ui.muteBtn = el(
            'button',
            'width:100%;padding:6px 10px;font-size:12px;font-weight:bold;cursor:pointer;background:#0078d4;color:#fff;border:none;border-radius:3px;',
            'Mute Audio'
        );
        ui.muteBtn.disabled = true;
        ui.muteBtn.addEventListener('click', sendMuteToggle);
        section.appendChild(ui.muteBtn);

        section.appendChild(
            el(
                'div',
                'margin-top:6px;color:#666;font-size:11px;',
                'Shows persistent mute screen on Now Playing views (e.g. FM Radio). Shortcut: V.'
            )
        );
        return section;
    }

    function renderMute() {
        if (!ui.muteBtn || !ui.muteStatus) {
            return;
        }
        var connected = Boolean(socket && socket.readyState === 1);
        var muted = Boolean(muteState && muteState.muted);
        ui.muteBtn.disabled = !connected;
        ui.muteBtn.style.opacity = connected ? '1' : '0.6';
        ui.muteBtn.style.cursor = connected ? 'pointer' : 'default';
        ui.muteBtn.textContent = muted ? 'Unmute Audio' : 'Mute Audio';
        ui.muteBtn.style.background = muted ? '#dc3545' : '#0078d4';
        ui.muteStatus.textContent = muted ? 'MUTED' : 'Unmuted';
        ui.muteStatus.style.color = muted ? '#c00' : '#2a7';
    }

    function addMark(percent, label, color) {
        var mark = el(
            'div',
            'position:absolute;top:0;left:' +
                percent +
                '%;transform:translateX(-50%);' +
                'text-align:center;color:' +
                color +
                ';white-space:nowrap;'
        );
        mark.appendChild(el('div', 'height:6px;width:1px;background:' + color + ';margin:0 auto;'));
        mark.appendChild(el('div', '', label));
        ui.marks.appendChild(mark);
    }

    function render() {
        if (!state) {
            return;
        }
        var span = state.maxC - state.minC;
        ui.slider.min = state.minC;
        ui.slider.max = state.maxC;
        if (document.activeElement !== ui.slider) {
            ui.slider.value = state.temperatureC;
        }
        ui.value.textContent = state.temperatureC + ' °C';
        if (!ui.marks.firstChild) {
            addMark(0, state.minC, '#777');
            addMark(((state.clearAtC - state.minC) / span) * 100, state.clearAtC, '#c80');
            addMark(((state.warnAtC - state.minC) / span) * 100, state.warnAtC, '#c00');
            addMark(100, state.maxC, '#777');
        }
        ui.status.textContent = state.over ? 'Over-temperature: ON' : 'Over-temperature: off';
        ui.status.style.color = state.over ? '#c00' : '#2a7';
        ui.note.textContent =
            'Warning from ' +
            state.warnAtC +
            ' °C, ends below ' +
            state.clearAtC +
            ' °C. The unit checks the sensor every ' +
            state.pollIntervalMs / 1000 +
            ' s.';
    }

    function onSlide() {
        var value = Number(ui.slider.value);
        ui.value.textContent = value + ' °C';
        if (sendTimer) {
            return;
        }
        sendTimer = setTimeout(function () {
            sendTimer = null;
            if (socket && socket.readyState === 1) {
                socket.send(
                    JSON.stringify({ type: 'setTemperature', value: Number(ui.slider.value) })
                );
            }
        }, SEND_THROTTLE_MS);
    }

    function connect(port) {
        socket = new WebSocket('ws://' + location.hostname + ':' + port);
        socket.onopen = function () {
            ui.link.textContent = 'Connected to the emulator';
            renderMute();
        };
        socket.onmessage = function (event) {
            var message = JSON.parse(event.data);
            if (message.type === 'temperature') {
                state = message.state;
                render();
            } else if (message.type === 'mute') {
                muteState = message.state || { muted: false };
                renderMute();
            }
        };
        socket.onclose = function () {
            ui.link.textContent = 'Emulator not connected, retrying…';
            renderMute();
            setTimeout(function () {
                connect(port);
            }, RECONNECT_MS);
        };
    }

    function buildCameraSvg(withPsm) {
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">' +
            '<defs>' +
            '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#93c5fd"/><stop offset="100%" stop-color="#dbeafe"/>' +
            '</linearGradient>' +
            '<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#78716c"/><stop offset="45%" stop-color="#57534e"/><stop offset="100%" stop-color="#3f3f46"/>' +
            '</linearGradient>' +
            '</defs>' +
            // Full-screen 800x480 camera feed
            '<rect width="800" height="90" fill="url(#sky)"/>' +
            '<rect y="90" width="800" height="390" fill="url(#ground)"/>' +
            // Curb & horizon
            '<rect y="88" width="800" height="10" fill="#a8a29e"/>' +
            '<path d="M0,385 Q400,360 800,385 L800,480 L0,480 Z" fill="#27272a" opacity="0.45"/>' +
            // White solid perspective guide lines (matching Mazda 6 GJ photo)
            '<line x1="205" y1="480" x2="345" y2="235" stroke="#ffffff" stroke-width="6"/>' +
            '<line x1="595" y1="480" x2="455" y2="235" stroke="#ffffff" stroke-width="6"/>' +
            // Green / Yellow / Red outer segments along the white lines
            '<line x1="336" y1="250" x2="314" y2="288" stroke="#22c55e" stroke-width="5"/>' +
            '<line x1="464" y1="250" x2="486" y2="288" stroke="#22c55e" stroke-width="5"/>' +
            '<line x1="306" y1="302" x2="274" y2="358" stroke="#facc15" stroke-width="6"/>' +
            '<line x1="494" y1="302" x2="526" y2="358" stroke="#facc15" stroke-width="6"/>' +
            '<line x1="264" y1="374" x2="220" y2="452" stroke="#ef4444" stroke-width="7"/>' +
            '<line x1="536" y1="374" x2="580" y2="452" stroke="#ef4444" stroke-width="7"/>' +
            // Red dashed horizontal bumper arc
            '<path d="M195,430 Q400,398 605,430" fill="none" stroke="#ef4444" stroke-width="5" stroke-dasharray="14 10"/>' +
            // Bottom-center safety text with dark outline
            '<text x="400" y="458" fill="#ffffff" stroke="#000000" stroke-width="3" paint-order="stroke" font-family="sans-serif" font-size="18" text-anchor="middle">Check surroundings for safety</text>' +
            (withPsm
                ? '<g transform="translate(650,24)">' +
                  '<rect x="0" y="0" width="110" height="215" rx="55" fill="rgba(0,0,0,0.72)"/>' +
                  // Front radar arcs
                  '<path d="M20,42 Q55,14 90,42" fill="none" stroke="#374151" stroke-width="9"/>' +
                  '<path d="M27,54 Q55,30 83,54" fill="none" stroke="#22c55e" stroke-width="8"/>' +
                  // Rear radar arcs
                  '<path d="M20,173 Q55,201 90,173" fill="none" stroke="#374151" stroke-width="9"/>' +
                  '<path d="M27,161 Q55,185 83,161" fill="none" stroke="#eab308" stroke-width="8"/>' +
                  // White top-down car
                  '<rect x="36" y="60" width="38" height="95" rx="14" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>' +
                  '<rect x="41" y="76" width="28" height="18" rx="4" fill="#1e293b"/>' +
                  '<rect x="41" y="126" width="28" height="14" rx="3" fill="#1e293b"/>' +
                  '</g>'
                : '') +
            '</svg>'
        );
    }

    function buildTvm360Svg() {
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">' +
            '<rect width="800" height="480" fill="#000000"/>' +
            // Top safety text
            '<text x="252" y="28" fill="#ffffff" font-family="sans-serif" font-size="16" text-anchor="middle">Check surroundings for safety</text>' +
            // Left camera box
            '<rect x="16" y="42" width="472" height="332" fill="#4b5563"/>' +
            '<rect x="16" y="42" width="472" height="62" fill="#93c5fd"/>' +
            '<rect x="16" y="102" width="472" height="10" fill="#a8a29e"/>' +
            // Cyan/yellow/red guidelines (matching 360 split-screen photo)
            '<line x1="168" y1="205" x2="88" y2="372" stroke="#38bdf8" stroke-width="4" stroke-dasharray="10 6"/>' +
            '<line x1="336" y1="205" x2="416" y2="372" stroke="#38bdf8" stroke-width="4" stroke-dasharray="10 6"/>' +
            '<line x1="145" y1="255" x2="359" y2="255" stroke="#facc15" stroke-width="4"/>' +
            '<line x1="108" y1="332" x2="396" y2="332" stroke="#ef4444" stroke-width="5"/>' +
            '<line x1="108" y1="332" x2="88" y2="372" stroke="#ef4444" stroke-width="6"/>' +
            '<line x1="396" y1="332" x2="416" y2="372" stroke="#ef4444" stroke-width="6"/>' +
            // Right 360 top-down stitched view
            '<rect x="500" y="42" width="284" height="372" fill="#52525b"/>' +
            // Stitched camera trapezoid seams
            '<polygon points="500,42 784,42 678,125 606,125" fill="#71717a" stroke="#18181b" stroke-width="1.5"/>' +
            '<polygon points="500,414 784,414 678,305 606,305" fill="#71717a" stroke="#18181b" stroke-width="1.5"/>' +
            // Rear yellow trajectory lines in 360 pane
            '<line x1="612" y1="312" x2="604" y2="410" stroke="#facc15" stroke-width="4"/>' +
            '<line x1="672" y1="312" x2="680" y2="410" stroke="#facc15" stroke-width="4"/>' +
            // Top-down car in 360 pane
            '<rect x="602" y="122" width="80" height="186" rx="26" fill="#e2e8f0" stroke="#18181b" stroke-width="3"/>' +
            '<rect x="614" y="156" width="56" height="36" rx="6" fill="#1e293b"/>' +
            '<rect x="614" y="250" width="56" height="24" rx="5" fill="#1e293b"/>' +
            '<rect x="593" y="168" width="9" height="16" rx="3" fill="#cbd5e1"/>' +
            '<rect x="682" y="168" width="9" height="16" rx="3" fill="#cbd5e1"/>' +
            // Bottom-right P/// OFF + mini car icon
            '<text x="415" y="440" fill="#f8fafc" font-family="sans-serif" font-size="18" font-weight="bold">P///</text>' +
            '<text x="415" y="458" fill="#f8fafc" font-family="sans-serif" font-size="13" font-weight="bold">OFF</text>' +
            '<rect x="466" y="428" width="18" height="32" rx="6" fill="none" stroke="#f8fafc" stroke-width="2"/>' +
            '</svg>'
        );
    }

    function buildTvmInhibitSvg() {
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">' +
            '<rect width="800" height="480" fill="#000000"/>' +
            '<text x="400" y="28" fill="#ffffff" font-family="sans-serif" font-size="16" text-anchor="middle">Check surroundings for safety</text>' +
            // Wide fisheye camera feed
            '<rect x="16" y="42" width="768" height="346" fill="#57534e"/>' +
            '<rect x="16" y="42" width="768" height="62" fill="#93c5fd"/>' +
            // Blue bumper corners at bottom-left and bottom-right
            '<path d="M16,290 Q55,360 110,388 L16,388 Z" fill="#1d4ed8"/>' +
            '<path d="M784,290 Q745,360 690,388 L784,388 Z" fill="#1d4ed8"/>' +
            // Wide cyan & red side guide ticks
            '<path d="M165,245 Q130,305 110,340" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="10 6"/>' +
            '<path d="M635,245 Q670,305 690,340" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="10 6"/>' +
            '<line x1="115" y1="335" x2="100" y2="358" stroke="#ef4444" stroke-width="6"/>' +
            '<line x1="685" y1="335" x2="700" y2="358" stroke="#ef4444" stroke-width="6"/>' +
            // Bottom-right car icon with front sensor arc
            '<path d="M736,416 Q750,406 764,416" fill="none" stroke="#facc15" stroke-width="3"/>' +
            '<rect x="741" y="422" width="18" height="32" rx="6" fill="none" stroke="#f8fafc" stroke-width="2"/>' +
            '</svg>'
        );
    }

    function buildParkingSensorOnlySvg() {
        return (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480" width="800" height="480">' +
            '<rect width="800" height="480" fill="#0f172a"/>' +
            '<path d="M330,110 Q400,72 470,110" fill="none" stroke="#22c55e" stroke-width="10" opacity="0.85"/>' +
            '<path d="M342,130 Q400,100 458,130" fill="none" stroke="#eab308" stroke-width="8" opacity="0.85"/>' +
            '<path d="M330,370 Q400,408 470,370" fill="none" stroke="#ef4444" stroke-width="10" opacity="0.9"/>' +
            '<path d="M342,350 Q400,380 458,350" fill="none" stroke="#eab308" stroke-width="8" opacity="0.85"/>' +
            '<rect x="356" y="144" width="88" height="192" rx="26" fill="#e2e8f0" stroke="#334155" stroke-width="3"/>' +
            '<rect x="368" y="176" width="64" height="38" rx="6" fill="#1e293b"/>' +
            '<rect x="368" y="274" width="64" height="28" rx="5" fill="#1e293b"/>' +
            '<text x="400" y="452" fill="#cbd5e1" font-family="sans-serif" font-size="15" text-anchor="middle">Parking Sensor Display</text>' +
            '</svg>'
        );
    }

    var natguiBackdrop = null;
    var lastBackdropKey = '';

    function isPsmDrawerOpen() {
        if (
            document.querySelector(
                '.ScreenSettings2CtrlSecondaryOpenBtn_En, .ScreenSettings2CtrlSlidePsmClosed'
            )
        ) {
            return false;
        }
        return true;
    }

    function syncNatguiBackdrop() {
        var fw = window.framework;
        var uiaId = fw && fw.getCurrentApp ? fw.getCurrentApp() : '';
        var ctxtId = fw && fw.getCurrCtxtId ? fw.getCurrCtxtId() : '';
        var psmOpen = ctxtId === 'BUCAndPSMDisplay' ? isPsmDrawerOpen() : false;
        var key = uiaId && ctxtId ? uiaId + '/' + ctxtId + ':' + (psmOpen ? '1' : '0') : '';
        if (key === lastBackdropKey) {
            return;
        }
        lastBackdropKey = key;
        if (!natguiBackdrop) {
            natguiBackdrop = document.createElement('div');
            natguiBackdrop.id = 'mzd-emu-natgui-backdrop';
            natguiBackdrop.style.cssText =
                'position:fixed;top:0;left:0;width:800px;height:480px;pointer-events:none;z-index:0;display:none;';
            document.body.insertBefore(natguiBackdrop, document.body.firstChild);
        }
        if (uiaId !== 'backupparking') {
            natguiBackdrop.style.display = 'none';
            natguiBackdrop.innerHTML = '';
            return;
        }
        natguiBackdrop.style.display = 'block';
        if (ctxtId === 'ParkingSensorDisplay') {
            natguiBackdrop.innerHTML = buildParkingSensorOnlySvg();
        } else if (ctxtId === 'TVMCameraInhibit' || ctxtId === 'TVMVideoSettingsInhibit') {
            natguiBackdrop.innerHTML = buildTvmInhibitSvg();
        } else if (ctxtId === 'TVMCameraDisplay' || ctxtId === 'TVMVideoSettings') {
            natguiBackdrop.innerHTML = buildTvm360Svg();
        } else if (ctxtId === 'BUCAndPSMDisplay') {
            natguiBackdrop.innerHTML = buildCameraSvg(psmOpen);
        } else {
            natguiBackdrop.innerHTML = buildCameraSvg(false);
        }
    }

    function onKeyDown(event) {
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }
        var target = event.target;
        var tag = target && target.tagName ? target.tagName.toUpperCase() : '';
        if (
            tag === 'INPUT' ||
            tag === 'SELECT' ||
            tag === 'TEXTAREA' ||
            (target && target.isContentEditable)
        ) {
            return;
        }
        if (event.key === 'v' || event.key === 'V') {
            sendMuteToggle();
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        buildPanel();
        renderMute();
        checkUrlScreenParam();
        document.addEventListener('keydown', onKeyDown);
        setInterval(syncNatguiBackdrop, 120);
        // The port is the server's setting, read from the same file the servers use.
        fetch('/emulator/runtime.json')
            .then(function (r) {
                return r.json();
            })
            .then(function (runtime) {
                connect(runtime.controlPort);
            });
    });
})();
