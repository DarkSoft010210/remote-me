import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const version = '1.3.2';
const asset = 'remote-me-desktop-reconnect.js';
const assetMarker = '// Remote Me desktop reconnect for MeshCentral 1.3.2.';
const templateMarker = '{{! Remote Me desktop reconnect for MeshCentral 1.3.2. }}';
const layouts = ['default', 'default3', 'default-mobile'];

function patchTemplate(source, name) {
    let output = source.replace(/\r\n/g, '\n');
    function replace(anchor, replacement) {
        const index = output.indexOf(anchor);
        if (index === -1 || output.indexOf(anchor, index + anchor.length) !== -1) {
            throw new Error(`${name}: expected exactly one hook for ${JSON.stringify(anchor)}`);
        }
        output = output.slice(0, index) + replacement + output.slice(index + anchor.length);
    }

    const mobile = basename(name).startsWith('default-mobile');
    const selected = mobile ? '(xxcurrentView === 10 && currentDevicePanel === 1)' : '(xxcurrentView === 11)';
    const controls = '            if (remoteMeDesktop) remoteMeDesktop.';
    replace('{{{customJSTags}}}', `{{{customJSTags}}}\n    <script keeplink="1" src="scripts/${asset}"></script>`);

    const consolePanel = name === basename(name) ? '<div id=p11DeskConsoleMsg' : '<div id="p11DeskConsoleMsg"';
    const panelIndent = ' '.repeat(mobile ? 28 : 24);
    replace(consolePanel, '<div id="remoteMeDesktopNotice" hidden style="position:absolute;left:12px;bottom:12px;'
        + 'max-width:calc(100% - 24px);padding:6px 10px;border-radius:4px;background:#222;color:#fff">'
        + '<span id="remoteMeDesktopStatus" role="status"></span> '
        + '<button id="remoteMeDesktopCancel" type="button" hidden>Отмена</button></div>\n'
        + panelIndent + consolePanel);

    const initialize = `        var remoteMeDesktop = null;
        if (typeof createRemoteMeDesktopReconnect === 'function') {
            remoteMeDesktop = createRemoteMeDesktopReconnect({
                inspect: function () {
                    var node = null;
                    if (${selected} && currentNode && meshserver && meshserver.State === 2 &&
                        (!serverinfo.timeout || Date.now() - sessionActivity <= serverinfo.timeout)) {
                        node = getNodeFromId(currentNode._id);
                        var rights = GetNodeRights(node);
                        if (!node || !node.agent || !(node.agent.caps & 1) ||
                            !(rights & (8 | 256)) || (rights !== 0xFFFFFFFF && (rights & 65536))) node = null;
                    }
                    return { node: node, canStart: !xxdialogMode && !document.hidden, desktop: desktop };
                },
                start: function (tsid, consent) { connectDesktop(null, 1, tsid, consent, true); },
                stop: function (transport) {
                    if (desktop !== transport) return;
                    transport.Stop();
                    if (desktop === transport) onDesktopStateChange(transport, 0);
                },
                isCurrent: function (transport) { return desktop === transport; },
                paint: function (message, waiting) {
                    Q('remoteMeDesktopNotice').hidden = !message;
                    if (Q('remoteMeDesktopStatus').textContent !== message) Q('remoteMeDesktopStatus').textContent = message;
                    Q('remoteMeDesktopCancel').hidden = !waiting;
                }
            });
            Q('remoteMeDesktopCancel').addEventListener('click', function () { remoteMeDesktop.cancel(); });
            document.addEventListener('visibilitychange', remoteMeDesktop.refresh);
            window.addEventListener('pagehide', function () { remoteMeDesktop.cancel(true); });
        }
`;
    replace('        var meshserver = null;', initialize + '        var meshserver = null;');

    const connect = '        function connectDesktop(e, contype, tsid, consent) {';
    const entry = connect + (mobile ? '\n            setSessionActivity();' : '\n            if (xxdialogMode) return;');
    replace(entry, connect.replace('consent)', 'consent, remoteMeAutomatic)') + '\n'
        + (mobile ? '            if (!remoteMeAutomatic) setSessionActivity();\n' : '            if (xxdialogMode) return;\n')
        + '            if (!remoteMeAutomatic && remoteMeDesktop && remoteMeDesktop.cancel() && contype === 0 && desktop == null) return;');
    const start = '                    desktop.Start(desktopNode._id);';
    replace(start, '                    if (remoteMeDesktop) remoteMeDesktop.watch(desktop, desktopNode._id, tsid, consent, remoteMeAutomatic);\n' + start);

    const state = '        function onDesktopStateChange(xdesktop, state) {';
    replace(state, state + '\n            if (xdesktop !== desktop) return;\n'
        + '            if (state === 0 && remoteMeDesktop) remoteMeDesktop.closed(xdesktop);');

    const buttons = '        function updateDesktopButtons() {';
    replace(buttons, buttons + '\n' + controls + 'refresh();');
    const change = '                                node.conn = message.event.conn;';
    replace(change, change + '\n                                if (remoteMeDesktop) remoteMeDesktop.agentChanged(node);');
    const device = '                currentNode = node;';
    replace(device, device + '\n                if (remoteMeDesktop) remoteMeDesktop.refresh();');
    for (const assignment of ['xxcurrentView = x;', 'xxdialogMode = x;', ...(mobile ? ['if (op != null) { currentDevicePanel = op; }'] : [])]) {
        const line = '            ' + assignment;
        replace(line, line + '\n' + controls + 'refresh();');
    }
    const disconnected = '                // Control web socket disconnected';
    replace(disconnected, disconnected + '\n                if (remoteMeDesktop) remoteMeDesktop.cancel(true);');
    const idle = '            if (delta > serverinfo.timeout) {';
    replace(idle, idle + '\n                if (remoteMeDesktop) remoteMeDesktop.cancel(true);');
    return templateMarker + '\n' + output;
}

function prepare(install) {
    const root = realpathSync(install);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    if (pkg.name !== 'meshcentral' || pkg.version !== version) {
        throw new Error(`expected meshcentral@${version}, found ${pkg.name}@${pkg.version}`);
    }
    const desktopClient = readFileSync(join(root, 'public', 'scripts', 'agent-desktop-0.0.2.js'), 'utf8');
    if (!desktopClient.includes('obj.ProcessScreenMsg = function (width, height) {') ||
        !desktopClient.includes('obj.ProcessScreenMsg(X, Y);')) {
        throw new Error('missing agent desktop screen-size packet handler');
    }
    // Match MeshCentral's lookup for an npm installation or a standalone installation.
    const npm = basename(root) === 'meshcentral' && basename(dirname(root)) === 'node_modules';
    const override = join(dirname(npm ? dirname(root) : root), 'meshcentral-web');
    const views = join(root, 'views');
    const translations = 'translations';
    const names = layouts.map(layout => `${layout}.handlebars`);
    for (const name of readdirSync(join(views, translations))) {
        if (/^(default|default3|default-mobile)_[a-z\d-]+\.handlebars$/i.test(name)) names.push(join(translations, name));
    }
    for (const layout of layouts) {
        if (existsSync(join(override, 'views', `${layout}-min.handlebars`))) {
            throw new Error(`an existing minified override would take precedence for ${layout}`);
        }
    }

    const outputs = names.map(name => ({
        path: join(override, 'views', name),
        marker: templateMarker,
        contents: patchTemplate(readFileSync(join(views, name), 'utf8'), name)
    }));
    outputs.push({
        path: join(override, 'public', 'scripts', asset),
        marker: assetMarker,
        contents: readFileSync(new URL(asset, import.meta.url), 'utf8')
    });
    const updates = outputs.filter(file => {
        if (!existsSync(file.path)) return true;
        const existing = readFileSync(file.path, 'utf8');
        if (!existing.startsWith(file.marker)) {
            throw new Error(`refusing to overwrite an existing override: ${file.path}`);
        }
        return existing !== file.contents;
    });
    for (const file of updates) {
        mkdirSync(dirname(file.path), { recursive: true });
        writeFileSync(file.path, file.contents);
    }
    console.log(`Remote Me: prepared ${names.length} MeshCentral ${version} desktop templates in ${override}`);
}

try {
    if (process.argv.length !== 3) throw new Error('usage: node browser/prepare-ui.mjs /path/to/installed/meshcentral');
    prepare(process.argv[2]);
} catch (error) {
    console.error(`Remote Me: ${error.message}`);
    process.exitCode = 1;
}
