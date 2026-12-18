import { describe, expect, it } from 'vitest';
import { embedFor } from '../lib/embed';

const src = (link: string) => embedFor(link)?.src ?? null;

describe('embedFor', () => {
  it('finds the YouTube video in every usual kind of link', () => {
    const want = 'https://www.youtube-nocookie.com/embed/abcDEF_12-3';
    for (const link of [
      'https://www.youtube.com/watch?v=abcDEF_12-3',
      ' https://www.youtube.com/watch?feature=share&v=abcDEF_12-3&list=PL1234567890abcdef ',
      'https://m.youtube.com/watch?v=abcDEF_12-3&t=30s',
      'https://music.youtube.com/watch?v=abcDEF_12-3',
      'https://youtu.be/abcDEF_12-3?si=xyz',
      'https://www.youtube.com/live/abcDEF_12-3',
      'https://www.youtube.com/shorts/abcDEF_12-3',
    ])
      expect(src(link), link).toBe(want);
    expect(embedFor('https://www.youtube.com/shorts/abcDEF_12-3')?.shape).toBe('tall');
    expect(src('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toBe(
      'https://www.youtube-nocookie.com/embed/videoseries?list=PL1234567890abcdef',
    );
  });

  it('knows Vimeo (also unlisted) and SoundCloud', () => {
    expect(src('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789?dnt=1');
    expect(src('https://vimeo.com/channels/staffpicks/123456789')).toBe('https://player.vimeo.com/video/123456789?dnt=1');
    expect(src('https://vimeo.com/123456789/0a1b2c3d4e')).toBe('https://player.vimeo.com/video/123456789?dnt=1&h=0a1b2c3d4e');
    const player = 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2F';
    expect(src('https://soundcloud.com/artist/track?si=1')).toBe(`${player}artist%2Ftrack&auto_play=false`);
    expect(src('https://soundcloud.com/artist/sets/album')).toBe(`${player}artist%2Fsets%2Falbum&auto_play=false`);
  });

  it('offers nothing for pages that are not a video, unknown sites and look-alike hosts', () => {
    for (const link of [
      '',
      'not a link',
      'javascript:alert(1)//youtube.com/watch?v=abcDEF_12-3',
      'ftp://youtube.com/watch?v=abcDEF_12-3',
      'https://www.youtube.com/@channel',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=abcDEF_12-3%22%20onload',
      'https://youtube.com.evil.example/watch?v=abcDEF_12-3',
      'https://evil.example/https://youtu.be/abcDEF_12-3',
      'https://evilyoutube.com/watch?v=abcDEF_12-3',
      'https://vimeo.com/showcase/123456789',
      'https://soundcloud.com/artist',
      'https://soundcloud.com/artist/likes',
      'https://soundcloud.com/artist/sets',
      'https://example.com/video/1',
    ])
      expect(embedFor(link), link).toBeNull();
  });

  it('tells only YouTube which page the player is on', () => {
    expect(embedFor('https://youtu.be/abcDEF_12-3')?.needsOrigin).toBe(true);
    expect(embedFor('https://vimeo.com/123456789')?.needsOrigin).toBe(false);
  });
});
