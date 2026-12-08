import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const mesh = join(root, 'meshcentral', 'meshcentral.js');
const data = join(root, 'meshcentral-data');
const configFile = 'remote-me.json';
const ownerReady = join(data, '.owner-ready');
const provisioning = join(data, '.provisioning');
const meshArgs = [mesh, '--datapath', data, '--configfile', configFile];

function writeConfig(host) {
  const config = {
    settings: {
      cert: host,
      port: 8080,
      portBind: '127.0.0.1',
      aliasPort: 443,
      tlsOffload: '127.0.0.1',
      exactPorts: true,
      redirPort: 0,
      mpsPort: 0,
      LANonly: false,
      WANonly: false,
      meshScanner: true,
      amtScanner: false,
      amtManager: false,
      selfUpdate: false,
      webRTC: false,
    },
    domains: {
      '': {
        title: 'Remote Me',
        certUrl: 'https://' + host + '/',
        newAccounts: false,
        // MeshCentral otherwise permits first-account signup with an empty database.
        newAccountsPass: randomBytes(32).toString('hex'),
        lockAgentDownload: true,
      },
    },
  };
  const path = join(data, configFile);
  const temporary = path + '.' + randomBytes(8).toString('hex');
  writeFileSync(temporary, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  renameSync(temporary, path);
}

function meshCli(args, expected) {
  const result = spawnSync(process.execPath, [...meshArgs, ...args], { encoding: 'utf8' });
  const reply = result.stdout?.trim().split(/\r?\n/).at(-1);
  // Several upstream CLI errors use exit status zero.
  if (result.status !== 0 || !expected.includes(reply)) {
    throw new Error('MeshCentral не подтвердил операцию ' + args[0] + '.');
  }
}

async function createOwner(user, host) {
  if (!/^[a-z][a-z0-9._-]{0,31}$/.test(user ?? '')) {
    throw new Error('Укажите логин латиницей, начиная со строчной буквы (до 32 символов).');
  }
  mkdirSync(data, { recursive: true, mode: 0o700 });
  mkdirSync(provisioning);
  try {
    if (existsSync(ownerReady)) throw new Error('Владелец уже создан.');
    const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
    if (password.length < 16 || /[\r\n\0]/.test(password)) {
      throw new Error('Введите пароль длиной от 16 символов одной строкой.');
    }
    writeConfig(host);
    const require = createRequire(mesh);
    const [salt, digest] = await new Promise((resolve, reject) => {
      require('./pass.js').hash(password, (error, salt, digest) => {
        if (error) reject(error);
        else resolve([salt, digest]);
      }, 0);
    });
    meshCli(['--createaccount', user, '--hashpass', salt + ',' + digest], [
      'Done. This command will only work if MeshCentral is stopped.',
      'User already exists.',
    ]);
    meshCli(['--adminaccount', user], ['Done. This command will only work if MeshCentral is stopped.']);
    writeFileSync(ownerReady, user + '\n', { mode: 0o600, flag: 'wx' });
    console.log('Учётная запись владельца готова.');
  } finally {
    rmdirSync(provisioning);
  }
}

try {
  const host = process.env.REMOTE_ME_HOST;
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  if (!new RegExp('^' + label + '\\.' + label + '\\.ts\\.net$').test(host ?? '')) {
    throw new Error('REMOTE_ME_HOST должен содержать полное имя шлюза в MagicDNS.');
  }
  const [command, user] = process.argv.slice(2);
  if (command === 'create-owner') {
    await createOwner(user, host);
  } else if (command === 'serve') {
    if (!existsSync(ownerReady)) throw new Error('Сначала создайте владельца командой create-owner.');
    writeConfig(host);
    process.execve(process.execPath, [process.execPath, ...meshArgs], process.env);
  } else {
    throw new Error('Допустимые команды: serve или create-owner <логин>.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
