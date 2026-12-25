// Builds the app for Android: first the Go library in it, and then the package around it.
//   node build/android/build.mjs [--dev] [--abi=arm64-v8a,x86_64]
// It needs the Android SDK with its NDK, and Java 21. The frontend has to be there already.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const dev = process.argv.includes('--dev');
const windows = process.platform === 'win32';
/** The oldest Android it runs on, as in app/build.gradle. */
const OLDEST = 29;
const MACHINES = { 'arm64-v8a': ['arm64', 'aarch64'], x86_64: ['amd64', 'x86_64'] };
// Phones have the first. The second is for emulators.
const abis = (process.argv.find((a) => a.startsWith('--abi='))?.slice(6) ?? (dev ? 'arm64-v8a,x86_64' : 'arm64-v8a')).split(',');

function stop(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (error) stop(`${command}: ${error.message}`);
  if (status) process.exit(status);
}

const sdk = [
  process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
  windows ? join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk') : join(homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'),
].find((path) => path && existsSync(path));
if (!sdk) stop('There is no Android SDK. Install it, and set ANDROID_HOME to where it is.');

const newest = (folder) => {
  const versions = existsSync(folder) ? readdirSync(folder).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : [];
  return versions.length ? join(folder, versions.at(-1)) : undefined;
};
const ndk = process.env.ANDROID_NDK_HOME || newest(join(sdk, 'ndk'));
const tools = ndk && newest(join(ndk, 'toolchains/llvm/prebuilt'));
if (!tools) stop('There is no Android NDK. Install it with the SDK, or set ANDROID_NDK_HOME to where it is.');
if (!existsSync(join(root, 'frontend/dist/index.html'))) stop('There is no frontend/dist. Build it first, or run "wails3 task build:android".');

const libraries = join(here, 'app/src/main/jniLibs');
rmSync(libraries, { recursive: true, force: true });
for (const abi of abis) {
  const [arch, machine] = MACHINES[abi] ?? stop(`There is no ${abi}.`);
  const compiler = (name) => `"${join(tools, 'bin', name + (windows ? '.exe' : ''))}" --target=${machine}-linux-android${OLDEST}`;
  // Newer phones have memory pages of 16 KB, and refuse a library that isn't cut for them.
  let linking = `${dev ? '' : '-s -w '}-extldflags=-Wl,-z,max-page-size=16384`;
  // Only a build that knows its version looks for newer ones. A dev build can be told to look elsewhere.
  if (process.env.QUESTLINE_VERSION) linking += ` -X questline/client.Version=${process.env.QUESTLINE_VERSION}`;
  if (dev && process.env.QUESTLINE_RELEASES) linking += ` -X questline/client.releases=${process.env.QUESTLINE_RELEASES}`;
  run('go', [
    'build', '-buildmode=c-shared', '-trimpath', '-buildvcs=false', ...(dev ? [] : ['-tags=production']), `-ldflags=${linking}`,
    '-o', join(libraries, abi, 'libwails.so'), '.',
  ], { cwd: root, env: { ...process.env, GOOS: 'android', GOARCH: arch, CGO_ENABLED: '1', CC: compiler('clang'), CXX: compiler('clang++') } });
  rmSync(join(libraries, abi, 'libwails.h'), { force: true });
}

const kind = dev ? 'debug' : 'release';
const gradle = join(here, windows ? 'gradlew.bat' : 'gradlew');
const tasks = ['--no-daemon', '--console=plain', ...(dev ? [] : [':app:lintRelease']), `:app:assemble${dev ? 'Debug' : 'Release'}`];
const env = { ...process.env, ANDROID_HOME: sdk };
// Windows only starts a batch file through its shell, which wants quotes around a path with a space.
if (windows) run(`"${gradle}" ${tasks.join(' ')}`, [], { cwd: here, env, shell: true });
else run('sh', [gradle, ...tasks], { cwd: here, env });

const out = join(root, dev ? 'build/bin/questline-dev.apk' : 'build/release/questline.apk');
mkdirSync(dirname(out), { recursive: true });
copyFileSync(join(here, `app/build/outputs/apk/${kind}/app-${kind}.apk`), out);
console.log(out);
