var altar = (altar || {});
altar.webaphone = (altar.webaphone || {});

(function(namespace) {
    var JanusWebphone = function(config, changeListener) {

        const PHONE_STATES = {
            UNINITIALIZED: 'uninitialized',
            INITIALIZING: 'initializing',
            INICIALIZED: 'initialized',
            REGISTERING: 'registering',
            REGISTERED: 'registered',
            REGISTER_FAILED: 'register-failed',
            UNREGISTER: 'unregister',
            INCOMING: 'incoming',
            ANSWERING: 'answering',
            CALL: 'call',
            CALLING: 'calling',
            READY: 'ready',
            ERROR: 'error'
        }

        var publicInterface = {
            register: register,
            unregister: unregister,
            call: call,
            hangup: hangup,
            answer: answer,
            destroy: destroy,
            getState: getState,
            sendDTMF: sendDTMF,
            getLogBuffer: getLogBuffer,
            setAutoAnswer: setAutoAnswer,
            setMicrophoneEnable: setMicrophoneEnable,
			getCallerNumber: getCallerNumber,
            playRecording: playRecording,
            switchToMic: switchToMic
        }

        var _state = PHONE_STATES.UNINITIALIZED;
        var _logBuffer = [];
        var _janus = {};
        var _sipPluginHandle = {};
        var _incommingOffer = null;
        var _supportedDevices = {};
        var _stateListeners = [];
        var _config = {};
        var _sip_user = null;
        var _sip_pass = null

        var _localAudioStream = null;
        var _remoteAudioStream = null;
        var _localVideoStream = null;
        var _remoteVideoStream = null;
        var _ringing = {};
        var _registered = false
        var _reconnect = false;
        var _peerConnection = {};
		var _callerIdNumber = null;

        _init(config, changeListener);

        function _init(config, changeListener) {
            _startCatchLogsFromConsole();
            _addStateListener(changeListener);
            _changeState(PHONE_STATES.INITIALIZING);

            _config = config;
            _config.registrationTimer = 30; //30s

            _log('_init()');
            _log(_config);

            _ringing = new Audio(_config.ringingSoundPath);
            _ringing.loop = true;
            _localAudioStream = document.getElementById(_config.localAudioStreamId);
            _remoteAudioStream = document.getElementById(_config.remoteAudioStreamId);
            _remoteAudioStream.autoplay = true;

            Janus.init({
                debug: "all",
                callback: _janusInitCallBack
            });
        }

        function _janusInitCallBack() {
            _log('_janusInitCallBack()');

            if (!Janus.isWebrtcSupported()) {
                _changeState(PHONE_STATES.error);
                console.error("No WebRTC support... ");
                return;
            }

            _createJanus();
        }

        function _createJanus() {
            _log('_createJanus()');
            _janus = new Janus({
                server: _config.janusServer,
                iceServers: _config.iceServers,
                ipv6: false,
                success: _onInitJanusSucccess,
                error: _onInitJanusError,
                destroyed: _onInitJanusDestroyed
            });
        }

        function _onInitJanusSucccess() {
            _log('_onInitJanusSucccess()');

            _janus.attach({
                plugin: "janus.plugin.sip",
                success: _onJanusSuccess,
                error: _onJanusError,
                onmessage: _onJanusMessage,
                onlocalstream: _onJanusLocalStream,
                onremotestream: _onJanusRemoteStream,
                oncleanup: _onJanusCleanup,
                mediaState: _onMediaState,
                webrtcState: _onWebrtcState,
                peerConnectionCreated: _onPeerConnectionCreated
            });
        }

        function _onJanusSuccess(pluginHandle) {
            _log('_onJanusSuccess()');

            _sipPluginHandle = pluginHandle;
            _getSupportedDevices(function() {
                _log('_onGetSupportedDevices()');
                _log(_supportedDevices);
                _changeState(PHONE_STATES.INICIALIZED);
                if (_reconnect) {
                    _log('run re-register..');
                    register(_sip_user, _sip_pass);
                }
                _reconnect = false;
            });
        }

        function _onJanusError() {
            _log('_onJanusError()');
            _changeState(PHONE_STATES.ERROR);
        }
		
		function _setCallerNumber(number) {
			console.log('@@@@@@@@@@@@@@@@ '+ number)
			_callerIdNumber = number
		}
		
		function getCallerNumber() {
            _log('getCallerNumber()');
			console.log('Jest wołanie funkcji !!!!! pobierz caller number '+ _callerIdNumber)
            return _callerIdNumber;
        }
		 
		
		

        function _onJanusMessage(msg, jsep) {
            _log('_onJanusMessage()');
            console.log(msg);
            console.log(jsep);

            if (msg.error && msg.error_code) {
                _log('   error.msg = ' + msg.error);
                _log('   error.code = ' + msg.error_code);
                _changeState(PHONE_STATES.ERROR);
                return;
            }

            if (msg.result) {
                _log('   msg.result = ' + JSON.stringify(msg.result));
				_log('   msg.resultTEST!!!!!!! = ' + JSON.stringify(msg.result.username));
                switch (msg.result.event) {
                    case 'registration_failed':
                        //Blad 904 losowo wywoluje niepoprawna obsluga DNS SRV przez Janus
                        //Ponowamy rejstracje
                        if (msg.result.code == 904) {
                            _state = PHONE_STATES.INICIALIZED;
                            setTimeout(() => {
                                _log('Register failed, trying again!');
                                register(_sip_user, _sip_pass);
                            }, 2000);
                            return;
                        }

                        _changeState(PHONE_STATES.REGISTER_FAILED);
                        _registered = false;
                        break;
                    case 'registered':
                        _changeState(PHONE_STATES.REGISTERED);
                        _registered = true;
                        break;
                    case 'unregistered':
                        _changeState(PHONE_STATES.UNREGISTER);
                        _registered = false;
                        break;
                    case 'calling':
                        _changeState(PHONE_STATES.CALLING);
                        break;
                    case 'incomingcall':
					     _setCallerNumber(JSON.stringify(msg.result.username));
                        _ringing.currentTime = 0;
                        _ringing.play();
                        _changeState(PHONE_STATES.INCOMING);
						//_log('   msg.resultTESTINCOMMMMMMING@@@@@@@@@@@@@@ = ' + JSON.stringify(msg.result.username));
						
                        _incommingOffer = jsep;
                        let doAudio = (jsep.sdp.indexOf("m=audio ") > -1);
                        let doVideo = (jsep.sdp.indexOf("m=video ") > -1);
                        _log("Audio " + (doAudio ? "has" : "has NOT") + " been negotiated");
                        _log("Video " + (doVideo ? "has" : "has NOT") + " been negotiated");
                        _log("Autoanswer " + _config.autoanswer);

                        if (_config.autoanswer)
                            answer();
                        break;
                    case 'progress':
                        if (jsep)
                            _sipPluginHandle.handleRemoteJsep({ jsep: jsep, error: hangup });
                        break;
                    case 'accepted':
                        if (_sipPluginHandle.isAudioMuted())
                            _sipPluginHandle.unmuteAudio();

                        _ringing.pause();
                        _changeState(PHONE_STATES.CALL);
                        _incommingOffer = null;
                        if (jsep)
                            _sipPluginHandle.handleRemoteJsep({ jsep: jsep, error: hangup });
                        break;
                    case 'hangup':
                        if (_sipPluginHandle.isAudioMuted())
                            _sipPluginHandle.unmuteAudio();

                        _ringing.pause();
                        _incommingOffer = null;
                        _changeState(PHONE_STATES.READY);
                        break;
                    default:
                        break;
                }

                return;
            }

        }

        function _onJanusLocalStream(stream) {
            _log('_onJanusLocalStream()');
        }

        function _onJanusRemoteStream(stream) {
            _log('_onJanusRemoteStream()');
            Janus.attachMediaStream(_remoteAudioStream, stream);
        }

        function _onJanusCleanup() {
            _log('_onJanusCleanup()');
            _peerConnection = null;
            _changeState(PHONE_STATES.READY);
        }

        function _onMediaState(medium, on) {
            _log('_onMediaState(): medium=' + medium + ', on=' + on);
        }

        function _onWebrtcState(on) {
            _log('_onWebrtcState(): on=' + on);
        }

        function _onPeerConnectionCreated(con) {
            _log('_onPeerConnectionCreated()');

            console.log(con);
            _peerConnection = con;
        }

        function _onInitJanusError(error) {
            _log('_onInitJanusError()');
            if (error.includes('Lost connection to the server') && _reconnect == false) {
                _log('Error connection! trying reconect!');
                _createJanus();
                _reconnect = true;
                return;
            }

            _changeState(PHONE_STATES.ERROR);
            Janus.error(error);
        }

        function _onInitJanusDestroyed() {
            _log('_onInitJanusDestroyed()');
            _changeState(PHONE_STATES.UNINITIALIZED);
        }

        function _getSupportedDevices(origCallback) {
            _log('_getSupportedDevices()');
            if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
                navigator.enumerateDevices = function(callback) {
                    navigator.mediaDevices.enumerateDevices().then(callback);
                };
            }

            var MediaDevices = [];
            var isHTTPs = location.protocol === 'https:';
            var canEnumerate = false;
            var hasMicrophone = false;
            var hasSpeakers = false;
            var hasWebcam = false;
            var isMicrophoneAlreadyCaptured = false;
            var isWebcamAlreadyCaptured = false;

            if (typeof MediaStreamTrack !== 'undefined' && 'getSources' in MediaStreamTrack) {
                canEnumerate = true;
            } else if (navigator.mediaDevices && !!navigator.mediaDevices.enumerateDevices) {
                canEnumerate = true;
            }

            function __checkDeviceSupport(callback) {
                _log('__checkDeviceSupport()');
                if (!canEnumerate) {
                    return;
                }

                if (!navigator.enumerateDevices && window.MediaStreamTrack && window.MediaStreamTrack.getSources) {
                    navigator.enumerateDevices = window.MediaStreamTrack.getSources.bind(window.MediaStreamTrack);
                }

                if (!navigator.enumerateDevices && navigator.enumerateDevices) {
                    navigator.enumerateDevices = navigator.enumerateDevices.bind(navigator);
                }

                if (!navigator.enumerateDevices) {
                    if (callback) {
                        callback();
                    }
                    return;
                }

                navigator.enumerateDevices(function(devices) {
                    devices.forEach(function(_device) {
                        var device = {};
                        for (var d in _device) {
                            device[d] = _device[d];
                        }

                        if (device.kind === 'audio') {
                            device.kind = 'audioinput';
                        }

                        if (device.kind === 'video') {
                            device.kind = 'videoinput';
                        }

                        var skip;
                        MediaDevices.forEach(function(d) {
                            if (d.id === device.id && d.kind === device.kind) {
                                skip = true;
                            }
                        });

                        if (skip) {
                            return;
                        }

                        if (!device.deviceId) {
                            device.deviceId = device.id;
                        }

                        if (!device.id) {
                            device.id = device.deviceId;
                        }

                        if (!device.label) {
                            device.label = 'Please invoke getUserMedia once.';
                            if (!isHTTPs) {
                                device.label = 'HTTPs is required to get label of this ' + device.kind + ' device.';
                            }
                        } else {
                            if (device.kind === 'videoinput' && !isWebcamAlreadyCaptured) {
                                isWebcamAlreadyCaptured = true;
                            }

                            if (device.kind === 'audioinput' && !isMicrophoneAlreadyCaptured) {
                                isMicrophoneAlreadyCaptured = true;
                            }
                        }

                        if (device.kind === 'audioinput') {
                            hasMicrophone = true;
                        }

                        if (device.kind === 'audiooutput') {
                            hasSpeakers = true;
                        }

                        if (device.kind === 'videoinput') {
                            hasWebcam = true;
                        }
                        MediaDevices.push(device);
                    });

                    if (callback) {
                        callback();
                    }
                });
            }

            __checkDeviceSupport(function() {
                _supportedDevices = {
                    audio: hasMicrophone,
                    audioCap: isMicrophoneAlreadyCaptured,
                    video: adapter.browserDetails.browser === 'chrome' ? hasWebcam : false,
                    videoCap: adapter.browserDetails.browser === 'chrome' ? isWebcamAlreadyCaptured : false
                };

                origCallback();
            });
        };

        function register(user, password) {
            _log('register()');
            _sip_user = user;
            _sip_pass = password;

            if (!user) {
                _log('Argument [user] is not found');
                _changeState(PHONE_STATES.ERROR);
                return;
            }

            if (!password) {
                _log('Argument [password] is not found');
                _changeState(PHONE_STATES.ERROR);
                return;
            }

            if (_state != PHONE_STATES.INICIALIZED && _state != PHONE_STATES.REGISTER_FAILED) {
                _log('Invalid state! (' + _state + ' != INICIALIZED or REGISTER_FAILED)');
                _changeState(PHONE_STATES.ERROR);
                return;
            }

            let portStr = '';
           // if (config.port)
              //  portStr = ':' + _config.port

			    //aportStr = ':' + '5060'
			    portStr = ''

            if (_sipPluginHandle) {
                let register = {
                    username: 'sip:' + user + '@' + _config.server + portStr,
                    display_name: user,
		    authuser: user,
                    secret: password,
	          //  ha1_secret: '456a5bea9b17db1381ba3d8be0e13938',
                    proxy: 'sip:' + _config.server + portStr,
                    sips: false,
		    //headers: {"Authorization" : 'Digest username="101", realm="192.168.21.64", nonce="alamakota",algorithm=MD5, uri="sip:192.168.21.64", respse="9bf2debd09596f3b9f47c53ae6f8386b"'},
                    request: 'register'
                };

                _log(register);
                _changeState(PHONE_STATES.REGISTERING);
                _sipPluginHandle.send({
                    'message': register
                });

                setTimeout(_checkRegistration, _config.registrationTimer * 1000);
            }
        }

        function _checkRegistration() {
            _log('_checkRegistration()');
            if (_registered)
                return;

            if (_state == PHONE_STATES.REGISTER_FAILED)
                return;

            if (_state == PHONE_STATES.ERROR)
                return;

            console.error("REGISTER TIMEOUT AFTER " + _config.registrationTimer + "s !");
            _changeState(PHONE_STATES.REGISTER_FAILED);
            unregister();
        }

        function unregister() {
            _log('unregister()');

            if (_sipPluginHandle) {
                var unregister = {
                    request: 'unregister'
                };
                _sipPluginHandle.send({
                    'message': unregister
                });
            }

            _registered = false;
        }

        function call(destination) {
            _log('call()');

            var sipUri = 'sip:' + destination + '@' + _config.server;
            _getSupportedDevices(function() {
                _log('_getSupportedDevices.callback()');
                _sipPluginHandle.createOffer({
                    media: {
                        audioSend: true,
                        audioRecv: true,
                        videoSend: false,
                        videoRecv: false
                    },
                    success: function(jsep) {
                        _log('createOffer.sucessCallback()');
                        _log(jsep);
                        var body = {
                            request: "call",
                            uri: sipUri
                        };

                        _sipPluginHandle.send({
                            "message": body,
                            "jsep": jsep
                        });
                    },
                    error: function(error) {
                        _log('createOffer.errorCallback()');
                        _changeState(PHONE_STATES.ERROR);
                    }
                });
            });
        }

        function hangup() {
            _log('hangup()');

            if (_incommingOffer) {
                _decline();
                return;
            }
            var hangup = {
                "request": "hangup"
            };

            _sipPluginHandle.send({
                "message": hangup
            });

            _sipPluginHandle.hangup();
        }

        function _decline() {
            _log('_decline()');
            _incommingOffer = null;

            var body = {
                "request": "decline"
            };

            _sipPluginHandle.send({
                "message": body
            });
        };

        function answer() {
            _log('answer()');
            _log(_incommingOffer);
            _changeState(PHONE_STATES.ANSWERING);

            _getSupportedDevices(function() {
                _sipPluginHandle.createAnswer({
                    jsep: _incommingOffer,
                    media: {
                        audio: true,
                        video: false
                    },
                    success: function(jsep) {
                        _log('answer.success()');

                        var body = {
                            request: "accept"
                        };

                        _sipPluginHandle.send({
                            "message": body,
                            "jsep": jsep
                        });
                    },
                    error: function(error) {
                        _log('answer.error():' + JSON.stringify(error));
                        _changeState(PHONE_STATES.ERROR);

                        var body = {
                            "request": "decline",
                            "code": 480
                        };

                        _sipPluginHandle.send({
                            "message": body
                        });
                    }
                });
            });
        }

        function sendDTMF(data) {
            _log('sendDTMF(): data=' + data);
            if (_sipPluginHandle && _state == PHONE_STATES.CALL) {
                let dtmfObject = {};
                dtmfObject.dtmf = {};
                dtmfObject.dtmf.tones = data;
                _sipPluginHandle.dtmf(dtmfObject);
            }
        };

        function destroy() {
            unregister();
            _log('destroy()');
            _peerConnection = null;
            _janus.destroy();
        }

        function setAutoAnswer(enable) {
            _config.autoanswer = enable;
        }

        function setMicrophoneEnable() {
            _log('setMicrophoneEnable()');
            if (_sipPluginHandle && _state == PHONE_STATES.CALL) {
                if (_sipPluginHandle.isAudioMuted())
                    _sipPluginHandle.unmuteAudio();
                else
                    _sipPluginHandle.muteAudio();
            }
        }

        function getLogBuffer() {
            _log('getLogBuffer()');
            return _logBuffer;
        }

        function getState() {
            return _state;
        }

        function _addStateListener(fun) {
            _stateListeners.push(fun);
        }

        function playRecording(remote) {
            _log('playRecording(): remote=' + remote);

            if (typeof _peerConnection !== 'undefined' && typeof remote !== 'undefined') {
                _peerConnection.getSenders()[0].replaceTrack(remote.stream.getTracks()[0]);
                _peerConnection.createOffer(_onPlayRecordingSuccess, _onPlayRecordingFailure);
            }
        }

        function _onPlayRecordingFailure() {
            console.log("_onPlayRecordingFailure()");
            _switchToMic();
        }

        function _onPlayRecordingSuccess() {
            console.log("_onPlayRecordingSuccess()");
        }

        function switchToMic() {
            console.log('switchToMic()');

            if (_peerConnection) {
                navigator.mediaDevices.getUserMedia({
                    audio: true
                }).then(function(microphoneStream) {
                    _peerConnection.getSenders()[0].replaceTrack(microphoneStream.getTracks()[0]);
                });
            }
        }

        function _changeState(state) {
            _log('_changeState(): state=' + state);
            _state = state;
            _sendEvent(state, publicInterface);

            /**
             * Jesli wystapi blad a telefon dzwoni to zatrzymujemy dzwonienie
             */
            if (_state == PHONE_STATES.ERROR) {
                if (_ringing.duration > 0 && !_ringing.paused) {
                    _ringing.pause();
                }
            }
        }

        function _sendEvent(ev, callObject) {
            for (var i = 0; i < _stateListeners.length; i++) {
                _stateListeners[i].call(this, ev, callObject);
            }
        }

        function _startCatchLogsFromConsole() {
            _logBuffer = _createLogBuffer();

            //If logCatcher then catch all console.log
            if (config.logCatcher && window.console && console.log) {
                let old = console.log;
                console.log = function() {
                    let msg = JSON.stringify(arguments[0], null, 4);
                    _logBuffer.push(msg);

                    if (arguments[1]) {
                        let msg = JSON.stringify(arguments[1], null, 4);
                        _logBuffer.push(msg);
                    }

                    old.apply(this, arguments);
                };
            }

            //If logCatcher then catch all console.error
            if (config.logCatcher && window.console && console.error) {
                let old = console.error;
                console.error = function() {
                    let msg = JSON.stringify(arguments[0], null, 4);
                    _logBuffer.push('ERROR ' + msg);

                    if (arguments[1]) {
                        let msg = JSON.stringify(arguments[1], null, 4);
                        _logBuffer.push('ERROR ' + msg);
                    }

                    old.apply(this, arguments)
                }
            }
        }

        function _log(msg) {
            if (msg && msg.length > 0)
                msg = '[JanusWebphone] ' + msg;

            if (!config.logCatcher)
                _logBuffer.push(msg);

            console.log(msg);
        }

        function _createLogBuffer() {
            var buffer = [];
            var getNowDateTime = function() {
                var currentDate = new Date();
                return ((currentDate.getHours() < 10) ? "0" : "") + currentDate.getHours() + ":" + ((currentDate.getMinutes() < 10) ? "0" : "") + currentDate.getMinutes() + ":" + ((currentDate.getSeconds() < 10) ? "0" : "") + currentDate.getSeconds() +
                    "." + currentDate.getMilliseconds();
            };
            return {
                getLog: function() {
                    var allItemsAsString = "";
                    for (var i = 0; i < buffer.length; i++) {
                        if (typeof buffer[i] === 'undefined') return allItemsAsString;
                        allItemsAsString += " [" + config.agentDescription + "] " + buffer[i] + "\n";
                    }
                    return allItemsAsString;
                },
                clearLog: function() {
                    buffer = [];
                },
                push: function(item) {
                    item = "" + getNowDateTime() + " " + item;
                    buffer.push(item);
                }
            };
        };

        return publicInterface;
    };

    namespace.JanusWebphone = JanusWebphone;
})(altar.webaphone);
