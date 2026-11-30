const childProcess = require('node:child_process');
const path = require('node:path');

// Wine has no audio device in CI, so retain normal decoding but use null output.
const originalSpawn = childProcess.spawn;
childProcess.spawn = (binary, args, options) => originalSpawn(binary, [...args, '--ao=null'], options);
const { MpvPlayer } = require('../test-results/player-test.cjs');
const events = [];
const player = new MpvPlayer(path.resolve('resources/mpv/win32-x64/mpv.exe'), (event) => events.push(event));

const waitFor = async (condition, message) => {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${message}: ${JSON.stringify(events.slice(-10))}`);
};

(async () => {
  if (!player.available()) throw new Error('Bundled Windows player unavailable');
  const loading = player.load('Z:\\tmp\\hen-test-alac.m4a', 3, true, 0.4);
  await player.pause(false);
  await loading;
  await waitFor(() => events.some((event) => event.type === 'duration' && event.value > 17), 'ALAC duration unavailable');
  await waitFor(() => events.some((event) => event.type === 'time' && event.value > 3.5), 'ALAC playback or startup resume failed');
  await player.pause(true);
  await player.seek(10);
  await waitFor(() => events.some((event) => event.type === 'time' && event.value >= 9.9), 'Seek failed');
  await player.pause(false);
  await waitFor(() => events.some((event) => event.type === 'time' && event.value > 10.4), 'Resume failed');
  await player.volume(0.2);
  await player.seek(17.5);
  await waitFor(() => events.some((event) => event.type === 'ended'), 'End of track was not reported');
  const afterEnd = events.length;
  await player.load('Z:\\tmp\\hen-test-alac.m4a', 0, false, 0.2);
  await waitFor(() => events.slice(afterEnd).some((event) => event.type === 'time' && event.value > 0.5), 'Repeat after end failed');
  await player.stop();
  player.close();
  console.log('Windows mpv IPC: ALAC, startup race, pause, resume, seek, volume and repeat passed.');
})().catch((error) => { player.close(); console.error(error); process.exitCode = 1; });