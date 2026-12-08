import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const client = readFileSync(new URL('./remote-me-desktop-reconnect.js', import.meta.url), 'utf8');

function harness(initiallyStreaming = true) {
    let now = 0;
    let nextTimer = 0;
    const timers = new Map();
    const starts = [];
    const context = createContext({
        Date: { now: () => now },
        console,
        setTimeout: (callback, delay) => {
            timers.set(++nextTimer, { callback, at: now + delay });
            return nextTimer;
        },
        clearTimeout: id => timers.delete(id)
    });
    const state = { node: { _id: 'node', conn: 1 }, canStart: true, desktop: null };
    let status;
    const reconnect = runInContext(client + '\ncreateRemoteMeDesktopReconnect', context)({
        inspect: () => state,
        start: (tsid, consent) => {
            starts.push([tsid, consent]);
            open(true);
        },
        stop: transport => close(transport),
        isCurrent: transport => state.desktop === transport,
        paint: (message, waiting) => { status = { message, waiting }; }
    });

    function open(automatic) {
        const transport = {
            State: 3, // A paired relay can still be waiting for consent.
            m: { ProcessScreenMsg() {} },
            onConsoleMessageChange() {}
        };
        state.desktop = transport;
        reconnect.watch(transport, state.node._id, 7, 42, automatic);
        return transport;
    }

    function close(transport = state.desktop) {
        reconnect.closed(transport);
        if (state.desktop === transport) state.desktop = null;
        reconnect.refresh();
    }

    function agent(conn) {
        state.node.conn = conn;
        reconnect.agentChanged(state.node);
    }

    function tick(ms) {
        const until = now + ms;
        for (const [id, timer] of timers) {
            if (timer.at > until) continue;
            now = timer.at;
            timers.delete(id);
            timer.callback();
        }
        now = until;
    }

    open(false);
    if (initiallyStreaming) state.desktop.m.ProcessScreenMsg(960, 540);
    return { reconnect, state, starts, timers, tick, agent, close, status: () => status };
}

test('agent return reconnects only once, with the original session options', () => {
    const h = harness();
    h.close();
    assert.equal(h.status().message, 'Связь потеряна');
    h.agent(2); // AMT alone is insufficient.
    h.tick(120000);
    assert.equal(h.status().message, 'Компьютер не в сети');
    assert.deepEqual(h.starts, []);
    h.agent(3);
    h.agent(3);
    h.tick(2999);
    assert.deepEqual(h.starts, []);
    h.tick(1);
    assert.deepEqual(h.starts, [[7, 42]]);
    assert.equal(h.status().message, 'Переподключение…');
    h.state.desktop.m.ProcessScreenMsg(960, 540);
    assert.equal(h.status().message, '');
    h.agent(0);
    h.agent(1);
    h.close();
    h.tick(3000);
    assert.equal(h.starts.length, 2);
});

test('manual stop and cancellation invalidate pending and stale callbacks', () => {
    const h = harness();
    const stale = h.state.desktop;
    h.agent(0);
    h.close();
    h.agent(1);
    const [{ callback }] = h.timers.values();
    assert.equal(h.reconnect.cancel(), true);
    callback();
    stale.m.ProcessScreenMsg(960, 540);
    h.close(stale);
    h.tick(120000);
    assert.deepEqual(h.starts, []);
    assert.deepEqual(h.status(), { message: '', waiting: false });

    const active = harness();
    assert.equal(active.reconnect.cancel(), false);
    active.close();
    active.agent(0);
    active.agent(1);
    active.tick(3000);
    assert.deepEqual(active.starts, []);
});

test('relay-only closure and a pre-consent closure never retry', () => {
    const online = harness();
    online.close();
    online.tick(60000);
    online.agent(0);
    online.agent(1);
    online.tick(3000);
    assert.deepEqual(online.starts, []);
    assert.equal(online.status().message, '');

    const consent = harness(false);
    consent.agent(0);
    consent.close();
    consent.agent(1);
    consent.tick(3000);
    assert.deepEqual(consent.starts, []);
});

test('background and dialogs defer a retry, and agent flaps restart the delay', () => {
    const h = harness();
    h.agent(0);
    h.close();
    h.state.canStart = false;
    h.agent(1);
    h.tick(8000);
    assert.deepEqual(h.starts, []);
    h.state.canStart = true;
    h.reconnect.refresh();
    h.tick(2000);
    h.agent(0);
    h.agent(1);
    h.tick(2999);
    assert.deepEqual(h.starts, []);
    h.tick(1);
    assert.deepEqual(h.starts, [[7, 42]]);
});

test('navigation or loss of eligibility stops an in-flight automatic attempt', () => {
    const h = harness();
    h.agent(0);
    h.close();
    h.agent(1);
    h.tick(3000);
    h.state.node = null;
    h.reconnect.refresh();
    assert.equal(h.state.desktop, null);
    assert.deepEqual(h.status(), { message: '', waiting: false });
    h.tick(60000);
    assert.equal(h.starts.length, 1);
});

test('failed automatic attempts leave consent and retry decisions with MeshCentral', () => {
    for (const messageId of [2, 4, undefined]) {
        const h = harness();
        h.agent(0);
        h.close();
        h.agent(1);
        h.tick(3000);
        const relay = h.state.desktop;
        relay.onConsoleMessageChange(relay, 'waiting', 1);
        assert.equal(h.status().message, 'Ожидаем разрешения');
        if (messageId) relay.onConsoleMessageChange(relay, 'failure', messageId);
        h.agent(0);
        h.close();
        h.agent(1);
        h.tick(60000);
        assert.equal(h.starts.length, 1);
        assert.equal(h.status().message, '');
    }
});

function checkBridge(template, mobile) {
    let adapter;
    let cancellation = false;
    let stops = 0;
    const node = { _id: 'node', conn: 1, agent: { caps: 1 } };
    const context = createContext({
        createRemoteMeDesktopReconnect: options => {
            adapter = options;
            return { cancel: () => cancellation };
        },
        Q: () => ({ addEventListener() {} }),
        QV() {},
        document: { hidden: false, addEventListener() {} },
        window: { addEventListener() {} },
        meshserver: { State: 2 },
        serverinfo: {},
        xxdialogMode: 0,
        xxcurrentView: mobile ? 10 : 11,
        currentDevicePanel: 1,
        currentNode: node,
        getNodeFromId: () => node,
        rights: 256,
        GetNodeRights: () => context.rights,
        desktop: { Stop: () => stops++ },
        desktopNode: node,
        p11clearConsoleMsg() {},
        setSessionActivity() {},
        webRtcDesktopReset() {},
        pluginHandler: null
    });
    const bridge = template.slice(template.indexOf('        var remoteMeDesktop = null;'), template.indexOf('        var meshserver = null;'));
    const connect = template.indexOf('        function connectDesktop(');
    const connectEnd = template.indexOf('\n        }\n', connect) + '\n        }\n'.length;
    runInContext(bridge + template.slice(connect, connectEnd), context);
    assert.equal(adapter.inspect().node, node);
    context.rights |= 65536;
    assert.equal(adapter.inspect().node, null);
    context.rights = 0xFFFFFFFF;
    assert.equal(adapter.inspect().node, node);
    context.document.hidden = true;
    assert.equal(adapter.inspect().canStart, false);
    if (mobile) context.currentDevicePanel = 2; else context.xxcurrentView = 12;
    assert.equal(adapter.inspect().node, null);
    context.connectDesktop(null, 0);
    assert.equal(stops, 1);
    assert.equal(context.desktop, null);
    context.desktopNode = node;
    cancellation = true;
    context.connectDesktop(null, 0);
    assert.equal(context.desktopNode, node);
}

test('generates idempotent localized overrides from the pinned npm package', {
    skip: !process.env.MESH_CENTRAL_132
}, () => {
    const fixture = mkdtempSync(join(tmpdir(), 'remote-me-browser-test-'));
    try {
        const root = join(fixture, 'node_modules', 'meshcentral');
        cpSync(process.env.MESH_CENTRAL_132, root, {
            recursive: true,
            filter: (source, destination) => {
                const relative = destination.slice(root.length).replaceAll('\\', '/');
                return /^(|\/package\.json|\/views|\/views\/translations|\/public|\/public\/scripts|\/public\/scripts\/agent-desktop-0\.0\.2\.js|\/views\/(translations\/)?(default|default3|default-mobile)(_[a-z\d-]+)?\.handlebars)$/i.test(relative);
            }
        });
        const prepare = fileURLToPath(new URL('./prepare-ui.mjs', import.meta.url));
        const invoke = () => execFileSync(process.execPath, [prepare, root], { encoding: 'utf8', stdio: 'pipe' });
        const output = invoke();
        assert.match(output, /prepared 90 MeshCentral 1\.3\.2 desktop templates/);
        const overrides = join(fixture, 'meshcentral-web', 'views');
        assert.equal(readdirSync(join(overrides, 'translations')).length, 87);
        const layouts = ['default', 'default3', 'default-mobile'];
        const snapshots = layouts.map(layout => {
            const read = name => readFileSync(join(overrides, name), 'utf8');
            const name = `${layout}.handlebars`;
            const base = read(name);
            assert.match(base, /src="scripts\/remote-me-desktop-reconnect\.js"/);
            const localized = read(join('translations', `${layout}_ru.handlebars`));
            checkBridge(localized, layout === 'default-mobile');
            assert.match(localized, /if \(state === 0 && remoteMeDesktop\) remoteMeDesktop\.closed\(xdesktop\)/);
            assert.match(localized, /remoteMeDesktop\.watch\(desktop, desktopNode\._id, tsid, consent, remoteMeAutomatic\)/);
            assert.match(localized, /id="remoteMeDesktopCancel" type="button" hidden>Отмена/);
            return { name, base };
        });
        assert.equal(invoke(), output);
        for (const { name, base } of snapshots) assert.equal(readFileSync(join(overrides, name), 'utf8'), base);
        const missing = join(root, 'views', 'default-mobile.handlebars');
        const original = readFileSync(missing, 'utf8');
        writeFileSync(missing, original.replace('function connectDesktop(', 'function changedConnectEntry('));
        assert.throws(invoke, { message: /default-mobile\.handlebars: expected exactly one hook/ });
        writeFileSync(missing, original);
        const manifest = join(root, 'package.json');
        const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
        writeFileSync(manifest, JSON.stringify({ ...pkg, version: '1.3.3' }));
        assert.throws(invoke, { message: /expected meshcentral@1\.3\.2/ });
    } finally {
        rmSync(fixture, { recursive: true, force: true });
    }
});
