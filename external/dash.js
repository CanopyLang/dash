// Canopy DASH FFI -- dash.js MPEG-DASH adaptive streaming bindings
//
// Requires dash.js to be loaded as a peer dependency before use.
// Expects the global dashjs object (window.dashjs or module-scoped dashjs).
//
// Imported via:
//   foreign import javascript "external/dash.js" as DashFFI


// ============================================================================
// RESULT / OPTION / LIST CONSTRUCTORS
// ============================================================================

function _Dash_ok(a)   { return __canopy_debug ? { $: 'Ok',  a: a } : { $: 0, a: a }; }
function _Dash_err(a)  { return __canopy_debug ? { $: 'Err', a: a } : { $: 1, a: a }; }
function _Dash_just(a) { return __canopy_debug ? { $: 'Just', a: a } : { $: 0, a: a }; }
var _Dash_nothing = __canopy_debug ? { $: 'Nothing' } : { $: 1 };
var _Dash_nil = __canopy_debug ? { $: '[]' } : { $: 0 };
function _Dash_cons(a, b) { return __canopy_debug ? { $: '::', a: a, b: b } : { $: 1, a: a, b: b }; }


// ============================================================================
// ERROR CONSTRUCTORS (matching Media.Error variant indices)
// ============================================================================

function _Dash_notSupported()    { return __canopy_debug ? { $: 'NotSupported' }    : { $: 7 }; }
function _Dash_networkError()    { return __canopy_debug ? { $: 'NetworkError' }    : { $: 2 }; }
function _Dash_invalidArgument() { return __canopy_debug ? { $: 'InvalidArgument' } : { $: 8 }; }


// ============================================================================
// REGISTRIES
// ============================================================================

var _Dash_players  = {};  // int id -> dash.js MediaPlayer instance
var _Dash_handlers = {};  // "manifestloaded:3", "repswitch:video:3" etc. -> handler entry
var _Dash_counter  = 0;


// ============================================================================
// HELPERS
// ============================================================================

function _Dash_getGlobal() {
    if (typeof dashjs !== 'undefined') { return dashjs; }
    if (typeof window !== 'undefined' && window.dashjs) { return window.dashjs; }
    return null;
}

function _Dash_reprToRecord(repr, idx) {
    return {
        index   : idx,
        bitrate : (repr && repr.bandwidth)   || 0,
        width   : (repr && repr.width)        || 0,
        height  : (repr && repr.height)       || 0
    };
}

function _Dash_reprListToCanopy(reprs) {
    var result = _Dash_nil;
    if (!reprs) { return result; }
    for (var i = reprs.length - 1; i >= 0; i--) {
        result = _Dash_cons(_Dash_reprToRecord(reprs[i], i), result);
    }
    return result;
}

function _Dash_setHandler(key, player, event, entry) {
    var existing = _Dash_handlers[key];
    if (existing) { player.off(event, existing.listener); }
    _Dash_handlers[key] = entry;
    player.on(event, entry.listener);
}

function _Dash_clearHandler(key, player, event) {
    var existing = _Dash_handlers[key];
    if (existing) {
        player.off(event, existing.listener);
        delete _Dash_handlers[key];
    }
}


// ============================================================================
// LIFECYCLE
// ============================================================================

/**
 * Create a new dash.js MediaPlayer instance.
 * Fails with NotSupported if dash.js is unavailable.
 * @canopy-type () -> a
 * @name dashCreate
 */
function dashCreate(_v) {
    return _Scheduler_binding(function(callback) {
        var dashjsGlobal = _Dash_getGlobal();
        if (!dashjsGlobal || !dashjsGlobal.MediaPlayer) {
            callback(_Scheduler_fail(_Dash_notSupported()));
            return;
        }
        try {
            var player = dashjsGlobal.MediaPlayer().create();
            var id = ++_Dash_counter;
            _Dash_players[id] = player;
            var playerId = __canopy_debug ? { $: 'PlayerId', a: id } : { $: 0, a: id };
            callback(_Scheduler_succeed(playerId));
        } catch(e) {
            callback(_Scheduler_fail(_Dash_invalidArgument()));
        }
    });
}


/**
 * Initialize the dash.js player with an element, URL, and autoPlay flag.
 * @canopy-type Int -> String -> String -> Bool -> a
 * @name dashInitialize
 */
var dashInitialize = F4(function(id, elemId, url, autoPlay) {
    return _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (!player) { callback(_Scheduler_fail(_Dash_invalidArgument())); return; }
        var el = document.getElementById(elemId);
        if (!el) { callback(_Scheduler_fail(_Dash_invalidArgument())); return; }
        try {
            player.initialize(el, url, autoPlay);
            callback(_Scheduler_succeed(_Utils_Tuple0));
        } catch(e) {
            callback(_Scheduler_fail(_Dash_networkError()));
        }
    });
});


/**
 * Destroy the dash.js player and release all resources.
 * @canopy-type a -> Int -> b
 * @name dashDestroyCmd
 */
var dashDestroyCmd = F2(function(taskPerform, id) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var suffix = ':' + id;
            for (var key in _Dash_handlers) {
                if (key.slice(key.lastIndexOf(':')) === suffix) {
                    delete _Dash_handlers[key];
                }
            }
            player.destroy();
            delete _Dash_players[id];
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Reset the dash.js player to initial state.
 * @canopy-type a -> Int -> b
 * @name dashResetCmd
 */
var dashResetCmd = F2(function(taskPerform, id) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) { player.reset(); }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


// ============================================================================
// QUALITY CONTROL
// ============================================================================

/**
 * Get the list of available representations for a media type.
 * @canopy-type Int -> String -> a
 * @name dashGetRepresentations
 */
var dashGetRepresentations = F2(function(id, mediaType) {
    return _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        var reprs = [];
        if (player) {
            try {
                reprs = player.getRepresentationsByType(mediaType) || [];
            } catch(e) {}
        }
        callback(_Scheduler_succeed(_Dash_reprListToCanopy(reprs)));
    });
});


/**
 * Get the current representation for a media type.
 * @canopy-type Int -> String -> a
 * @name dashGetCurrentRepresentation
 */
var dashGetCurrentRepresentation = F2(function(id, mediaType) {
    return _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (!player) {
            callback(_Scheduler_succeed(_Dash_nothing));
            return;
        }
        try {
            var repr = player.getCurrentTrackFor(mediaType);
            if (!repr) {
                callback(_Scheduler_succeed(_Dash_nothing));
                return;
            }
            // Find index in representation list
            var reprs = player.getRepresentationsByType(mediaType) || [];
            var idx = 0;
            for (var i = 0; i < reprs.length; i++) {
                if (reprs[i].id === repr.id) { idx = i; break; }
            }
            callback(_Scheduler_succeed(_Dash_just(_Dash_reprToRecord(repr, idx))));
        } catch(e) {
            callback(_Scheduler_succeed(_Dash_nothing));
        }
    });
});


/**
 * Set the quality representation by index for a media type.
 * @canopy-type a -> Int -> String -> Int -> b
 * @name dashSetRepresentationCmd
 */
var dashSetRepresentationCmd = F4(function(taskPerform, id, mediaType, index) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            try {
                var reprs = player.getRepresentationsByType(mediaType) || [];
                if (index >= 0 && index < reprs.length) {
                    player.setRepresentationForTypeByIndex(mediaType, index);
                }
            } catch(e) {}
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Enable or disable automatic quality switching for a media type.
 * @canopy-type a -> Int -> String -> Bool -> b
 * @name dashSetAutoSwitchQualityCmd
 */
var dashSetAutoSwitchQualityCmd = F4(function(taskPerform, id, mediaType, enabled) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            try {
                player.updateSettings({
                    streaming: {
                        abr: {
                            autoSwitchBitrate: { video: mediaType === 'video' ? enabled : undefined,
                                                 audio: mediaType === 'audio' ? enabled : undefined }
                        }
                    }
                });
            } catch(e) {}
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


// ============================================================================
// STATE QUERIES
// ============================================================================

/**
 * Get StreamInfo (duration, isLive) for the active stream.
 * @canopy-type Int -> a
 * @name dashGetStreamInfo
 */
function dashGetStreamInfo(id) {
    return _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (!player) {
            callback(_Scheduler_succeed(_Dash_nothing));
            return;
        }
        try {
            var active = player.getActiveStream ? player.getActiveStream() : null;
            if (!active) {
                callback(_Scheduler_succeed(_Dash_nothing));
                return;
            }
            var info = active.getStreamInfo ? active.getStreamInfo() : active;
            var duration = player.duration() || (info && info.duration) || 0;
            var isDynamic = !!(info && info.manifestInfo && info.manifestInfo.isDynamic);
            callback(_Scheduler_succeed(_Dash_just({ duration: duration, isLive: isDynamic })));
        } catch(e) {
            callback(_Scheduler_succeed(_Dash_nothing));
        }
    });
}


/**
 * Get seconds buffered ahead of the playhead for a media type.
 * @canopy-type Int -> String -> a
 * @name dashGetBufferLength
 */
var dashGetBufferLength = F2(function(id, mediaType) {
    return _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        var len = 0;
        if (player) {
            try {
                var dashBuffer = player.getDashMetrics ? player.getDashMetrics() : null;
                if (dashBuffer) {
                    var metric = dashBuffer.getCurrentBufferLevel(mediaType);
                    if (typeof metric === 'number') { len = metric; }
                }
            } catch(e) {}
        }
        callback(_Scheduler_succeed(len));
    });
});


// ============================================================================
// DRM CONFIGURATION
// ============================================================================

/**
 * Configure DRM protection data for a key system.
 * @canopy-type a -> Int -> String -> String -> b
 * @name dashSetProtectionDataCmd
 */
var dashSetProtectionDataCmd = F4(function(taskPerform, id, keySystem, licenseServerUrl) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            try {
                var protData = {};
                protData[keySystem] = { serverURL: licenseServerUrl };
                player.setProtectionData(protData);
            } catch(e) {}
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


// ============================================================================
// EVENT HANDLERS
// ============================================================================

/**
 * Register manifest-loaded handler. Provides StreamInfo.
 * @canopy-type a -> Int -> b -> c
 * @name dashOnManifestLoadedCmd
 */
var dashOnManifestLoadedCmd = F3(function(taskPerform, id, toMsg) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.MANIFEST_LOADED
                : 'manifestLoaded';
            var key = 'manifestloaded:' + id;
            var listener = function(e) {
                var entry = _Dash_handlers[key];
                if (entry) {
                    var data = e.data || e;
                    var duration = (data && data.Duration) || 0;
                    var isDynamic = !!(data && data.isDynamic);
                    var info = { duration: duration, isLive: isDynamic };
                    A2(entry.perform, _Basics_identity,
                        _Scheduler_succeed(A1(entry.toMsg, info)));
                }
            };
            _Dash_setHandler(key, player, event, { perform: taskPerform, toMsg: toMsg, listener: listener });
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Register representation-switch handler for a media type. Provides Representation.
 * @canopy-type a -> Int -> String -> b -> c
 * @name dashOnRepresentationSwitchCmd
 */
var dashOnRepresentationSwitchCmd = F4(function(taskPerform, id, mediaType, toMsg) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.QUALITY_CHANGE_RENDERED
                : 'qualityChangeRendered';
            var key = 'repswitch:' + mediaType + ':' + id;
            var listener = function(e) {
                var entry = _Dash_handlers[key];
                if (entry) {
                    var data = e.data || e;
                    if (data && data.mediaType !== mediaType) { return; }
                    var newQuality = (data && typeof data.newQuality === 'number') ? data.newQuality : 0;
                    var reprs = player.getRepresentationsByType ? (player.getRepresentationsByType(mediaType) || []) : [];
                    var repr = _Dash_reprToRecord(reprs[newQuality], newQuality);
                    A2(entry.perform, _Basics_identity,
                        _Scheduler_succeed(A1(entry.toMsg, repr)));
                }
            };
            _Dash_setHandler(key, player, event, { perform: taskPerform, toMsg: toMsg, listener: listener });
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Register error handler. Provides error message String.
 * @canopy-type a -> Int -> b -> c
 * @name dashOnErrorCmd
 */
var dashOnErrorCmd = F3(function(taskPerform, id, toMsg) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.ERROR
                : 'error';
            var key = 'error:' + id;
            var listener = function(e) {
                var entry = _Dash_handlers[key];
                if (entry) {
                    var data = e.error || e.data || e;
                    var msg = (data && data.message) ? String(data.message) : 'dash.js error';
                    A2(entry.perform, _Basics_identity,
                        _Scheduler_succeed(A1(entry.toMsg, msg)));
                }
            };
            _Dash_setHandler(key, player, event, { perform: taskPerform, toMsg: toMsg, listener: listener });
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Register stream-initialized handler (no payload).
 * @canopy-type a -> Int -> b -> c
 * @name dashOnStreamInitializedCmd
 */
var dashOnStreamInitializedCmd = F3(function(taskPerform, id, msg) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.STREAM_INITIALIZED
                : 'streamInitialized';
            var key = 'streaminitialized:' + id;
            var listener = function() {
                var entry = _Dash_handlers[key];
                if (entry) {
                    A2(entry.perform, _Basics_identity, _Scheduler_succeed(entry.msg));
                }
            };
            _Dash_setHandler(key, player, event, { perform: taskPerform, msg: msg, listener: listener });
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Clear the manifest-loaded handler.
 * @canopy-type a -> Int -> b
 * @name dashClearManifestLoadedCmd
 */
var dashClearManifestLoadedCmd = F2(function(taskPerform, id) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.MANIFEST_LOADED
                : 'manifestLoaded';
            _Dash_clearHandler('manifestloaded:' + id, player, event);
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Clear the representation-switch handler for a media type.
 * @canopy-type a -> Int -> String -> b
 * @name dashClearRepresentationSwitchCmd
 */
var dashClearRepresentationSwitchCmd = F3(function(taskPerform, id, mediaType) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.QUALITY_CHANGE_RENDERED
                : 'qualityChangeRendered';
            _Dash_clearHandler('repswitch:' + mediaType + ':' + id, player, event);
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Clear the error handler.
 * @canopy-type a -> Int -> b
 * @name dashClearErrorCmd
 */
var dashClearErrorCmd = F2(function(taskPerform, id) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.ERROR
                : 'error';
            _Dash_clearHandler('error:' + id, player, event);
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});


/**
 * Clear the stream-initialized handler.
 * @canopy-type a -> Int -> b
 * @name dashClearStreamInitializedCmd
 */
var dashClearStreamInitializedCmd = F2(function(taskPerform, id) {
    return A2(taskPerform, _Basics_never, _Scheduler_binding(function(callback) {
        var player = _Dash_players[id];
        if (player) {
            var dashjsGlobal = _Dash_getGlobal();
            var event = (dashjsGlobal && dashjsGlobal.MediaPlayer && dashjsGlobal.MediaPlayer.events)
                ? dashjsGlobal.MediaPlayer.events.STREAM_INITIALIZED
                : 'streamInitialized';
            _Dash_clearHandler('streaminitialized:' + id, player, event);
        }
        callback(_Scheduler_succeed(_Utils_Tuple0));
    }));
});
