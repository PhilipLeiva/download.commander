import React, { useRef, useState } from 'react';
import { HiPhoto } from 'react-icons/hi2';
import { canReplaceCover } from '../lib/media';
import { COVER_MAX_BYTES, replaceCover } from '../lib/runner';
import type { MediaInfo } from '../lib/tags';
import { button } from './ui';

interface Props {
  file: string;
  /** Called with the file's tags once the new cover is in it. */
  onSaved: (info: MediaInfo) => void;
}

/** "Change cover": pick a JPEG or PNG and it is written into the audio file (video files keep theirs). */
const CoverPicker: React.FC<Props> = ({ file, onSaved }) => {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  if (!canReplaceCover(file)) return null;

  const choose = async (picture: File | undefined) => {
    if (!picture) return;
    setMessage(null);
    if (picture.type !== 'image/jpeg' && picture.type !== 'image/png')
      return setMessage({ text: 'Choose a JPEG or PNG picture.', ok: false });
    if (picture.size > COVER_MAX_BYTES) return setMessage({ text: 'That picture is larger than 8 MB.', ok: false });
    setBusy(true);
    try {
      onSaved(await replaceCover(file, picture));
      setMessage({ text: 'Cover saved to the file.', ok: true });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'Could not save the cover', ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-1">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        aria-label="Cover picture"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={button('secondary')}>
        <HiPhoto className="w-3.5 h-3.5" /> {busy ? 'Saving...' : 'Change cover'}
      </button>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-1 text-xs ${message.ok ? 'text-emerald-300' : 'text-red-400'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
};

export default CoverPicker;
