var altar = (altar || {});
altar.webaphone = (altar.webaphone || {});

(function(namespace) {
    var RecordingPlayer = function(stateListener) {

        var publicInterface = {
            play: play,
            pauseResume: pauseResume,
            stop: stop
        }

        const PLAYER_STATES = {
            DOWNLOADING: 'downloading',
            DOWNLOADED: 'downloaded',
            DOWNLOADED_ERROR: 'downloaded_error',
            PALYING: 'playing',
            PAUSED: 'paused',
            ENDED: 'ended',
            ERROR: 'error'
        }

        window.AudioContext = window.AudioContext || window.webkitAudioContext;
        var _audioContext = new AudioContext();

        var _lastRecording = null;
        var _source = null;
        var _timeCounter = 0;
        var _timerInerval = null;
        var _paused = false;
        var _started = false;

        function play(recordingPath) {
            _log('play (): recordingPath=' + recordingPath);
            if (_started) {
                _reset();
            }

            setTimeout(function() {
                _dowlnoad(recordingPath);
                _started = true;
            }, 100);
        }

        function _dowlnoad(recordingPath) {
            _log('_dowlnoad(): recordingPath=' + recordingPath);

            _setState(PLAYER_STATES.DOWNLOADING);

            var request = new XMLHttpRequest();
            request.open('GET', recordingPath, true);
            request.responseType = 'arraybuffer';
            request.onload = function() {
                _log('onDowlnoadSuccess()');

                _lastRecording = {};
                _lastRecording.path = recordingPath;
                _lastRecording.response = request.response;

                _log('startDecodeAudio...');
                _audioContext.decodeAudioData(_lastRecording.response, _onDecodeAudioSuccess, _onDecodeAudioError);
            };
            request.onError = function() {
                _log('onDowlnoadError()');

                _started = false;
                _setState(PLAYER_STATES.DOWNLOADED_ERROR);
            };
            request.send();
        }

        function _onDecodeAudioSuccess(buffer) {
            _log('_onDecodeAudioSuccess()');

            _setState(PLAYER_STATES.DOWNLOADED);

            _lastRecording.buffer = buffer;
            _playRecording();
        }

        function _onDecodeAudioError(e) {
            _log('_onDecodeAudioError(): e=' + e);

            _started = false;
            _setState(PLAYER_STATES.DOWNLOADED_ERROR);
        }

        function _playRecording() {
            _log('_playRecording(): duration=' + _lastRecording.buffer.duration + " s");

            _source = _audioContext.createBufferSource();
            _source.buffer = _lastRecording.buffer;
            _source.start(0, _timeCounter);
            _source.connect(_audioContext.destination);
            _source.addEventListener('ended', _onEnded);

            _timerInerval = window.setInterval(_timer, 1000);
            _paused = false;

            var remote = _audioContext.createMediaStreamDestination();
            _source.connect(remote);

            _setState(PLAYER_STATES.PALYING, remote);
        }

        function _onEnded() {
            window.clearInterval(_timerInerval);

            if (!_paused) {
                _log("_onEnded(): _timeCounter=" + _timeCounter + " s");
                _log('clearTimer!');

                _reset();
                _setState(PLAYER_STATES.ENDED);
            }
        }

        function _timer() {
            _timeCounter = _timeCounter + 1;
        }

        function pauseResume() {
            _log('pauseResume(): _paused=' + _paused);

            if (_paused)
                _resume();
            else
                _pause();
        }

        function _pause() {
            _log('_pause(): _timeCounter=' + _timeCounter + ' s');
            _paused = true

            _source.stop();
            window.clearInterval(_timerInerval);

            _setState(PLAYER_STATES.PAUSED);
        }

        function _resume() {
            _log('_resume(): _timeCounter=' + _timeCounter + ' s');
            _paused = false;

            _playRecording();
        }

        function stop() {
            _log('stop()');

            _reset();
        }

        function _reset() {
            _log('_reset()');

            if (_source) {
                _source.stop();
            }

            _paused = false;
            _started = false;
            _timeCounter = 0;
            _lastRecording = null;

            window.clearInterval(_timerInerval);
        }

        function _setState(state, extraPram) {
            _log('_setState(): state=' + state);
            if (stateListener) {
                stateListener.call(this, state, extraPram);
            }
        }

        function _log(msg) {
            console.log('[RecordingPlayer] ' + msg);
        }

        return publicInterface;
    };

    namespace.RecordingPlayer = RecordingPlayer;
})(altar.webaphone);