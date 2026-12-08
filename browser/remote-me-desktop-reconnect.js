// Remote Me desktop reconnect for MeshCentral 1.3.2.
function createRemoteMeDesktopReconnect({ inspect, start, stop, isCurrent, paint }) {
    const reconnectDelay = 3000;
    const eventGrace = 60000; // The desktop relay can close before the agent disconnect event.
    let session = null;
    let timer = null;

    function clearTimer() {
        clearTimeout(timer);
        timer = null;
    }

    function schedule(delay, callback) {
        if (timer !== null) return;
        const pending = session;
        const id = setTimeout(() => {
            if (session !== pending || timer !== id) return;
            timer = null;
            callback();
        }, delay);
        timer = id;
    }

    function cancel(stopAutomatic = false) {
        if (session === null) return false;
        const previous = session;
        session = null;
        clearTimer();
        paint('', false);
        if (stopAutomatic && previous.automatic && previous.transport) stop(previous.transport);
        return previous.transport === null;
    }

    function refresh() {
        if (session === null) return;
        const { node, canStart, desktop } = inspect();
        if (node?._id !== session.nodeId) {
            cancel(true);
            return;
        }

        const online = (node.conn & 1) !== 0;
        if (!online) {
            if (!session.sawOffline) clearTimer();
            session.sawOffline = true;
            session.returnedAt = null;
        } else if (session.sawOffline && session.returnedAt === null) {
            session.returnedAt = Date.now();
        }
        if (session.transport !== null) return;
        if (desktop != null) { cancel(); return; }

        if (!session.sawOffline) {
            const remaining = eventGrace - (Date.now() - session.closedAt);
            if (remaining <= 0) { cancel(); return; }
            paint('Связь потеряна', true);
            schedule(remaining, refresh);
            return;
        }

        paint(online ? 'Переподключение…' : 'Компьютер не в сети', true);
        if (!online || !canStart) {
            clearTimer();
            return;
        }

        schedule(reconnectDelay, () => {
            const pending = session;
            const current = inspect();
            if (current.node?._id !== pending.nodeId ||
                (current.node.conn & 1) === 0 || !current.canStart || current.desktop != null) {
                refresh();
                return;
            }
            try {
                start(pending.tsid, pending.consent);
                if (session === pending) cancel(); // No transport was created.
            } catch (error) {
                cancel(true);
                console.error('Remote Me: не удалось переподключить рабочий стол', error);
            }
        });
    }

    function agentChanged(node) {
        if (session?.nodeId !== node._id) return;
        refresh();
    }

    function watch(transport, nodeId, tsid, consent, automatic) {
        if (inspect().node?._id !== nodeId) return;
        session = { transport, nodeId, tsid, consent, automatic, streaming: false, sawOffline: false, returnedAt: null };
        const watched = session;
        if (automatic) paint('Переподключение…', false);

        const processScreen = transport.m.ProcessScreenMsg;
        transport.m.ProcessScreenMsg = function (width, height) {
            if (!isCurrent(transport)) return;
            processScreen.apply(this, arguments);
            // The relay opens before consent. Only the agent's KVM packet confirms a stream.
            if (session === watched && !watched.streaming && transport.State === 3 && width > 0 && height > 0) {
                watched.streaming = true;
                watched.automatic = false;
                paint('', false);
            }
        };

        const consoleChanged = transport.onConsoleMessageChange;
        transport.onConsoleMessageChange = function (redirect, message, id) {
            if (!isCurrent(transport)) return;
            if (session === watched) {
                if (id === 2 || id === 4) cancel(); // Consent denied or timed out.
                if (id === 1 && watched.automatic) paint('Ожидаем разрешения', false);
            }
            consoleChanged.apply(this, arguments);
        };
    }

    function closed(transport) {
        if (session?.transport !== transport) return;
        if (!session.streaming) { cancel(); return; }
        if (session.returnedAt !== null && Date.now() - session.returnedAt >= eventGrace) {
            session.sawOffline = false;
            session.returnedAt = null;
        }
        session.transport = null;
        session.closedAt = Date.now();
        // Upstream still owns the transport until its state handler finishes.
        clearTimer();
    }

    return { agentChanged, cancel, closed, refresh, watch };
}
