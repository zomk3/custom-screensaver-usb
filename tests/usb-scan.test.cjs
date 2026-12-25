const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const assets = path.join(__dirname, '../assets');

function tree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usb-scan-'));
  for (const d of ['assets', 'app', 'usb/sda/sda1']) fs.mkdirSync(path.join(root, d), { recursive: true });
  fs.writeFileSync(path.join(root, 'assets/settings.json'), '{}');
  return root;
}

// usb-scan.sh with mount, umount and /proc/mounts replaced by a list in a file
function run(root, script) {
  return execFileSync('sh', ['-c', `
    ASSETS_DIR="$R/assets"; APP_DIR="$R/app"; USB_ROOTS="$R/usb"; USB_VA_DIR="$R/va"; USB_LEGACY_DIR="$R/legacy"
    . "$S"
    touch "$R/mounts"
    usb_mounted() { grep -qxF "$1" "$R/mounts"; }
    mount() { [ "$1" = --bind ] && echo "$3" >> "$R/mounts"; echo "mount $*" >> "$R/calls"; }
    umount() { grep -vxF "$2" "$R/mounts" > "$R/mounts.new"; mv "$R/mounts.new" "$R/mounts"; }
    ${script}
  `], { env: { ...process.env, R: root, S: path.join(assets, 'usb-scan.sh') }, encoding: 'utf8' });
}

const list = root => JSON.parse(fs.readFileSync(path.join(root, 'assets/usb.json'), 'utf8'));

test('lists only the videos of the named folder and mounts it read-only', () => {
  const root = tree();
  const folder = path.join(root, 'usb/sda/sda1/ScrSaver');
  fs.mkdirSync(path.join(folder, 'sub.mp4'), { recursive: true });
  for (const f of ['b two.MOV', 'a.mp4', 'c.JPG', 'd.heic', '._a.mp4', 'note.txt', 'q"uote.mp4']) fs.writeFileSync(path.join(folder, f), '');
  run(root, 'echo "$APP_DIR" >> "$R/mounts"; usb_tick; usb_tick');
  assert.deepEqual(list(root), { base: folder, videos: ['a.mp4', 'b two.MOV', 'c.JPG'] });
  const calls = fs.readFileSync(path.join(root, 'calls'), 'utf8').trim().split('\n');
  assert.deepEqual(calls, [`mount --bind ${folder} ${root}/app/usb`, `mount -o remount,bind,ro ${root}/app/usb`]);
});

test('a removed stick empties the list and unmounts', () => {
  const root = tree();
  const folder = path.join(root, 'usb/sda/sda1/ScrSaver');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'a.mp4'), '');
  run(root, 'echo "$APP_DIR" >> "$R/mounts"; usb_tick; rm -r "$R/usb/sda"; usb_tick');
  assert.deepEqual(list(root), { base: '', videos: [] });
  assert.equal(fs.readFileSync(path.join(root, 'mounts'), 'utf8').trim(), `${root}/app`);
});

test('the folder name comes from the settings, and "" switches it off', () => {
  const root = tree();
  fs.mkdirSync(path.join(root, 'usb/sda/sda1/mine'));
  fs.writeFileSync(path.join(root, 'usb/sda/sda1/mine/a.mp4'), '');
  fs.writeFileSync(path.join(root, 'assets/settings.json'), '{"usbFolder":"mine"}');
  run(root, 'usb_tick');
  assert.deepEqual(list(root).videos, ['a.mp4']);
  fs.writeFileSync(path.join(root, 'assets/settings.json'), '{"usbFolder":""}');
  run(root, 'usb_tick');
  assert.deepEqual(list(root).videos, []);
});

test('the web screensaver plays the USB videos instead of the online ones', () => {
  const web = fs.readFileSync(path.join(assets, 'web-screensaver.html'), 'utf8');
  const source = web.slice(web.indexOf('function useUsbVideos'), web.indexOf('// Same fallbacks as screensaver-main.qml'));
  const ctx = vm.createContext({ poi: {}, playList: 'online', settings: { sourceType: 'url-4K-SDR' } });
  vm.runInContext(source, ctx);
  ctx.useUsbVideos({ base: '', videos: [] });
  assert.equal(ctx.playList, 'online');
  ctx.useUsbVideos({ base: '/x', videos: ['My #1.mp4'] });
  assert.equal(ctx.playList.assets[0]['url-4K-SDR'], 'usb/My%20%231.mp4');
  assert.equal(ctx.poi.strings['usb:My #1.mp4'], 'My #1');
  assert.equal(ctx.playList.assets[0].image, false);
  ctx.useUsbVideos({ base: '/x', videos: ['a.JPEG'] });
  assert.equal(ctx.playList.assets[0].image, true);
  assert.equal(ctx.playList.sequential, false);
  ctx.settings.usbOrder = 'name';
  ctx.useUsbVideos({ base: '/x', videos: ['a.jpg'] });
  assert.equal(ctx.playList.sequential, true);
});

test('upper and lower case of the folder name do not matter', () => {
  const root = tree();
  const folder = path.join(root, 'usb/sda/sda1/scrSAVER');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'a.mp4'), '');
  run(root, 'usb_tick');
  assert.deepEqual(list(root), { base: folder, videos: ['a.mp4'] });
});

test('the picture size is read from the JPEG and PNG header', () => {
  const web = fs.readFileSync(path.join(assets, 'web-screensaver.html'), 'utf8');
  const ctx = vm.createContext({});
  vm.runInContext(web.slice(web.indexOf('function imagePixels'), web.indexOf('// done(true)')), ctx);
  const jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 17, 8, 0x0B, 0xD0, 0x0F, 0xC0, 3, 0, 0];
  assert.equal(ctx.imagePixels(jpeg), 4032 * 3024);
  const png = [0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0x1F, 0x40, 0, 0, 0x17, 0x70];
  assert.equal(ctx.imagePixels(png), 8000 * 6000);
  assert.equal(ctx.imagePixels([1, 2, 3]), 0);
});

test('a drive mounted one level up is found too', () => {
  const root = tree();
  const folder = path.join(root, 'usb/sdb/ScrSaver');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'a.jpg'), '');
  run(root, 'usb_tick');
  assert.deepEqual(list(root), { base: folder, videos: ['a.jpg'] });
});
