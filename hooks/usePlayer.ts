import { useState } from 'react';
import * as Q from '../lib/queue';
import { isVideo } from '../lib/media';
import { artworkUrl, fileUrl, mediaUrl } from '../lib/runner';

export const trackFromFile = (path: string): Q.Track => ({
  id: path,
  title: path
    .split('/')
    .pop()!
    .replace(/\.[^.]+$/, ''),
  src: mediaUrl(path),
  video: isVideo(path),
  downloadUrl: fileUrl(path),
  artworkUrl: artworkUrl(path),
  file: path,
});

/** Queue state for the whole app, so playback carries on while you switch tabs. */
export const usePlayer = () => {
  const [queue, setQueue] = useState<Q.Queue>(Q.EMPTY_QUEUE);
  const [repeat, setRepeat] = useState<Q.Repeat>('off');
  return {
    queue,
    repeat,
    current: queue.tracks[queue.index] as Q.Track | undefined,
    play: (tracks: Q.Track[], index: number) => setQueue((q) => Q.startQueue(q, tracks, index)),
    enqueue: (track: Q.Track) => setQueue((q) => Q.enqueue(q, track)),
    remove: (index: number) => setQueue((q) => Q.removeAt(q, index)),
    move: (from: number, to: number) => setQueue((q) => Q.moveTrack(q, from, to)),
    jump: (index: number) => setQueue((q) => ({ ...q, index })),
    toggleShuffle: () => setQueue((q) => Q.toggleShuffle(q)),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    close: () => setQueue(Q.EMPTY_QUEUE),
  };
};

export type Player = ReturnType<typeof usePlayer>;
